"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import SectionHero from "./SectionHero";

interface CommunityQuoteProps {
  /** Kept for API compatibility with the homepage; the featured-quote
   *  display was removed in the unified layout redesign. */
  featuredQuote?: unknown;
}

export default function CommunityQuote(_props: CommunityQuoteProps) {
  const [name, setName] = useState("");
  const [quote, setQuote] = useState("");
  const [status, setStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [message, setMessage] = useState("");
  const [nameError, setNameError] = useState("");
  const [quoteError, setQuoteError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const nameTrimmed = name.trim();
    const quoteTrimmed = quote.trim();

    let hasError = false;
    if (!nameTrimmed) {
      setNameError("Please enter your alias.");
      hasError = true;
    } else if (nameTrimmed.length > 50) {
      setNameError("Alias must be 50 characters or fewer.");
      hasError = true;
    } else {
      setNameError("");
    }

    if (!quoteTrimmed) {
      setQuoteError("Please enter a quote.");
      hasError = true;
    } else if (quoteTrimmed.length > 280) {
      setQuoteError("Quote must be 280 characters or fewer.");
      hasError = true;
    } else {
      setQuoteError("");
    }

    if (hasError) return;

    setStatus("loading");
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nameTrimmed, quote: quoteTrimmed }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatus("success");
        setMessage("Sent. It'll go live once it clears review.");
        setName("");
        setQuote("");
        setNameError("");
        setQuoteError("");
      } else {
        setStatus("error");
        setMessage(data.error?.message || "Something went wrong. Try again.");
      }
    } catch {
      setStatus("error");
      setMessage("Network error. Please try again.");
    }
    setTimeout(() => {
      setStatus("idle");
      setMessage("");
    }, 5000);
  };

  return (
    <section id="community-quotes" className="section quotes-section">
      {/* Ambient backdrop kept minimal — the hero owns the imagery */}
      <div className="quotes-bg-halftone" aria-hidden="true" />
      <div className="quotes-bg-overlay" aria-hidden="true" />

      <div className="container quotes-container">
        <div className="quotes-layout">
          {/* Left: section hero */}
          <div className="quotes-hero-col">
            <SectionHero
              image="/images/section-heroes/voices.webp"
              eyebrow="Community"
              title="Voices From the Crowd"
              subtitle="Real fans. Real voices."
              imagePosition="68% center"
            >
              <a href="#community-quote-form" className="btn btn-primary">
                Share Your Voice
              </a>
            </SectionHero>
          </div>

          {/* Right: Drop Your Truth form card */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            className="quotes-form-col"
          >
            <div id="community-quote-form" className="glass-form-card">
              <div className="form-header">
                <h3 className="form-title">Drop Your Truth</h3>
                <p className="form-desc">
                  Submit your favorite lyrics or original thoughts.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="quote-submission-form">
                <div className="input-group">
                  <label htmlFor="quote-name">Your Alias</label>
                  <input
                    id="quote-name"
                    type="text"
                    placeholder="STREET_NAME"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (nameError) setNameError("");
                    }}
                    required
                    disabled={status === "loading"}
                    aria-invalid={!!nameError}
                    aria-describedby={
                      nameError ? "quote-name-error" : "quote-name-help"
                    }
                  />
                  {nameError && (
                    <p
                      id="quote-name-error"
                      className="input-error"
                      role="alert"
                    >
                      {nameError}
                    </p>
                  )}
                  <p id="quote-name-help" className="input-help">
                    Enter your alias or stage name.
                  </p>
                </div>

                <div className="input-group">
                  <div className="label-row">
                    <label htmlFor="quote-text">The Quote</label>
                    <span
                      id="quote-char-count"
                      className={`char-count ${quote.length > 250 ? "char-count--warn" : ""}`}
                    >
                      {quote.length}/280
                    </span>
                  </div>
                  <textarea
                    id="quote-text"
                    placeholder="What's the word on the street?"
                    value={quote}
                    onChange={(e) => {
                      setQuote(e.target.value);
                      if (quoteError) setQuoteError("");
                    }}
                    maxLength={280}
                    required
                    disabled={status === "loading"}
                    rows={4}
                    aria-invalid={!!quoteError}
                    aria-describedby={
                      quoteError ? "quote-text-error" : "quote-text-help"
                    }
                  />
                  {quoteError && (
                    <p
                      id="quote-text-error"
                      className="input-error"
                      role="alert"
                    >
                      {quoteError}
                    </p>
                  )}
                  <p id="quote-text-help" className="input-help">
                    Share your favorite lyrics or original thoughts. Max 280
                    characters.
                  </p>
                </div>

                <button
                  type="submit"
                  className={`btn btn-primary submit-btn ${status === "loading" ? "loading" : ""}`}
                  disabled={status === "loading"}
                >
                  {status === "loading" ? "SUBMITTING..." : "Post to the Wall"}
                </button>

                <AnimatePresence>
                  {message && (
                    <motion.div
                      role="status"
                      aria-live="polite"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className={`status-message ${status}`}
                    >
                      {message}
                    </motion.div>
                  )}
                </AnimatePresence>
              </form>
            </div>
          </motion.div>
        </div>
      </div>

      <style jsx>{`
        .quotes-section {
          position: relative;
          padding: 96px 0;
          overflow: hidden;
        }

        /* Volt halftone dot field — light ambient texture behind both columns */
        .quotes-bg-halftone {
          position: absolute;
          inset: 0;
          background-image: radial-gradient(
            rgba(201, 247, 58, 0.1) 1.5px,
            transparent 2px
          );
          background-size: 18px 18px;
          -webkit-mask-image: linear-gradient(100deg, #000 0%, transparent 60%);
          mask-image: linear-gradient(100deg, #000 0%, transparent 60%);
          opacity: 0.6;
          pointer-events: none;
          z-index: 0;
        }

        .quotes-bg-overlay {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            180deg,
            rgba(10, 10, 11, 0.6) 0%,
            rgba(10, 10, 11, 0.25) 35%,
            rgba(10, 10, 11, 0.55) 100%
          );
          z-index: 0;
          pointer-events: none;
        }

        .quotes-container {
          position: relative;
          z-index: 1;
        }

        .quotes-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.15fr) minmax(340px, 0.85fr);
          gap: 48px;
          align-items: stretch;
        }

        .quotes-hero-col :global(.section-hero) {
          min-height: 100%;
          height: 100%;
          border-bottom: none;
        }

        .quotes-hero-col :global(.section-hero-content) {
          padding: 0 clamp(20px, 3vw, 40px) 0 clamp(16px, 3vw, 40px);
        }

        .quotes-form-col {
          display: flex;
          align-items: center;
        }

        #community-quote-form {
          scroll-margin-top: 96px;
          width: 100%;
        }

        @media (max-width: 1024px) {
          .quotes-layout {
            grid-template-columns: 1fr;
            gap: 36px;
          }

          .quotes-form-col {
            align-items: stretch;
          }

          .quotes-hero-col :global(.section-hero) {
            min-height: clamp(280px, 40vh, 420px);
          }
        }

        /* Form Card Styles — polished glass panel */
        .glass-form-card {
          background: linear-gradient(
            150deg,
            rgba(255, 255, 255, 0.055) 0%,
            rgba(255, 255, 255, 0.015) 100%
          );
          backdrop-filter: blur(24px);
          border: 1px solid rgba(242, 239, 231, 0.12);
          border-top: 2px solid var(--color-volt);
          border-radius: 24px;
          padding: 44px 40px;
          box-shadow:
            0 30px 60px rgba(0, 0, 0, 0.35),
            inset 0 0 0 1px rgba(255, 255, 255, 0.04);
          transition:
            transform 0.4s ease,
            box-shadow 0.4s ease;
        }

        .glass-form-card:hover {
          transform: translateY(-4px);
          box-shadow:
            0 36px 70px rgba(0, 0, 0, 0.45),
            0 0 40px rgba(201, 247, 58, 0.08);
        }

        .form-header {
          margin-bottom: 28px;
        }

        .form-title {
          font-family: var(--font-display);
          font-size: 2rem;
          color: var(--color-white);
          margin-bottom: 6px;
          letter-spacing: 0.02em;
          line-height: 1.1;
        }

        .form-desc {
          color: var(--color-text-secondary);
          font-size: 0.9rem;
        }

        .quote-submission-form {
          display: flex;
          flex-direction: column;
          gap: 22px;
        }

        .input-group label {
          display: block;
          font-family: var(--font-condensed);
          font-size: 0.75rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.12em;
          color: rgba(242, 239, 231, 0.6);
          margin-bottom: 8px;
        }

        .label-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .char-count {
          font-size: 0.7rem;
          color: rgba(242, 239, 231, 0.55);
          font-variant-numeric: tabular-nums;
        }

        .char-count--warn {
          color: var(--color-yellow);
        }

        .input-help {
          font-size: 0.75rem;
          color: rgba(242, 239, 231, 0.42);
          margin-top: 5px;
        }

        .input-error {
          font-size: 0.75rem;
          color: #f87171;
          margin-top: 5px;
        }

        input,
        textarea {
          width: 100%;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(242, 239, 231, 0.12);
          border-radius: 10px;
          padding: 13px 18px;
          color: var(--color-white);
          font-family: var(--font-body);
          font-size: 1rem;
          outline: none;
          transition:
            border-color 0.2s ease,
            background 0.2s ease,
            box-shadow 0.2s ease;
        }

        input::placeholder,
        textarea::placeholder {
          color: rgba(242, 239, 231, 0.35);
        }

        input:focus,
        textarea:focus {
          background: rgba(255, 255, 255, 0.08);
          border-color: var(--color-volt);
          box-shadow: 0 0 0 3px rgba(201, 247, 58, 0.12);
        }

        input:focus-visible,
        textarea:focus-visible {
          outline: 2px solid var(--color-volt);
          outline-offset: 2px;
        }

        input:disabled,
        textarea:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .submit-btn {
          width: 100%;
          min-height: 52px;
          padding: 14px;
          justify-content: center;
          font-size: 1rem;
          margin-top: 4px;
        }

        .status-message {
          text-align: center;
          font-size: 0.85rem;
          padding: 12px;
          border-radius: 10px;
          margin-top: 4px;
        }

        .status-message.success {
          color: #34d399;
          background: rgba(16, 185, 129, 0.08);
        }

        .status-message.error {
          color: #f87171;
          background: rgba(239, 68, 68, 0.08);
        }

        @media (max-width: 640px) {
          .quotes-section {
            padding: 64px 0;
          }

          .glass-form-card {
            padding: 30px 20px;
            border-radius: 18px;
          }

          .form-title {
            font-size: 1.6rem;
          }

          .quote-submission-form {
            gap: 18px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .glass-form-card,
          .quotes-form-col {
            transition: none;
          }
        }
      `}</style>
    </section>
  );
}
