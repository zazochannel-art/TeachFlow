"use client";

import { useEffect, useMemo, useRef } from "react";
import { CallView } from "@/components/call/CallView";
import { useMeshCall } from "@/components/call/useMeshCall";
import { useLiveKitCall } from "@/components/call/useLiveKitCall";
import { useCallAttendance } from "@/components/call/useCallAttendance";
import { useScreenAccess } from "@/components/call/useScreenAccess";
import { useKeepAwake } from "@/components/call/useKeepAwake";
import { useCallRoom } from "@/components/lesson/LessonLive";
import type { CallEngine, CallProps, CallTransport } from "@/components/call/types";
import { userOfKey } from "@/lib/board/rtc";

/**
 * TeachFlow's own lesson video call. The media path is chosen on the server per lesson:
 * - "p2p": WebRTC peer-to-peer (1:1 lessons; STUN, TURN only when a direct path fails);
 * - "sfu": LiveKit SFU (group lessons, when LIVEKIT_* is configured).
 * Both feed the same UI (CallView) and the same attendance log.
 *
 * Breakout groups (lesson tools): each group is its own call. Moving to another room remounts
 * the call, which leaves the old room and joins the new one by itself.
 */
export function VideoCall(props: CallProps & { transport?: CallTransport }) {
  const { room, inRoom, version } = useCallRoom();
  const p = { ...props, room, inRoom, roomVersion: version };
  const key = `room-${room ?? "main"}`;
  return props.transport === "sfu" ? <SfuCall key={key} {...p} /> : <MeshCall key={key} {...p} />;
}

function MeshCall(props: CallProps) {
  return <Call engine={useMeshCall(props)} {...props} />;
}

function SfuCall(props: CallProps) {
  return <Call engine={useLiveKitCall(props)} {...props} />;
}

/** A call that was left only to change rooms is joined again in the new room (within a few seconds). */
const rejoin = new Map<string, { mode: "av" | "audio"; at: number }>();

function useRejoin(lessonId: string, engine: CallEngine) {
  const joinedRef = useRef(false);
  const modeRef = useRef<"av" | "audio">("av");
  const joinRef = useRef(engine.join);
  useEffect(() => {
    joinRef.current = engine.join;
    joinedRef.current = engine.joined;
    if (engine.joined) modeRef.current = engine.local?.getVideoTracks().length ? "av" : "audio";
  });
  useEffect(() => {
    const pending = rejoin.get(lessonId);
    rejoin.delete(lessonId);
    if (pending && Date.now() - pending.at < 5000) void joinRef.current(pending.mode);
    return () => { if (joinedRef.current) rejoin.set(lessonId, { mode: modeRef.current, at: Date.now() }); };
  }, [lessonId]);
}

function Call({ engine, ...props }: CallProps & { engine: CallEngine }) {
  useCallAttendance({ lessonId: props.lessonId, live: props.live, joined: engine.joined, transport: engine.transport });
  useRejoin(props.lessonId, engine);
  const screen = useScreenAccess(props, engine);
  // Phones: the screen stays on during the call (otherwise it goes dark and the camera stops).
  useKeepAwake(engine.joined);
  // A student who shares without the teacher's permission (a modified browser) does not take over
  // the stage: their video stays a normal tile. Keys start with the (verified) user id.
  const { mayShare } = screen;
  const peers = useMemo(
    () => engine.peers.map(p => (p.screen && p.role !== "teacher" && !mayShare(userOfKey(p.key)) ? { ...p, screen: false } : p)),
    [engine.peers, mayShare]
  );
  const shown = useMemo(() => ({ ...engine, peers }), [engine, peers]);
  return <CallView engine={shown} me={props.me} live={props.live} lessonTitle={props.lessonTitle} screen={screen} />;
}
