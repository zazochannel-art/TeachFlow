/** Installable web app helpers (client only): the service worker and which browser we are in. */

/** Registers /sw.js (push, offline page) once per page load; the same promise for every caller. */
let registering: Promise<ServiceWorkerRegistration | null> | null = null;
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  registering ??= navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => { registering = null; return null; });
  return registering;
}

/** True when TeachFlow runs from the home screen / desktop (installed), not in a browser tab. */
export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export type InstallPlatform = "ios" | "mac-safari" | "firefox" | "other";

/** Where the person is, for the "add to screen" instructions. iPads report themselves as a Mac. */
export function installPlatform(ua: string, maxTouchPoints = 0): InstallPlatform {
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && maxTouchPoints > 1)) return "ios";
  if (/firefox|fxios/i.test(ua)) return "firefox";
  if (/macintosh/i.test(ua) && /safari/i.test(ua) && !/chrome|chromium|edg\//i.test(ua)) return "mac-safari";
  return "other";
}
