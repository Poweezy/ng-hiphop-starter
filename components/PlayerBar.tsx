"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useAudio } from "@/lib/audioContext";
import { motion, AnimatePresence } from "framer-motion";

const POLL_MS = 500;

function formatTime(s: number): string {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

/**
 * Desktop player bar — fixed bottom, replaces the MiniPlayer at >=1024px.
 * Seek bar with buffered range, prev/play/next, shuffle/repeat, queue,
 * volume. MiniPlayer stays for mobile/tablet widths.
 */
export default function PlayerBar() {
  const {
    currentSong,
    isPlaying,
    toggle,
    close,
    next,
    prev,
    seek,
    getTimeState,
    queue,
    queueIndex,
    playAt,
    shuffle,
    toggleShuffle,
    repeat,
    cycleRepeat,
  } = useAudio();
  const [time, setTime] = useState({
    currentTime: 0,
    duration: 0,
    buffered: 0,
  });
  const [queueOpen, setQueueOpen] = useState(false);

  useEffect(() => {
    if (!currentSong) return;
    const id = setInterval(() => setTime(getTimeState()), POLL_MS);
    return () => clearInterval(id);
  }, [currentSong, getTimeState]);

  useEffect(() => {
    if (currentSong) {
      document.body.classList.add("has-player-bar");
      document.body.classList.remove("has-mini-player");
    }
    return () => document.body.classList.remove("has-player-bar");
  }, [currentSong]);

  if (!currentSong) return null;

  const { currentTime, duration, buffered } = time;
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (buffered / duration) * 100 : 0;

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - rect.left) / rect.width) * duration);
  };

  const onKeyDownScrub = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      seek(currentTime + 5);
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      seek(currentTime - 5);
    }
    if (e.key === "Home") {
      e.preventDefault();
      seek(0);
    }
    if (e.key === "End") {
      e.preventDefault();
      seek(duration);
    }
  };

  return (
    <AnimatePresence>
      <motion.aside
        className="player-bar"
        initial={{ y: "110%" }}
        animate={{ y: 0 }}
        exit={{ y: "110%" }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        role="region"
        aria-label="Audio player"
      >
        {/* Seek bar spans the top edge of the bar */}
        <div
          className="player-bar-seek"
          onClick={handleScrub}
          onKeyDown={onKeyDownScrub}
          role="slider"
          tabIndex={0}
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
        >
          <div className="player-bar-seek-track" aria-hidden="true">
            <div
              className="player-bar-seek-buffered"
              style={{ width: `${bufferedPct}%` }}
            />
            <div
              className="player-bar-seek-progress"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="player-bar-inner">
          {/* Now playing */}
          <div className="player-bar-now">
            <div className="player-bar-cover">
              <Image
                src={currentSong.cover_url}
                alt=""
                width={56}
                height={56}
                className="player-bar-cover-img"
              />
              {isPlaying && (
                <div className="player-bar-eq" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <span key={i} style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </div>
              )}
            </div>
            <div className="player-bar-meta">
              <p className="player-bar-title">{currentSong.title}</p>
              <p className="player-bar-artist">Nerd Gauge</p>
            </div>
          </div>

          {/* Transport */}
          <div className="player-bar-controls">
            <button
              type="button"
              className={`player-bar-btn${shuffle ? " is-active" : ""}`}
              onClick={toggleShuffle}
              aria-label="Shuffle"
              aria-pressed={shuffle}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M16 3h5v5" />
                <path d="M4 20L21 3" />
                <path d="M21 16v5h-5" />
                <path d="M15 15l6 6" />
                <path d="M4 4l5 5" />
              </svg>
            </button>
            <button
              type="button"
              className="player-bar-btn"
              onClick={prev}
              aria-label="Previous track"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M6 5h2v14H6zM20 5v14l-11-7z" />
              </svg>
            </button>
            <button
              type="button"
              className="player-bar-btn player-bar-btn--play"
              onClick={toggle}
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>
            <button
              type="button"
              className="player-bar-btn"
              onClick={next}
              aria-label="Next track"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M16 5h2v14h-2zM4 5l11 7-11 7z" />
              </svg>
            </button>
            <button
              type="button"
              className={`player-bar-btn${repeat !== "off" ? " is-active" : ""}`}
              onClick={cycleRepeat}
              aria-label={`Repeat: ${repeat}`}
              aria-pressed={repeat !== "off"}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M17 2l4 4-4 4" />
                <path d="M3 11v-1a4 4 0 014-4h14" />
                <path d="M7 22l-4-4 4-4" />
                <path d="M21 13v1a4 4 0 01-4 4H3" />
              </svg>
              {repeat === "one" && (
                <span className="player-bar-btn-badge" aria-hidden="true">
                  1
                </span>
              )}
            </button>
            <span className="player-bar-time" aria-hidden="true">
              <span className="tabular-nums">{formatTime(currentTime)}</span>
              <span className="player-bar-time-sep">/</span>
              <span className="tabular-nums">{formatTime(duration)}</span>
            </span>
          </div>

          {/* Right: queue + close */}
          <div className="player-bar-side">
            <button
              type="button"
              className={`player-bar-btn${queueOpen ? " is-active" : ""}`}
              onClick={() => setQueueOpen((v) => !v)}
              aria-label="Queue"
              aria-expanded={queueOpen}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="12" x2="14" y2="12" />
                <line x1="4" y1="18" x2="10" y2="18" />
              </svg>
              {queue.length > 0 && (
                <span className="player-bar-count">{queue.length}</span>
              )}
            </button>
            <button
              type="button"
              className="player-bar-btn player-bar-btn--close"
              onClick={close}
              aria-label="Close player"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Queue drawer */}
        <AnimatePresence>
          {queueOpen && (
            <motion.div
              className="player-bar-queue"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.15 }}
              role="listbox"
              aria-label="Playback queue"
            >
              {queue.length === 0 ? (
                <p className="player-bar-queue-empty">Queue is empty</p>
              ) : (
                queue.map((song, i) => (
                  <button
                    key={`${song.id}-${i}`}
                    type="button"
                    className={`player-bar-queue-item${i === queueIndex ? " is-current" : ""}`}
                    onClick={() => playAt(i)}
                    role="option"
                    aria-selected={i === queueIndex}
                  >
                    <span className="player-bar-queue-num">{i + 1}</span>
                    <span className="player-bar-queue-title">{song.title}</span>
                  </button>
                ))
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.aside>
    </AnimatePresence>
  );
}
