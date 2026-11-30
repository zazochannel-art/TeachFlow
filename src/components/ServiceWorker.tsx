"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/pwa";

/** Starts the service worker on every page, so installing, push and the offline page work from anywhere. */
export function ServiceWorker() {
  useEffect(() => {
    const go = () => { void registerServiceWorker(); };
    if (document.readyState === "complete") go();
    else { window.addEventListener("load", go, { once: true }); return () => window.removeEventListener("load", go); }
  }, []);
  return null;
}
