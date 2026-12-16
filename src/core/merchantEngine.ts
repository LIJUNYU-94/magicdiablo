import {
  BALANCE,
  RUNE_BY_ID,
  RUNEWORD_BY_ID,
  SET_ITEM_BY_ID,
  SETS,
} from './dataLoader';
import { appendLog, hashSeed } from './timeEngine';
import type { GameState, RunewordInstance } from './types';

export type OrderRequirement =
  | { kind: 'set_item'; id: string; count: number }
  | { kind: 'rune'; runeId: number; count: number }
  | {
      kind: 'runeword';
      runewordId: string;
      count: number;
      requirePerfect?: boolean;
      minRolls?: Record<string, number>;
      desc?: string;
    };

export type OrderReward =
  | { kind: 'rune'; runeId: number; count: number }
  | { kind: 'set_item'; id: string; count: number };

export interface MerchantOrder {
  id: string;
  tier: 'daily' | 'common' | 'medium' | 'hard' | 'extreme';
  title: string;
  requirements: OrderRequirement[];
  rewards: OrderReward[];
  honorReward: number;
  repeatable: boolean;
}

function seededPick<T>(arr: T[], seed: number): T {
  return arr[seed % arr.length];
}

const NORMAL_SET_ITEMS = SETS.filter((s) => s.tier === 'normal').flatMap((s) => s.items);
const EXC_SET_ITEMS = SETS.filter(
  (s) => s.tier === 'exceptional' && s.id !== 'cow_kings_leathers' && s.id !== 'bul_kathos_children'
).flatMap((s) => s.items);

/** Deterministic Daily Order (refreshes 00:00, unlimited completions) */
export function generateDailyOrder(saveSeed: number, dailyKey: string): MerchantOrder {
  const s1 = hashSeed(`dailyOrder:${saveSeed}:${dailyKey}:1`);
  const s2 = hashSeed(`dailyOrder:${saveSeed}:${dailyKey}:2`);
  const mode = s1 % 3;

  if (mode === 0) {
    const item = seededPick(NORMAL_SET_ITEMS, s2);
    const rewardRuneId = 5 + (s1 % 6); // Eth(5) ~ Thul(10)
    const honor = 12 + (s2 % 10);
    return {
      id: `daily_${dailyKey}`,
      tier: 'daily',
      title: `今日特收 · ${item.nameZh}`,
      requirements: [{ kind: 'set_item', id: item.id, count: 1 }],
      rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
      honorReward: honor,
      repeatable: true,
    };
  }
  if (mode === 1) {
    const item = seededPick(NORMAL_SET_ITEMS, s2);
    const rewardRuneId = 8 + (s1 % 5); // Ral(8) ~ Sol(12)
    return {
      id: `daily_${dailyKey}`,
      tier: 'daily',
      title: `今日特收 · ${item.nameZh} ×2`,
      requirements: [{ kind: 'set_item', id: item.id, count: 2 }],
      rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
      honorReward: 20,
      repeatable: true,
    };
  }
  // Rune split order (e.g. Sol -> Ral x3)
  const highId = 10 + (s2 % 5); // Thul(10) ~ Dol(14)
  const lowId = highId - 3;
  return {
    id: `daily_${dailyKey}`,
    tier: 'daily',
    title: `今日拆符 · ${RUNE_BY_ID[highId].nameZh} 换低符`,
    requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
    rewards: [{ kind: 'rune', runeId: lowId, count: 3 }],
    honorReward: 15,
    repeatable: true,
  };
}

