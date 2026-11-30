/** Soft abstract gradient shapes behind a page (login, public page). Purely decorative. */
export function Backdrop({ tone = "page" }: { tone?: "page" | "onGrad" }) {
  const a = tone === "onGrad" ? "bg-white/15" : "bg-coral/25";
  const b = tone === "onGrad" ? "bg-white/10" : "bg-magenta/20";
  const c = tone === "onGrad" ? "bg-[#ffb547]/20" : "bg-[#5269e8]/12";
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className={`tf-blob absolute -left-24 -top-24 h-[380px] w-[380px] rounded-full blur-3xl ${a}`} />
      <span className={`tf-blob tf-blob-2 absolute -right-28 top-1/4 h-[420px] w-[420px] rounded-full blur-3xl ${b}`} />
      <span className={`tf-blob tf-blob-3 absolute -bottom-32 left-1/3 h-[340px] w-[340px] rounded-full blur-3xl ${c}`} />
      <svg className="absolute right-[8%] top-[12%] h-16 w-16 opacity-40 tf-float" viewBox="0 0 64 64" fill="none">
        <circle cx="32" cy="32" r="26" stroke="url(#tfbg)" strokeWidth="3" strokeDasharray="6 8" />
        <defs><linearGradient id="tfbg" x1="0" y1="0" x2="64" y2="64"><stop style={{ stopColor: "var(--color-coral)" }} /><stop offset="1" style={{ stopColor: "var(--color-magenta)" }} /></linearGradient></defs>
      </svg>
      <svg className="absolute bottom-[14%] left-[6%] h-10 w-10 opacity-40 tf-float" style={{ animationDelay: "-3s" }} viewBox="0 0 40 40"><path d="M20 2l4.5 13.5L38 20l-13.5 4.5L20 38l-4.5-13.5L2 20l13.5-4.5z" fill="var(--color-magenta)" opacity=".6" /></svg>
    </div>
  );
}
