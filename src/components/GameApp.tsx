"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import clsx from "clsx";
import {
  Award,
  BadgeHelp,
  ChevronLeft,
  Headphones,
  Home,
  Lock,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import {
  getFirstUncompletedLevel,
  getLevelsByPack,
  getNextLevel,
  levels,
  packs,
} from "@/data/gameData";
import {
  HINT_COSTS,
  INITIAL_COINS,
  calculateStars,
  createAnswerSlots,
  createLetterBank,
  formatTime,
  getGuess,
  getLevelIdKey,
  getPackProgress,
  isAnswerComplete,
  normalizeAnswer,
} from "@/lib/game";
import type {
  AnswerSlot,
  GameProgress,
  LetterTile,
  Level,
  SoundClue,
} from "@/types/game";
import { useGameAudio } from "@/hooks/useGameAudio";
import type { GameAudioActions } from "@/hooks/useGameAudio";

const STORAGE_KEY = "soundguess-progress-v1";

type Screen = "home" | "levels" | "game";

const DEFAULT_UNLOCKED_CLUE_COUNT = 2;

const ACHIEVEMENT_LABELS: Record<string, string> = {
  "first-solve": "First Guess",
  "five-levels": "Sharp Ears",
  "ten-levels": "Sound Detective",
  "no-hint-five": "No Help Needed",
  "streak-five": "Hot Streak",
  "all-starter": "Starter Pack Master",
};

const CLUE_STYLES = [
  {
    label: "CLUE 1",
    accent: "text-pink-500",
    soft: "bg-pink-50",
    border: "border-pink-200",
    button: "bg-pink-500 hover:bg-pink-400",
    ring: "from-pink-400 to-pink-600",
    wave: "#ff2b83",
  },
  {
    label: "CLUE 2",
    accent: "text-sky-500",
    soft: "bg-sky-50",
    border: "border-sky-200",
    button: "bg-sky-500 hover:bg-sky-400",
    ring: "from-sky-400 to-sky-600",
    wave: "#19a7ff",
  },
  {
    label: "EXTRA CLUE",
    accent: "text-orange-500",
    soft: "bg-orange-50",
    border: "border-orange-200",
    button: "bg-orange-500 hover:bg-orange-400",
    ring: "from-orange-400 to-orange-600",
    wave: "#ff931f",
  },
  {
    label: "BONUS CLUE",
    accent: "text-violet-500",
    soft: "bg-violet-50",
    border: "border-violet-200",
    button: "bg-violet-500 hover:bg-violet-400",
    ring: "from-violet-400 to-violet-600",
    wave: "#7c3aed",
  },
];

const defaultProgress: GameProgress = {
  coins: INITIAL_COINS,
  completed: {},
  correctStreak: 0,
  achievements: [],
};

function loadProgress(): GameProgress {
  if (typeof window === "undefined") return defaultProgress;

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaultProgress;
    return { ...defaultProgress, ...JSON.parse(saved) };
  } catch {
    return defaultProgress;
  }
}

function getUnlockedLevelIds(progress: GameProgress) {
  const unlocked = new Set<number>([1]);

  levels.forEach((level) => {
    if (progress.completed[getLevelIdKey(level.id)]) {
      const next = getNextLevel(level.id);
      if (next) unlocked.add(next.id);
    }
  });

  packs.forEach((pack, packIndex) => {
    if (packIndex === 0) return;
    const previousPack = packs[packIndex - 1];
    const previousLevels = getLevelsByPack(previousPack.id).map(
      (level) => level.id,
    );
    const previousProgress = getPackProgress(
      previousLevels,
      progress.completed,
    );
    if (previousProgress.ratio >= 0.8) {
      getLevelsByPack(pack.id)
        .slice(0, 1)
        .forEach((level) => unlocked.add(level.id));
    }
  });

  return unlocked;
}

function updateAchievements(
  progress: GameProgress,
  level: Level,
  hintsUsed: number,
) {
  const achievementSet = new Set(progress.achievements);
  const completedCount = Object.keys(progress.completed).length;
  const noHintCount = Object.values(progress.completed).filter(
    (completed) => completed.hintsUsed === 0,
  ).length;
  const starterLevels = getLevelsByPack("starter-sounds");
  const starterComplete = starterLevels.every(
    (starterLevel) => progress.completed[getLevelIdKey(starterLevel.id)],
  );

  if (completedCount >= 1) achievementSet.add("first-solve");
  if (completedCount >= 5) achievementSet.add("five-levels");
  if (completedCount >= 10) achievementSet.add("ten-levels");
  if (noHintCount >= 5 || (hintsUsed === 0 && completedCount >= 5))
    achievementSet.add("no-hint-five");
  if (progress.correctStreak >= 5) achievementSet.add("streak-five");
  if (
    starterComplete ||
    (level.packId === "starter-sounds" &&
      starterLevels.every(
        (starterLevel) => progress.completed[getLevelIdKey(starterLevel.id)],
      ))
  ) {
    achievementSet.add("all-starter");
  }

  return Array.from(achievementSet);
}

function getAudioFallbackText(clue: SoundClue) {
  if (clue.type === "word-part") return clue.text;
  if (clue.type === "description") return clue.text;
  return undefined;
}

