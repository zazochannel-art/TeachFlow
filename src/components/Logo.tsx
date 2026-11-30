import Image from "next/image";
import fullLight from "@/assets/brand/logo-light.png";
import fullDark from "@/assets/brand/logo-dark.png";
import wordLight from "@/assets/brand/wordmark-light.png";
import wordDark from "@/assets/brand/wordmark-dark.png";
import cap from "@/assets/brand/cap.png";

type Variant = "full" | "wordmark" | "cap";

/**
 * TeachFlow logo. "Teach" is dark in light mode and white in dark mode, so the light/dark
 * files are swapped with the .dark class. `tone` pins one version for a fixed background
 * ("onLight" inside a white chip, "onDark" on a dark surface).
 */
export function Logo({ variant = "wordmark", height, tone = "auto", className = "", priority = false }: {
  variant?: Variant; height: number; tone?: "auto" | "onLight" | "onDark"; className?: string; priority?: boolean;
}) {
  if (variant === "cap") {
    return <Image src={cap} alt="TeachFlow" height={height} style={{ width: "auto", height }} className={className} priority={priority} />;
  }
  const [light, dark] = variant === "full" ? [fullLight, fullDark] : [wordLight, wordDark];
  const img = (src: typeof light, extra: string) => (
    <Image src={src} alt="TeachFlow" height={height} style={{ width: "auto", height }} className={`${extra} ${className}`} priority={priority} />
  );
  if (tone === "onDark") return img(dark, "");
  if (tone === "onLight") return img(light, "");
  return <>{img(light, "dark:hidden")}{img(dark, "hidden dark:block")}</>;
}
