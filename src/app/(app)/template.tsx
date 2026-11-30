import { ViewTransition } from "react";

/**
 * Re-mounts on every navigation. Where the browser supports view transitions, the old page fades
 * out and the new one slides in (.tf-vt-* in globals.css); elsewhere .tf-page fades it in.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="tf-vt-in" exit="tf-vt-out" default="none">
      <div className="tf-page flex min-w-0 flex-1 flex-col">{children}</div>
    </ViewTransition>
  );
}
