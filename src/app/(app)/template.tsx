/** Re-mounts on every navigation, so each page fades in softly (see .tf-page in globals.css). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="tf-page flex min-w-0 flex-1 flex-col">{children}</div>;
}
