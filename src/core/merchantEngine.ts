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
const MID_RWS = RUNEWORDS.filter((rw) => {
  const mx = Math.max(...rw.runeIds);
  return mx >= 13 && mx <= 20;
}).map((rw) => rw.id);
const UPPER_RWS = RUNEWORDS.filter((rw) => {
  const mx = Math.max(...rw.runeIds);
  return mx >= 21 && mx <= 26;
}).map((rw) => rw.id);
const FLEX_BATCH_RWS = [...LOW_RWS, ...MID_RWS];

const HIGH_ROLL_TEMPLATES: {
  rwId: string;
  minRolls: Record<string, number>;
  desc: string;
  rewardRuneId: number;
  honor: number;
}[] = [
  { rwId: 'spirit', minRolls: { fcr: 32 }, desc: '精神 (FCR ≥ 32%)', rewardRuneId: 23, honor: 420 },
  { rwId: 'spirit', minRolls: { fcr: 35 }, desc: '精神 (FCR 35%)', rewardRuneId: 25, honor: 520 },
  { rwId: 'insight', minRolls: { meditation_aura: 16 }, desc: '眼光 (冥思 ≥ 16级)', rewardRuneId: 24, honor: 460 },
  { rwId: 'heart_of_the_oak', minRolls: { all_res: 36 }, desc: '橡树之心 (全抗 ≥ 36)', rewardRuneId: 26, honor: 580 },
  { rwId: 'fortitude', minRolls: { all_res: 28 }, desc: '刚毅 (全抗 ≥ 28)', rewardRuneId: 28, honor: 660 },
  { rwId: 'call_to_arms', minRolls: { battle_orders: 5 }, desc: '战争召唤 (BO ≥ 5)', rewardRuneId: 28, honor: 720 },
  { rwId: 'grief', minRolls: { flat_dmg: 380 }, desc: '悔恨 (+伤害 ≥ 380)', rewardRuneId: 28, honor: 700 },
  { rwId: 'enigma', minRolls: { def: 765 }, desc: '谜团 (防御 ≥ +765)', rewardRuneId: 30, honor: 760 },
  { rwId: 'flickering_flame', minRolls: { resist_fire_aura: 7 }, desc: '摇曳焰火 (抗火光环 ≥ 7)', rewardRuneId: 27, honor: 600 },
  { rwId: 'oath', minRolls: { ed: 310 }, desc: '誓约 (ED ≥ 310%)', rewardRuneId: 25, honor: 520 },
  { rwId: 'coven', minRolls: { mf: 36 }, desc: '女巫团 (MF ≥ 36%)', rewardRuneId: 26, honor: 560 },
  { rwId: 'vigilance', minRolls: { all_res: 32 }, desc: '警戒 (全抗 ≥ 32)', rewardRuneId: 26, honor: 560 },
  { rwId: 'obedience', minRolls: { all_res: 28 }, desc: '遵从 (全抗 ≥ 28)', rewardRuneId: 23, honor: 440 },
  { rwId: 'unbending_will', minRolls: { ed: 335 }, desc: '不屈意志 (ED ≥ 335%)', rewardRuneId: 23, honor: 450 },
  { rwId: 'death', minRolls: { ed: 365 }, desc: '死神 (ED ≥ 365%)', rewardRuneId: 27, honor: 640 },
  { rwId: 'pride', minRolls: { concentration_aura: 19 }, desc: '骄傲 (专注光环 ≥ 19)', rewardRuneId: 31, honor: 780 },
];

