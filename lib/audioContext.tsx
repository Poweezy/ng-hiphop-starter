"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  type ReactNode,
} from "react";

interface Song {
  id: string;
  title: string;
  description?: string | null;
  file_url: string;
  cover_url: string;
}

interface AudioContextValue {
  currentSong: Song | null;
  isPlaying: boolean;
  /** Ordered playback queue. */
  queue: Song[];
  /** Index of currentSong within queue (−1 when playing outside a queue). */
  queueIndex: number;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  /**
   * Register playback. Call from an inline <audio> element's onPlay handler,
   * passing the element so the provider can pause every other source and
   * route player controls to it. Called without an element, the provider
   * plays through its own headless audio element.
   */
  play: (song: Song, el?: HTMLAudioElement) => void;
  /** Replace the queue and start at the given index. */
  playQueue: (songs: Song[], startIndex?: number) => void;
  playAt: (index: number) => void;
  next: () => void;
  prev: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  seek: (seconds: number) => void;
  /** Poll current time / duration / buffered — used by the seek bar. */
  getTimeState: () => {
    currentTime: number;
    duration: number;
    buffered: number;
  };
  pause: () => void;
  toggle: () => void;
  close: () => void;
  syncPlaying: (playing: boolean) => void;
}

const AudioContext = createContext<AudioContextValue | null>(null);

function pauseOtherAudio(except: HTMLAudioElement | null) {
  document.querySelectorAll("audio").forEach((el) => {
    if (el !== except && !el.paused) {
      el.pause();
    }
  });
}

const MEDIA_SESSION_SUPPORTED =
  typeof navigator !== "undefined" && "mediaSession" in navigator;

function artworkType(url: string): string {
  if (/\.png(\?|$)/i.test(url)) return "image/png";
  if (/\.webp(\?|$)/i.test(url)) return "image/webp";
  if (/\.gif(\?|$)/i.test(url)) return "image/gif";
  return "image/jpeg";
}

/** Expose the current track to the OS so mobile lock screens / notification
 *  trays show artwork and working play/pause controls. */
function updateMediaSession(song: Song) {
  if (!MEDIA_SESSION_SUPPORTED) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.title,
      artist: "Nerd Gauge",
      album: "Nerd Gauge",
      artwork: [
        {
          src: song.cover_url,
          sizes: "512x512",
          type: artworkType(song.cover_url),
        },
      ],
    });
    navigator.mediaSession.playbackState = "playing";
  } catch {
    // MediaSession is best-effort; never break playback over it.
  }
}

function setMediaSessionState(state: "playing" | "paused" | "none") {
  if (!MEDIA_SESSION_SUPPORTED) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    // ignore
  }
}

