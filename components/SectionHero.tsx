import Image from "next/image";
import type { ReactNode } from "react";

export interface SectionHeroProps {
  /** Decorative background image path under /public. */
  image: string;
  /** Decorative images are aria-hidden; only set if the image conveys real meaning. */
  imageAlt?: string;
  /** Small section label, e.g. "Nerd Gauge Library". */
  eyebrow: string;
  /** Oversized condensed headline, e.g. "The Vault". */
  title: string;
  /** Short supporting line. */
  subtitle: string;
  /** CTA / decorative content rendered inside the hero content column. */
  children?: ReactNode;
  /** Accent color used for the eyebrow text and edge marker (CSS color value). */
  accent?: string;
  /** object-position for responsive image crops. */
  imagePosition?: string;
  /** Priority-load the image (only for the first hero visible on a page). */
  priority?: boolean;
  /** Rendered as <h1> when true (page-level heroes), otherwise <h2>. */
  asPageHeading?: boolean;
}

/**
 * Art-directed section hero: cinematic background, dark scrim, oversized
 * condensed headline, eyebrow label and CTA slot. Purely presentational —
 * no client JS; the subtle image drift is CSS-only and disabled under
 * `prefers-reduced-motion` (see globals.css `.section-hero` rules).
 */
export default function SectionHero({
  image,
  imageAlt = "",
  eyebrow,
  title,
  subtitle,
  children,
  accent = "var(--color-volt)",
  imagePosition = "center",
  priority = false,
  asPageHeading = false,
}: SectionHeroProps) {
  const Heading = asPageHeading ? "h1" : "h2";

  return (
    <section
      className={`section-hero${asPageHeading ? " section-hero--page" : ""}`}
    >
      <div className="section-hero-bg" aria-hidden={imageAlt === ""}>
        <Image
          src={image}
          alt={imageAlt}
          fill
          priority={priority}
          sizes="100vw"
          quality={80}
          className="section-hero-img"
          style={{ objectFit: "cover", objectPosition: imagePosition }}
        />
        <div className="section-hero-scrim" />
      </div>

      <div className="section-hero-content">
        <p className="section-hero-eyebrow" style={{ color: accent }}>
          <span
            className="section-hero-eyebrow-mark"
            aria-hidden="true"
            style={{ background: accent }}
          />
          {eyebrow}
        </p>
        <Heading className="section-hero-title">{title}</Heading>
        <p className="section-hero-subtitle">{subtitle}</p>
        {children && <div className="section-hero-actions">{children}</div>}
      </div>
    </section>
  );
}
