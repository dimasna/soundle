export type ClueType =
  | "word-part"
  | "sound-effect"
  | "description"
  | "association";
export type Difficulty = "starter" | "easy" | "medium" | "hard";

export interface SoundClue {
  id: string;
  type: ClueType;
  audioUrl: string;
  text?: string;
  prompt?: string;
  durationSeconds?: number;
}

export interface Level {
  id: number;
  packId: string;
  answer: string;
  category: string;
  difficulty: Difficulty;
  hint: string;
  decoys: string;
  clues: SoundClue[];
}

export interface Pack {
  id: string;
  title: string;
  description: string;
  theme: string;
  color: string;
}

export interface CompletedLevel {
  stars: number;
  hintsUsed: number;
  bestTimeSeconds: number;
  completedAt: string;
}

export interface GameProgress {
  coins: number;
  completed: Record<string, CompletedLevel>;
  correctStreak: number;
  achievements: string[];
  dailyBonusClaimedOn?: string;
}

export interface LetterTile {
  id: string;
  letter: string;
  used: boolean;
  removed: boolean;
  origin: "answer" | "decoy";
}

export interface AnswerSlot {
  letter?: string;
  tileId?: string;
  locked: boolean;
}
