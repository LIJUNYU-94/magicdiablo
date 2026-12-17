import {
  ALL_SET_ITEMS,
  BALANCE,
  RUNE_BY_ID,
  SET_BY_ID,
  SET_ITEM_PARENT,
  SETS,
} from './dataLoader';
import { getLevelFromXp } from './leveling';
import { appendLog } from './timeEngine';
import type { Difficulty, DropOutcome, GameState, SetItemDef } from './types';

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getBonusChance(level: number): number {
  return BALANCE.dropRates.bonusBaseChance + level * BALANCE.dropRates.bonusPerLevel;
}

function getLevelRarityFactor(level: number): number {
  return 1 + (level - 1) * BALANCE.dropRates.levelRaritySlope;
}

const NORMAL_SET_ITEMS: SetItemDef[] = SETS.filter((s) => s.tier === 'normal').flatMap(
  (s) => s.items
);
const COW_KING_ITEMS: SetItemDef[] = SET_BY_ID['cow_kings_leathers'].items;
const EXCEPTIONAL_DROP_ITEMS: SetItemDef[] = SETS.filter(
  (s) =>
    s.tier === 'exceptional' &&
    s.id !== 'cow_kings_leathers' &&
    s.id !== 'bul_kathos_children'
).flatMap((s) => s.items);
const EXCLUDED_COW_ELITE = new Set(BALANCE.dropRates.cowLevel.excludedEliteInCow);
const COW_ELITE_ITEMS: SetItemDef[] = SETS.filter((s) => s.tier === 'elite_class')
  .flatMap((s) => s.items)
  .filter((it) => !EXCLUDED_COW_ELITE.has(it.id));
const ALL_NON_COW_KING_SET_ITEMS: SetItemDef[] = ALL_SET_ITEMS.filter(
  (it) => SET_ITEM_PARENT[it.id].id !== 'cow_kings_leathers'
);

function rollCowSetItem(difficulty: Difficulty, level: number, isBonus: boolean): DropOutcome {
  const factor = getLevelRarityFactor(level);
  const cowKingChance = BALANCE.dropRates.cowLevel.cowKingChance[difficulty] * Math.min(1.4, factor);

  if (Math.random() < cowKingChance) {
    const it = pickRandom(COW_KING_ITEMS);
    return {
      kind: 'set_item',
      id: it.id,
      nameZh: it.nameZh,
      nameEn: it.nameEn,
      icon: it.icon,
      isBonus,
      isRare: true,
      tierLabel: '牛魔王专属',
    };
  }

  const w = BALANCE.dropRates.cowLevel.tierWeights[difficulty];
  const wNorm = w.normal;
  const wExc = w.exceptional * factor;
  const eliteLevelBoost = 1 + Math.max(0, level - 51) * 0.026;
  const wElite = w.elite_partial * eliteLevelBoost;
  const roll = Math.random() * (wNorm + wExc + wElite);

  let picked: SetItemDef;
  let isRare = false;
  let tierLabel = '基础绿装';
  if (roll < wNorm) {
    picked = pickRandom(NORMAL_SET_ITEMS);
  } else if (roll < wNorm + wExc) {
    picked = pickRandom(EXCEPTIONAL_DROP_ITEMS);
    tierLabel = '扩展绿装';
    isRare = difficulty === 'nightmare';
  } else {
    picked = pickRandom(COW_ELITE_ITEMS);
    tierLabel = '精华绿装';
    isRare = true;
  }

  return {
    kind: 'set_item',
    id: picked.id,
    nameZh: picked.nameZh,
    nameEn: picked.nameEn,
    icon: picked.icon,
    isBonus,
    isRare,
    tierLabel,
  };
}

function rollCowBonusRune(difficulty: Difficulty, level: number): DropOutcome {
  const maxId = BALANCE.dropRates.cowLevel.bonusRuneMaxId[difficulty];
  const baseDecay = BALANCE.dropRates.cowLevel.bonusRuneDecayBase[difficulty];
  const decay = Math.min(0.8, baseDecay + (level - 1) * 0.0004);

  const weights: number[] = [];
  let sum = 0;
  for (let id = 1; id <= maxId; id++) {
    const wt = Math.pow(decay, id - 1);
    weights.push(wt);
    sum += wt;
  }

  let r = Math.random() * sum;
  let chosenId = 1;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      chosenId = i + 1;
      break;
    }
  }

  const rune = RUNE_BY_ID[chosenId];
  return {
    kind: 'rune',
    id: String(rune.id),
    nameZh: `${rune.nameZh} (#${rune.id})`,
    nameEn: rune.nameEn,
    icon: rune.icon,
    isBonus: true,
    isRare: chosenId >= 20,
    tierLabel: chosenId >= 25 ? '牛场极品高符' : chosenId >= 20 ? '牛场高阶符文' : '牛场 Bonus 符文',
  };
}

