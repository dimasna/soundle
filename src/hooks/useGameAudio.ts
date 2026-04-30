import { useCallback, useEffect, useRef, useState } from "react";

const UI = {
  bgMusic: "/sounds/ui/bg-music.mp3",
  click: "/sounds/ui/click.mp3",
  tilePlace: "/sounds/ui/tile-place.mp3",
  wrong: "/sounds/ui/wrong.mp3",
  correct: "/sounds/ui/correct.mp3",
} as const;

export interface GameAudioActions {
  startBgMusic: () => void;
  stopBgMusic: () => void;
  pauseBgForClue: () => void;
  resumeBgAfterClue: () => void;
  playClick: () => void;
  playTilePlace: () => void;
  playWrong: () => void;
  playCorrect: () => void;
  isMuted: boolean;
  toggleMute: () => void;
}

export function useGameAudio(): GameAudioActions {
  const bgRef = useRef<HTMLAudioElement | null>(null);
  const bgStartedRef = useRef(false);
  const pausedForClueRef = useRef(false);
  const isMutedRef = useRef(false);
  const [isMuted, setIsMuted] = useState(false);

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const ensureBg = useCallback((): HTMLAudioElement | null => {
    if (typeof window === "undefined") return null;
    if (!bgRef.current) {
      const el = new Audio(UI.bgMusic);
      el.loop = true;
      el.volume = 0.3;
      bgRef.current = el;
    }
    return bgRef.current;
  }, []);

  const oneShot = useCallback((src: string, volume = 0.75) => {
    if (typeof window === "undefined") return;
    if (isMutedRef.current) return;
    const el = new Audio(src);
    el.volume = volume;
    void el.play().catch(() => {});
  }, []);

  // ---------------------------------------------------------------------------
  // Background music
  // ---------------------------------------------------------------------------
  const startBgMusic = useCallback(() => {
    const bg = ensureBg();
    if (!bg || bgStartedRef.current || isMutedRef.current) return;

    // play() returns a Promise — only mark as started when it actually resolves.
    // If autoplay is blocked the Promise rejects, the flag stays false, and the
    // next gesture-driven call will retry cleanly.
    bg.play()
      .then(() => {
        bgStartedRef.current = true;
      })
      .catch(() => {
        // Autoplay blocked — will be retried on next call (from a user gesture).
      });
  }, [ensureBg]);

  const stopBgMusic = useCallback(() => {
    const bg = bgRef.current;
    if (!bg) return;
    bg.pause();
    bg.currentTime = 0;
    bgStartedRef.current = false;
  }, []);

  const pauseBgForClue = useCallback(() => {
    const bg = bgRef.current;
    if (bg && !bg.paused) {
      bg.pause();
      pausedForClueRef.current = true;
    }
  }, []);

  const resumeBgAfterClue = useCallback(() => {
    if (!pausedForClueRef.current) return;
    pausedForClueRef.current = false;
    const bg = bgRef.current;
    if (bg && bgStartedRef.current && !isMutedRef.current) {
      void bg.play().catch(() => {});
    }
  }, []);

  const toggleMute = useCallback(() => {
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    setIsMuted(next);
    const bg = bgRef.current;
    if (!bg) return;
    if (next) {
      bg.pause();
    } else if (bgStartedRef.current) {
      void bg.play().catch(() => {});
    }
  }, []);

  // ---------------------------------------------------------------------------
  // One-shot sound effects
  // ---------------------------------------------------------------------------
  const playClick = useCallback(() => oneShot(UI.click, 0.55), [oneShot]);
  const playTilePlace = useCallback(
    () => oneShot(UI.tilePlace, 0.65),
    [oneShot],
  );
  const playWrong = useCallback(() => oneShot(UI.wrong, 0.75), [oneShot]);
  const playCorrect = useCallback(() => oneShot(UI.correct, 0.9), [oneShot]);

  // ---------------------------------------------------------------------------
  // Tab visibility — pause when hidden, resume when visible
  // ---------------------------------------------------------------------------
  useEffect(() => {
    function onVisibilityChange() {
      const bg = bgRef.current;
      if (!bg || !bgStartedRef.current) return;
      if (document.hidden) {
        bg.pause();
      } else if (!pausedForClueRef.current) {
        void bg.play().catch(() => {});
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      bgRef.current?.pause();
    };
  }, []);

  return {
    startBgMusic,
    stopBgMusic,
    pauseBgForClue,
    resumeBgAfterClue,
    playClick,
    playTilePlace,
    playWrong,
    playCorrect,
    isMuted,
    toggleMute,
  };
}