function speak(text: string) {
  return new Promise<void>((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      resolve();
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.92;
    utterance.pitch = 1;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

export function GameApp() {
  const audio = useGameAudio();
  const [progress, setProgress] = useState<GameProgress>(defaultProgress);
  const [isHydrated, setHydrated] = useState(false);
  const [screen, setScreen] = useState<Screen>("home");
  const [selectedLevelId, setSelectedLevelId] = useState(1);

  useEffect(() => {
    const loaded = loadProgress();
    setProgress(loaded);
    setSelectedLevelId(getFirstUncompletedLevel(loaded.completed).id);
    setHydrated(true);
  }, []);

  // Try to start BG music immediately; fall back to first user interaction
  // because browsers may block autoplay before any gesture has occurred.
  useEffect(() => {
    audio.startBgMusic();

    function onFirstInteraction() {
      audio.startBgMusic();
      document.removeEventListener("pointerdown", onFirstInteraction);
    }
    document.addEventListener("pointerdown", onFirstInteraction);
    return () => {
      document.removeEventListener("pointerdown", onFirstInteraction);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  }, [isHydrated, progress]);

  const unlockedLevels = useMemo(
    () => getUnlockedLevelIds(progress),
    [progress],
  );
  const selectedLevel =
    levels.find((level) => level.id === selectedLevelId) ?? levels[0];
  const totalStars = Object.values(progress.completed).reduce(
    (sum, completedLevel) => sum + completedLevel.stars,
    0,
  );
  function openLevel(levelId: number) {
    if (
      !unlockedLevels.has(levelId) &&
      !progress.completed[getLevelIdKey(levelId)]
    )
      return;
    setSelectedLevelId(levelId);
    setScreen("game");
  }

  return (
    <main className="soundle-page min-h-screen px-3 py-4 sm:px-6">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] w-full items-center justify-center">
        {screen === "home" && (
          <HomeScreen
            progress={progress}
            onShowLevels={() => setScreen("levels")}
            audio={audio}
          />
        )}

        {screen === "levels" && (
          <LevelSelectScreen
            progress={progress}
            totalStars={totalStars}
            unlockedLevels={unlockedLevels}
            onBack={() => setScreen("home")}
            onOpenLevel={openLevel}
          />
        )}

        {screen === "game" && (
          <GameScreen
            level={selectedLevel}
            progress={progress}
            setProgress={setProgress}
            onBackHome={() => setScreen("home")}
            onShowLevels={() => setScreen("levels")}
            onNextLevel={(levelId) => openLevel(levelId)}
            gameAudio={audio}
          />
        )}
      </div>
    </main>
  );
}

function GameFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "relative h-[calc(100vh-2rem)] min-h-[650px] w-full max-w-[390px] overflow-hidden rounded-[2rem] border-[7px] border-sky-200/80 bg-[#fff7df] shadow-2xl shadow-sky-900/25",
        className,
      )}
    >
      {children}
    </div>
  );
}

function GameAsset({
  src,
  alt,
  className,
  width = 640,
  height = 640,
}: {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={clsx("select-none", className)}
      draggable={false}
      unoptimized
    />
  );
}

function GemIcon({ className }: { className?: string }) {
  return (
    <GameAsset
      src="/images/gem.svg"
      alt=""
      className={clsx("inline-block", className)}
    />
  );
}

function CoinPill({ coins }: { coins: number }) {
  return (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-100 bg-white/90 px-3 py-1.5 text-sm font-black text-slate-800 shadow-lg shadow-slate-900/10">
      <GemIcon className="h-6 w-6" />
      {coins}
    </div>
  );
}

function BackButton({
  onClick,
  label = "Back",
}: {
  onClick: () => void;
  label?: string;
}) {
  return (
    <button
      onClick={onClick}
      className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-2xl text-violet-700 transition hover:-translate-y-0.5 hover:bg-violet-100/70"
      aria-label={label}
    >
      <ChevronLeft size={34} strokeWidth={3.4} />
    </button>
  );
}

function StarsRow({ count, small }: { count: number; small?: boolean }) {
  return (
    <div className="flex justify-center gap-0.5">
      {Array.from({ length: 3 }).map((_, index) => (
        <Star
          key={index}
          size={small ? 15 : 26}
          className={clsx(
            "drop-shadow-[0_2px_0_rgba(199,111,0,0.35)]",
            index < count
              ? "fill-yellow-300 text-yellow-300"
              : "fill-slate-200 text-slate-300",
          )}
        />
      ))}
    </div>
  );
}

function Waveform({ color = "#ff2b83" }: { color?: string }) {
  const heights = [
    14, 22, 10, 28, 34, 18, 26, 38, 16, 30, 21, 12, 24, 36, 18, 32, 20, 27,
  ];

  return (
    <div className="wave-bars flex h-10 flex-1 items-center justify-center gap-1">
      {heights.map((height, index) => (
        <span
          key={`${height}-${index}`}
          style={{
            height,
            backgroundColor: color,
            animationDelay: `${index * 0.045}s`,
          }}
        />
      ))}
    </div>
  );
}

function SoundleLogo() {
  return (
    <div className="text-center">
      <h1 className="soundle-logo text-[3.25rem] font-black uppercase leading-none tracking-[-0.09em]">
        S
        <span className="mx-0.5 inline-flex h-11 w-11 translate-y-1 items-center justify-center rounded-full border-[3px] border-violet-600 bg-white text-violet-700 shadow-[0_4px_0_#5b21b6]">
          <Volume2 className="fill-violet-700" size={26} />
        </span>
        UNDLE
      </h1>
      <p className="mt-5 text-lg font-black leading-snug text-slate-900 drop-shadow-[0_2px_0_rgba(255,255,255,0.55)]">
        Listen to the clues
        <br />
        and guess the hidden word!
      </p>
    </div>
  );
}

interface HomeScreenProps {
  progress: GameProgress;
  onShowLevels: () => void;
  audio: GameAudioActions;
}

