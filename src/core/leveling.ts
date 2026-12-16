import { BALANCE } from './dataLoader';
import type { Difficulty } from './types';

const XP_TABLE: number[] = BALANCE.levelCumulativeXp;

export interface LevelInfo {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number | null;
  progressPct: number;
  totalSlots: number;
  maxConcurrent: number;
  cowUnlocked: boolean;
  hellforgeUnlocked: boolean;
  title: string;
  frame: 'normal' | 'nightmare' | 'hell' | 'legend';
  unlockedDifficulties: Difficulty[];
}

export function getLevelFromXp(xp: number): number {
  let lv = 1;
  for (let i = 1; i < XP_TABLE.length; i++) {
    if (xp >= XP_TABLE[i]) {
      lv = i + 1;
    } else {
      break;
    }
  }
  return Math.min(lv, BALANCE.maxLevel);
}

export function getLevelInfo(xp: number): LevelInfo {
  const level = getLevelFromXp(xp);
  const floorXp = XP_TABLE[level - 1] ?? 0;
  const ceilXp = level < BALANCE.maxLevel ? XP_TABLE[level] : null;
  const progressPct =
    ceilXp === null
      ? 100
      : Math.max(0, Math.min(100, ((xp - floorXp) / (ceilXp - floorXp)) * 100));

  let totalSlots = 3;
  let maxConcurrent = 1;
  for (const rule of BALANCE.furnaceUnlocks) {
    if (level >= rule.minLevel) {
      totalSlots = rule.totalSlots;
      maxConcurrent = rule.maxConcurrent;
    }
  }

  let title = '庇护所见习者';
  let frame: LevelInfo['frame'] = 'normal';
  for (const t of BALANCE.titlesAndFrames) {
    if (level >= t.minLevel) {
      title = t.title;
      frame = t.frame as LevelInfo['frame'];
    }
  }

  const unlockedDifficulties: Difficulty[] = ['normal'];
  if (level >= BALANCE.difficultyUnlocks.nightmare) unlockedDifficulties.push('nightmare');
  if (level >= BALANCE.difficultyUnlocks.hell) unlockedDifficulties.push('hell');

  return {
    level,
    currentLevelXp: xp - floorXp,
    nextLevelXp: ceilXp !== null ? ceilXp - floorXp : null,
    progressPct,
    totalSlots,
    maxConcurrent,
    cowUnlocked: level >= BALANCE.featureUnlocks.cow,
    hellforgeUnlocked: level >= BALANCE.featureUnlocks.hellforge,
    title,
    frame,
    unlockedDifficulties,
  };
}
