import { ASSETS, RUNEWORD_BY_ID, RUNEWORDS, SETS } from './dataLoader';
import { getLevelFromXp } from './leveling';
import type { GameState, RunewordAlbumRecord, SetAlbumRecord } from './types';

export type MedalTier = 'silver' | 'gold' | 'platinum' | 'diamond';

export interface MedalDef {
  id: string;
  tier: MedalTier;
  title: string;
  subtitle: string;
  icon: string;
  runewordId?: string;
}

export interface EvaluatedMedal extends MedalDef {
  unlocked: boolean;
  progressText: string;
  hasWarehousePerfect?: boolean;
}

export interface MedalSnapshot {
  level: number;
  setAlbum: Record<string, SetAlbumRecord>;
  runewordAlbum: Record<string, RunewordAlbumRecord>;
  warehouseRunewords?: GameState['runewords'];
}

const NORMAL_SET_IDS = SETS.filter((s) => s.tier === 'normal').map((s) => s.id);
const EXCEPTIONAL_SET_IDS = SETS.filter((s) => s.tier === 'exceptional').map((s) => s.id);
const ELITE_CLASS_SETS = SETS.filter((s) => s.tier === 'elite_class');

const PLATINUM_PERFECT_RW_IDS = [
  // Classic large-variable normal/mid runewords
  'spirit',
  'insight',
  'call_to_arms',
  'mosaic',
  'vigilance',
  'ritual',
  'coven',
  'flickering_flame',
  'unbending_will',
  'obedience',
  'oath',
  // High-rune (28#+) single-variable runewords
  'enigma',
  'dragon',
  'eternity',
  'famine',
  'hand_of_justice',
  'wind',
  'wrath',
  'metamorphosis',
];

const DIAMOND_PERFECT_RW_IDS = [
  // High-rune (28#+) multi-variable runewords
  'dream',
  'phoenix',
  'grief',
  'brand',
  'obsession',
  'plague',
  'doom',
  'infinity',
  'last_wish',
  'beast',
  'ice',
  'mist',
  'pride',
  'breath_of_the_dying',
  'bramble',
  'void',
  'fortitude',
  'faith',
];

export const ALL_PERFECT_MEDAL_RW_IDS = new Set([
  ...PLATINUM_PERFECT_RW_IDS,
  ...DIAMOND_PERFECT_RW_IDS,
]);

