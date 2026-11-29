"use client";

import type { ReactNode } from "react";

interface ErrorStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  /** Optional request-id shown for support/debugging. */
  requestId?: string;
  onRetry?: () => void;
}

/**
 * Standard error state: distinct from empty/no-results, with a retry action.
 * Used wherever a data fetch fails at runtime (library, portal, sections).
 */
export default function ErrorState({
  icon,
  title,
  description,
  requestId,
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="error-state" role="alert">
      {icon && <div className="error-state-icon">{icon}</div>}
      <h3 className="error-state-title">{title}</h3>
      <p className="error-state-desc">{description}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn btn-primary error-state-action"
        >
          Try again
        </button>
      )}
      {requestId && (
        <p className="error-state-request-id">Reference: {requestId}</p>
      )}
      <style jsx>{`
        .error-state {
          text-align: center;
          padding: 56px 24px;
        }
        .error-state-icon {
          color: var(--color-accent);
          opacity: 0.85;
          margin-bottom: 12px;
        }
        .error-state-title {
          font-family: var(--font-condensed);
          font-size: 1.6rem;
          font-weight: 700;
          color: var(--color-text-primary);
          margin-bottom: 8px;
        }
        .error-state-desc {
          color: var(--color-text-secondary);
          max-width: 460px;
          margin: 0 auto 20px;
        }
        .error-state-action {
          margin-bottom: 12px;
        }
        .error-state-request-id {
          font-size: 0.75rem;
          color: var(--color-text-muted);
          font-variant-numeric: tabular-nums;
        }
      `}</style>
    </div>
  );
}
