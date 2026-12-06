"use client";

import { useEffect } from "react";

/**
 * Keeps the page at the phone's screen width: no pinch zoom, no double-tap zoom.
 * The viewport meta (maximum-scale=1, user-scalable=no) and `touch-action: pan-x pan-y` on <html>
 * cover Android and most of iOS; iPhone Safari ignores user-scalable since iOS 10, so its own
 * gesture events and two-finger moves are cancelled here too. Desktop zoom (Ctrl +/-) is untouched.
 */
export function NoZoom() {
  useEffect(() => {
    const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
    const twoFingers = (e: TouchEvent) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); };
    const opts: AddEventListenerOptions = { passive: false };
    document.addEventListener("gesturestart", stop, opts);
    document.addEventListener("gesturechange", stop, opts);
    document.addEventListener("gestureend", stop, opts);
    document.addEventListener("touchmove", twoFingers, opts);
    return () => {
      document.removeEventListener("gesturestart", stop);
      document.removeEventListener("gesturechange", stop);
      document.removeEventListener("gestureend", stop);
      document.removeEventListener("touchmove", twoFingers);
    };
  }, []);
  return null;
}