function HomeScreen({ progress, onShowLevels, audio }: HomeScreenProps) {
  return (
    <GameFrame className="bg-sky-300">
      <GameAsset
        src="/images/generated-ui/level-landscape.png"
        alt="Bright rolling hills with a winding level path"
        className="absolute inset-0 h-full w-full object-cover object-center"
        width={1024}
        height={1024}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-sky-200/10 via-sky-100/0 to-lime-500/10" />
      <div className="absolute inset-x-0 top-0 h-[42%] bg-gradient-to-b from-sky-300/45 via-sky-200/20 to-transparent" />
      <div className="pointer-events-none absolute left-8 top-[22%] text-3xl text-fuchsia-400 drop-shadow-md">
        ♪
      </div>
      <div className="pointer-events-none absolute right-12 top-[25%] text-3xl text-orange-400 drop-shadow-md">
        ♫
      </div>
      <div className="pointer-events-none absolute right-7 top-[18%] text-xl text-violet-400 drop-shadow-md">
        ♪
      </div>

      <div className="relative z-10 flex h-full flex-col px-5 py-4">
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={audio.toggleMute}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/40 bg-white/30 text-white backdrop-blur-sm transition hover:bg-white/45"
            aria-label={audio.isMuted ? "Unmute" : "Mute"}
          >
            {audio.isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <CoinPill coins={progress.coins} />
        </div>

        <div className="mt-4">
          <SoundleLogo />
        </div>

        <div className="flex flex-1 items-center justify-center">
          <div className="h-[18rem] w-[22rem] animate-float">
            <GameAsset
              src="/images/generated-ui/mascot-hero-transparent.png"
              alt="Smiling Soundle mascot with headphones"
              className="h-full w-full object-contain drop-shadow-2xl"
              width={1024}
              height={1024}
            />
          </div>
        </div>

        <div className="pb-2">
          <button
            onClick={onShowLevels}
            className="flex min-h-16 w-full items-center justify-center gap-3 rounded-[1.25rem] border border-violet-300/70 bg-gradient-to-b from-violet-400 to-violet-700 px-8 py-4 text-3xl font-black text-white shadow-[0_7px_0_#4c1d95,0_18px_28px_rgba(76,29,149,0.28)] transition hover:-translate-y-1 active:translate-y-1 active:shadow-[0_3px_0_#4c1d95]"
          >
            <Play className="fill-white" size={36} /> PLAY
          </button>
        </div>
      </div>
    </GameFrame>
  );
}

interface LevelSelectScreenProps {
  progress: GameProgress;
  totalStars: number;
  unlockedLevels: Set<number>;
  onBack: () => void;
  onOpenLevel: (levelId: number) => void;
}

function LevelSelectScreen({
  progress,
  totalStars,
  unlockedLevels,
  onBack,
  onOpenLevel,
}: LevelSelectScreenProps) {
  const currentLevel = getFirstUncompletedLevel(progress.completed);

  return (
    <GameFrame className="bg-gradient-to-b from-amber-50 via-yellow-50 to-green-100">
      <div className="absolute left-[-4rem] top-[-5rem] h-40 w-40 rounded-full bg-yellow-200/60 blur-3xl" />
      <div className="absolute bottom-[-5rem] right-[-4rem] h-40 w-40 rounded-full bg-lime-300/60 blur-3xl" />
      <div className="relative z-10 flex h-full flex-col px-5 py-4">
        <header className="flex items-center justify-between">
          <BackButton onClick={onBack} />
          <CoinPill coins={progress.coins} />
        </header>

        <div className="relative mx-auto mt-2 w-48 rounded-xl bg-gradient-to-b from-yellow-300 to-orange-400 px-7 py-3 text-center text-2xl font-black text-white shadow-[0_6px_0_#d97706] before:absolute before:left-[-1.2rem] before:top-2 before:border-y-[1.05rem] before:border-r-[1.4rem] before:border-y-transparent before:border-r-orange-300 after:absolute after:right-[-1.2rem] after:top-2 after:border-y-[1.05rem] after:border-l-[1.4rem] after:border-y-transparent after:border-l-orange-300">
          Level {currentLevel.id}
        </div>

        <div className="screen-scroll mt-5 flex-1 overflow-y-auto pb-4 pr-1">
          <div className="rounded-[1.7rem] border border-white/80 bg-white/85 p-3 text-center shadow-xl shadow-amber-900/10">
            <div className="relative overflow-hidden rounded-2xl shadow-inner">
              <GameAsset
                src="/images/level-landscape.svg"
                alt="Bright cartoon level landscape"
                className="h-32 w-full object-cover"
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-lime-200 bg-gradient-to-b from-lime-300 to-green-600 text-5xl font-black text-white shadow-xl shadow-green-900/20">
                  {currentLevel.id}
                </div>
              </div>
            </div>
            <div className="-mt-5">
              <StarsRow
                count={
                  progress.completed[getLevelIdKey(currentLevel.id)]?.stars ?? 0
                }
              />
            </div>
            <h2 className="mt-2 text-lg font-black text-orange-600">
              {currentLevel.difficulty === "starter"
                ? "Easy Start"
                : currentLevel.category}
            </h2>
            <p className="text-sm font-bold text-orange-800/80">
              {currentLevel.clues.length} clues
            </p>
            <button
              onClick={() => onOpenLevel(currentLevel.id)}
              className="mt-4 w-full rounded-2xl bg-gradient-to-b from-violet-400 to-violet-700 px-5 py-3 font-black text-white shadow-[0_5px_0_#5b21b6] transition hover:-translate-y-0.5"
            >
              Start Level
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {packs.map((pack) => {
              const packLevels = getLevelsByPack(pack.id);
              const progressInfo = getPackProgress(
                packLevels.map((level) => level.id),
                progress.completed,
              );

              return (
                <section key={pack.id} className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-[0.16em] text-violet-700">
                        {pack.title}
                      </h3>
                      <p className="text-xs font-bold text-slate-500">
                        {progressInfo.completedCount}/{progressInfo.totalCount}{" "}
                        complete
                      </p>
                    </div>
                    <div className="rounded-full bg-white/70 px-2 py-1 text-xs font-black text-slate-600">
                      ⭐ {totalStars}
                    </div>
                  </div>

                  {packLevels.map((level) => {
                    const completed =
                      progress.completed[getLevelIdKey(level.id)];
                    const locked = !unlockedLevels.has(level.id) && !completed;

                    return (
                      <button
                        key={level.id}
                        onClick={() => onOpenLevel(level.id)}
                        disabled={locked}
                        className={clsx(
                          "flex w-full items-center gap-3 rounded-[1.25rem] border px-4 py-3 text-left shadow-lg transition",
                          locked
                            ? "border-slate-200 bg-slate-100/80 text-slate-400"
                            : completed
                              ? "border-green-200 bg-white/90 text-slate-800 hover:-translate-y-0.5"
                              : "border-amber-200 bg-white/90 text-slate-800 hover:-translate-y-0.5",
                        )}
                      >
                        <div
                          className={clsx(
                            "flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-black text-white shadow-md",
                            locked
                              ? "bg-slate-300"
                              : completed
                                ? "bg-gradient-to-b from-lime-300 to-green-600"
                                : "bg-gradient-to-b from-sky-300 to-sky-600",
                          )}
                        >
                          {locked ? <Lock size={18} /> : level.id}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-black">
                            {locked ? "Next Level" : level.category}
                          </div>
                          <div className="text-xs font-bold text-slate-500">
                            {level.clues.length} clues · {level.difficulty}
                          </div>
                        </div>
                        {completed ? (
                          <StarsRow count={completed.stars} small />
                        ) : locked ? (
                          <Lock size={18} />
                        ) : (
                          <Play className="fill-violet-600 text-violet-600" />
                        )}
                      </button>
                    );
                  })}
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </GameFrame>
  );
}

interface GameScreenProps {
  level: Level;
  progress: GameProgress;
  setProgress: Dispatch<SetStateAction<GameProgress>>;
  onBackHome: () => void;
  onShowLevels: () => void;
  onNextLevel: (levelId: number) => void;
  gameAudio: GameAudioActions;
}

function GameScreen({
  level,
  progress,
  setProgress,
  onBackHome,
  onShowLevels,
  onNextLevel,
  gameAudio,
}: GameScreenProps) {
  const [letterBank, setLetterBank] = useState<LetterTile[]>(() =>
    createLetterBank(level),
  );
  const [slots, setSlots] = useState<AnswerSlot[]>(() =>
    createAnswerSlots(level),
  );
  const [hintsUsed, setHintsUsed] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [activeClueId, setActiveClueId] = useState<string | null>(null);
  const [message, setMessage] = useState(
    "Listen carefully, then build the word.",
  );
  const [extraCluesUnlocked, setExtraCluesUnlocked] = useState(false);
  const [isWrong, setWrong] = useState(false);
  const [showExtraCluePrompt, setShowExtraCluePrompt] = useState(false);
  const [completedResult, setCompletedResult] = useState<{
    stars: number;
    reward: number;
    milestoneBonus: number;
    newAchievements: string[];
  } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const answer = normalizeAnswer(level.answer);
  const nextLevel = getNextLevel(level.id);
  const packLevels = getLevelsByPack(level.packId);
  const packLevelIndex = Math.max(
    0,
    packLevels.findIndex((packLevel) => packLevel.id === level.id),
  );
  const hasExtraClues = level.clues.length > DEFAULT_UNLOCKED_CLUE_COUNT;
  const unlockedClueCount = extraCluesUnlocked
    ? level.clues.length
    : Math.min(DEFAULT_UNLOCKED_CLUE_COUNT, level.clues.length);

  useEffect(() => {
    stopCurrentAudio();
    setLetterBank(createLetterBank(level));
    setSlots(createAnswerSlots(level));
    setHintsUsed(0);
    setElapsedSeconds(0);
    setActiveClueId(null);
    setMessage("Listen carefully, then build the word.");
    setExtraCluesUnlocked(false);
    setWrong(false);
    setShowExtraCluePrompt(false);
    setCompletedResult(null);
  }, [level]);

  useEffect(() => {
    if (completedResult) return;
    const interval = window.setInterval(
      () => setElapsedSeconds((seconds) => seconds + 1),
      1000,
    );
    return () => window.clearInterval(interval);
  }, [completedResult]);

  function stopCurrentAudio() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  async function playClue(clue: SoundClue) {
    stopCurrentAudio();
    setActiveClueId(clue.id);
    setMessage("Playing sound clue...");
    gameAudio.pauseBgForClue();

    const audioPlayed = await new Promise<boolean>((resolve) => {
      const audio = new Audio(clue.audioUrl);
      audioRef.current = audio;
      audio.onended = () => resolve(true);
      audio.onerror = () => resolve(false);
      audio.play().catch(() => resolve(false));
    });

    if (audioRef.current) {
      audioRef.current = null;
    }

    if (audioPlayed) {
      setMessage("Sound clue finished.");
      setActiveClueId(null);
      gameAudio.resumeBgAfterClue();
      return;
    }

    const fallbackText = getAudioFallbackText(clue);
    if (fallbackText) {
      await speak(fallbackText);
      setMessage("Audio file failed, so browser voice fallback was used.");
    } else {
      setMessage(
        "If you did not hear this clue, regenerate the ElevenLabs audio file.",
      );
    }

    setActiveClueId(null);
    gameAudio.resumeBgAfterClue();
  }

  async function playAllClues() {
    for (const clue of level.clues.slice(0, unlockedClueCount)) {
      await playClue(clue);
      await new Promise((resolve) => window.setTimeout(resolve, 350));
    }
  }

  function selectTile(tileId: string) {
    const targetIndex = slots.findIndex((slot) => !slot.letter && !slot.locked);
    if (targetIndex === -1) return;

    const tile = letterBank.find((item) => item.id === tileId);
    if (!tile || tile.used || tile.removed) return;

    gameAudio.playTilePlace();
    setSlots((current) =>
      current.map((slot, index) =>
        index === targetIndex ? { ...slot, letter: tile.letter, tileId } : slot,
      ),
    );
    setLetterBank((current) =>
      current.map((item) =>
        item.id === tileId ? { ...item, used: true } : item,
      ),
    );
  }

  function clearSlot(index: number) {
    const slot = slots[index];
    if (!slot || slot.locked || !slot.tileId) return;

    gameAudio.playTilePlace();
    setSlots((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { locked: false } : item,
      ),
    );
    setLetterBank((current) =>
      current.map((tile) =>
        tile.id === slot.tileId ? { ...tile, used: false } : tile,
      ),
    );
  }

  function clearUnlockedSlots() {
    const tileIds = slots
      .filter((slot) => !slot.locked && slot.tileId)
      .map((slot) => slot.tileId as string);
    setSlots((current) =>
      current.map((slot) => (slot.locked ? slot : { locked: false })),
    );
    setLetterBank((current) =>
      current.map((tile) =>
        tileIds.includes(tile.id) ? { ...tile, used: false } : tile,
      ),
    );
  }

  function spendCoins(cost: number) {
    if (progress.coins < cost) {
      setMessage(
        "Not enough gems for that hint. Complete more levels or claim the daily bonus.",
      );
      return false;
    }

    setProgress((current) => ({ ...current, coins: current.coins - cost }));
    setHintsUsed((current) => current + 1);
    return true;
  }

  function revealLetter() {
    const targetIndex = slots.findIndex(
      (slot, index) => !slot.locked && slot.letter !== answer[index],
    );
    if (targetIndex === -1) {
      setMessage("Every visible letter is already correct.");
      return;
    }
    if (!spendCoins(HINT_COSTS.revealLetter)) return;

    const correctLetter = answer[targetIndex];
    const existingSlot = slots[targetIndex];
    const usedMatchingTile = letterBank.find(
      (tile) => tile.letter === correctLetter && tile.used,
    );
    const availableTile =
      letterBank.find(
        (tile) => tile.letter === correctLetter && !tile.used && !tile.removed,
      ) ?? usedMatchingTile;

    if (!availableTile) return;

    const slotsToClear = [
      existingSlot.tileId,
      availableTile.used ? availableTile.id : undefined,
    ].filter(Boolean) as string[];

    setSlots((current) =>
      current.map((slot, index) => {
        if (index === targetIndex)
          return {
            letter: correctLetter,
            tileId: availableTile.id,
            locked: true,
          };
        if (slot.tileId && slotsToClear.includes(slot.tileId))
          return { locked: false };
        return slot;
      }),
    );

    setLetterBank((current) =>
      current.map((tile) => {
        if (tile.id === availableTile.id) return { ...tile, used: true };
        if (existingSlot.tileId && tile.id === existingSlot.tileId)
          return { ...tile, used: false };
        return tile;
      }),
    );

    setMessage("A correct letter has been locked in.");
  }

  function removeWrongLetters() {
    const removable = letterBank
      .filter((tile) => tile.origin === "decoy" && !tile.used && !tile.removed)
      .slice(0, 3);
    if (removable.length === 0) {
      setMessage("No removable decoy letters left.");
      return;
    }
    if (!spendCoins(HINT_COSTS.removeWrongLetters)) return;

    const removeIds = new Set(removable.map((tile) => tile.id));
    setLetterBank((current) =>
      current.map((tile) =>
        removeIds.has(tile.id) ? { ...tile, removed: true } : tile,
      ),
    );
    setMessage(
      `Removed ${removable.length} wrong letter${removable.length > 1 ? "s" : ""}.`,
    );
  }

  function unlockExtraClue() {
    if (!hasExtraClues || extraCluesUnlocked) return false;
    if (!spendCoins(HINT_COSTS.unlockExtraClue)) return false;
    setExtraCluesUnlocked(true);
    setMessage("Extra clue unlocked. Tap it to listen.");
    return true;
  }

  function submitAnswer() {
    if (!isAnswerComplete(slots)) {
      setMessage("Fill every slot before submitting.");
      return;
    }

    if (getGuess(slots) !== answer) {
      setWrong(true);
      gameAudio.playWrong();
      setMessage("Not quite! Tap a letter slot to remove it and try again.");
      window.setTimeout(() => setWrong(false), 420);
      setProgress((current) => ({ ...current, correctStreak: 0 }));
      return;
    }

    const stars = calculateStars(hintsUsed);
    const key = getLevelIdKey(level.id);
    const previous = progress.completed[key];
    const wasAlreadyCompleted = Boolean(previous);
    const nextStreak = wasAlreadyCompleted
      ? progress.correctStreak
      : progress.correctStreak + 1;
    const baseReward = wasAlreadyCompleted ? 0 : 10;
    const noHintBonus = !wasAlreadyCompleted && hintsUsed === 0 ? 5 : 0;
    const speedBonus = !wasAlreadyCompleted && elapsedSeconds <= 45 ? 5 : 0;
    const streakBonus =
      !wasAlreadyCompleted && nextStreak > 0 && nextStreak % 5 === 0 ? 25 : 0;
    const previousCompletedCount = Object.keys(progress.completed).length;
    const newCompletedCount = wasAlreadyCompleted
      ? previousCompletedCount
      : previousCompletedCount + 1;
    const milestoneBonus =
      !wasAlreadyCompleted &&
      newCompletedCount > 0 &&
      newCompletedCount % 5 === 0
        ? 100
        : 0;
    const reward =
      baseReward + noHintBonus + speedBonus + streakBonus + milestoneBonus;
    const completed = {
      ...progress.completed,
      [key]: {
        stars: previous ? Math.max(previous.stars, stars) : stars,
        hintsUsed: previous
          ? Math.min(previous.hintsUsed, hintsUsed)
          : hintsUsed,
        bestTimeSeconds: previous
          ? Math.min(previous.bestTimeSeconds, elapsedSeconds)
          : elapsedSeconds,
        completedAt: previous?.completedAt ?? new Date().toISOString(),
      },
    };
    const updatedBeforeAchievements: GameProgress = {
      ...progress,
      coins: progress.coins + reward,
      completed,
      correctStreak: nextStreak,
    };
    const achievements = updateAchievements(
      updatedBeforeAchievements,
      level,
      hintsUsed,
    );
    const newAchievementIds = achievements.filter(
      (achievement) => !progress.achievements.includes(achievement),
    );

    setProgress({
      ...updatedBeforeAchievements,
      achievements,
    });
    gameAudio.playCorrect();

    setCompletedResult({
      stars,
      reward,
      milestoneBonus,
      newAchievements: newAchievementIds,
    });
    setMessage("Correct!");
  }

  return (
    <GameFrame className="bg-gradient-to-b from-amber-50 via-[#fff8e7] to-lime-50">
      <div className="absolute left-[-5rem] top-[-4rem] h-40 w-40 rounded-full bg-yellow-200/70 blur-3xl" />
      <div className="absolute bottom-[-6rem] right-[-5rem] h-48 w-48 rounded-full bg-lime-300/60 blur-3xl" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-[radial-gradient(circle_at_18%_22%,rgba(255,188,66,0.45),transparent_0.55rem),radial-gradient(circle_at_82%_18%,rgba(65,198,255,0.45),transparent_0.5rem),radial-gradient(circle_at_72%_76%,rgba(236,72,153,0.35),transparent_0.45rem)]" />

      <div className="relative z-10 flex h-full flex-col px-4 py-4">
        <header className="flex items-center justify-between">
          <BackButton
            onClick={() => {
              gameAudio.playClick();
              onShowLevels();
            }}
            label="Back to levels"
          />
          <div className="text-center">
            <div className="text-xl font-black text-violet-700">
              {`Level ${level.id}`}
            </div>
            <div className="text-xs font-black uppercase tracking-[0.16em] text-violet-400">
              {level.difficulty}
            </div>
          </div>
          <CoinPill coins={progress.coins} />
        </header>

        <div className="mt-2 flex justify-center gap-2">
          {Array.from({ length: Math.min(packLevels.length, 7) }).map(
            (_, index) => (
              <div
                key={index}
                className={clsx(
                  "h-2 rounded-full transition-all",
                  index === packLevelIndex
                    ? "w-7 bg-violet-600"
                    : index < packLevelIndex
                      ? "w-3 bg-violet-400"
                      : "w-3 bg-slate-300",
                )}
              />
            ),
          )}
        </div>

        <div className="screen-scroll mt-4 flex-1 overflow-y-auto pb-3 pr-1">
          <div className="flex items-center justify-between">
            <div className="text-base font-black text-slate-900">
              Listen to the clues
            </div>
            <button
              onClick={() => {
                gameAudio.playClick();
                void playAllClues();
              }}
              className="flex items-center gap-1.5 rounded-2xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-black text-sky-700 shadow-sm transition hover:-translate-y-0.5"
            >
              <Headphones size={15} /> Play All
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {level.clues.map((clue, index) => {
              const style = CLUE_STYLES[index % CLUE_STYLES.length];
              const isExtraClue = index >= DEFAULT_UNLOCKED_CLUE_COUNT;
              const isLockedExtraClue = isExtraClue && !extraCluesUnlocked;
              const isLastOddCard =
                level.clues.length % 2 === 1 &&
                index === level.clues.length - 1;

              return (
                <button
                  key={clue.id}
                  type="button"
                  onClick={() => {
                    gameAudio.playClick();
                    if (isLockedExtraClue) {
                      setShowExtraCluePrompt(true);
                      return;
                    }
                    void playClue(clue);
                  }}
                  className={clsx(
                    "relative overflow-hidden rounded-[1.1rem] border p-2.5 text-left shadow-sm transition",
                    isLastOddCard && "col-span-2",
                    isLockedExtraClue
                      ? "border-slate-200 bg-slate-50 text-slate-400"
                      : [style.soft, style.border, "hover:-translate-y-0.5"],
                    activeClueId === clue.id && "scale-[1.01] shadow-xl",
                  )}
                  aria-label={
                    isLockedExtraClue
                      ? `Unlock ${style.label.toLowerCase()}`
                      : `Play clue ${index + 1}`
                  }
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={clsx(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-b text-white shadow-md",
                        isLockedExtraClue
                          ? "from-slate-300 to-slate-400"
                          : style.ring,
                      )}
                    >
                      {isLockedExtraClue ? (
                        <Lock size={21} />
                      ) : activeClueId === clue.id ? (
                        <Volume2 className="fill-white" size={21} />
                      ) : (
                        <Play className="fill-white" size={21} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={clsx(
                          "text-[0.68rem] font-black uppercase tracking-[0.08em]",
                          isLockedExtraClue ? "text-slate-400" : style.accent,
                        )}
                      >
                        {style.label}
                      </div>
                      <div className="mt-0.5 truncate text-[0.64rem] font-black uppercase tracking-[0.08em] text-slate-500">
                        {isLockedExtraClue ? "Locked" : "Tap to listen"}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex h-10 items-center justify-center rounded-xl bg-white/45 px-1">
                    {isLockedExtraClue ? (
                      <div className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-sm font-black text-pink-600 shadow-sm">
                        <GemIcon className="h-5 w-5" />
                        {HINT_COSTS.unlockExtraClue}
                      </div>
                    ) : (
                      <Waveform color={style.wave} />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <section className="mt-4">
            <div className="mb-2 text-sm font-black text-slate-900">
              Your Answer
            </div>
            <div
              className={clsx(
                "grid gap-1.5 rounded-[1rem] border border-slate-200 bg-white/85 p-2 shadow-inner",
                isWrong && "animate-shake border-rose-300 bg-rose-50",
              )}
              style={{
                gridTemplateColumns: `repeat(${Math.min(answer.length, 10)}, minmax(0, 1fr))`,
              }}
            >
              {slots.map((slot, index) => (
                <button
                  key={`${level.id}-slot-${index}`}
                  onClick={() => clearSlot(index)}
                  className={clsx(
                    "flex aspect-square min-h-9 items-center justify-center rounded-xl border text-lg font-black shadow-sm transition sm:text-xl",
                    slot.locked
                      ? "border-green-500 bg-gradient-to-b from-lime-300 to-green-600 text-white"
                      : slot.letter
                        ? "border-violet-200 bg-white text-violet-800"
                        : "border-slate-200 bg-slate-50 text-slate-300",
                  )}
                >
                  {slot.letter ?? ""}
                </button>
              ))}
            </div>
          </section>

          <section className="mt-3 rounded-[1.2rem] border border-slate-200 bg-white/80 p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <div className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                  Letter board
                </div>
                <div className="text-xs font-bold text-slate-500">
                  Time {formatTime(elapsedSeconds)} · Hints {hintsUsed}
                </div>
              </div>
              <button
                onClick={() => {
                  gameAudio.playClick();
                  clearUnlockedSlots();
                }}
                className="flex items-center gap-1 rounded-xl bg-slate-100 px-2 py-2 text-xs font-black text-slate-600 transition hover:bg-slate-200"
              >
                <RotateCcw size={14} /> Clear
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {letterBank.map((tile) => (
                <button
                  key={tile.id}
                  disabled={tile.used || tile.removed}
                  onClick={() => selectTile(tile.id)}
                  className={clsx(
                    "aspect-square rounded-xl border text-base font-black shadow-sm transition",
                    tile.removed &&
                      "border-slate-100 bg-slate-100 text-transparent",
                    tile.used &&
                      !tile.removed &&
                      "border-slate-100 bg-slate-50 text-slate-300",
                    !tile.used &&
                      !tile.removed &&
                      "border-green-500 bg-gradient-to-b from-lime-300 to-green-600 text-white hover:-translate-y-0.5",
                  )}
                >
                  {tile.removed ? (
                    <X className="mx-auto text-slate-300" size={14} />
                  ) : (
                    tile.letter
                  )}
                </button>
              ))}
            </div>
          </section>

          <section className="mt-3 grid grid-cols-2 gap-2">
            <HintButton
              label="Reveal Letter"
              cost={HINT_COSTS.revealLetter}
              onClick={() => {
                gameAudio.playClick();
                revealLetter();
              }}
            />
            <HintButton
              label="Remove Decoys"
              cost={HINT_COSTS.removeWrongLetters}
              onClick={() => {
                gameAudio.playClick();
                removeWrongLetters();
              }}
            />
          </section>

          {isWrong && (
            <div className="mt-3 rounded-[1.35rem] border border-rose-200 bg-rose-50 p-3 text-center shadow-sm">
              <GameAsset
                src="/images/sad-mascot.svg"
                alt="Sad mascot"
                className="mx-auto h-20 w-24 object-contain"
                width={420}
                height={360}
              />
              <div className="text-2xl font-black text-rose-500">
                Not quite!
              </div>
              <div className="text-xs font-bold text-slate-700">
                That&apos;s not the word. Try again!
              </div>
            </div>
          )}

          <div
            className={clsx(
              "mt-3 rounded-2xl border px-4 py-3 text-sm font-bold shadow-sm",
              isWrong
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-slate-200 bg-white/80 text-slate-600",
            )}
          >
            {isWrong ? "😟 Not quite! " : "💡 "}
            {message}
          </div>
        </div>

        <button
          onClick={() => {
            gameAudio.playClick();
            submitAnswer();
          }}
          className={clsx(
            "mt-2 flex w-full items-center justify-center gap-2 rounded-2xl px-6 py-4 text-lg font-black text-white transition",
            isWrong
              ? "bg-gradient-to-b from-rose-400 to-red-600 shadow-[0_6px_0_#991b1b]"
              : "bg-gradient-to-b from-lime-400 to-green-600 shadow-[0_6px_0_#15803d] hover:-translate-y-0.5 active:translate-y-1 active:shadow-[0_3px_0_#15803d]",
          )}
        >
          {isWrong ? <X /> : <Sparkles />} {isWrong ? "WRONG!" : "SUBMIT"}
        </button>
      </div>

      {showExtraCluePrompt && (
        <ExtraClueModal
          cost={HINT_COSTS.unlockExtraClue}
          onCancel={() => setShowExtraCluePrompt(false)}
          onUnlock={() => {
            if (unlockExtraClue()) setShowExtraCluePrompt(false);
          }}
        />
      )}

      {completedResult && (
        <CompletionModal
          level={level}
          result={completedResult}
          nextLevel={nextLevel}
          onHome={onBackHome}
          onNext={() => (nextLevel ? onNextLevel(nextLevel.id) : onBackHome())}
        />
      )}
    </GameFrame>
  );
}

function HintButton({
  label,
  cost,
  onClick,
  disabled,
}: {
  label: string;
  cost: number;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        "rounded-2xl border px-3 py-3 text-left text-sm font-black shadow-sm transition",
        disabled
          ? "border-slate-100 bg-slate-100 text-slate-400"
          : "border-yellow-200 bg-yellow-50 text-slate-800 hover:-translate-y-0.5",
      )}
    >
      <div className="flex items-center gap-1">
        <BadgeHelp size={15} className="text-orange-500" />
        {label}
      </div>
      <div className="mt-1 flex items-center gap-1 text-xs font-black text-pink-600">
        <GemIcon className="h-4 w-4" /> {cost}
      </div>
    </button>
  );
}

function ExtraClueModal({
  cost,
  onCancel,
  onUnlock,
}: {
  cost: number;
  onCancel: () => void;
  onUnlock: () => void;
}) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-8 backdrop-blur-[2px]">
      <div className="w-full rounded-[1.5rem] bg-white px-6 py-7 text-center shadow-2xl shadow-black/30">
        <div className="relative mx-auto mb-4 flex h-28 w-28 items-center justify-center">
          <span className="absolute left-0 top-2 text-lg text-violet-300">
            ✦
          </span>
          <span className="absolute right-1 top-7 text-lg text-yellow-500">
            ✦
          </span>
          <GemIcon className="h-24 w-24" />
        </div>
        <h2 className="text-xl font-black text-slate-900">
          Unlock Extra Clue?
        </h2>
        <p className="mx-auto mt-2 max-w-[14rem] text-sm font-semibold leading-6 text-slate-700">
          Spend gems to make the locked clue playable.
        </p>
        <button
          onClick={onUnlock}
          className="mx-auto mt-5 flex min-w-32 items-center justify-center rounded-xl bg-gradient-to-b from-pink-400 to-pink-600 px-6 py-3 text-lg font-black text-white shadow-[0_5px_0_#be185d] transition hover:-translate-y-0.5"
        >
          <GemIcon className="mr-1 h-6 w-6" /> {cost}
        </button>
        <button
          onClick={onCancel}
          className="mt-4 text-sm font-black uppercase text-slate-500 transition hover:text-slate-800"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

interface CompletionModalProps {
  level: Level;
  result: {
    stars: number;
    reward: number;
    milestoneBonus: number;
    newAchievements: string[];
  };
  nextLevel?: Level;
  onHome: () => void;
  onNext: () => void;
}

function CompletionModal({
  level,
  result,
  nextLevel,
  onHome,
  onNext,
}: CompletionModalProps) {
  const answer = normalizeAnswer(level.answer);

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-sky-200/80 p-5 backdrop-blur-sm">
      <div className="relative w-full rounded-[1.8rem] border border-white/80 bg-gradient-to-b from-white to-yellow-50 p-5 text-center shadow-2xl shadow-sky-900/25">
        <GameAsset
          src="/images/confetti.svg"
          alt=""
          className="pointer-events-none absolute inset-x-0 top-0 h-56 w-full object-cover opacity-80"
        />
        <div className="relative">
          <div className="mx-auto flex h-28 w-28 animate-float items-center justify-center">
            <GameAsset
              src="/images/trophy.svg"
              alt="Golden trophy"
              className="h-full w-full object-contain drop-shadow-xl"
            />
          </div>
          <h2 className="mt-1 text-3xl font-black text-green-600">Correct!</h2>
          <p className="text-sm font-black text-slate-800">
            You guessed the word!
          </p>

          <div className="mt-4 flex justify-center gap-1">
            {answer.split("").map((letter, index) => (
              <div
                key={`${letter}-${index}`}
                className="flex h-9 w-9 items-center justify-center rounded-md border border-green-600 bg-gradient-to-b from-lime-300 to-green-600 text-lg font-black text-white shadow-[0_3px_0_#15803d]"
              >
                {letter}
              </div>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-white/80 p-3 text-sm font-black shadow-sm">
            <div className="border-r border-slate-200 text-slate-800">
              ⭐ +{result.stars * 50}
            </div>
            <div className="flex items-center justify-center gap-1 text-pink-600">
              <GemIcon className="h-5 w-5" /> +{result.reward} Gems
            </div>
          </div>

          {result.milestoneBonus > 0 && (
            <div className="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm font-black text-violet-700">
              <GemIcon className="h-5 w-5 text-violet-500" />
              <span>5-Level Milestone — +{result.milestoneBonus} Gems!</span>
            </div>
          )}

          {result.newAchievements.length > 0 && (
            <div className="mt-3 space-y-1 text-xs font-black text-violet-700">
              {result.newAchievements.map((achievement) => (
                <div key={achievement}>
                  <Award size={13} className="mr-1 inline" />
                  {ACHIEVEMENT_LABELS[achievement] ?? achievement}
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              onClick={onHome}
              className="flex items-center justify-center gap-2 rounded-2xl bg-slate-100 px-4 py-4 font-black text-slate-700 transition hover:-translate-y-0.5"
            >
              <Home size={18} /> Home
            </button>
            <button
              onClick={onNext}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-violet-400 to-violet-700 px-4 py-4 font-black text-white shadow-[0_5px_0_#5b21b6] transition hover:-translate-y-0.5"
            >
              <Wand2 size={18} /> {nextLevel ? "Next Level" : "Finish"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