// High-tier special-roll orders (NEVER demand full-perfect so players keep perfects for Album & Medals!)
const ELITE_ROLL_TEMPLATES: {
  rwId: string;
  minRolls: Record<string, number>;
  desc: string;
  rewardRuneId: number;
  honor: number;
}[] = [
  { rwId: 'spirit', minRolls: { fcr: 35, mana: 110 }, desc: '精神 (35 FCR / 法力 ≥ 110)', rewardRuneId: 29, honor: 1200 },
  { rwId: 'insight', minRolls: { meditation_aura: 17, ed: 245 }, desc: '眼光 (17冥思 / ED ≥ 245%)', rewardRuneId: 28, honor: 1150 },
  { rwId: 'heart_of_the_oak', minRolls: { all_res: 39 }, desc: '橡树之心 (全抗 ≥ 39)', rewardRuneId: 29, honor: 1250 },
  { rwId: 'enigma', minRolls: { def: 772 }, desc: '谜团 (防御 ≥ +772)', rewardRuneId: 32, honor: 1500 },
  { rwId: 'call_to_arms', minRolls: { battle_orders: 6 }, desc: '战争召唤 (BO 6级)', rewardRuneId: 31, honor: 1450 },
  { rwId: 'grief', minRolls: { ias: 38, flat_dmg: 390 }, desc: '悔恨 (IAS ≥ 38 / +伤害 ≥ 390)', rewardRuneId: 31, honor: 1450 },
  { rwId: 'fortitude', minRolls: { all_res: 29, life_per_lvl: 11 }, desc: '刚毅 (全抗 ≥ 29 / 血系数 ≥ 11)', rewardRuneId: 30, honor: 1350 },
  { rwId: 'infinity', minRolls: { ed: 310, enemy_light_res: 52 }, desc: '无限 (ED ≥ 310% / 减电抗 ≥ 52%)', rewardRuneId: 32, honor: 1500 },
  { rwId: 'mosaic', minRolls: { ed: 240, light_skill_dmg: 14 }, desc: '马赛克 (ED ≥ 240% / 电伤 ≥ 14%)', rewardRuneId: 29, honor: 1250 },
  { rwId: 'void', minRolls: { magic_skill_dmg: 14, abyss: 3 }, desc: '虚空 (魔伤 ≥ 14% / 深渊 3)', rewardRuneId: 32, honor: 1500 },
  { rwId: 'ritual', minRolls: { ed: 305, dmg_to_demons: 230 }, desc: '仪式 (ED ≥ 305% / 对恶魔 ≥ 230%)', rewardRuneId: 30, honor: 1350 },
  { rwId: 'flickering_flame', minRolls: { resist_fire_aura: 8, enemy_fire_res: 14 }, desc: '摇曳焰火 (8抗火 / 减火抗 ≥ 14%)', rewardRuneId: 29, honor: 1250 },
  { rwId: 'faith', minRolls: { fanaticism_aura: 14, all_skills: 2 }, desc: '信心 (狂热 ≥ 14 / +2全技能)', rewardRuneId: 31, honor: 1450 },
  { rwId: 'breath_of_the_dying', minRolls: { ed: 390, life_leech: 14 }, desc: '死亡呼吸 (ED ≥ 390% / 吸血 ≥ 14%)', rewardRuneId: 32, honor: 1500 },
  { rwId: 'phoenix', minRolls: { redemption_aura: 14, ed: 385 }, desc: '凤凰 (救赎 ≥ 14 / ED ≥ 385%)', rewardRuneId: 31, honor: 1450 },
  { rwId: 'dream', minRolls: { fhr: 28, all_res: 18 }, desc: '梦境 (FHR ≥ 28% / 全抗 ≥ 18)', rewardRuneId: 31, honor: 1450 },
];

/** Deterministic Daily Order (refreshes 00:00, unlimited completions) */
export function generateDailyOrder(saveSeed: number, dailyKey: string): MerchantOrder {
  const s1 = hashSeed(`dailyOrder:${saveSeed}:${dailyKey}:1`);
  const s2 = hashSeed(`dailyOrder:${saveSeed}:${dailyKey}:2`);
  const s3 = hashSeed(`dailyOrder:${saveSeed}:${dailyKey}:3`);
  const mode = s1 % 5;

  if (mode === 0) {
    const item = seededPick(NORMAL_SET_ITEMS, s2);
    const rewardRuneId = 5 + (s3 % 7); // Eth(5) ~ Amn(11)
    const honor = 12 + (s2 % 12);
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
    const rewardRuneId = 10 + (s3 % 5); // Thul(10) ~ Dol(14)
    return {
      id: `daily_${dailyKey}`,
      tier: 'daily',
      title: `今日批量收 · ${item.nameZh} ×3`,
      requirements: [{ kind: 'set_item', id: item.id, count: 3 }],
      rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
      honorReward: 22 + (s3 % 8),
      repeatable: true,
    };
  }
  if (mode === 2) {
    const highId = 10 + (s2 % 7); // Thul(10) ~ Io(16)
    const lowId = highId - 3;
    return {
      id: `daily_${dailyKey}`,
      tier: 'daily',
      title: `今日拆符 · ${RUNE_BY_ID[highId].nameZh} 换 ${RUNE_BY_ID[lowId].nameZh}`,
      requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
      rewards: [{ kind: 'rune', runeId: lowId, count: 3 }],
      honorReward: 15,
      repeatable: true,
    };
  }
  if (mode === 3) {
    const rwId = seededPick(LOW_RWS, s2);
    const rwDef = RUNEWORD_BY_ID[rwId];
    const rewardRuneId = 12 + (s3 % 5); // Sol(12) ~ Io(16)
    return {
      id: `daily_${dailyKey}`,
      tier: 'daily',
      title: `今日特收 · 任意${rwDef.nameZh}`,
      requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
      rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
      honorReward: 22,
      repeatable: true,
    };
  }
  // Mode 4: Single mid-tier runeword daily acquisition
  const rwId = seededPick(MID_RWS, s2);
  const rwDef = RUNEWORD_BY_ID[rwId];
  const rewardRuneId = 16 + (s3 % 5); // Io(16) ~ Lem(20)
  return {
    id: `daily_${dailyKey}`,
    tier: 'daily',
    title: `今日特收 · 任意${rwDef.nameZh}`,
    requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
    rewards: [{ kind: 'rune', runeId: rewardRuneId, count: 1 }],
    honorReward: 32,
    repeatable: true,
  };
}