/** Deterministic Timed Orders (08/12/16/20h, 2~4 orders, each once per cycle) */
export function generateTimedOrders(saveSeed: number, timedKey: string): MerchantOrder[] {
  const baseSeed = hashSeed(`timedOrders:${saveSeed}:${timedKey}`);
  const count = 2 + (baseSeed % 3); // 2, 3, or 4 orders
  const orders: MerchantOrder[] = [];

  // Slot 1: Common (basic set item or rune split)
  const s1 = hashSeed(`${baseSeed}:slot1`);
  const normItem = seededPick(NORMAL_SET_ITEMS, s1);
  const r1 = 8 + (s1 % 5); // Ral ~ Sol
  orders.push({
    id: `${timedKey}_0`,
    tier: 'common',
    title: `收购 ${normItem.nameZh}`,
    requirements: [{ kind: 'set_item', id: normItem.id, count: 1 }],
    rewards: [{ kind: 'rune', runeId: r1, count: 1 }],
    honorReward: 35 + (s1 % 26),
    repeatable: false,
  });

  // Slot 2: Medium (exceptional set item or low/mid runeword)
  const s2 = hashSeed(`${baseSeed}:slot2`);
  if (s2 % 2 === 0) {
    const excItem = seededPick(EXC_SET_ITEMS, s2);
    const r2 = 16 + (s2 % 5); // Io(16) ~ Lem(20)
    orders.push({
      id: `${timedKey}_1`,
      tier: 'medium',
      title: `收购扩展绿装 · ${excItem.nameZh}`,
      requirements: [{ kind: 'set_item', id: excItem.id, count: 1 }],
      rewards: [{ kind: 'rune', runeId: r2, count: 1 }],
      honorReward: 140 + (s2 % 90),
      repeatable: false,
    });
  } else {
    orders.push({
      id: `${timedKey}_1`,
      tier: 'medium',
      title: '批量收购 · 任意精神 ×2',
      requirements: [{ kind: 'runeword', runewordId: 'spirit', count: 2, desc: '任意变量精神 ×2' }],
      rewards: [{ kind: 'rune', runeId: 22, count: 1 }], // Um
      honorReward: 220,
      repeatable: false,
    });
  }

  // Slot 3 (if count >= 3): Hard (rune combo or high-roll runeword)
  if (count >= 3) {
    const s3 = hashSeed(`${baseSeed}:slot3`);
    const pick = s3 % 3;
    if (pick === 0) {
      orders.push({
        id: `${timedKey}_2`,
        tier: 'hard',
        title: '高变量求购 · 精神 (FCR ≥ 35%)',
        requirements: [
          {
            kind: 'runeword',
            runewordId: 'spirit',
            count: 1,
            minRolls: { fcr: 35 },
            desc: '精神 (FCR ≥ 35%)',
          },
        ],
        rewards: [{ kind: 'rune', runeId: 24, count: 1 }], // Ist
        honorReward: 480,
        repeatable: false,
      });
    } else if (pick === 1) {
      orders.push({
        id: `${timedKey}_2`,
        tier: 'hard',
        title: '高变量求购 · 眼光 (冥思 ≥ 17)',
        requirements: [
          {
            kind: 'runeword',
            runewordId: 'insight',
            count: 1,
            minRolls: { meditation_aura: 17 },
            desc: '眼光 (冥思光环 17级)',
          },
        ],
        rewards: [{ kind: 'rune', runeId: 25, count: 1 }], // Gul
        honorReward: 520,
        repeatable: false,
      });
    } else {
      // High rune combo: Vex(26) + Ohm(27) -> Lo(28)
      orders.push({
        id: `${timedKey}_2`,
        tier: 'hard',
        title: '符文组合 · Vex + Ohm 换 Lo',
        requirements: [
          { kind: 'rune', runeId: 26, count: 1 },
          { kind: 'rune', runeId: 27, count: 1 },
        ],
        rewards: [{ kind: 'rune', runeId: 28, count: 1 }],
        honorReward: 600,
        repeatable: false,
      });
    }
  }

  // Slot 4 (if count >= 4): Extreme (perfect roll god order!)
  if (count >= 4) {
    const s4 = hashSeed(`${baseSeed}:slot4`);
    if (s4 % 2 === 0) {
      orders.push({
        id: `${timedKey}_3`,
        tier: 'extreme',
        title: '★ 极端神单 · 满变精神 (35/112/8)',
        requirements: [
          {
            kind: 'runeword',
            runewordId: 'spirit',
            count: 1,
            requirePerfect: true,
            desc: '精神 满变 (35/112/8)',
          },
        ],
        rewards: [{ kind: 'rune', runeId: 30, count: 1 }], // Ber!
        honorReward: 1500,
        repeatable: false,
      });
    } else {
      orders.push({
        id: `${timedKey}_3`,
        tier: 'extreme',
        title: '★ 极端神单 · 满变橡树之心 (40全抗)',
        requirements: [
          {
            kind: 'runeword',
            runewordId: 'heart_of_the_oak',
            count: 1,
            requirePerfect: true,
            desc: '橡树之心 满变 (40全抗)',
          },
        ],
        rewards: [{ kind: 'rune', runeId: 31, count: 1 }], // Jah!
        honorReward: 1500,
        repeatable: false,
      });
    }
  }

  return orders;
}

