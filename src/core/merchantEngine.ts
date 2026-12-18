import {
  BALANCE,
  RUNE_BY_ID,
  RUNEWORD_BY_ID,
  RUNEWORDS,
  SET_ITEM_BY_ID,
  SETS,
} from './dataLoader';
import { appendLog, hashSeed } from './timeEngine';
import type { GameState, RunewordInstance } from './types';

export type MerchantBracket = 'low' | 'mid' | 'high';

export function getMerchantBracket(level: number): MerchantBracket {
  if (level < 30) return 'low';
  if (level < 60) return 'mid';
  return 'high';
}

export const MERCHANT_BRACKET_LABEL: Record<MerchantBracket, string> = {
  low: '新手档 · Lv.1~29',
  mid: '中期档 · Lv.30~59',
  high: '后期档 · Lv.60~99',
};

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
const ELITE_SET_ITEMS = SETS.filter((s) => s.tier === 'elite_class').flatMap((s) => s.items);

const LOW_RWS = RUNEWORDS.filter((rw) => Math.max(...rw.runeIds) <= 12).map((rw) => rw.id);
const LOW_MID_RWS = RUNEWORDS.filter((rw) => Math.max(...rw.runeIds) <= 15).map((rw) => rw.id);
const MID_RWS = RUNEWORDS.filter((rw) => {
  const mx = Math.max(...rw.runeIds);
  return mx >= 13 && mx <= 20;
}).map((rw) => rw.id);
const MID_PLUS_RWS = RUNEWORDS.filter((rw) => {
  const mx = Math.max(...rw.runeIds);
  return mx >= 15 && mx <= 22;
}).map((rw) => rw.id);
const UPPER_RWS = RUNEWORDS.filter((rw) => {
  const mx = Math.max(...rw.runeIds);
  return mx >= 21 && mx <= 26;
}).map((rw) => rw.id);

interface RollOrderTemplate {
  rwId: string;
  minRolls: Record<string, number>;
  desc: string;
  rewards: OrderReward[];
  honor: number;
}

// Lv.1~29: Low-cost approachable high-roll orders (strictly profitable!)
const LOW_HIGH_ROLL_TEMPLATES: RollOrderTemplate[] = [
  { rwId: 'spirit', minRolls: { fcr: 32 }, desc: '精神 (FCR ≥ 32%)', rewards: [{ kind: 'rune', runeId: 21, count: 1 }], honor: 240 },
  { rwId: 'spirit', minRolls: { fcr: 35 }, desc: '精神 (FCR 35%)', rewards: [{ kind: 'rune', runeId: 24, count: 1 }], honor: 340 },
  { rwId: 'insight', minRolls: { meditation_aura: 16 }, desc: '眼光 (冥思 ≥ 16级)', rewards: [{ kind: 'rune', runeId: 22, count: 1 }], honor: 260 },
  { rwId: 'insight', minRolls: { meditation_aura: 17 }, desc: '眼光 (冥思 17级)', rewards: [{ kind: 'rune', runeId: 24, count: 1 }], honor: 360 },
  { rwId: 'edge', minRolls: { dmg_to_demons: 360 }, desc: '边缘 (对恶魔伤害 ≥ 360%)', rewards: [{ kind: 'rune', runeId: 20, count: 1 }], honor: 210 },
  { rwId: 'harmony', minRolls: { ed: 255 }, desc: '和谐 (ED ≥ 255%)', rewards: [{ kind: 'rune', runeId: 22, count: 1 }], honor: 280 },
  { rwId: 'bulwark', minRolls: { dr_pct: 14 }, desc: '壁垒 (物免 ≥ 14%)', rewards: [{ kind: 'rune', runeId: 21, count: 1 }], honor: 240 },
  { rwId: 'cure', minRolls: { poison_res: 55 }, desc: '治愈 (毒抗 ≥ 55%)', rewards: [{ kind: 'rune', runeId: 21, count: 1 }], honor: 240 },
];

// Lv.30~59 Slot 3: Mid-tier high-roll orders (strictly >= maxCostRune + 1..3)
const MID_HIGH_ROLL_TEMPLATES: RollOrderTemplate[] = [
  { rwId: 'spirit', minRolls: { fcr: 35 }, desc: '精神 (FCR 35%)', rewards: [{ kind: 'rune', runeId: 25, count: 1 }], honor: 460 },
  { rwId: 'insight', minRolls: { meditation_aura: 17 }, desc: '眼光 (冥思 17级)', rewards: [{ kind: 'rune', runeId: 25, count: 1 }], honor: 480 },
  { rwId: 'oath', minRolls: { ed: 310 }, desc: '誓约 (ED ≥ 310%)', rewards: [{ kind: 'rune', runeId: 25, count: 1 }], honor: 500 },
  { rwId: 'obedience', minRolls: { all_res: 28 }, desc: '遵从 (全抗 ≥ 28)', rewards: [{ kind: 'rune', runeId: 24, count: 1 }], honor: 440 },
  { rwId: 'unbending_will', minRolls: { ed: 335 }, desc: '不屈意志 (ED ≥ 335%)', rewards: [{ kind: 'rune', runeId: 24, count: 1 }], honor: 450 },
  { rwId: 'coven', minRolls: { mf: 36 }, desc: '女巫团 (MF ≥ 36%)', rewards: [{ kind: 'rune', runeId: 26, count: 1 }], honor: 540 },
  { rwId: 'vigilance', minRolls: { all_res: 32 }, desc: '警戒 (全抗 ≥ 32)', rewards: [{ kind: 'rune', runeId: 27, count: 1 }], honor: 580 },
  { rwId: 'flickering_flame', minRolls: { resist_fire_aura: 7 }, desc: '摇曳焰火 (抗火光环 ≥ 7)', rewards: [{ kind: 'rune', runeId: 28, count: 1 }], honor: 620 },
  { rwId: 'heart_of_the_oak', minRolls: { all_res: 36 }, desc: '橡树之心 (全抗 ≥ 36)', rewards: [{ kind: 'rune', runeId: 27, count: 1 }], honor: 600 },
];

