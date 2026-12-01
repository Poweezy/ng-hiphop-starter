"use client";

import Image from 'next/image';
import { motion } from 'framer-motion';
import { MusicNoteIcon, TrophyIcon } from './icons';

interface HeroProps {
  slogan: string;
}
export default function Hero({ slogan }: HeroProps) {  return (
    <section id="hero" className="hero-section">
      {/* Full-bleed hero art background */}
      <div className="hero-bg" aria-hidden="true">        <Image
          src="/images/hero-art.webp"
          alt=""
          fill
          priority
          fetchPriority="high"
          sizes="100vw"
          quality={85}
          className="hero-bg-img"
          style={{ objectFit: 'cover', objectPosition: 'center top' }}
        />
        <div className="hero-bg-overlay" />
      </div>

      {/* Content */}
      <div className="hero-content">        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="hero-brand"
        >          NERD GAUGE
        </motion.div>

        <motion.h1
          className="hero-slogan"
          aria-label={slogan}
          initial="hidden"
          animate="visible"
          variants={{
            hidden: { opacity: 0 },
            visible: {
              opacity: 1,
              transition: { staggerChildren: 0.08, delayChildren: 0.2 },
            },
          }}
        >            {slogan.split(' ').map((word, index) => (
            <motion.span
              key={index}
              variants={{
                hidden: { opacity: 0, y: 50 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.9, ease: [0.16, 1, 0.3, 1] } },
              }}
              style={{ display: 'inline-block', marginRight: '0.18em' }}
            >
              {word}
            </motion.span>
          ))}        </motion.h1>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: '80px' }}
          transition={{ duration: 0.8, delay: 0.5 }}
          className="accent-line"
          aria-hidden="true"
        />
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.6 }}
          className="cta-container"
        >          <a href="#latest-release" className="hero-btn-primary">
            <MusicNoteIcon size={18} aria-hidden="true" /> Listen Now
          </a>
          <a href="/game/best-lyrics" className="hero-btn-ghost">
            <TrophyIcon size={18} aria-hidden="true" /> Test Your Ear
          </a>
        </motion.div>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.8 }}
          className="hero-value-prop"
        >          Fresh hiphop, killer bars can you keep up?
        </motion.p>
      </div>

      {/* Scroll indicator */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.6 }}
        transition={{ delay: 1.5, duration: 1 }}
        className="scroll-indicator"
        aria-hidden="true"
      >
        <span className="scroll-text">Scroll</span>
        <div className="scroll-line" />
      </motion.div>

      {/* Street Press ticker strip */}
      <div className="hero-ticker" aria-hidden="true">
        <div className="hero-ticker-track">
          {Array.from({ length: 2 }).map((_, half) => (
            <span key={half} className="hero-ticker-group">
              {['New Drop', 'Listen Now', 'Best Lyrics', 'Nerd Gauge', 'Real Bars', 'Eswatini'].map((word) => (
                <span key={word} className="hero-ticker-item">
                  {word}
                  <span className="hero-ticker-dot">●</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>
      <style jsx>{`
        .hero-section {
          min-height: 100vh;
          min-height: 100dvh;
          display: flex;
          align-items: flex-end;
          justify-content: center;
          position: relative;
          overflow: hidden;
          text-align: center;
          /* Bottom-anchored: the graffiti wordmark owns the top of the art,
             so text lives in the darkened lower band and never collides. */
          padding: 120px clamp(16px, 4vw, 48px) 176px;
          border-bottom: 2px solid var(--color-volt-dark);
        }

        /* ── Background ── */
        .hero-bg {
          position: absolute;
          inset: 0;
          z-index: 0;
          pointer-events: none;
        }


        .hero-bg-overlay {
          position: absolute;
          inset: 0;
          background:
            radial-gradient(ellipse 80% 60% at 50% 40%, rgba(10,10,11,0.25) 0%, transparent 70%),
            linear-gradient(180deg,
              rgba(10,10,11,0.3) 0%,
              rgba(10,10,11,0.12) 40%,
              rgba(10,10,11,0.35) 75%,
              rgba(10,10,11,0.82) 100%
            );
        }

        /* ── Content ── */
        .hero-content {
          position: relative;
          z-index: 10;
          max-width: 1000px;
          margin-bottom: 4vh;
        }

        /* Street Press kicker: volt bars flanking the brand line */
        .hero-brand::before,
        .hero-brand::after {
          content: '—';
          color: var(--color-volt-deep);
          margin: 0 12px;
        }

        /* Legibility scrim so text stays readable over the art texture */
        .hero-content::before {
          content: '';
          position: absolute;
          inset: -48px -24px -32px;
          background: radial-gradient(ellipse 90% 80% at 50% 60%, rgba(10,10,11,0.55) 0%, transparent 75%);
          z-index: -1;
          pointer-events: none;
        }

        .hero-brand {
          font-family: var(--font-condensed);
          font-size: clamp(0.9rem, 2vw, 1.2rem);
          font-weight: 900;
          letter-spacing: 0.4em;
          text-transform: uppercase;
          color: var(--color-volt);
          margin-bottom: 20px;
        }

        .hero-slogan {
          font-family: var(--font-display);
          font-size: clamp(3.2rem, 9vw, 7rem);
          font-weight: 900;
          letter-spacing: -0.01em;
          text-transform: uppercase;
          line-height: 1.0;
          margin-bottom: 28px;
          color: var(--color-white);
          text-wrap: balance;
          /* Poster print: ink text with volt offset layer */
          text-shadow: 4px 4px 0 rgba(201, 247, 58, 0.9);
        }

        .accent-line {
          height: 5px;
          background: var(--color-volt);
          margin: 0 auto 36px;
          border-radius: 0;
          transform: skewX(-20deg);
        }

        .cta-container {
          display: flex;
          gap: 16px;
          justify-content: center;
          flex-wrap: wrap;
          align-items: center;
        }

        /* CTA buttons use the global volt poster styles (globals.css) */

        .hero-value-prop {
          margin-top: 28px;
          font-size: clamp(0.9rem, 2vw, 1.05rem);
          color: rgba(242, 239, 231, 0.6);
          max-width: 520px;
          margin-left: auto;
          margin-right: auto;
          line-height: 1.65;
        }

        .hero-btn-primary:focus-visible,
        .hero-btn-ghost:focus-visible {
          outline: 2px solid var(--color-volt);
          outline-offset: 3px;
        }

        /* ── Scroll indicator ── */
        .scroll-indicator {
          position: absolute;
          bottom: 76px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          z-index: 10;
        }

        .scroll-text {
          font-family: var(--font-condensed);
          font-size: 0.7rem;
          letter-spacing: 0.35em;
          text-transform: uppercase;
          color: rgba(242,239,231,0.5);
        }

        .scroll-line {
          width: 2px;
          height: 44px;
          background: var(--color-volt);
          animation: dvrScroll 2s ease-in-out infinite;
        }

        @keyframes dvrScroll {
          0%   { transform: scaleY(0); transform-origin: top; }
          50%  { transform: scaleY(1); transform-origin: top; }
          51%  { transform: scaleY(1); transform-origin: bottom; }
          100% { transform: scaleY(0); transform-origin: bottom; }
        }

        @media (max-width: 640px) {
          .hero-section { padding-bottom: 120px; }
          .hero-content { margin-bottom: 0; }
          .hero-slogan { font-size: clamp(2.8rem, 12vw, 4rem); text-shadow: 3px 3px 0 rgba(201, 247, 58, 0.9); }
          .cta-container { flex-direction: column; align-items: stretch; }
          .hero-btn-primary, .hero-btn-ghost { justify-content: center; }
        }

        /* ── Street Press ticker strip (bottom edge of the hero) ── */
        .hero-ticker {
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          z-index: 20;
          overflow: hidden;
          background: var(--color-volt);
          color: #0A0A0B;
          border-top: 2px solid #0A0A0B;
          transform: rotate(0deg);
        }

        .hero-ticker-track {
          display: inline-flex;
          white-space: nowrap;
          animation: heroTicker 26s linear infinite;
        }

        .hero-ticker-group {
          display: inline-flex;
        }

        .hero-ticker-item {
          font-family: var(--font-condensed);
          font-weight: 700;
          font-size: 0.85rem;
          letter-spacing: 0.22em;
          text-transform: uppercase;
          padding: 9px 0 9px 24px;
          display: inline-flex;
          align-items: center;
        }

        .hero-ticker-dot {
          font-size: 0.45em;
          margin-left: 24px;
          vertical-align: 2px;
        }

        @keyframes heroTicker {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }

        @media (prefers-reduced-motion: reduce) {
          .hero-ticker-track { animation: none; }
        }
      `}</style>
    </section>
  );
}