function matchesRunewordReq(
  inst: RunewordInstance,
  req: Extract<OrderRequirement, { kind: 'runeword' }>
): boolean {
  if (inst.locked) return false;
  if (inst.runewordId !== req.runewordId) return false;
  if (req.requirePerfect && !inst.isPerfect) return false;
  if (req.minRolls) {
    for (const [k, minVal] of Object.entries(req.minRolls)) {
      if ((inst.rolls[k] ?? -Infinity) < minVal) return false;
    }
  }
  return true;
}

export function canFulfillOrder(state: GameState, order: MerchantOrder): boolean {
  if (!order.repeatable && state.completedTimedOrderIds.includes(order.id)) {
    return false;
  }
  for (const req of order.requirements) {
    if (req.kind === 'set_item') {
      if ((state.setItems[req.id] ?? 0) < req.count) return false;
    } else if (req.kind === 'rune') {
      if ((state.runes[req.runeId] ?? 0) < req.count) return false;
    } else {
      const matched = state.runewords.filter((rw) => matchesRunewordReq(rw, req));
      if (matched.length < req.count) return false;
    }
  }
  return true;
}

export function fulfillOrder(
  state: GameState,
  order: MerchantOrder,
  nowMs = Date.now()
): GameState | null {
  if (!canFulfillOrder(state, order)) return null;

  const setItems = { ...state.setItems };
  const runes = { ...state.runes };
  let runewords = [...state.runewords];

  for (const req of order.requirements) {
    if (req.kind === 'set_item') {
      setItems[req.id] = (setItems[req.id] ?? 0) - req.count;
    } else if (req.kind === 'rune') {
      runes[req.runeId] = (runes[req.runeId] ?? 0) - req.count;
    } else {
      let toRemove = req.count;
      runewords = runewords.filter((rw) => {
        if (toRemove > 0 && matchesRunewordReq(rw, req)) {
          toRemove -= 1;
          return false;
        }
        return true;
      });
    }
  }

  const rewardTexts: string[] = [];
  for (const rew of order.rewards) {
    if (rew.kind === 'rune') {
      runes[rew.runeId] = (runes[rew.runeId] ?? 0) + rew.count;
      const r = RUNE_BY_ID[rew.runeId];
      rewardTexts.push(`${r.nameZh}(#${r.id}) ×${rew.count}`);
    } else {
      setItems[rew.id] = (setItems[rew.id] ?? 0) + rew.count;
      rewardTexts.push(`${SET_ITEM_BY_ID[rew.id].nameZh} ×${rew.count}`);
    }
  }

  const completedTimedOrderIds = order.repeatable
    ? state.completedTimedOrderIds
    : [...state.completedTimedOrderIds, order.id];

  return {
    ...state,
    setItems,
    runes,
    runewords,
    honor: state.honor + order.honorReward,
    completedTimedOrderIds,
    logs: appendLog(
      state,
      'merchant',
      `商人交易完成【${order.title}】：获得 ${rewardTexts.join(' + ')} 及 +${order.honorReward} 荣誉`,
      order.tier === 'extreme' ? 'bonus' : 'gold',
      nowMs
    ),
  };
}

export function buyBulKathosItem(
  state: GameState,
  setItemId: string,
  priceHonor = BALANCE.honor.bulKathosPrice,
  nowMs = Date.now()
): GameState | null {
  if (state.honor < priceHonor) return null;
  const item = SET_ITEM_BY_ID[setItemId];
  if (!item) return null;

  return {
    ...state,
    honor: state.honor - priceHonor,
    setItems: {
      ...state.setItems,
      [setItemId]: (state.setItems[setItemId] ?? 0) + 1,
    },
    logs: appendLog(
      state,
      'merchant',
      `荣誉兑换成功：消耗 ${priceHonor.toLocaleString()} 荣誉获得【${item.nameZh}】！`,
      'bonus',
      nowMs
    ),
  };
}

