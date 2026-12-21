import Image from "next/image";

type ArtProps = { image?: string | null; color: string; ink: string; sizes: string; priority?: boolean; shade?: "bottom" | "none" };

/** Title artwork: the title's photo when it has one, otherwise generated colour art. Fills its parent (which must be relative). */
export function Art({ image, color, ink, sizes, priority, shade = "bottom" }: ArtProps) {
  if (image)
    return (
      <>
        <Image src={image} alt="" fill sizes={sizes} priority={priority} className="object-cover" />
        {shade === "bottom" && <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />}
      </>
    );
  return (
    <svg aria-hidden="true" viewBox="0 0 100 60" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" style={{ background: color }}>
      <circle cx="78" cy="18" r="14" fill={ink} opacity="0.25" />
      <path d="M0 46 Q30 30 55 42 T100 38 V60 H0z" fill={ink} opacity="0.25" />
    </svg>
  );
}

/** Text colour that reads on top of the artwork. */
export const artInk = (t: { image?: string | null; ink: string }) => (t.image ? "#f4efe9" : t.ink);