/** Deterministic Timed Orders (08/12/16/20h, 2~4 varied orders, each once per cycle) */
export function generateTimedOrders(saveSeed: number, timedKey: string): MerchantOrder[] {
  const baseSeed = hashSeed(`timedOrders:${saveSeed}:${timedKey}`);
  const count = 2 + (baseSeed % 3); // 2, 3, or 4 orders
  const orders: MerchantOrder[] = [];

  // Slot 1: Common (5 varied modes — single/batch/bundle green items, single low RW, rune split)
  const s1 = hashSeed(`${baseSeed}:slot1`);
  const s1b = hashSeed(`${baseSeed}:slot1b`);
  const s1c = hashSeed(`${baseSeed}:slot1c`);
  const m1 = s1 % 5;
  if (m1 === 0) {
    const normItem = seededPick(NORMAL_SET_ITEMS, s1b);
    const r1 = 7 + (s1 % 6); // Tal ~ Sol
    orders.push({
      id: `${timedKey}_0`,
      tier: 'common',
      title: `收购 ${normItem.nameZh}`,
      requirements: [{ kind: 'set_item', id: normItem.id, count: 1 }],
      rewards: [{ kind: 'rune', runeId: r1, count: 1 }],
      honorReward: 32 + (s1b % 25),
      repeatable: false,
    });
  } else if (m1 === 1) {
    const normItem = seededPick(NORMAL_SET_ITEMS, s1b);
    const r1 = 12 + (s1 % 5); // Sol ~ Io
    orders.push({
      id: `${timedKey}_0`,
      tier: 'common',
      title: `批量收购 · ${normItem.nameZh} ×3`,
      requirements: [{ kind: 'set_item', id: normItem.id, count: 3 }],
      rewards: [{ kind: 'rune', runeId: r1, count: 1 }],
      honorReward: 55 + (s1b % 18),
      repeatable: false,
    });
  } else if (m1 === 2) {
    const itemA = seededPick(NORMAL_SET_ITEMS, s1b);
    let itemB = seededPick(NORMAL_SET_ITEMS, s1c);
    if (itemB.id === itemA.id) {
      itemB = seededPick(NORMAL_SET_ITEMS, s1c + 1);
    }
    const r1 = 11 + (s1 % 5); // Amn ~ Hel
    orders.push({
      id: `${timedKey}_0`,
      tier: 'common',
      title: `打包收购 · ${itemA.nameZh} + ${itemB.nameZh}`,
      requirements: [
        { kind: 'set_item', id: itemA.id, count: 1 },
        { kind: 'set_item', id: itemB.id, count: 1 },
      ],
      rewards: [{ kind: 'rune', runeId: r1, count: 1 }],
      honorReward: 52 + (s1b % 16),
      repeatable: false,
    });
  } else if (m1 === 3) {
    const highId = 11 + (s1b % 6); // Amn(11) ~ Io(16)
    const lowId = highId - 3;
    orders.push({
      id: `${timedKey}_0`,
      tier: 'common',
      title: `符文拆分 · ${RUNE_BY_ID[highId].nameZh} → ${RUNE_BY_ID[lowId].nameZh} ×4`,
      requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
      rewards: [{ kind: 'rune', runeId: lowId, count: 4 }],
      honorReward: 35,
      repeatable: false,
    });
  } else {
    const rwId = seededPick(LOW_RWS, s1b);
    const rwDef = RUNEWORD_BY_ID[rwId];
    const r1 = 13 + (s1 % 4); // Shael ~ Io
    orders.push({
      id: `${timedKey}_0`,
      tier: 'common',
      title: `收购符文之语 · ${rwDef.nameZh}`,
      requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意${rwDef.nameZh}` }],
      rewards: [{ kind: 'rune', runeId: r1, count: 1 }],
      honorReward: 55,
      repeatable: false,
    });
  }

  // Slot 2: Medium (5 varied modes — single mid RW, flexible batch RWs, batch green items, exc set, rune combo)
  const s2 = hashSeed(`${baseSeed}:slot2`);
  const s2b = hashSeed(`${baseSeed}:slot2b`);
  const s2c = hashSeed(`${baseSeed}:slot2c`);
  const m2 = s2 % 5;
  if (m2 === 0) {
    const excItem = seededPick(EXC_SET_ITEMS, s2b);
    const r2 = 16 + (s2 % 6); // Io(16) ~ Pul(21)
    orders.push({
      id: `${timedKey}_1`,
      tier: 'medium',
      title: `收购扩展绿装 · ${excItem.nameZh}`,
      requirements: [{ kind: 'set_item', id: excItem.id, count: 1 }],
      rewards: [{ kind: 'rune', runeId: r2, count: 1 }],
      honorReward: 130 + (s2b % 90),
      repeatable: false,
    });
  } else if (m2 === 1) {
    const rwId = seededPick(MID_RWS, s2b);
    const rwDef = RUNEWORD_BY_ID[rwId];
    const r2 = 19 + (s2 % 4); // Fal(19) ~ Um(22)
    orders.push({
      id: `${timedKey}_1`,
      tier: 'medium',
      title: `收购符文之语 · ${rwDef.nameZh}`,
      requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
      rewards: [{ kind: 'rune', runeId: r2, count: 1 }],
      honorReward: 165 + (s2b % 60),
      repeatable: false,
    });
  } else if (m2 === 2) {
    const rwId = seededPick(FLEX_BATCH_RWS, s2b);
    const rwDef = RUNEWORD_BY_ID[rwId];
    const r2 = 20 + (s2 % 4); // Lem(20) ~ Mal(23)
    orders.push({
      id: `${timedKey}_1`,
      tier: 'medium',
      title: `批量收购 · 任意${rwDef.nameZh} ×2`,
      requirements: [{ kind: 'runeword', runewordId: rwId, count: 2, desc: `任意变量${rwDef.nameZh} ×2` }],
      rewards: [{ kind: 'rune', runeId: r2, count: 1 }],
      honorReward: 200 + (s2b % 50),
      repeatable: false,
    });
  } else if (m2 === 3) {
    // Dynamic mid-tier rune combo: (mid-1) + mid -> (mid+1), mid in 18..23 (Ko..Mal)
    const mid = 18 + (s2b % 6);
    const prevR = RUNE_BY_ID[mid - 1];
    const curR = RUNE_BY_ID[mid];
    const nextR = RUNE_BY_ID[mid + 1];
    orders.push({
      id: `${timedKey}_1`,
      tier: 'medium',
      title: `符文组合 · ${prevR.nameEn} + ${curR.nameEn} 换 ${nextR.nameEn}`,
      requirements: [
        { kind: 'rune', runeId: prevR.id, count: 1 },
        { kind: 'rune', runeId: curR.id, count: 1 },
      ],
      rewards: [{ kind: 'rune', runeId: nextR.id, count: 1 }],
      honorReward: 160 + (mid - 18) * 15,
      repeatable: false,
    });
  } else {
    // Batch normal green items bundle (2 items ×2 each)
    const itemA = seededPick(NORMAL_SET_ITEMS, s2b);
    let itemB = seededPick(NORMAL_SET_ITEMS, s2c);
    if (itemB.id === itemA.id) {
      itemB = seededPick(NORMAL_SET_ITEMS, s2c + 1);
    }
    const r2 = 18 + (s2 % 4); // Ko ~ Pul
    orders.push({
      id: `${timedKey}_1`,
      tier: 'medium',
      title: `批量打包 · ${itemA.nameZh} ×2 + ${itemB.nameZh} ×2`,
      requirements: [
        { kind: 'set_item', id: itemA.id, count: 2 },
        { kind: 'set_item', id: itemB.id, count: 2 },
      ],
      rewards: [{ kind: 'rune', runeId: r2, count: 1 }],
      honorReward: 185,
      repeatable: false,
    });
  }

  // Slot 3 (if count >= 3): Hard (5 varied modes — high-roll RW, single upper RW, high rune combo, elite set, rune split)
  if (count >= 3) {
    const s3 = hashSeed(`${baseSeed}:slot3`);
    const s3b = hashSeed(`${baseSeed}:slot3b`);
    const m3 = s3 % 5;
    if (m3 === 0) {
      const tpl = seededPick(HIGH_ROLL_TEMPLATES, s3b);
      orders.push({
        id: `${timedKey}_2`,
        tier: 'hard',
        title: `高变量求购 · ${tpl.desc}`,
        requirements: [
          {
            kind: 'runeword',
            runewordId: tpl.rwId,
            count: 1,
            minRolls: tpl.minRolls,
            desc: tpl.desc,
          },
        ],
        rewards: [{ kind: 'rune', runeId: tpl.rewardRuneId, count: 1 }],
        honorReward: tpl.honor,
        repeatable: false,
      });
    } else if (m3 === 1) {
      // Single upper-tier runeword (any roll!)
      const rwId = seededPick(UPPER_RWS, s3b);
      const rwDef = RUNEWORD_BY_ID[rwId];
      const maxR = Math.max(...rwDef.runeIds);
      const rewardR = Math.min(29, maxR + 1);
      orders.push({
        id: `${timedKey}_2`,
        tier: 'hard',
        title: `重金收购符文语 · ${rwDef.nameZh}`,
        requirements: [{ kind: 'runeword', runewordId: rwId, count: 1, desc: `任意变量${rwDef.nameZh}` }],
        rewards: [{ kind: 'rune', runeId: rewardR, count: 1 }],
        honorReward: 480 + (s3b % 160),
        repeatable: false,
      });
    } else if (m3 === 2) {
      // Dynamic high rune combo across Ist(24)..Cham(32) -> 8 different pairs!
      const high = 25 + (s3b % 8); // Gul(25) .. Cham(32)
      const prevR = RUNE_BY_ID[high - 1];
      const curR = RUNE_BY_ID[high];
      const nextR = RUNE_BY_ID[high + 1];
      orders.push({
        id: `${timedKey}_2`,
        tier: 'hard',
        title: `高符组合 · ${prevR.nameEn} + ${curR.nameEn} 换 ${nextR.nameEn}`,
        requirements: [
          { kind: 'rune', runeId: prevR.id, count: 1 },
          { kind: 'rune', runeId: curR.id, count: 1 },
        ],
        rewards: [{ kind: 'rune', runeId: nextR.id, count: 1 }],
        honorReward: 480 + (high - 25) * 40,
        repeatable: false,
      });
    } else if (m3 === 3) {
      // Elite class set piece order
      const eliteItem = seededPick(ELITE_SET_ITEMS, s3b);
      const r3 = 23 + (s3 % 4); // Mal(23) ~ Vex(26)
      orders.push({
        id: `${timedKey}_2`,
        tier: 'hard',
        title: `重金收购职业绿装 · ${eliteItem.nameZh}`,
        requirements: [{ kind: 'set_item', id: eliteItem.id, count: 1 }],
        rewards: [{ kind: 'rune', runeId: r3, count: 1 }],
        honorReward: 460 + (s3b % 180),
        repeatable: false,
      });
    } else {
      // High rune breakdown (e.g. Mal..Ohm -> 3 lower runes)
      const highId = 23 + (s3b % 5); // Mal(23) ~ Ohm(27)
      const lowId = highId - 2;
      orders.push({
        id: `${timedKey}_2`,
        tier: 'hard',
        title: `大符拆换 · ${RUNE_BY_ID[highId].nameEn} → ${RUNE_BY_ID[lowId].nameEn} ×3`,
        requirements: [{ kind: 'rune', runeId: highId, count: 1 }],
        rewards: [{ kind: 'rune', runeId: lowId, count: 3 }],
        honorReward: 420,
        repeatable: false,
      });
    }
  }

  // Slot 4 (if count >= 4): High/special-roll elite order (NO full-perfect, NO "极端神单" prefix!)
  if (count >= 4) {
    const s4 = hashSeed(`${baseSeed}:slot4`);
    const tpl = seededPick(ELITE_ROLL_TEMPLATES, s4);
    orders.push({
      id: `${timedKey}_3`,
      tier: 'extreme',
      title: `★ ${tpl.desc}`,
      requirements: [
        {
          kind: 'runeword',
          runewordId: tpl.rwId,
          count: 1,
          minRolls: tpl.minRolls,
          desc: tpl.desc,
        },
      ],
      rewards: [{ kind: 'rune', runeId: tpl.rewardRuneId, count: 1 }],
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
