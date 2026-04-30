import data from './puzzles.json';
import type { Level, Pack } from '@/types/game';

export const packs = data.packs as Pack[];
export const levels = data.levels as Level[];

export const levelsById = new Map(levels.map((level) => [level.id, level]));

export function getLevelsByPack(packId: string) {
  return levels.filter((level) => level.packId === packId);
}

export function getPackForLevel(level: Level) {
  return packs.find((pack) => pack.id === level.packId);
}

export function getNextLevel(currentLevelId: number) {
  return levels.find((level) => level.id === currentLevelId + 1);
}

export function getFirstUncompletedLevel(completed: Record<string, unknown>) {
  return levels.find((level) => !completed[String(level.id)]) ?? levels[levels.length - 1];
}
