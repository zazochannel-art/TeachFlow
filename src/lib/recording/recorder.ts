"use client";

import { AUDIO_BPS, FRAME_RATE, PART_SECONDS, REC_H, REC_W, VIDEO_BPS, pickMime, type RecordingMime } from "./model";

// Records the lesson in the teacher's browser: the whiteboard (the canvas on the page) and the
// call's sound (every <video> of the call tiles), mixed into one track. The recording is cut into
// parts of PART_SECONDS; every part is a complete file that plays on its own, so a part is uploaded
// as soon as it is done and a closed tab loses at most the part in progress.

export interface PartDone { n: number; blob: Blob; seconds: number }

export interface RecorderOptions {
  /** Called for every finished part, in order (the last one after stop()). */
  onPart: (part: PartDone) => void;
  /** The board canvas (looked up each frame, it may be re-created). */
  findBoard?: () => HTMLCanvasElement | null;
  /** Media elements whose sound goes into the recording. */
  findMedia?: () => HTMLMediaElement[];
  /** When nobody's microphone comes from the call, record the teacher's own microphone. */
  ownMic?: () => Promise<MediaStream | null>;
  partSeconds?: number;
  /** Called once everything stopped (after the last onPart). */
  onEnd?: () => void;
}

const defaultBoard = () => document.querySelector<HTMLCanvasElement>("canvas[data-board-canvas]");
const defaultMedia = () => [...document.querySelectorAll<HTMLMediaElement>("[data-testid^='tile-'] video, [data-testid^='tile-'] audio")];

export function recordingSupported() {
  return typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function"
    && pickMime(t => MediaRecorder.isTypeSupported(t)) !== null;
}

export class LessonRecorder {
  readonly mime: RecordingMime;
  private readonly type: string;
  private readonly opts: Required<Omit<RecorderOptions, "ownMic" | "onEnd">> & Pick<RecorderOptions, "ownMic" | "onEnd">;
  private canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private audio: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private sources = new Map<string, MediaStreamAudioSourceNode>();
  private mic: MediaStream | null = null;
  private micAsked = false;
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private timers: number[] = [];
  private partStart = 0;
  private part = 0;
  private stopping = false;
  private started = 0;

  constructor(opts: RecorderOptions) {
    const picked = pickMime(t => MediaRecorder.isTypeSupported(t));
    if (!picked) throw new Error("recording_unsupported");
    this.type = picked.type;
    this.mime = picked.mime;
    this.opts = { findBoard: defaultBoard, findMedia: defaultMedia, partSeconds: PART_SECONDS, ...opts };
    this.canvas.width = REC_W;
    this.canvas.height = REC_H;
    this.ctx = this.canvas.getContext("2d")!;
  }

  /** Seconds since start(). */
  get elapsed() { return this.started ? (performance.now() - this.started) / 1000 : 0; }

  async start() {
    this.drawFrame();
    const video = this.canvas.captureStream(FRAME_RATE).getVideoTracks();
    const tracks: MediaStreamTrack[] = [...video];
    try {
      this.audio = new AudioContext();
      this.dest = this.audio.createMediaStreamDestination();
      // A silent constant keeps the audio track alive while nobody talks.
      const silence = this.audio.createConstantSource();
      silence.offset.value = 0;
      silence.connect(this.dest);
      silence.start();
      await this.syncAudio();
      tracks.push(...this.dest.stream.getAudioTracks());
    } catch (e) {
      console.warn("[recording] audio", e);
    }
    this.stream = new MediaStream(tracks);
    this.started = performance.now();
    this.timers.push(window.setInterval(() => this.drawFrame(), 1000 / FRAME_RATE));
    this.timers.push(window.setInterval(() => { void this.syncAudio(); }, 2000));
    this.startPart();
  }

  /** Ends the recording; the last part arrives through onPart. */
  stop() {
    if (this.stopping) return;
    this.stopping = true;
    for (const id of this.timers) clearInterval(id);
    this.timers = [];
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    else this.cleanup();
  }

  private startPart() {
    if (!this.stream) return;
    const rec = new MediaRecorder(this.stream, { mimeType: this.type, videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS });
    const chunks: Blob[] = [];
    const n = ++this.part;
    this.partStart = performance.now();
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      const seconds = (performance.now() - this.partStart) / 1000;
      if (chunks.length) this.opts.onPart({ n, blob: new Blob(chunks, { type: this.mime }), seconds });
      if (this.stopping) this.cleanup();
      else this.startPart();
    };
    rec.start(5000);
    this.recorder = rec;
    const cut = window.setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, this.opts.partSeconds * 1000);
    this.timers.push(cut);
  }

  private drawFrame() {
    const c = this.ctx;
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, REC_W, REC_H);
    const board = this.opts.findBoard();
    if (!board || !board.width || !board.height) return;
    const k = Math.min(REC_W / board.width, REC_H / board.height);
    const w = board.width * k, h = board.height * k;
    try {
      c.drawImage(board, (REC_W - w) / 2, (REC_H - h) / 2, w, h);
    } catch { /* a canvas that cannot be read: keep the white frame */ }
  }

  /** Connects the sound of the call's tiles (and drops the ones that left). */
  private async syncAudio() {
    if (!this.audio || !this.dest) return;
    if (this.audio.state === "suspended") void this.audio.resume().catch(() => {});
    const live = new Map<string, MediaStreamTrack>();
    for (const el of this.opts.findMedia()) {
      const s = el.srcObject;
      if (s instanceof MediaStream) for (const tr of s.getAudioTracks()) if (tr.readyState === "live") live.set(tr.id, tr);
    }
    // Without the call, the teacher's own microphone (asked once).
    if (live.size === 0 && !this.mic && this.opts.ownMic && !this.micAsked) {
      this.micAsked = true;
      void this.opts.ownMic().catch(() => null).then(m => {
        if (!m) return;
        if (this.stopping || !this.audio) { for (const tr of m.getTracks()) tr.stop(); return; }
        this.mic = m;
        void this.syncAudio();
      });
    }
    if (live.size > 0 && this.mic) {
      for (const tr of this.mic.getTracks()) tr.stop();
      this.mic = null;
      this.micAsked = false;
    }
    if (this.mic) for (const tr of this.mic.getAudioTracks()) live.set(tr.id, tr);

    for (const [id, node] of this.sources) {
      if (!live.has(id)) { node.disconnect(); this.sources.delete(id); }
    }
    for (const [id, tr] of live) {
      if (this.sources.has(id)) continue;
      try {
        const node = this.audio.createMediaStreamSource(new MediaStream([tr]));
        node.connect(this.dest);
        this.sources.set(id, node);
      } catch (e) {
        console.warn("[recording] track", e);
      }
    }
  }

  private cleanup() {
    for (const node of this.sources.values()) node.disconnect();
    this.sources.clear();
    if (this.mic) for (const tr of this.mic.getTracks()) tr.stop();
    this.mic = null;
    this.stream?.getVideoTracks().forEach(tr => tr.stop());
    void this.audio?.close().catch(() => {});
    this.audio = null;
    this.recorder = null;
    this.opts.onEnd?.();
  }
}
