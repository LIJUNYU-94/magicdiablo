import {
  BALANCE,
  MERCHANTS,
  RUNE_BY_ID,
  RUNEWORD_BY_ID,
  SET_BY_ID,
  SET_ITEM_BY_ID,
  SET_ITEM_PARENT,
} from './dataLoader';
import { getLevelInfo } from './leveling';
import type {
  ClaimedCraftResult,
  FurnaceTask,
  GameState,
  LogEntry,
  RunewordInstance,
} from './types';

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function appendLog(
  state: GameState,
  category: LogEntry['category'],
  text: string,
  highlight?: LogEntry['highlight'],
  timestamp = Date.now()
): LogEntry[] {
  const entry: LogEntry = { id: makeUid('log'), timestamp, category, text, highlight };
  return [entry, ...state.logs].slice(0, 80);
}

export function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000; // Japan Standard Time (UTC+9)

export function getDailyCycleKey(nowMs: number): string {
  const jst = new Date(nowMs + JST_OFFSET_MS);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(jst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTimedCycleInfo(nowMs: number): { key: string; nextRefreshAt: number } {
  const jst = new Date(nowMs + JST_OFFSET_MS);
  const y = jst.getUTCFullYear();
  const mo = jst.getUTCMonth();
  const date = jst.getUTCDate();
  const h = jst.getUTCHours();

  let slotHour = 20;
  let dayOffset = 0;
  let nextHour = 8;
  let nextDayOffset = 1;

  if (h < 8) {
    slotHour = 20;
    dayOffset = -1;
    nextHour = 8;
    nextDayOffset = 0;
  } else if (h < 12) {
    slotHour = 8;
    nextHour = 12;
    nextDayOffset = 0;
  } else if (h < 16) {
    slotHour = 12;
    nextHour = 16;
    nextDayOffset = 0;
  } else if (h < 20) {
    slotHour = 16;
    nextHour = 20;
    nextDayOffset = 0;
  } else {
    slotHour = 20;
    nextHour = 8;
    nextDayOffset = 1;
  }

  const slotUtcMs = Date.UTC(y, mo, date + dayOffset, slotHour, 0, 0, 0) - JST_OFFSET_MS;
  const nextUtcMs = Date.UTC(y, mo, date + nextDayOffset, nextHour, 0, 0, 0) - JST_OFFSET_MS;
  const key = `${getDailyCycleKey(slotUtcMs)}_${String(slotHour).padStart(2, '0')}`;
  return { key, nextRefreshAt: nextUtcMs };
}

export function getCycleMerchants(saveSeed: number, nowMs: number) {
  const dailyKey = getDailyCycleKey(nowMs);
  const timed = getTimedCycleInfo(nowMs);
  const dailyIdx = hashSeed(`daily:${saveSeed}:${dailyKey}`) % MERCHANTS.length;
  let timedIdx = hashSeed(`timed:${saveSeed}:${timed.key}`) % MERCHANTS.length;
  if (timedIdx === dailyIdx) {
    timedIdx = (timedIdx + 1) % MERCHANTS.length;
  }
  return {
    dailyKey,
    timedKey: timed.key,
    nextTimedRefreshAt: timed.nextRefreshAt,
    dailyMerchant: MERCHANTS[dailyIdx],
    timedMerchant: MERCHANTS[timedIdx],
  };
}

export function rollRunewordInstance(runewordId: string, nowMs: number): RunewordInstance {
  const def = RUNEWORD_BY_ID[runewordId];
  let variantKey: string | undefined;
  let variantLabel: string | undefined;
  let vars = def.variables;

  if (def.variants && def.variants.length > 0) {
    const picked = def.variants[Math.floor(Math.random() * def.variants.length)];
    variantKey = picked.key;
    variantLabel = picked.label;
    vars = picked.variables;
  }

  const rolls: Record<string, number> = {};
  let isPerfect = vars.length > 0;
  for (const v of vars) {
    const val = v.min + Math.floor(Math.random() * (v.max - v.min + 1));
    rolls[v.key] = val;
    if (val !== v.max) isPerfect = false;
  }

  return {
    uid: makeUid('rw'),
    runewordId,
    variantKey,
    variantLabel,
    rolls,
    isPerfect,
    locked: isPerfect,
    createdAt: nowMs,
  };
}

/** Migrate legacy activeFurnaces + queue into unified furnaceSlots seamlessly */
function normalizeSlots(state: GameState): (FurnaceTask | null)[] {
  const info = getLevelInfo(state.xp);
  if (Array.isArray(state.furnaceSlots) && state.furnaceSlots.length > 0) {
    const slots = state.furnaceSlots.map((t) => (t ? { ...t, status: t.status ?? 'running' } : null));
    while (slots.length < info.totalSlots) slots.push(null);
    return slots;
  }
  // Legacy migration
  const slots: (FurnaceTask | null)[] = [];
  for (const f of state.activeFurnaces ?? []) {
    if (f) slots.push({ ...f, status: 'running' });
  }
  for (const q of state.queue ?? []) {
    slots.push({ ...q, status: 'queued' });
  }
  while (slots.length < info.totalSlots) slots.push(null);
  return slots;
}

/**
 * Pure offline + realtime settlement:
 * - Completed running tasks transition to `status: 'completed'` (stay in slot glowing for manual pickup!)
 * - Whenever running count < maxConcurrent, earliest queued slot automatically ignites to `running`!
 */
export function settleState(prev: GameState, nowMs: number): GameState {
  // Use monotonic safeNow so clock rollback or +100ms dev-jump never freezes queued slots!
  const isRollback = nowMs < prev.lastSettledAt;
  const safeNow = isRollback ? prev.lastSettledAt : nowMs;

  const info = getLevelInfo(prev.xp);
  const next: GameState = {
    ...prev,
    setItems: { ...prev.setItems },
    completeSets: { ...prev.completeSets },
    runes: { ...prev.runes },
    runewords: [...prev.runewords],
    furnaceSlots: normalizeSlots(prev),
    logs: [...prev.logs],
  };

  // 1. Cow leg regen (30min, cap 40) - skip regen on rollback
  if (!isRollback) {
    const cowIntervalMs = BALANCE.stamina.cowLegRegenSeconds * 1000;
    if (next.cowLegs >= BALANCE.stamina.cowLegMax) {
      next.cowLegLastTickAt = safeNow;
    } else if (safeNow > next.cowLegLastTickAt) {
      const gained = Math.floor((safeNow - next.cowLegLastTickAt) / cowIntervalMs);
      if (gained > 0) {
        next.cowLegs = Math.min(BALANCE.stamina.cowLegMax, next.cowLegs + gained);
        next.cowLegLastTickAt =
          next.cowLegs >= BALANCE.stamina.cowLegMax
            ? safeNow
            : next.cowLegLastTickAt + gained * cowIntervalMs;
      }
    }

    // 2. Tower stamina regen (30min, cap 40)
    const towerIntervalMs = BALANCE.stamina.towerRegenSeconds * 1000;
    if (next.towerStamina >= BALANCE.stamina.towerMax) {
      next.towerLastTickAt = safeNow;
    } else if (safeNow > next.towerLastTickAt) {
      const gained = Math.floor((safeNow - next.towerLastTickAt) / towerIntervalMs);
      if (gained > 0) {
        next.towerStamina = Math.min(BALANCE.stamina.towerMax, next.towerStamina + gained);
        next.towerLastTickAt =
          next.towerStamina >= BALANCE.stamina.towerMax
            ? safeNow
            : next.towerLastTickAt + gained * towerIntervalMs;
      }
    }
  }

  // 3. Chronologically advance unified furnaceSlots (always ignite queued slots if capacity allows!)
  let progressed = true;
  while (progressed) {
    progressed = false;

    let earliestIdx = -1;
    let earliestEnd = Infinity;
    for (let i = 0; i < next.furnaceSlots.length; i++) {
      const t = next.furnaceSlots[i];
      if (t && t.status === 'running' && t.endsAt !== null && t.endsAt <= safeNow && t.endsAt < earliestEnd) {
        earliestEnd = t.endsAt;
        earliestIdx = i;
      }
    }

    if (earliestIdx !== -1) {
      const done = next.furnaceSlots[earliestIdx]!;
      const finishTime = done.endsAt!;
      done.status = 'completed';

      const runningCount = next.furnaceSlots.filter((s) => s?.status === 'running').length;
      if (runningCount < info.maxConcurrent) {
        const nextQueuedIdx = next.furnaceSlots.findIndex((s) => s?.status === 'queued');
        if (nextQueuedIdx !== -1) {
          const upcoming = next.furnaceSlots[nextQueuedIdx]!;
          upcoming.status = 'running';
          upcoming.startedAt = finishTime;
          upcoming.endsAt = finishTime + upcoming.durationSeconds * 1000;
        }
      }
      progressed = true;
    } else {
      let runningCount = next.furnaceSlots.filter((s) => s?.status === 'running').length;
      for (let i = 0; i < next.furnaceSlots.length && runningCount < info.maxConcurrent; i++) {
        const t = next.furnaceSlots[i];
        if (t && t.status === 'queued') {
          t.status = 'running';
          t.startedAt = safeNow;
          t.endsAt = safeNow + t.durationSeconds * 1000;
          runningCount++;
          progressed = true;
        }
      }
    }
  }

  // Keep slots naturally ordered: running -> queued -> completed (pending claim) -> idle(null)
  const runningSlots = next.furnaceSlots.filter((t): t is FurnaceTask => t?.status === 'running');
  const queuedSlots = next.furnaceSlots.filter((t): t is FurnaceTask => t?.status === 'queued');
  const completedSlots = next.furnaceSlots.filter((t): t is FurnaceTask => t?.status === 'completed');
  const orderedSlots: (FurnaceTask | null)[] = [...runningSlots, ...queuedSlots, ...completedSlots];
  while (orderedSlots.length < info.totalSlots) orderedSlots.push(null);
  next.furnaceSlots = orderedSlots;

  // 4. Merchant cycle rollover
  if (!isRollback) {
    const dailyKey = getDailyCycleKey(safeNow);
    const timedInfo = getTimedCycleInfo(safeNow);
    if (dailyKey !== next.dailyCycleKey) {
      next.dailyCycleKey = dailyKey;
    }
    if (timedInfo.key !== next.timedCycleKey) {
      next.timedCycleKey = timedInfo.key;
      next.completedTimedOrderIds = [];
    }
  }

  next.lastSettledAt = safeNow;
  return next;
}

/** Manually claim a completed furnace slot -> grants item + XP + reveals runeword roll! */
export function claimFurnaceSlot(
  prev: GameState,
  slotIdx: number,
  nowMs = Date.now()
): { nextState: GameState; reward: ClaimedCraftResult } | null {
  const slots = normalizeSlots(prev);
  const task = slots[slotIdx];
  if (!task || task.status !== 'completed') return null;

  const next: GameState = {
    ...prev,
    setItems: { ...prev.setItems },
    completeSets: { ...prev.completeSets },
    runes: { ...prev.runes },
    runewords: [...prev.runewords],
    furnaceSlots: slots.map((s, i) => (i === slotIdx ? null : s)),
    logs: [...prev.logs],
  };

  let reward: ClaimedCraftResult;

  if (task.kind === 'rune_upgrade') {
    const targetRuneId = Number(task.targetId);
    next.runes[targetRuneId] = (next.runes[targetRuneId] ?? 0) + 1;
    const rune = RUNE_BY_ID[targetRuneId];
    const prevRune = RUNE_BY_ID[targetRuneId - 1];
    const gemTier = prevRune?.originalGemTier ?? 'chipped';
    const xpGain =
      BALANCE.xpRewards.craftComplete.runeUpgrade[
        gemTier as keyof typeof BALANCE.xpRewards.craftComplete.runeUpgrade
      ] ?? 20;
    next.xp += xpGain;
    next.logs = appendLog(
      next,
      'craft',
      `取出成品：符文 ${rune.nameZh} (#${rune.id}) +${xpGain} EXP`,
      targetRuneId >= 24 ? 'gold' : 'orange',
      nowMs
    );
    reward = {
      kind: 'rune_upgrade',
      title: `${rune.nameZh} (#${rune.id})`,
      subtitle: `${rune.nameEn} · 符文升级完成`,
      icon: rune.icon,
      xpGained: xpGain,
    };
  } else if (task.kind === 'set_item') {
    next.setItems[task.targetId] = (next.setItems[task.targetId] ?? 0) + 1;
    const item = SET_ITEM_BY_ID[task.targetId];
    const parent = SET_ITEM_PARENT[task.targetId];
    const xpGain =
      parent.tier === 'elite_class'
        ? BALANCE.xpRewards.craftComplete.setPart.elite_class
        : BALANCE.xpRewards.craftComplete.setPart.exceptional;
    next.xp += xpGain;
    next.logs = appendLog(
      next,
      'craft',
      `取出成品：绿装【${item.nameZh}】+${xpGain} EXP`,
      'green',
      nowMs
    );
    reward = {
      kind: 'set_item',
      title: item.nameZh,
      subtitle: `${parent.nameZh} · ${item.slot}`,
      icon: item.icon,
      xpGained: xpGain,
    };
  } else if (task.kind === 'set_complete') {
    next.completeSets[task.targetId] = (next.completeSets[task.targetId] ?? 0) + 1;
    const s = SET_BY_ID[task.targetId];
    const specialMap = BALANCE.xpRewards.craftComplete.setCompleteSpecial as Record<string, number>;
    const xpGain = specialMap[task.targetId] ?? BALANCE.xpRewards.craftComplete.setComplete[s.tier];
    next.xp += xpGain;
    next.logs = appendLog(
      next,
      'craft',
      `取出整套卡：【${s.nameZh}（完整套装）】，可前往图鉴入册！+${xpGain} EXP`,
      'gold',
      nowMs
    );
    reward = {
      kind: 'set_complete',
      targetId: task.targetId,
      title: `★ ${s.nameZh}（完整套装）`,
      subtitle: '整套卡可直接入册获取海量经验',
      icon: s.items[0].icon,
      xpGained: xpGain,
    };
  } else {
    const inst = rollRunewordInstance(task.targetId, nowMs);
    next.runewords = [inst, ...next.runewords];
    const def = RUNEWORD_BY_ID[task.targetId];
    const hoursKey = getRunewordTierHoursKey(def.runeIds);
    const xpGain = BALANCE.xpRewards.craftComplete.runewordByHours[hoursKey] ?? 100;
    next.xp += xpGain;
    const varTxt = inst.variantLabel ? `·${inst.variantLabel}` : '';
    const perfTxt = inst.isPerfect ? ' ★满变极品！' : '';
    next.logs = appendLog(
      next,
      'craft',
      `取出符文之语：【${def.nameZh}${varTxt}】${perfTxt} +${xpGain} EXP`,
      inst.isPerfect ? 'bonus' : 'gold',
      nowMs
    );
    const varObj = def.variants?.find((v) => v.key === inst.variantKey);
    reward = {
      kind: 'runeword',
      targetId: task.targetId,
      title: `${def.nameZh}${varTxt}`,
      subtitle: `${def.nameEn}${inst.isPerfect ? ' · ★ 满变极品已自动加锁！' : ''}`,
      icon: varObj ? varObj.icon : def.icon,
      xpGained: xpGain,
      isPerfect: inst.isPerfect,
      runewordInstance: inst,
    };
  }

  return { nextState: settleState(next, nowMs), reward };
}

export function createInitialState(nowMs = Date.now()): GameState {
  const dailyKey = getDailyCycleKey(nowMs);
  const timedKey = getTimedCycleInfo(nowMs).key;
  return {
    version: 2,
    saveSeed: Math.floor(Math.random() * 1_000_000_000),
    xp: 0,
    honor: 0,
    cowLegs: BALANCE.stamina.cowLegMax,
    cowLegLastTickAt: nowMs,
    towerStamina: BALANCE.stamina.towerMax,
    towerLastTickAt: nowMs,
    hellforgeReadyAt: 0,
    setItems: {},
    completeSets: {},
    runes: {},
    runewords: [],
    furnaceSlots: [null, null, null],
    setAlbum: {},
    runewordAlbum: {},
    dailyCycleKey: dailyKey,
    timedCycleKey: timedKey,
    completedTimedOrderIds: [],
    muted: false,
    tutorialSeen: false,
    lastSettledAt: nowMs,
    logs: [
      {
        id: 'init_log',
        timestamp: nowMs,
        category: 'system',
        text: '欢迎来到《庇护所秘录》！前期先挑战「女伯爵」收集低级符文、制作符文之语入册升级，Lv.20 解锁奶牛关，Lv.25 解锁地狱熔炉！',
        highlight: 'gold',
      },
    ],
  };
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatCraftDuration(seconds: number): string {
  if (seconds <= 0) return '瞬间';
  if (seconds < 60) return `${seconds}秒`;
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const remSec = seconds % 60;
    return remSec > 0 ? `${mins}分${remSec}秒` : `${mins}分钟`;
  }
  const hrs = Math.floor(seconds / 3600);
  const remMin = Math.round((seconds % 3600) / 60);
  return remMin > 0 ? `${hrs}小时${remMin}分` : `${hrs}小时`;
}

/** Map runeword highest rune id to original XP tier key ('1'|'3'|'6'|'12'|'24') so XP stays stable */
export function getRunewordTierHoursKey(
  runeIds: number[]
): keyof typeof BALANCE.xpRewards.craftComplete.runewordByHours {
  const mx = Math.max(...runeIds);
  if (mx <= 12) return '1';
  if (mx <= 19) return '3';
  if (mx <= 25) return '6';
  if (mx <= 29) return '12';
  return '24';
}