export function AudioProvider({ children }: { children: ReactNode }) {
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [queue, setQueue] = useState<Song[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<"off" | "all" | "one">("off");
  const activeElRef = useRef<HTMLAudioElement | null>(null);
  const remoteRef = useRef<HTMLAudioElement | null>(null);
  const currentIdRef = useRef<string | null>(null);
  // Queue is also mirrored in a ref so the headless element's 'ended'
  // listener (registered once) always sees the latest queue state.
  const queueRef = useRef<Song[]>([]);
  const queueIndexRef = useRef(-1);
  const repeatRef = useRef<"off" | "all" | "one">("off");
  const shuffleRef = useRef(false);

  const ensureRemote = useCallback(() => {
    if (!remoteRef.current) {
      const audio = new Audio();
      audio.preload = "metadata";
      audio.addEventListener("play", () => setIsPlaying(true));
      audio.addEventListener("pause", () => setIsPlaying(false));
      audio.addEventListener("ended", () => {
        if (repeatRef.current === "one") {
          audio.currentTime = 0;
          audio.play().catch(() => setIsPlaying(false));
          return;
        }
        // Auto-advance within the queue when one exists.
        const q = queueRef.current;
        const idx = queueIndexRef.current;
        if (q.length > 0 && idx >= 0) {
          const nextIdx = shuffleRef.current
            ? (idx + 1 + Math.floor(Math.random() * (q.length - 1))) % q.length
            : idx + 1;
          if (nextIdx < q.length) {
            const song = q[nextIdx];
            updateMediaSession(song);
            audio.src = song.file_url;
            currentIdRef.current = song.id;
            queueIndexRef.current = nextIdx;
            setQueueIndex(nextIdx);
            setCurrentSong(song);
            audio.play().catch(() => setIsPlaying(false));
            return;
          }
          if (repeatRef.current === "all") {
            const song = q[0];
            updateMediaSession(song);
            audio.src = song.file_url;
            currentIdRef.current = song.id;
            queueIndexRef.current = 0;
            setQueueIndex(0);
            setCurrentSong(song);
            audio.play().catch(() => setIsPlaying(false));
            return;
          }
        }
        setIsPlaying(false);
      });
      remoteRef.current = audio;
    }
    return remoteRef.current;
  }, []);

  const syncPlaying = useCallback((playing: boolean) => {
    setIsPlaying(playing);
    setMediaSessionState(playing ? "playing" : "paused");
  }, []);

  const pause = useCallback(() => {
    activeElRef.current?.pause();
    remoteRef.current?.pause();
    setIsPlaying(false);
    setMediaSessionState("paused");
  }, []);

  const play = useCallback(
    (song: Song, el?: HTMLAudioElement) => {
      updateMediaSession(song);
      if (el) {
        // The inline element is already playing natively — take ownership of it,
        // mute everything else, and mirror state for the player UI.
        pauseOtherAudio(el);
        activeElRef.current = el;
        currentIdRef.current = song.id;
        setCurrentSong(song);
        setIsPlaying(true);
        return;
      }

      // Programmatic playback through the headless element.
      const audio = ensureRemote();
      pauseOtherAudio(audio);
      activeElRef.current = null;
      if (currentIdRef.current !== song.id) {
        audio.src = song.file_url;
        currentIdRef.current = song.id;
      }
      setCurrentSong(song);
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    },
    [ensureRemote],
  );

  const loadRemote = useCallback((song: Song, audio: HTMLAudioElement) => {
    updateMediaSession(song);
    pauseOtherAudio(audio);
    activeElRef.current = null;
    audio.src = song.file_url;
    currentIdRef.current = song.id;
    setCurrentSong(song);
    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }, []);

  const playQueue = useCallback(
    (songs: Song[], startIndex = 0) => {
      if (songs.length === 0) return;
      const clamped = Math.min(Math.max(startIndex, 0), songs.length - 1);
      queueRef.current = songs;
      queueIndexRef.current = clamped;
      setQueue(songs);
      setQueueIndex(clamped);
      const audio = ensureRemote();
      loadRemote(songs[clamped], audio);
    },
    [ensureRemote, loadRemote],
  );

  const playAt = useCallback(
    (index: number) => {
      const q = queueRef.current;
      if (index < 0 || index >= q.length) return;
      queueIndexRef.current = index;
      setQueueIndex(index);
      const audio = ensureRemote();
      loadRemote(q[index], audio);
    },
    [ensureRemote, loadRemote],
  );

  const next = useCallback(() => {
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return;
    const nextIdx = shuffleRef.current
      ? (idx + 1 + Math.floor(Math.random() * (q.length - 1))) % q.length
      : idx + 1;
    playAt(
      nextIdx < q.length ? nextIdx : repeatRef.current === "all" ? 0 : idx,
    );
  }, [playAt]);

  const prev = useCallback(() => {
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return;
    // Standard behavior: restart current track first if >3s in.
    const el = activeElRef.current ?? remoteRef.current;
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      return;
    }
    playAt(idx > 0 ? idx - 1 : repeatRef.current === "all" ? q.length - 1 : 0);
  }, [playAt]);

  const toggleShuffle = useCallback(() => {
    shuffleRef.current = !shuffleRef.current;
    setShuffle(shuffleRef.current);
  }, []);

  const cycleRepeat = useCallback(() => {
    const nextMode =
      repeatRef.current === "off"
        ? "all"
        : repeatRef.current === "all"
          ? "one"
          : "off";
    repeatRef.current = nextMode;
    setRepeat(nextMode);
  }, []);

  const seek = useCallback((seconds: number) => {
    const el = activeElRef.current ?? remoteRef.current;
    if (el && Number.isFinite(el.duration)) {
      el.currentTime = Math.min(Math.max(seconds, 0), el.duration);
    }
  }, []);

  const getTimeState = useCallback(() => {
    const el = activeElRef.current ?? remoteRef.current;
    if (!el) return { currentTime: 0, duration: 0, buffered: 0 };
    let buffered = 0;
    if (el.buffered.length > 0)
      buffered = el.buffered.end(el.buffered.length - 1);
    return {
      currentTime: el.currentTime,
      duration: el.duration || 0,
      buffered,
    };
  }, []);

  const toggle = useCallback(() => {
    const el = activeElRef.current ?? remoteRef.current;
    if (!el || !currentIdRef.current) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, []);

  const close = useCallback(() => {
    activeElRef.current?.pause();
    remoteRef.current?.pause();
    activeElRef.current = null;
    currentIdRef.current = null;
    queueRef.current = [];
    queueIndexRef.current = -1;
    setQueue([]);
    setQueueIndex(-1);
    setCurrentSong(null);
    setIsPlaying(false);
    setMediaSessionState("none");
  }, []);

  // Wire OS media keys / lock-screen controls once.
  useEffect(() => {
    if (!MEDIA_SESSION_SUPPORTED) return;
    const ms = navigator.mediaSession;
    try {
      ms.setActionHandler("play", () => toggle());
      ms.setActionHandler("pause", () => pause());
      ms.setActionHandler("stop", () => close());
      ms.setActionHandler("previoustrack", () => prev());
      ms.setActionHandler("nexttrack", () => next());
    } catch {
      // Action handlers are optional per spec.
    }
    return () => {
      try {
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
        ms.setActionHandler("stop", null);
        ms.setActionHandler("previoustrack", null);
        ms.setActionHandler("nexttrack", null);
      } catch {
        // ignore
      }
    };
  }, [toggle, pause, close, prev, next]);

  return (
    <AudioContext.Provider
      value={{
        currentSong,
        isPlaying,
        play,
        pause,
        toggle,
        close,
        syncPlaying,
        queue,
        queueIndex,
        shuffle,
        repeat,
        playQueue,
        playAt,
        next,
        prev,
        toggleShuffle,
        cycleRepeat,
        seek,
        getTimeState,
      }}
    >
      {children}
    </AudioContext.Provider>
  );
}

export function useAudio() {
  const ctx = useContext(AudioContext);
  if (!ctx) throw new Error("useAudio must be used within AudioProvider");
  return ctx;
}
