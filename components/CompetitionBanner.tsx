'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { CrownIcon, MicIcon } from './icons';

interface Competition {
  id: string;
  title: string;
  type: string;
  endDate: string;
  is_active: boolean;
}

interface Winner {
  lyric_text: string;
  correct_artist: string;
}

interface Props {
  competition: Competition | null;
  winner: Winner | null;
}

export default function CompetitionBanner({ competition, winner }: Props) {
  const [email, setEmail] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  if (!competition) return null;

  const isEnded = new Date(competition.endDate) < new Date();
  const daysLeft = Math.max(0, Math.ceil((new Date(competition.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)));

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !competition || !consentGiven) return;

    setStatus('loading');
    try {
      const res = await fetch('/api/competitions/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitionId: competition.id, email: email.trim(), consentGiven: true }),
      });

      const data = await res.json();
      if (res.ok) {
        setStatus('success');
        setMessage(data.data?.message || 'Check your inbox to confirm your subscription.');
        setEmail('');
        setConsentGiven(false);
      } else {
        setStatus('error');
        setMessage(data.error?.message || data.data?.message || 'Subscription failed');
      }
    } catch {
      setStatus('error');
      setMessage('Network error. Please try again.');
    }
    setTimeout(() => setStatus('idle'), 4000);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="section competition-section"
    >
      <div className="competition-bg-blur" aria-hidden="true" />
      <div className="competition-bg-mark" aria-hidden="true">★</div>
      <div className="competition-bg-stripes" aria-hidden="true" />
      <div className="competition-bg-overlay" aria-hidden="true" />
      <div className="container">
        <div className="competition-banner">
          <div className="competition-badge"><MicIcon size={14} /> Lyric Competition</div>

          {winner ? (
            <div className="winner-announcement">
              <div className="winner-crown"><CrownIcon size={40} /></div>
              <h2 className="competition-title">Winner: {competition.title}</h2>
              <div className="winner-lyric">
                <p className="winner-text">"{winner.lyric_text}"</p>
                <p className="winner-artist">— {winner.correct_artist}</p>
              </div>
            </div>
          ) : (
            <>
              <h2 className="competition-title">{competition.title}</h2>
              <div className="competition-meta">
                 <span className="competition-period">{competition.type.toUpperCase()}</span>
                {isEnded ? (
                  <span className="competition-ended">Ended</span>
                ) : (
                  <span className="competition-timer">{daysLeft} days left</span>
                )}
              </div>
              <p className="competition-desc">
                Guess the artists and compete with the community. The winner will be announced when the competition ends.
              </p>
            </>
          )}

          {!winner && !isEnded && (
            <>
              <form onSubmit={handleSubscribe} className="subscribe-form">
                <label htmlFor="subscribe-email" className="subscribe-label">
                  Get notified when the winner is announced
                </label>
                <div className="subscribe-input-group">
                  <input
                    id="subscribe-email"
                    type="email"
                    className="subscribe-input"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="your@email.com"
                    required
                    disabled={status === 'loading'}
                  />
                  <button type="submit" className="btn-subscribe" disabled={status === 'loading' || !email.trim() || !consentGiven}>
                    {status === 'loading' ? 'Subscribing…' : 'Subscribe'}
                  </button>
                </div>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={consentGiven}
                    onChange={(e) => setConsentGiven(e.target.checked)}
                    required
                    disabled={status === 'loading'}
                  />
                  <span>Send me updates about Nerd Gauge competitions, music drops and community events.</span>
                </label>
                {status !== 'idle' && (
                  <div className={`subscribe-message subscribe-message--${status}`}>{message}</div>
                )}
              </form>
              <div style={{ marginTop: 16 }}>
                <Link href="/game/best-lyrics" className="hero-btn-ghost" style={{ display: 'inline-flex', textDecoration: 'none' }}>
                  Enter Competition →
                </Link>
              </div>
            </>
          )}

          {isEnded && !winner && (
            <p className="competition-ended-text">Results will be posted here shortly.</p>
          )}
        </div>
      </div>

      <style jsx>{`
        .competition-section {
          position: relative;
          padding: 80px 0;
          overflow: hidden;
        }

        .competition-bg-blur {
          position: absolute;
          inset: -60px;
          background-image: url('/images/competition-bg.jpg');
          background-size: cover;
          background-position: center;
          filter: blur(4px) saturate(1.05) brightness(0.55);
          opacity: 1;
          pointer-events: none;
          z-index: 0;
        }

        /* Scoreboard: outlined star watermark */
        .competition-bg-mark {
          position: absolute;
          top: 50%;
          right: -4vw;
          transform: translateY(-50%) rotate(12deg);
          font-size: clamp(18rem, 40vw, 34rem);
          line-height: 1;
          color: transparent;
          -webkit-text-stroke: 2px rgba(201, 247, 58, 0.13);
          pointer-events: none;
          z-index: 0;
          user-select: none;
        }

        /* Volt hazard stripes — top and bottom edges */
        .competition-bg-stripes {
          position: absolute;
          inset: 0;
          pointer-events: none;
          z-index: 2;
        }

        .competition-bg-stripes::before,
        .competition-bg-stripes::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          height: 8px;
          background: repeating-linear-gradient(
            45deg,
            var(--color-volt) 0px,
            var(--color-volt) 14px,
            #0A0A0B 14px,
            #0A0A0B 28px
          );
        }

        .competition-bg-stripes::before { top: 0; }
        .competition-bg-stripes::after { bottom: 0; }

        .competition-bg-overlay {
          position: absolute;
          inset: 0;
          background: linear-gradient(180deg, rgba(10,10,11,0.78) 0%, rgba(10,10,11,0.35) 50%, rgba(10,10,11,0.78) 100%);
          z-index: 1;
          pointer-events: none;
        }

        .container {
          position: relative;
          z-index: 2;
        }

        .competition-banner {
          background: var(--surface-card);
          border: 1px solid var(--color-border);
          border-top: 2px solid var(--color-volt);
          border-radius: var(--radius-lg);
          padding: 48px;
          max-width: 800px;
          margin: 0 auto;
          text-align: center;
          box-shadow: var(--shadow-deep);
          transition: transform var(--transition-med), box-shadow var(--transition-med);
        }

        .competition-banner:hover {
          transform: translateY(-4px);
          box-shadow: var(--shadow-deep), 6px 6px 0 rgba(201, 247, 58, 0.35);
        }

        .competition-badge {
          display: inline-block;
          font-family: var(--font-condensed);
          font-weight: 700;
          font-size: 0.78rem;
          letter-spacing: 0.22em;
          text-transform: uppercase;
          color: #0A0A0B;
          background: var(--color-volt);
          padding: 5px 14px;
          border-radius: var(--radius-xs);
          margin-bottom: 16px;
          box-shadow: var(--shadow-hard-sm);
          transform: rotate(-1deg);
        }

        .competition-title {
          font-family: var(--font-display);
          font-size: clamp(2rem, 5vw, 3.5rem);
          font-weight: 900;
          text-transform: uppercase;
          letter-spacing: -0.01em;
          color: var(--color-white);
          margin-bottom: 12px;
          line-height: 1.1;
        }

        .competition-meta {
          display: flex;
          justify-content: center;
          gap: 16px;
          align-items: center;
          margin-bottom: 24px;
        }

        .competition-period {
          font-family: var(--font-condensed);
          font-size: 0.85rem;
          font-weight: 700;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          color: var(--color-purple-light);
          background: rgba(139, 92, 246, 0.1);
          border: 1px solid rgba(139, 92, 246, 0.3);
          padding: 4px 12px;
          border-radius: 4px;
        }

        .competition-timer {
          font-family: var(--font-condensed);
          font-size: 0.85rem;
          font-weight: 700;
          letter-spacing: 0.1em;
          color: var(--color-yellow);
          background: rgba(251, 191, 36, 0.1);
          border: 1px solid rgba(251, 191, 36, 0.3);
          padding: 4px 12px;
          border-radius: 4px;
        }

        .competition-ended {
          font-family: var(--font-condensed);
          font-size: 0.85rem;
          font-weight: 700;
          letter-spacing: 0.1em;
          color: var(--color-grey-blue);
          background: rgba(148, 163, 184, 0.1);
          border: 1px solid rgba(148, 163, 184, 0.3);
          padding: 4px 12px;
          border-radius: 4px;
        }

        .competition-desc {
          color: var(--color-grey-blue);
          font-size: 1.05rem;
          line-height: 1.6;
          max-width: 600px;
          margin: 0 auto 32px;
        }

        .subscribe-form {
          max-width: 480px;
          margin: 0 auto;
        }

        .subscribe-label {
          display: block;
          font-family: var(--font-condensed);
          font-size: 0.8rem;
          font-weight: 700;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: rgba(255, 255, 255, 0.6);
          margin-bottom: 12px;
        }

        .subscribe-input-group {
          display: flex;
          gap: 8px;
        }

        .subscribe-input {
          flex: 1;
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 12px;
          padding: 14px 18px;
          color: white;
          font-size: 1rem;
          outline: none;
          transition: all 0.2s ease;
        }

        .subscribe-input:focus {
          border-color: var(--color-purple);
          box-shadow: 0 0 0 4px rgba(139, 92, 246, 0.15);
        }

        .subscribe-input:focus-visible {
          outline: 2px solid var(--color-purple);
          outline-offset: 2px;
        }

        .btn-subscribe {
          background: var(--gradient-green);
          color: white;
          border: none;
          border-radius: 12px;
          padding: 14px 24px;
          font-family: var(--font-condensed);
          font-weight: 700;
          font-size: 0.9rem;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          cursor: pointer;
          transition: all 0.2s ease;
          white-space: nowrap;
        }

        .btn-subscribe:hover:not(:disabled) {
          box-shadow: var(--shadow-glow-green);
          transform: translateY(-2px);
        }

        .btn-subscribe:focus-visible {
          outline: 2px solid var(--color-purple);
          outline-offset: 2px;
          box-shadow: 0 0 0 4px rgba(139, 92, 246, 0.2);
        }

        .btn-subscribe:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .subscribe-message {
          margin-top: 12px;
          font-size: 0.85rem;
          padding: 10px 14px;
          border-radius: 8px;
        }

        .subscribe-message--success {
          color: #10b981;
          background: rgba(16, 185, 129, 0.1);
          border: 1px solid rgba(16, 185, 129, 0.3);
        }

        .subscribe-message--error {
          color: #ef4444;
          background: rgba(239, 68, 68, 0.1);
          border: 1px solid rgba(239, 68, 68, 0.3);
        }

        .winner-announcement {
          padding: 24px 0;
        }

        .winner-crown {
          font-size: 3rem;
          margin-bottom: 16px;
          animation: float 3s ease-in-out infinite;
        }

        .winner-lyric {
          background: rgba(139, 92, 246, 0.05);
          border-left: 4px solid var(--color-purple);
          padding: 24px 32px;
          border-radius: 0 16px 16px 0;
          margin-top: 24px;
          text-align: left;
        }

        .winner-text {
          font-size: 1.5rem;
          font-weight: 500;
          color: white;
          font-style: italic;
          line-height: 1.4;
          margin-bottom: 8px;
        }

        .winner-artist {
          font-family: var(--font-condensed);
          font-size: 0.9rem;
          font-weight: 700;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--color-purple-light);
        }

        .competition-ended-text {
          color: var(--color-grey-blue);
          font-size: 1rem;
          margin-top: 16px;
        }

        @keyframes float {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-10px); }
        }

        @media (max-width: 640px) {
          .competition-banner {
            padding: 32px 20px;
          }
          .subscribe-input-group {
            flex-direction: column;
          }
          .winner-lyric {
            padding: 16px 20px;
          }
          .winner-text {
            font-size: 1.2rem;
          }
        }
      `}</style>
    </motion.section>
  );
}