// Lv.30~59 Slot 4: Double high-roll jackpot orders (no full-perfect, strictly profitable)
const MID_ELITE_ROLL_TEMPLATES: RollOrderTemplate[] = [
  { rwId: 'spirit', minRolls: { fcr: 35, mana: 110 }, desc: '精神 (35 FCR / 法力 ≥ 110)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 1050 },
  { rwId: 'insight', minRolls: { meditation_aura: 17, ed: 245 }, desc: '眼光 (17冥思 / ED ≥ 245%)', rewards: [{ kind: 'rune', runeId: 28, count: 1 }], honor: 1000 },
  { rwId: 'mosaic', minRolls: { ed: 240, light_skill_dmg: 14 }, desc: '马赛克 (ED ≥ 240% / 电伤 ≥ 14%)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 1150 },
  { rwId: 'heart_of_the_oak', minRolls: { all_res: 39 }, desc: '橡树之心 (全抗 ≥ 39)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 1150 },
  { rwId: 'death', minRolls: { ed: 375 }, desc: '死神 (ED ≥ 375%)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 1100 },
  { rwId: 'flickering_flame', minRolls: { resist_fire_aura: 8, enemy_fire_res: 14 }, desc: '摇曳焰火 (8抗火 / 减火抗 ≥ 14%)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 1150 },
  { rwId: 'oath', minRolls: { ed: 330, magic_absorb: 14 }, desc: '誓约 (ED ≥ 330% / 魔吸 ≥ 14)', rewards: [{ kind: 'rune', runeId: 28, count: 1 }], honor: 1000 },
];

// Lv.60~99 Slot 3: High-tier single high-roll orders (strictly profitable!)
const HIGH_TIER_ROLL_TEMPLATES: RollOrderTemplate[] = [
  { rwId: 'heart_of_the_oak', minRolls: { all_res: 37 }, desc: '橡树之心 (全抗 ≥ 37)', rewards: [{ kind: 'rune', runeId: 28, count: 1 }], honor: 620 },
  { rwId: 'call_to_arms', minRolls: { battle_orders: 5 }, desc: '战争召唤 (BO ≥ 5)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 720 },
  { rwId: 'fortitude', minRolls: { all_res: 28 }, desc: '刚毅 (全抗 ≥ 28)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 720 },
  { rwId: 'grief', minRolls: { flat_dmg: 380 }, desc: '悔恨 (+伤害 ≥ 380)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 740 },
  { rwId: 'flickering_flame', minRolls: { resist_fire_aura: 7 }, desc: '摇曳焰火 (抗火光环 ≥ 7)', rewards: [{ kind: 'rune', runeId: 28, count: 1 }], honor: 640 },
  { rwId: 'death', minRolls: { ed: 365 }, desc: '死神 (ED ≥ 365%)', rewards: [{ kind: 'rune', runeId: 28, count: 1 }], honor: 660 },
  { rwId: 'mosaic', minRolls: { ed: 235 }, desc: '马赛克 (ED ≥ 235%)', rewards: [{ kind: 'rune', runeId: 28, count: 1 }], honor: 640 },
  { rwId: 'ritual', minRolls: { ed: 300 }, desc: '仪式 (ED ≥ 300%)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 720 },
];

// Lv.60~99 Slot 4: Endgame high-roll & 30#+ double-high-rune jackpot orders (NO full-perfect, STRICTLY profitable!)
const HIGH_ELITE_ROLL_TEMPLATES: RollOrderTemplate[] = [
  // <= 28# double high-roll -> single 29#~31#
  { rwId: 'spirit', minRolls: { fcr: 35, mana: 110 }, desc: '精神 (35 FCR / 法力 ≥ 110)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 1200 },
  { rwId: 'insight', minRolls: { meditation_aura: 17, ed: 245 }, desc: '眼光 (17冥思 / ED ≥ 245%)', rewards: [{ kind: 'rune', runeId: 28, count: 1 }], honor: 1150 },
  { rwId: 'call_to_arms', minRolls: { battle_orders: 6 }, desc: '战争召唤 (BO 6级)', rewards: [{ kind: 'rune', runeId: 31, count: 1 }], honor: 1450 },
  { rwId: 'grief', minRolls: { ias: 38, flat_dmg: 390 }, desc: '悔恨 (IAS ≥ 38 / +伤害 ≥ 390)', rewards: [{ kind: 'rune', runeId: 31, count: 1 }], honor: 1450 },
  { rwId: 'fortitude', minRolls: { all_res: 29, life_per_lvl: 11 }, desc: '刚毅 (全抗 ≥ 29 / 血系数 ≥ 11)', rewards: [{ kind: 'rune', runeId: 30, count: 1 }], honor: 1350 },
  { rwId: 'ritual', minRolls: { ed: 305, dmg_to_demons: 230 }, desc: '仪式 (ED ≥ 305% / 对恶魔 ≥ 230%)', rewards: [{ kind: 'rune', runeId: 30, count: 1 }], honor: 1350 },
  { rwId: 'mosaic', minRolls: { ed: 240, light_skill_dmg: 14 }, desc: '马赛克 (ED ≥ 240% / 电伤 ≥ 14%)', rewards: [{ kind: 'rune', runeId: 29, count: 1 }], honor: 1250 },
  // 30#+ endgame high-roll -> 2x high runes (strictly beats crafting cost!)
  { rwId: 'enigma', minRolls: { def: 770 }, desc: '谜团 (防御 ≥ +770)', rewards: [{ kind: 'rune', runeId: 31, count: 2 }], honor: 1500 },
  { rwId: 'infinity', minRolls: { ed: 310, enemy_light_res: 52 }, desc: '无限 (ED ≥ 310% / 减电抗 ≥ 52%)', rewards: [{ kind: 'rune', runeId: 31, count: 1 }, { kind: 'rune', runeId: 30, count: 1 }], honor: 1500 },
  { rwId: 'pride', minRolls: { concentration_aura: 19 }, desc: '骄傲 (专注光环 ≥ 19)', rewards: [{ kind: 'rune', runeId: 32, count: 2 }], honor: 1500 },
  { rwId: 'faith', minRolls: { fanaticism_aura: 14, all_skills: 2 }, desc: '信心 (狂热 ≥ 14 / +2全技能)', rewards: [{ kind: 'rune', runeId: 31, count: 2 }], honor: 1500 },
  { rwId: 'phoenix', minRolls: { redemption_aura: 14, ed: 385 }, desc: '凤凰 (救赎 ≥ 14 / ED ≥ 385%)', rewards: [{ kind: 'rune', runeId: 31, count: 2 }], honor: 1500 },
  { rwId: 'dream', minRolls: { fhr: 28, all_res: 18 }, desc: '梦境 (FHR ≥ 28% / 全抗 ≥ 18)', rewards: [{ kind: 'rune', runeId: 31, count: 2 }], honor: 1500 },
  { rwId: 'breath_of_the_dying', minRolls: { ed: 390, life_leech: 14 }, desc: '死亡呼吸 (ED ≥ 390% / 吸血 ≥ 14%)', rewards: [{ kind: 'rune', runeId: 33, count: 1 }, { kind: 'rune', runeId: 31, count: 1 }], honor: 1500 },
  { rwId: 'void', minRolls: { magic_skill_dmg: 14, abyss: 3 }, desc: '虚空 (魔伤 ≥ 14% / 深渊 3)', rewards: [{ kind: 'rune', runeId: 33, count: 1 }, { kind: 'rune', runeId: 31, count: 1 }], honor: 1500 },
];

/** Deterministic Daily Order by level bracket (refreshes 00:00, unlimited completions) */
export function generateDailyOrder(
  saveSeed: number,
  dailyKey: string,
  level = 1
): MerchantOrder {
  const bracket = getMerchantBracket(level);
  const s1 = hashSeed(`dailyOrder:${saveSeed}:${dailyKey}:${bracket}:1`);
  const s2 = hashSeed(`dailyOrder:${saveSeed}:${dailyKey}:${bracket}:2`);
  const s3 = hashSeed(`dailyOrder:${saveSeed}:${dailyKey}:${bracket}:3`);
  const mode = s1 % 4;

  if (bracket === 'low') {
    if (mode === 0) {
      const rwId = seededPick(LOW_RWS, s2);
      const rwDef = RUNEWORD_BY_ID[rwId];
      const rewardRuneId = 11 + (s3 % 5); // Amn(11) ~ Hel(15)
      return {
        id: `daily_${dailyKey}_${bracket}`,
        tier: 'daily',
        title: `今日特收 · 任意${rwDef.nameZh}`,
        requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
        rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
        honorReward: 22,
        repeatable: true,
      };
    }
    if (mode === 1) {
      const item = seededPick(NORMAL_SET_ITEMS, s2);
      const rewardRuneId = 6 + (s3 % 6); // Ith(6) ~ Amn(11)
      return {
        id: `daily_${dailyKey}_${bracket}`,
        tier: 'daily',
        title: `今日特收 · ${item.nameZh}`,
        requirements: [{ kind: 'set_item', id: item.id, count: 1 }],
        rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
        honorReward: 15 + (s2 % 10),
        repeatable: true,
      };
    }
    if (mode === 2) {
      const highId = 9 + (s2 % 6); // Ort(9) ~ Dol(14)
      const lowId = highId - 3;
      return {
        id: `daily_${dailyKey}_${bracket}`,
        tier: 'daily',
        title: `今日拆符 · ${RUNE_BY_ID[highId].nameZh} 换 ${RUNE_BY_ID[lowId].nameZh}`,
        requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
        rewards: [{ kind: 'rune', runeId: lowId, count: 3 }],
        honorReward: 15,
        repeatable: true,
      };
    }
    const item = seededPick(NORMAL_SET_ITEMS, s2);
    const rewardRuneId = 10 + (s3 % 5); // Thul(10) ~ Dol(14)
    return {
      id: `daily_${dailyKey}_${bracket}`,
      tier: 'daily',
      title: `今日批量收 · ${item.nameZh} ×3`,
      requirements: [{ kind: 'set_item', id: item.id, count: 3 }],
      rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
      honorReward: 26,
      repeatable: true,
    };
  }

  if (bracket === 'mid') {
    if (mode === 0) {
      const item = seededPick(NORMAL_SET_ITEMS, s2);
      const rewardRuneId = 12 + (s3 % 5); // Sol ~ Io
      return {
        id: `daily_${dailyKey}_${bracket}`,
        tier: 'daily',
        title: `今日批量收 · ${item.nameZh} ×3`,
        requirements: [{ kind: 'set_item', id: item.id, count: 3 }],
        rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
        honorReward: 28,
        repeatable: true,
      };
    }
    if (mode === 1) {
      const item = seededPick(EXC_SET_ITEMS, s2);
      const rewardRuneId = 16 + (s3 % 5); // Io ~ Lem
      return {
        id: `daily_${dailyKey}_${bracket}`,
        tier: 'daily',
        title: `今日特收 · ${item.nameZh}`,
        requirements: [{ kind: 'set_item', id: item.id, count: 1 }],
        rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
        honorReward: 36,
        repeatable: true,
      };
    }
    if (mode === 2) {
      const rwId = seededPick(MID_RWS, s2);
      const rwDef = RUNEWORD_BY_ID[rwId];
      const rewardRuneId = 17 + (s3 % 4); // Lum ~ Lem
      return {
        id: `daily_${dailyKey}_${bracket}`,
        tier: 'daily',
        title: `今日特收 · 任意${rwDef.nameZh}`,
        requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
        rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
        honorReward: 34,
        repeatable: true,
      };
    }
    const highId = 15 + (s2 % 6); // Hel(15) ~ Lem(20)
    const lowId = highId - 3;
    return {
      id: `daily_${dailyKey}_${bracket}`,
      tier: 'daily',
      title: `今日拆符 · ${RUNE_BY_ID[highId].nameZh} 换 ${RUNE_BY_ID[lowId].nameZh}`,
      requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
      rewards: [{ kind: 'rune', runeId: lowId, count: 3 }],
      honorReward: 24,
      repeatable: true,
    };
  }

  // High bracket (Lv.60~99)
  if (mode === 0) {
    const item = seededPick(EXC_SET_ITEMS, s2);
    const rewardRuneId = 17 + (s3 % 5); // Lum ~ Pul
    return {
      id: `daily_${dailyKey}_${bracket}`,
      tier: 'daily',
      title: `今日特收 · ${item.nameZh}`,
      requirements: [{ kind: 'set_item', id: item.id, count: 1 }],
      rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
      honorReward: 42,
      repeatable: true,
    };
  }
  if (mode === 1) {
    const rwId = seededPick(MID_PLUS_RWS, s2);
    const rwDef = RUNEWORD_BY_ID[rwId];
    const maxR = Math.max(...rwDef.runeIds);
    const rewardRuneId = Math.min(23, Math.max(18, maxR));
    return {
      id: `daily_${dailyKey}_${bracket}`,
      tier: 'daily',
      title: `今日特收 · 任意${rwDef.nameZh}`,
      requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
      rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
      honorReward: 45,
      repeatable: true,
    };
  }
  if (mode === 2) {
    const highId = 18 + (s2 % 6); // Ko(18) ~ Mal(23)
    const lowId = highId - 3;
    return {
      id: `daily_${dailyKey}_${bracket}`,
      tier: 'daily',
      title: `今日拆符 · ${RUNE_BY_ID[highId].nameZh} 换 ${RUNE_BY_ID[lowId].nameZh}`,
      requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
      rewards: [{ kind: 'rune', runeId: lowId, count: 3 }],
      honorReward: 32,
      repeatable: true,
    };
  }
  const item = seededPick(NORMAL_SET_ITEMS, s2);
  const rewardRuneId = 14 + (s3 % 5); // Dol ~ Ko
  return {
    id: `daily_${dailyKey}_${bracket}`,
    tier: 'daily',
    title: `今日批量收 · ${item.nameZh} ×3`,
    requirements: [{ kind: 'set_item', id: item.id, count: 3 }],
    rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
    honorReward: 36,
    repeatable: true,
  };
}

/** Deterministic Timed Orders by level bracket (08/12/16/20h, each once per cycle) */
export function generateTimedOrders(
  saveSeed: number,
  timedKey: string,
  level = 1
): MerchantOrder[] {
  const bracket = getMerchantBracket(level);
  const baseSeed = hashSeed(`timedOrders:${saveSeed}:${timedKey}:${bracket}`);
  const orders: MerchantOrder[] = [];

  // =========================================================================
  // BRACKET 1: LOW (Lv.1 ~ Lv.29) — 2~3 approachable orders
  // =========================================================================
  if (bracket === 'low') {
    const count = 2 + (baseSeed % 2); // 2 or 3 orders

    // Slot 1: Common
    const s1 = hashSeed(`${baseSeed}:s1`);
    const s1b = hashSeed(`${baseSeed}:s1b`);
    const s1c = hashSeed(`${baseSeed}:s1c`);
    const m1 = s1 % 4;
    if (m1 === 0) {
      const rwId = seededPick(LOW_RWS, s1b);
      const rwDef = RUNEWORD_BY_ID[rwId];
      orders.push({
        id: `${timedKey}_low_0`,
        tier: 'common',
        title: `收购符文之语 · ${rwDef.nameZh}`,
        requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意${rwDef.nameZh}` }],
        rewards: [{ kind: 'rune', runeId: 13 + (s1 % 4), count: 1 }],
        honorReward: 50,
        repeatable: false,
      });
    } else if (m1 === 1) {
      const item = seededPick(NORMAL_SET_ITEMS, s1b);
      orders.push({
        id: `${timedKey}_low_0`,
        tier: 'common',
        title: `收购 ${item.nameZh}`,
        requirements: [{ kind: 'set_item', id: item.id, count: 1 }],
        rewards: [{ kind: 'rune', runeId: 8 + (s1 % 5), count: 1 }],
        honorReward: 38,
        repeatable: false,
      });
    } else if (m1 === 2) {
      const itemA = seededPick(NORMAL_SET_ITEMS, s1b);
      let itemB = seededPick(NORMAL_SET_ITEMS, s1c);
      if (itemB.id === itemA.id) itemB = seededPick(NORMAL_SET_ITEMS, s1c + 1);
      orders.push({
        id: `${timedKey}_low_0`,
        tier: 'common',
        title: `打包收购 · ${itemA.nameZh} + ${itemB.nameZh}`,
        requirements: [
          { kind: 'set_item', id: itemA.id, count: 1 },
          { kind: 'set_item', id: itemB.id, count: 1 },
        ],
        rewards: [{ kind: 'rune', runeId: 12 + (s1 % 4), count: 1 }],
        honorReward: 55,
        repeatable: false,
      });
    } else {
      const highId = 10 + (s1b % 6); // Thul ~ Hel
      const lowId = highId - 3;
      orders.push({
        id: `${timedKey}_low_0`,
        tier: 'common',
        title: `符文拆分 · ${RUNE_BY_ID[highId].nameZh} → ${RUNE_BY_ID[lowId].nameZh} ×4`,
        requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
        rewards: [{ kind: 'rune', runeId: lowId, count: 4 }],
        honorReward: 35,
        repeatable: false,
      });
    }

    // Slot 2: Medium-Low
    const s2 = hashSeed(`${baseSeed}:s2`);
    const s2b = hashSeed(`${baseSeed}:s2b`);
    const m2 = s2 % 3;
    if (m2 === 0) {
      const rwId = seededPick(LOW_MID_RWS, s2b);
      const rwDef = RUNEWORD_BY_ID[rwId];
      orders.push({
        id: `${timedKey}_low_1`,
        tier: 'medium',
        title: `批量收购 · 任意${rwDef.nameZh} ×2`,
        requirements: [{ kind: 'runeword', runewordId: rwId, count: 2, desc: `任意变量${rwDef.nameZh} ×2` }],
        rewards: [{ kind: 'rune', runeId: 16 + (s2 % 4), count: 1 }],
        honorReward: 110,
        repeatable: false,
      });
    } else if (m2 === 1) {
      const mid = 12 + (s2b % 6); // Sol(12) ~ Lum(17)
      const prevR = RUNE_BY_ID[mid - 1];
      const curR = RUNE_BY_ID[mid];
      const nextR = RUNE_BY_ID[mid + 1];
      orders.push({
        id: `${timedKey}_low_1`,
        tier: 'medium',
        title: `符文组合 · ${prevR.nameEn} + ${curR.nameEn} 换 ${nextR.nameEn}`,
        requirements: [
          { kind: 'rune', runeId: prevR.id, count: 1 },
          { kind: 'rune', runeId: curR.id, count: 1 },
        ],
        rewards: [{ kind: 'rune', runeId: nextR.id, count: 1 }],
        honorReward: 95,
        repeatable: false,
      });
    } else {
      const item = seededPick(NORMAL_SET_ITEMS, s2b);
      orders.push({
        id: `${timedKey}_low_1`,
        tier: 'medium',
        title: `批量收购 · ${item.nameZh} ×3`,
        requirements: [{ kind: 'set_item', id: item.id, count: 3 }],
        rewards: [{ kind: 'rune', runeId: 15 + (s2 % 4), count: 1 }],
        honorReward: 105,
        repeatable: false,
      });
    }

    // Slot 3 (if count >= 3): Approachable high-roll order
    if (count >= 3) {
      const s3 = hashSeed(`${baseSeed}:s3`);
      const tpl = seededPick(LOW_HIGH_ROLL_TEMPLATES, s3);
      orders.push({
        id: `${timedKey}_low_2`,
        tier: 'hard',
        title: `高变量求购 · ${tpl.desc}`,
        requirements: [
          { kind: 'runeword', runewordId: tpl.rwId, count: 1, minRolls: tpl.minRolls, desc: tpl.desc },
        ],
        rewards: tpl.rewards,
        honorReward: tpl.honor,
        repeatable: false,
      });
    }
    return orders;
  }

  // =========================================================================
  // BRACKET 2: MID (Lv.30 ~ Lv.59) — 2~4 orders
  // =========================================================================
  if (bracket === 'mid') {
    const count = 2 + (baseSeed % 3); // 2, 3, or 4 orders

    // Slot 1: Common-Mid
    const s1 = hashSeed(`${baseSeed}:s1`);
    const s1b = hashSeed(`${baseSeed}:s1b`);
    const s1c = hashSeed(`${baseSeed}:s1c`);
    const m1 = s1 % 4;
    if (m1 === 0) {
      const item = seededPick(EXC_SET_ITEMS, s1b);
      orders.push({
        id: `${timedKey}_mid_0`,
        tier: 'common',
        title: `收购扩展绿装 · ${item.nameZh}`,
        requirements: [{ kind: 'set_item', id: item.id, count: 1 }],
        rewards: [{ kind: 'rune', runeId: 16 + (s1 % 5), count: 1 }],
        honorReward: 95 + (s1b % 40),
        repeatable: false,
      });
    } else if (m1 === 1) {
      const itemA = seededPick(NORMAL_SET_ITEMS, s1b);
      let itemB = seededPick(NORMAL_SET_ITEMS, s1c);
      if (itemB.id === itemA.id) itemB = seededPick(NORMAL_SET_ITEMS, s1c + 1);
      orders.push({
        id: `${timedKey}_mid_0`,
        tier: 'common',
        title: `批量打包 · ${itemA.nameZh} ×2 + ${itemB.nameZh} ×2`,
        requirements: [
          { kind: 'set_item', id: itemA.id, count: 2 },
          { kind: 'set_item', id: itemB.id, count: 2 },
        ],
        rewards: [{ kind: 'rune', runeId: 17 + (s1 % 4), count: 1 }],
        honorReward: 110,
        repeatable: false,
      });
    } else if (m1 === 2) {
      const rwId = seededPick(MID_RWS, s1b);
      const rwDef = RUNEWORD_BY_ID[rwId];
      orders.push({
        id: `${timedKey}_mid_0`,
        tier: 'common',
        title: `收购符文之语 · ${rwDef.nameZh}`,
        requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
        rewards: [{ kind: 'rune', runeId: 19 + (s1 % 4), count: 1 }],
        honorReward: 120,
        repeatable: false,
      });
    } else {
      const item = seededPick(NORMAL_SET_ITEMS, s1b);
      orders.push({
        id: `${timedKey}_mid_0`,
        tier: 'common',
        title: `批量收购 · ${item.nameZh} ×3`,
        requirements: [{ kind: 'set_item', id: item.id, count: 3 }],
        rewards: [{ kind: 'rune', runeId: 15 + (s1 % 4), count: 1 }],
        honorReward: 85,
        repeatable: false,
      });
    }

    // Slot 2: Medium
    const s2 = hashSeed(`${baseSeed}:s2`);
    const s2b = hashSeed(`${baseSeed}:s2b`);
    const m2 = s2 % 4;
    if (m2 === 0) {
      const rwId = seededPick(MID_PLUS_RWS, s2b);
      const rwDef = RUNEWORD_BY_ID[rwId];
      const maxR = Math.max(...rwDef.runeIds);
      orders.push({
        id: `${timedKey}_mid_1`,
        tier: 'medium',
        title: `批量收购 · 任意${rwDef.nameZh} ×2`,
        requirements: [{ kind: 'runeword', runewordId: rwId, count: 2, desc: `任意变量${rwDef.nameZh} ×2` }],
        rewards: [{ kind: 'rune', runeId: Math.min(25, Math.max(20, maxR + 2)), count: 1 }],
        honorReward: 210 + (s2b % 40),
        repeatable: false,
      });
    } else if (m2 === 1) {
      const mid = 18 + (s2b % 6); // Ko(18) ~ Mal(23)
      const prevR = RUNE_BY_ID[mid - 1];
      const curR = RUNE_BY_ID[mid];
      const nextR = RUNE_BY_ID[mid + 1];
      orders.push({
        id: `${timedKey}_mid_1`,
        tier: 'medium',
        title: `符文组合 · ${prevR.nameEn} + ${curR.nameEn} 换 ${nextR.nameEn}`,
        requirements: [
          { kind: 'rune', runeId: prevR.id, count: 1 },
          { kind: 'rune', runeId: curR.id, count: 1 },
        ],
        rewards: [{ kind: 'rune', runeId: nextR.id, count: 1 }],
        honorReward: 170 + (mid - 18) * 15,
        repeatable: false,
      });
    } else if (m2 === 2) {
      const item = seededPick(EXC_SET_ITEMS, s2b);
      orders.push({
        id: `${timedKey}_mid_1`,
        tier: 'medium',
        title: `成对收购 · ${item.nameZh} ×2`,
        requirements: [{ kind: 'set_item', id: item.id, count: 2 }],
        rewards: [{ kind: 'rune', runeId: 21 + (s2 % 3), count: 1 }],
        honorReward: 215,
        repeatable: false,
      });
    } else {
      const rwId = seededPick(UPPER_RWS, s2b);
      const rwDef = RUNEWORD_BY_ID[rwId];
      const maxR = Math.max(...rwDef.runeIds);
      orders.push({
        id: `${timedKey}_mid_1`,
        tier: 'medium',
        title: `收购进阶符文语 · ${rwDef.nameZh}`,
        requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
        rewards: [{ kind: 'rune', runeId: Math.min(28, maxR + 1), count: 1 }],
        honorReward: 240,
        repeatable: false,
      });
    }

    // Slot 3: Hard-Mid
    if (count >= 3) {
      const s3 = hashSeed(`${baseSeed}:s3`);
      const s3b = hashSeed(`${baseSeed}:s3b`);
      const m3 = s3 % 3;
      if (m3 === 0) {
        const tpl = seededPick(MID_HIGH_ROLL_TEMPLATES, s3b);
        orders.push({
          id: `${timedKey}_mid_2`,
          tier: 'hard',
          title: `高变量求购 · ${tpl.desc}`,
          requirements: [
            { kind: 'runeword', runewordId: tpl.rwId, count: 1, minRolls: tpl.minRolls, desc: tpl.desc },
          ],
          rewards: tpl.rewards,
          honorReward: tpl.honor,
          repeatable: false,
        });
      } else if (m3 === 1) {
        const high = 22 + (s3b % 5); // Um(22) ~ Vex(26)
        const prevR = RUNE_BY_ID[high - 1];
        const curR = RUNE_BY_ID[high];
        const nextR = RUNE_BY_ID[high + 1];
        orders.push({
          id: `${timedKey}_mid_2`,
          tier: 'hard',
          title: `高符组合 · ${prevR.nameEn} + ${curR.nameEn} 换 ${nextR.nameEn}`,
          requirements: [
            { kind: 'rune', runeId: prevR.id, count: 1 },
            { kind: 'rune', runeId: curR.id, count: 1 },
          ],
          rewards: [{ kind: 'rune', runeId: nextR.id, count: 1 }],
          honorReward: 420 + (high - 22) * 35,
          repeatable: false,
        });
      } else {
        const eliteItem = seededPick(ELITE_SET_ITEMS, s3b);
        orders.push({
          id: `${timedKey}_mid_2`,
          tier: 'hard',
          title: `重金收购职业绿装 · ${eliteItem.nameZh}`,
          requirements: [{ kind: 'set_item', id: eliteItem.id, count: 1 }],
          rewards: [{ kind: 'rune', runeId: 23 + (s3 % 4), count: 1 }],
          honorReward: 480,
          repeatable: false,
        });
      }
    }

    // Slot 4: Mid Double High-Roll Jackpot
    if (count >= 4) {
      const s4 = hashSeed(`${baseSeed}:s4`);
      const tpl = seededPick(MID_ELITE_ROLL_TEMPLATES, s4);
      orders.push({
        id: `${timedKey}_mid_3`,
        tier: 'extreme',
        title: `★ ${tpl.desc}`,
        requirements: [
          { kind: 'runeword', runewordId: tpl.rwId, count: 1, minRolls: tpl.minRolls, desc: tpl.desc },
        ],
        rewards: tpl.rewards,
        honorReward: tpl.honor,
        repeatable: false,
      });
    }
    return orders;
  }

  // =========================================================================
  // BRACKET 3: HIGH (Lv.60 ~ Lv.99) — 2~4 endgame orders (incl. 30#+ double-rune!)
  // =========================================================================
  const count = 2 + (baseSeed % 3); // 2, 3, or 4 orders

  // Slot 1: Medium-High
  const s1 = hashSeed(`${baseSeed}:s1`);
  const s1b = hashSeed(`${baseSeed}:s1b`);
  const m1 = s1 % 3;
  if (m1 === 0) {
    const item = seededPick(EXC_SET_ITEMS, s1b);
    orders.push({
      id: `${timedKey}_high_0`,
      tier: 'medium',
      title: `成对收购扩展绿装 · ${item.nameZh} ×2`,
      requirements: [{ kind: 'set_item', id: item.id, count: 2 }],
      rewards: [{ kind: 'rune', runeId: 21 + (s1 % 4), count: 1 }],
      honorReward: 180 + (s1b % 50),
      repeatable: false,
    });
  } else if (m1 === 1) {
    const rwId = seededPick(MID_PLUS_RWS, s1b);
    const rwDef = RUNEWORD_BY_ID[rwId];
    const maxR = Math.max(...rwDef.runeIds);
    orders.push({
      id: `${timedKey}_high_0`,
      tier: 'medium',
      title: `批量收购 · 任意${rwDef.nameZh} ×2`,
      requirements: [{ kind: 'runeword', runewordId: rwId, count: 2, desc: `任意变量${rwDef.nameZh} ×2` }],
      rewards: [{ kind: 'rune', runeId: Math.min(26, Math.max(21, maxR + 2)), count: 1 }],
      honorReward: 220,
      repeatable: false,
    });
  } else {
    const rwId = seededPick(UPPER_RWS, s1b);
    const rwDef = RUNEWORD_BY_ID[rwId];
    const maxR = Math.max(...rwDef.runeIds);
    orders.push({
      id: `${timedKey}_high_0`,
      tier: 'medium',
      title: `收购进阶符文语 · ${rwDef.nameZh}`,
      requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
      rewards: [{ kind: 'rune', runeId: Math.min(28, maxR + 1), count: 1 }],
      honorReward: 260,
      repeatable: false,
    });
  }

  // Slot 2: Hard-1 (High rune combo / Elite set / High rune breakdown)
  const s2 = hashSeed(`${baseSeed}:s2`);
  const s2b = hashSeed(`${baseSeed}:s2b`);
  const m2 = s2 % 3;
  if (m2 === 0) {
    const eliteItem = seededPick(ELITE_SET_ITEMS, s2b);
    orders.push({
      id: `${timedKey}_high_1`,
      tier: 'hard',
      title: `重金收购职业绿装 · ${eliteItem.nameZh}`,
      requirements: [{ kind: 'set_item', id: eliteItem.id, count: 1 }],
      rewards: [{ kind: 'rune', runeId: 24 + (s2 % 4), count: 1 }],
      honorReward: 500 + (s2b % 150),
      repeatable: false,
    });
  } else if (m2 === 1) {
    const high = 25 + (s2b % 8); // Gul(25) .. Cham(32)
    const prevR = RUNE_BY_ID[high - 1];
    const curR = RUNE_BY_ID[high];
    const nextR = RUNE_BY_ID[high + 1];
    orders.push({
      id: `${timedKey}_high_1`,
      tier: 'hard',
      title: `高符组合 · ${prevR.nameEn} + ${curR.nameEn} 换 ${nextR.nameEn}`,
      requirements: [
        { kind: 'rune', runeId: prevR.id, count: 1 },
        { kind: 'rune', runeId: curR.id, count: 1 },
      ],
      rewards: [{ kind: 'rune', runeId: nextR.id, count: 1 }],
      honorReward: 500 + (high - 25) * 40,
      repeatable: false,
    });
  } else {
    const highId = 24 + (s2b % 5); // Ist(24) ~ Lo(28)
    const lowId = highId - 2;
    orders.push({
      id: `${timedKey}_high_1`,
      tier: 'hard',
      title: `大符拆换 · ${RUNE_BY_ID[highId].nameEn} → ${RUNE_BY_ID[lowId].nameEn} ×3`,
      requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
      rewards: [{ kind: 'rune', runeId: lowId, count: 3 }],
      honorReward: 460,
      repeatable: false,
    });
  }

  // Slot 3: High-roll runeword (strictly profitable!)
  if (count >= 3) {
    const s3 = hashSeed(`${baseSeed}:s3`);
    const tpl = seededPick(HIGH_TIER_ROLL_TEMPLATES, s3);
    orders.push({
      id: `${timedKey}_high_2`,
      tier: 'hard',
      title: `高变量求购 · ${tpl.desc}`,
      requirements: [
        { kind: 'runeword', runewordId: tpl.rwId, count: 1, minRolls: tpl.minRolls, desc: tpl.desc },
      ],
      rewards: tpl.rewards,
      honorReward: tpl.honor,
      repeatable: false,
    });
  }

  // Slot 4: Endgame High-Roll & 30#+ Double-Rune Jackpot Order!
  if (count >= 4) {
    const s4 = hashSeed(`${baseSeed}:s4`);
    const tpl = seededPick(HIGH_ELITE_ROLL_TEMPLATES, s4);
    orders.push({
      id: `${timedKey}_high_3`,
      tier: 'extreme',
      title: `★ ${tpl.desc}`,
      requirements: [
        { kind: 'runeword', runewordId: tpl.rwId, count: 1, minRolls: tpl.minRolls, desc: tpl.desc },
      ],
      rewards: tpl.rewards,
      honorReward: tpl.honor,
      repeatable: false,
    });
  }

  return orders;
}

function matchesRunewordReq(
  inst: RunewordInstance,
  req: Extract<OrderRequirement, { kind: 'runeword' }>
): boolean {
  if (inst.runewordId !== req.runewordId) return false;
  if (inst.locked) return false;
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
  return order.requirements.every((req) => {
    if (req.kind === 'set_item') {
      return (state.setItems[req.id] ?? 0) >= req.count;
    }
    if (req.kind === 'rune') {
      return (state.runes[req.runeId] ?? 0) >= req.count;
    }
    const matching = state.runewords.filter((rw) => matchesRunewordReq(rw, req));
    return matching.length >= req.count;
  });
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

  const next: GameState = {
    ...state,
    setItems,
    runes,
    runewords,
    honor: state.honor + order.honorReward,
    completedTimedOrderIds,
  };

  next.logs = appendLog(
    next,
    'merchant',
    `完成商人收购【${order.title}】：获得 ${rewardTexts.join('、')} +${order.honorReward} 荣誉`,
    order.tier === 'extreme' ? 'bonus' : 'gold',
    nowMs
  );
  return next;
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

  const next: GameState = {
    ...state,
    honor: state.honor - priceHonor,
    setItems: {
      ...state.setItems,
      [setItemId]: (state.setItems[setItemId] ?? 0) + 1,
    },
  };
  next.logs = appendLog(
    next,
    'merchant',
    `荣誉商店兑换：【${item.nameZh}】(-${priceHonor.toLocaleString()} 荣誉)`,
    'bonus',
    nowMs
  );
  return next;
}