function rollCountessRune(difficulty: Difficulty, level: number, isBonus: boolean): DropOutcome {
  const maxId = BALANCE.dropRates.countess.maxRuneId[difficulty];
  const baseDecay = BALANCE.dropRates.countess.decayBase[difficulty];
  // Higher player level gently flattens decay so higher runes drop more often
  const slope = difficulty === 'hell' ? 0.00065 : 0.0005;
  const decay = Math.min(0.88, baseDecay + (level - 1) * slope);

  const weights: number[] = [];
  let sum = 0;
  for (let id = 1; id <= maxId; id++) {
    const wt = Math.pow(decay, id - 1);
    weights.push(wt);
    sum += wt;
  }

  let r = Math.random() * sum;
  let chosenId = 1;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      chosenId = i + 1;
      break;
    }
  }

  const rune = RUNE_BY_ID[chosenId];
  return {
    kind: 'rune',
    id: String(rune.id),
    nameZh: `${rune.nameZh} (#${rune.id})`,
    nameEn: rune.nameEn,
    icon: rune.icon,
    isBonus,
    isRare: chosenId >= 20,
    tierLabel: chosenId >= 20 ? '高阶符文' : '符文',
  };
}

export function runCowSweep(
  state: GameState,
  difficulty: Difficulty,
  times: number,
  nowMs = Date.now()
): { nextState: GameState; drops: DropOutcome[]; xpGained: number } {
  const actual = Math.min(times, state.cowLegs);
  if (actual <= 0) return { nextState: state, drops: [], xpGained: 0 };

  const level = getLevelFromXp(state.xp);
  const bonusChance = getBonusChance(level);
  const next: GameState = {
    ...state,
    cowLegs: state.cowLegs - actual,
    cowLegLastTickAt:
      state.cowLegs >= BALANCE.stamina.cowLegMax ? nowMs : state.cowLegLastTickAt,
    setItems: { ...state.setItems },
    runes: { ...state.runes },
    logs: [...state.logs],
  };

  const drops: DropOutcome[] = [];
  for (let i = 0; i < actual; i++) {
    const mainDrop = rollCowSetItem(difficulty, level, false);
    drops.push(mainDrop);
    next.setItems[mainDrop.id] = (next.setItems[mainDrop.id] ?? 0) + 1;

    if (Math.random() < bonusChance) {
      if (Math.random() < BALANCE.dropRates.cowLevel.bonusRuneChance) {
        const bRune = rollCowBonusRune(difficulty, level);
        drops.push(bRune);
        const brid = Number(bRune.id);
        next.runes[brid] = (next.runes[brid] ?? 0) + 1;
      } else {
        const bonus = rollCowSetItem(difficulty, level, true);
        drops.push(bonus);
        next.setItems[bonus.id] = (next.setItems[bonus.id] ?? 0) + 1;
      }
    }
  }

  const xpGained = BALANCE.xpRewards.daily.cow[difficulty] * actual;
  next.xp += xpGained;

  const setCount = drops.filter((d) => d.kind === 'set_item').length;
  const runeCount = drops.filter((d) => d.kind === 'rune').length;
  const bonusCount = drops.filter((d) => d.isBonus).length;
  const rareNames = drops.filter((d) => d.isRare).map((d) => d.nameZh);
  const rareNote = rareNames.length > 0 ? `（稀有：${rareNames.join('、')}）` : '';
  const lootSummary =
    runeCount > 0 ? `${setCount} 件绿装 + ${runeCount} 颗符文` : `${setCount} 件绿装`;
  next.logs = appendLog(
    next,
    'drop',
    `奶牛关(${difficulty}) 扫荡 ×${actual}：获得 ${lootSummary}${bonusCount > 0 ? ` [Bonus ×${bonusCount}]` : ''}${rareNote} +${xpGained} EXP`,
    rareNames.length > 0 ? 'bonus' : 'green',
    nowMs
  );

  return { nextState: next, drops, xpGained };
}