export function evaluateMedals(snap: MedalSnapshot): EvaluatedMedal[] {
  const results: EvaluatedMedal[] = [];

  // 1. SILVER MEDALS (10)
  const normalOwned = NORMAL_SET_IDS.filter((id) => Boolean(snap.setAlbum[id])).length;
  results.push({
    id: 'silver_normal_sets',
    tier: 'silver',
    title: '基础绿装全齐',
    subtitle: '全部 17 套基础绿装入册',
    icon: SETS.find((s) => s.id === 'sigons_complete_steel')?.items[0]?.icon ?? ASSETS.ui.app_icon,
    unlocked: normalOwned >= NORMAL_SET_IDS.length,
    progressText: `${normalOwned}/${NORMAL_SET_IDS.length}`,
  });

  const excOwned = EXCEPTIONAL_SET_IDS.filter((id) => Boolean(snap.setAlbum[id])).length;
  results.push({
    id: 'silver_exceptional_sets',
    tier: 'silver',
    title: '扩展绿装全齐',
    subtitle: '全部 9 套扩展绿装入册',
    icon: SETS.find((s) => s.id === 'the_disciple')?.items[0]?.icon ?? ASSETS.ui.app_icon,
    unlocked: excOwned >= EXCEPTIONAL_SET_IDS.length,
    progressText: `${excOwned}/${EXCEPTIONAL_SET_IDS.length}`,
  });

  for (const s of ELITE_CLASS_SETS) {
    const unlocked = Boolean(snap.setAlbum[s.id]);
    results.push({
      id: `silver_elite_${s.id}`,
      tier: 'silver',
      title: `${s.nameZh}`,
      subtitle: '精华职业套装入册',
      icon: s.items[0]?.icon ?? ASSETS.ui.app_icon,
      unlocked,
      progressText: unlocked ? '已达成' : '未入册',
    });
  }

  // 2. GOLD MEDAL (1)
  const totalSetsOwned = SETS.filter((s) => Boolean(snap.setAlbum[s.id])).length;
  results.push({
    id: 'gold_all_sets',
    tier: 'gold',
    title: '绿装全图鉴制霸',
    subtitle: `全部 ${SETS.length} 套绿色套装入册`,
    icon: SETS.find((s) => s.id === 'tal_rashas_wrappings')?.items[0]?.icon ?? ASSETS.ui.app_icon,
    unlocked: totalSetsOwned >= SETS.length,
    progressText: `${totalSetsOwned}/${SETS.length}`,
  });

  // 3. PLATINUM MEDALS (21)
  results.push({
    id: 'platinum_lv99',
    tier: 'platinum',
    title: '庇护所传奇 · Lv.99',
    subtitle: '角色等级达到 99 级满级',
    icon: ASSETS.ui.app_icon,
    unlocked: snap.level >= 99,
    progressText: `Lv.${snap.level}/99`,
  });

  const totalRwOwned = RUNEWORDS.filter((rw) => Boolean(snap.runewordAlbum[rw.id])).length;
  results.push({
    id: 'platinum_all_runewords',
    tier: 'platinum',
    title: '符文之语全制霸',
    subtitle: `全部 ${RUNEWORDS.length} 个符文之语入册`,
    icon: ASSETS.resources.hellforge_hammer,
    unlocked: totalRwOwned >= RUNEWORDS.length,
    progressText: `${totalRwOwned}/${RUNEWORDS.length}`,
  });

  for (const rwId of PLATINUM_PERFECT_RW_IDS) {
    const rw = RUNEWORD_BY_ID[rwId];
    if (!rw) continue;
    const rec = snap.runewordAlbum[rwId];
    const perfCount = rec?.collection.filter((c) => c.isPerfect).length ?? 0;
    const unlocked = perfCount > 0;
    const hasWhPerf = Boolean(
      snap.warehouseRunewords?.some((w) => w.runewordId === rwId && w.isPerfect)
    );
    results.push({
      id: `platinum_rw_${rwId}`,
      tier: 'platinum',
      title: `满变 · ${rw.nameZh}`,
      subtitle: `${rw.nameEn} 满变入册`,
      icon: rw.icon,
      runewordId: rwId,
      unlocked,
      progressText: unlocked ? `满变 ×${perfCount}` : hasWhPerf ? '仓库有极品' : '未点亮',
      hasWarehousePerfect: hasWhPerf,
    });
  }

  // 4. DIAMOND MEDALS (18)
  for (const rwId of DIAMOND_PERFECT_RW_IDS) {
    const rw = RUNEWORD_BY_ID[rwId];
    if (!rw) continue;
    const rec = snap.runewordAlbum[rwId];
    const perfCount = rec?.collection.filter((c) => c.isPerfect).length ?? 0;
    const unlocked = perfCount > 0;
    const hasWhPerf = Boolean(
      snap.warehouseRunewords?.some((w) => w.runewordId === rwId && w.isPerfect)
    );
    results.push({
      id: `diamond_rw_${rwId}`,
      tier: 'diamond',
      title: `满变 · ${rw.nameZh}`,
      subtitle: `${rw.nameEn} 高符多变量满变入册`,
      icon: rw.icon,
      runewordId: rwId,
      unlocked,
      progressText: unlocked ? `满变 ×${perfCount}` : hasWhPerf ? '仓库有极品' : '未点亮',
      hasWarehousePerfect: hasWhPerf,
    });
  }

  return results;
}

export function evaluateStateMedals(state: GameState): EvaluatedMedal[] {
  return evaluateMedals({
    level: getLevelFromXp(state.xp),
    setAlbum: state.setAlbum,
    runewordAlbum: state.runewordAlbum,
    warehouseRunewords: state.runewords,
  });
}

export const MEDAL_TIER_META: Record<
  MedalTier,
  { label: string; emoji: string; color: string; bg: string; border: string }
> = {
  silver: {
    label: '白银荣誉',
    emoji: '🥈',
    color: '#d6e2f0',
    bg: 'rgba(176, 196, 222, 0.10)',
    border: '#9eb2c9',
  },
  gold: {
    label: '黄金荣誉',
    emoji: '🥇',
    color: '#ffd86b',
    bg: 'rgba(255, 208, 70, 0.13)',
    border: '#e6b83a',
  },
  platinum: {
    label: '白金荣誉',
    emoji: '💠',
    color: '#9ee8ff',
    bg: 'rgba(120, 220, 255, 0.12)',
    border: '#63d2ff',
  },
  diamond: {
    label: '钻石荣誉',
    emoji: '💎',
    color: '#e5b8ff',
    bg: 'rgba(198, 128, 255, 0.14)',
    border: '#c77dff',
  },
};
