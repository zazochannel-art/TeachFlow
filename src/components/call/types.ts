import type { Quality } from "@/lib/call/quality";

export type PeerStatus = "connecting" | "connected" | "reconnecting" | "failed";
export type CallTransport = "p2p" | "sfu";

export interface CallParticipant {
  key: string;
  name: string;
  role: "teacher" | "student";
  mic: boolean;
  cam: boolean;
  /** sending a screen instead of the camera */
  screen?: boolean;
  /** audio + the video shown in the tile (screen while sharing, else the camera) */
  stream: MediaStream | null;
  status: PeerStatus;
  quality: Quality;
  /** media goes through a TURN relay */
  relay?: boolean;
  speaking?: boolean;
}

export interface ChatLine { id: string; from: string; name: string; text: string; mine: boolean; at: number }

export interface CallProps {
  lessonId: string;
  /** false in demo mode / before migration 0006: only the local camera preview works. */
  live: boolean;
  me: { id: string; name: string; role: "teacher" | "student" };
  teacherId: string;
  lessonTitle?: string;
  /** SFU token endpoint (the automated test harness uses its own). */
  tokenUrl?: string;
  /** Who may share the screen (migration 0021). Without it everybody may, as before. */
  access?: { shareReady: boolean; sharers: string[]; students: { userId: string | null; name: string }[] };
  /** Breakout room (lesson tools, migration 0038): null = the main room. */
  room?: number | null;
  /** Whether a user is in the same room as us now (P2P: whom to connect to). */
  inRoom?: { readonly current: (userId: string) => boolean };
  /** Changes whenever the breakout rooms change. */
  roomVersion?: string;
}

/** Screen sharing rights in the call: the teacher always, a student only when the teacher allowed it. */
export interface ScreenAccess {
  canShare: boolean;
  /** Whether this user may share (the teacher always). A student without access who still sends a screen is shown like a camera. */
  mayShare: (userId: string) => boolean;
  /** Only for the teacher, when the rule is enforced: the lesson's students and their switches. */
  manage: null | {
    students: { userId: string | null; name: string }[];
    sharers: string[];
    busy: string;
    failed: boolean;
    toggle: (userId: string, allow: boolean) => void;
  };
}

/** Everything the call UI needs, whatever carries the media (P2P mesh or the LiveKit SFU). */
export interface CallEngine {
  transport: CallTransport;
  joined: boolean;
  joining: "av" | "audio" | null;
  joinedAt: number | null;
  error: string | null;
  notice: string | null;
  local: MediaStream | null;
  mic: boolean;
  cam: boolean;
  sharing: boolean;
  peers: CallParticipant[];
  /** people already in the call, known before joining */
  othersInCall: number;
  online: boolean;
  /** our own link (worst of our connections) */
  myQuality: Quality;
  relay: boolean;
  /** the SFU connection is being re-established */
  reconnecting: boolean;
  chat: ChatLine[];
  unread: number;
  join: (mode: "av" | "audio") => Promise<void>;
  leave: () => void;
  toggleMic: () => void;
  toggleCam: () => Promise<void>;
  toggleScreen: () => Promise<void>;
  sendChat: (text: string) => void;
  setChatOpen: (open: boolean) => void;
}
