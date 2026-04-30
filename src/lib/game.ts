import type { AnswerSlot, LetterTile, Level } from "@/types/game";

export const INITIAL_COINS = 100;

export const HINT_COSTS = {
  revealLetter: 25,
  removeWrongLetters: 20,
  unlockExtraClue: 15,
} as const;

export function normalizeAnswer(answer: string) {
  return answer.replace(/[^a-zA-Z]/g, "").toUpperCase();
}

export function shuffle<T>(items: T[]) {
  const array = [...items];

  for (let index = array.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [array[index], array[swapIndex]] = [array[swapIndex], array[index]];
  }

  return array;
}

export function createLetterBank(level: Level): LetterTile[] {
  const answerLetters = normalizeAnswer(level.answer)
    .split("")
    .map((letter, index) => ({
      id: `${level.id}-answer-${index}-${letter}`,
      letter,
      used: false,
      removed: false,
      origin: "answer" as const,
    }));

  const decoyLetters = level.decoys
    .toUpperCase()
    .split("")
    .map((letter, index) => ({
      id: `${level.id}-decoy-${index}-${letter}`,
      letter,
      used: false,
      removed: false,
      origin: "decoy" as const,
    }));

  return shuffle([...answerLetters, ...decoyLetters]);
}

export function createAnswerSlots(level: Level): AnswerSlot[] {
  return normalizeAnswer(level.answer)
    .split("")
    .map(() => ({ locked: false }));
}

export function getGuess(slots: AnswerSlot[]) {
  return slots.map((slot) => slot.letter ?? "").join("");
}

export function isAnswerComplete(slots: AnswerSlot[]) {
  return slots.every((slot) => Boolean(slot.letter));
}

export function calculateStars(hintsUsed: number) {
  if (hintsUsed === 0) return 3;
  if (hintsUsed === 1) return 2;
  return 1;
}

export function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function getLevelIdKey(levelId: number) {
  return String(levelId);
}

export function getPackProgress(
  packLevelIds: number[],
  completed: Record<string, unknown>,
) {
  const completedCount = packLevelIds.filter(
    (levelId) => completed[getLevelIdKey(levelId)],
  ).length;
  return {
    completedCount,
    totalCount: packLevelIds.length,
    ratio: packLevelIds.length === 0 ? 0 : completedCount / packLevelIds.length,
  };
}
