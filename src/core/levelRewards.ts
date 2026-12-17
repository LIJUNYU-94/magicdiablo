import { LEVEL_REWARDS, RUNE_BY_ID, SET_ITEM_BY_ID, SETS } from './dataLoader';
import { appendLog } from './timeEngine';
import type { GameState, SetItemDef } from './types';

export interface LevelUpRewardSummary {
  towerStamina: number;
  cowLegs: number;
  honor: number;
  runes: { runeId: number; nameZh: string; icon: string; count: number }[];
  setItems: { id: string; nameZh: string; icon: string; count: number }[];
}

const POOL_BY_TIER: Record<'normal' | 'exceptional' | 'elite_class', SetItemDef[]> = {
  normal: SETS.filter((s) => s.tier === 'normal').flatMap((s) => s.items),
  exceptional: SETS.filter(
    (s) =>
      s.tier === 'exceptional' &&
      s.id !== 'cow_kings_leathers' &&
      s.id !== 'bul_kathos_children'
  ).flatMap((s) => s.items),
  elite_class: SETS.filter((s) => s.tier === 'elite_class').flatMap((s) => s.items),
};

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function grantLevelUpRewards(
  state: GameState,
  fromLv: number,
  toLv: number,
  nowMs = Date.now()
): { nextState: GameState; summary: LevelUpRewardSummary } {
  const runes = { ...state.runes };
  const setItems = { ...state.setItems };
  let towerGained = 0;
  let cowGained = 0;
  let honorGained = 0;
  const runeGains: Record<number, number> = {};
  const setGains: Record<string, number> = {};

  for (let lv = fromLv + 1; lv <= toLv; lv++) {
    const def = LEVEL_REWARDS[String(lv)];
    if (!def) continue;

    towerGained += def.towerStamina;
    cowGained += def.cowLegs;
    honorGained += def.honor;

    for (const fr of def.fixedRunes) {
      runes[fr.runeId] = (runes[fr.runeId] ?? 0) + fr.count;
      runeGains[fr.runeId] = (runeGains[fr.runeId] ?? 0) + fr.count;
    }

    if (def.randomRunes) {
      const { minId, maxId, count } = def.randomRunes;
      for (let i = 0; i < count; i++) {
        const rid = minId + Math.floor(Math.random() * (maxId - minId + 1));
        runes[rid] = (runes[rid] ?? 0) + 1;
        runeGains[rid] = (runeGains[rid] ?? 0) + 1;
      }
    }

    if (def.randomSets) {
      const pool = POOL_BY_TIER[def.randomSets.tier];
      if (pool.length > 0) {
        for (let i = 0; i < def.randomSets.count; i++) {
          const picked = pickRandom(pool);
          setItems[picked.id] = (setItems[picked.id] ?? 0) + 1;
          setGains[picked.id] = (setGains[picked.id] ?? 0) + 1;
        }
      }
    }
  }

  const summary: LevelUpRewardSummary = {
    towerStamina: towerGained,
    cowLegs: cowGained,
    honor: honorGained,
    runes: Object.entries(runeGains)
      .map(([rid, count]) => {
        const r = RUNE_BY_ID[Number(rid)];
        return {
          runeId: Number(rid),
          nameZh: `#${r.id} ${r.nameZh}`,
          icon: r.icon,
          count,
        };
      })
      .sort((a, b) => b.runeId - a.runeId),
    setItems: Object.entries(setGains).map(([id, count]) => {
      const it = SET_ITEM_BY_ID[id];
      return {
        id,
        nameZh: it.nameZh,
        icon: it.icon,
        count,
      };
    }),
  };

  const parts: string[] = [];
  if (towerGained > 0) parts.push(`高塔体力 +${towerGained}`);
  if (cowGained > 0) parts.push(`牛腿 +${cowGained}`);
  if (honorGained > 0) parts.push(`荣誉 +${honorGained}`);
  if (summary.runes.length > 0) {
    parts.push(
      `符文 ${summary.runes.map((r) => `${r.nameZh}×${r.count}`).join('、')}`
    );
  }
  if (summary.setItems.length > 0) {
    parts.push(
      `绿装 ${summary.setItems.map((s) => `${s.nameZh}×${s.count}`).join('、')}`
    );
  }

  const nextState: GameState = {
    ...state,
    towerStamina: state.towerStamina + towerGained,
    cowLegs: state.cowLegs + cowGained,
    honor: state.honor + honorGained,
    runes,
    setItems,
    logs: appendLog(
      state,
      'system',
      `🎉 升级至 Lv.${toLv}！获得奖励：${parts.join(' · ')}`,
      'gold',
      nowMs
    ),
  };

  return { nextState, summary };
}