export function runCountessChallenge(
  state: GameState,
  difficulty: Difficulty,
  times: number,
  nowMs = Date.now()
): { nextState: GameState; drops: DropOutcome[]; xpGained: number } {
  const actual = Math.min(times, state.towerStamina);
  if (actual <= 0) return { nextState: state, drops: [], xpGained: 0 };

  const level = getLevelFromXp(state.xp);
  const bonusChance = getBonusChance(level);
  const next: GameState = {
    ...state,
    towerStamina: state.towerStamina - actual,
    towerLastTickAt:
      state.towerStamina >= BALANCE.stamina.towerMax ? nowMs : state.towerLastTickAt,
    runes: { ...state.runes },
    setItems: { ...state.setItems },
    logs: [...state.logs],
  };

  const drops: DropOutcome[] = [];
  for (let i = 0; i < actual; i++) {
    const mainDrop = rollCountessRune(difficulty, level, false);
    drops.push(mainDrop);
    const rid = Number(mainDrop.id);
    next.runes[rid] = (next.runes[rid] ?? 0) + 1;

    if (Math.random() < bonusChance) {
      // Bonus: 65% extra rune, 35% TC-restricted green set item (normal; nightmare allows exceptional)
      if (Math.random() < 0.65) {
        const bRune = rollCountessRune(difficulty, level, true);
        drops.push(bRune);
        const brid = Number(bRune.id);
        next.runes[brid] = (next.runes[brid] ?? 0) + 1;
      } else {
        const pool =
          difficulty === 'normal'
            ? NORMAL_SET_ITEMS
            : Math.random() < 0.78
              ? NORMAL_SET_ITEMS
              : EXCEPTIONAL_DROP_ITEMS;
        const picked = pickRandom(pool);
        drops.push({
          kind: 'set_item',
          id: picked.id,
          nameZh: picked.nameZh,
          nameEn: picked.nameEn,
          icon: picked.icon,
          isBonus: true,
          isRare: SET_ITEM_PARENT[picked.id].tier !== 'normal',
          tierLabel: '高塔 Bonus',
        });
        next.setItems[picked.id] = (next.setItems[picked.id] ?? 0) + 1;
      }
    }
  }

  const xpGained = BALANCE.xpRewards.daily.countess[difficulty] * actual;
  next.xp += xpGained;

  const highRunes = drops.filter((d) => d.kind === 'rune' && d.isRare).map((d) => d.nameZh);
  next.logs = appendLog(
    next,
    'drop',
    `女伯爵(${difficulty}) 挑战 ×${actual}：获得 ${drops.length} 件战利品${highRunes.length ? `（高符：${highRunes.join('、')}）` : ''} +${xpGained} EXP`,
    highRunes.length > 0 ? 'bonus' : 'orange',
    nowMs
  );

  return { nextState: next, drops, xpGained };
}

export function runHellforgeClaim(
  state: GameState,
  difficulty: Difficulty,
  nowMs = Date.now()
): { nextState: GameState; drops: DropOutcome[]; xpGained: number } {
  if (nowMs < state.hellforgeReadyAt) {
    return { nextState: state, drops: [], xpGained: 0 };
  }

  const level = getLevelFromXp(state.xp);
  const bonusChance = getBonusChance(level);
  const [minId, maxId] = BALANCE.dropRates.hellforge.runeRange[difficulty];
  const chosenId = minId + Math.floor(Math.random() * (maxId - minId + 1));
  const rune = RUNE_BY_ID[chosenId];

  const next: GameState = {
    ...state,
    hellforgeReadyAt: nowMs + BALANCE.stamina.hellforgeCooldownSeconds * 1000,
    runes: { ...state.runes, [chosenId]: (state.runes[chosenId] ?? 0) + 1 },
    setItems: { ...state.setItems },
    logs: [...state.logs],
  };

  const drops: DropOutcome[] = [
    {
      kind: 'rune',
      id: String(rune.id),
      nameZh: `${rune.nameZh} (#${rune.id})`,
      nameEn: rune.nameEn,
      icon: rune.icon,
      isBonus: false,
      isRare: chosenId >= 20,
      tierLabel: '地狱熔炉',
    },
  ];

  // Bonus: extra rune or ANY non-Cow-King set item (including Bul-Kathos & elite class!)
  if (Math.random() < bonusChance) {
    if (Math.random() < BALANCE.dropRates.hellforge.bonusSetChance) {
      const factor = getLevelRarityFactor(level);
      const r = Math.random();
      let picked: SetItemDef;
      if (r < 0.008 * factor) {
        picked = pickRandom(SET_BY_ID['bul_kathos_children'].items);
      } else if (r < 0.08 * factor) {
        picked = pickRandom(ALL_NON_COW_KING_SET_ITEMS);
      } else {
        picked = pickRandom([...NORMAL_SET_ITEMS, ...EXCEPTIONAL_DROP_ITEMS]);
      }
      next.setItems[picked.id] = (next.setItems[picked.id] ?? 0) + 1;
      drops.push({
        kind: 'set_item',
        id: picked.id,
        nameZh: picked.nameZh,
        nameEn: picked.nameEn,
        icon: picked.icon,
        isBonus: true,
        isRare: SET_ITEM_PARENT[picked.id].tier !== 'normal',
        tierLabel: '熔炉 Bonus',
      });
    } else {
      const bId = minId + Math.floor(Math.random() * (maxId - minId + 1));
      const bRune = RUNE_BY_ID[bId];
      next.runes[bId] = (next.runes[bId] ?? 0) + 1;
      drops.push({
        kind: 'rune',
        id: String(bRune.id),
        nameZh: `${bRune.nameZh} (#${bRune.id})`,
        nameEn: bRune.nameEn,
        icon: bRune.icon,
        isBonus: true,
        isRare: bId >= 20,
        tierLabel: '熔炉 Bonus',
      });
    }
  }

  const xpGained = BALANCE.xpRewards.daily.hellforge[difficulty];
  next.xp += xpGained;
  next.logs = appendLog(
    next,
    'drop',
    `敲击地狱熔炉(${difficulty})：获得 ${drops.map((d) => d.nameZh).join(' + ')} +${xpGained} EXP`,
    drops.some((d) => d.isBonus || d.isRare) ? 'bonus' : 'gold',
    nowMs
  );

  return { nextState: next, drops, xpGained };
}

