import {
  ALL_SET_ITEMS,
  BALANCE,
  RUNE_BY_ID,
  RUNES,
  RUNEWORD_BY_ID,
  RUNEWORDS,
  SET_BY_ID,
  SET_ITEM_BY_ID,
  SETS,
} from './dataLoader';
import { getLevelInfo } from './leveling';
import { appendLog } from './timeEngine';
import type { FurnaceTask, GameState, RecipeIngredient, RunewordDef } from './types';

function makeTaskId(): string {
  return `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function hasFurnaceOrQueueCapacity(state: GameState): boolean {
  const info = getLevelInfo(state.xp);
  const activeCount = state.activeFurnaces.slice(0, info.furnaceCount).filter(Boolean).length;
  if (activeCount < info.furnaceCount) return true;
  return state.queue.length < info.queueCapacity;
}

function enqueueOrStart(state: GameState, task: FurnaceTask, nowMs: number): GameState {
  const info = getLevelInfo(state.xp);
  const active = [...state.activeFurnaces];
  while (active.length < info.furnaceCount) active.push(null);

  const freeIdx = active.findIndex((s, i) => i < info.furnaceCount && s === null);
  if (freeIdx !== -1) {
    active[freeIdx] = {
      ...task,
      startedAt: nowMs,
      endsAt: nowMs + task.durationSeconds * 1000,
    };
    return { ...state, activeFurnaces: active };
  }
  return {
    ...state,
    activeFurnaces: active,
    queue: [...state.queue, { ...task, startedAt: null, endsAt: null }],
  };
}

/** Count unlocked runewords in warehouse matching runewordId */
export function countUnlockedRuneword(state: GameState, runewordId: string): number {
  return state.runewords.filter((rw) => rw.runewordId === runewordId && !rw.locked).length;
}

export function getIngredientOwned(state: GameState, ing: RecipeIngredient): number {
  if (ing.type === 'set_item') {
    return state.setItems[ing.id] ?? 0;
  }
  return countUnlockedRuneword(state, ing.id);
}

export function getRuneCountsNeeded(rw: RunewordDef): Record<number, number> {
  const needed: Record<number, number> = {};
  for (const rid of rw.runeIds) {
    needed[rid] = (needed[rid] ?? 0) + 1;
  }
  return needed;
}

// ============================================================================
// 1. RUNE UPGRADE (1-9 instant, 10-32 furnace)
// ============================================================================
export function canUpgradeRune(state: GameState, runeId: number): boolean {
  const def = RUNE_BY_ID[runeId];
  if (!def || def.upgradeTo === null || def.upgradeCount === null) return false;
  if ((state.runes[runeId] ?? 0) < def.upgradeCount) return false;
  if (def.requiresFurnace && !hasFurnaceOrQueueCapacity(state)) return false;
  return true;
}

export function craftRuneUpgrade(
  state: GameState,
  runeId: number,
  nowMs = Date.now()
): { nextState: GameState; instant: boolean } | null {
  if (!canUpgradeRune(state, runeId)) return null;
  const def = RUNE_BY_ID[runeId];
  const targetRune = RUNE_BY_ID[def.upgradeTo!];
  const runes = { ...state.runes, [runeId]: (state.runes[runeId] ?? 0) - def.upgradeCount! };

  if (!def.requiresFurnace) {
    // 1-9 instant craft, no furnace slot needed!
    runes[targetRune.id] = (runes[targetRune.id] ?? 0) + 1;
    const xpGain = BALANCE.xpRewards.craftComplete.runeUpgrade.none;
    const next: GameState = {
      ...state,
      runes,
      xp: state.xp + xpGain,
      logs: appendLog(
        state,
        'craft',
        `瞬间合成：${def.nameZh} ×${def.upgradeCount} → ${targetRune.nameZh} (#${targetRune.id}) +${xpGain} EXP`,
        'orange',
        nowMs
      ),
    };
    return { nextState: next, instant: true };
  }

  const task: FurnaceTask = {
    taskId: makeTaskId(),
    kind: 'rune_upgrade',
    targetId: String(targetRune.id),
    label: `符文升级：${targetRune.nameZh} (#${targetRune.id})`,
    icon: targetRune.icon,
    durationSeconds: def.upgradeTimeSeconds ?? 300,
    startedAt: null,
    endsAt: null,
  };

  let next: GameState = { ...state, runes };
  next = enqueueOrStart(next, task, nowMs);
  next.logs = appendLog(
    next,
    'craft',
    `投入炼卡炉：${def.nameZh} ×${def.upgradeCount} → ${targetRune.nameZh} (${Math.round(task.durationSeconds / 60)}分钟)`,
    'orange',
    nowMs
  );
  return { nextState: next, instant: false };
}

// ============================================================================
// 2. SET ITEM CRAFT
// ============================================================================
export function canCraftSetItem(state: GameState, setItemId: string): boolean {
  const def = SET_ITEM_BY_ID[setItemId];
  if (!def || !def.craftable || !def.recipe.length) return false;
  if (!hasFurnaceOrQueueCapacity(state)) return false;
  return def.recipe.every((ing) => getIngredientOwned(state, ing) >= ing.count);
}

export function craftSetItem(
  state: GameState,
  setItemId: string,
  nowMs = Date.now()
): GameState | null {
  if (!canCraftSetItem(state, setItemId)) return null;
  const def = SET_ITEM_BY_ID[setItemId];
  const setItems = { ...state.setItems };
  let runewords = [...state.runewords];

  for (const ing of def.recipe) {
    if (ing.type === 'set_item') {
      setItems[ing.id] = (setItems[ing.id] ?? 0) - ing.count;
    } else {
      let toRemove = ing.count;
      runewords = runewords.filter((rw) => {
        if (toRemove > 0 && rw.runewordId === ing.id && !rw.locked) {
          toRemove -= 1;
          return false;
        }
        return true;
      });
    }
  }

  const task: FurnaceTask = {
    taskId: makeTaskId(),
    kind: 'set_item',
    targetId: def.id,
    label: def.nameZh,
    icon: def.icon,
    durationSeconds: def.craftTimeSeconds ?? 7200,
    startedAt: null,
    endsAt: null,
  };

  let next: GameState = { ...state, setItems, runewords };
  next = enqueueOrStart(next, task, nowMs);
  next.logs = appendLog(
    next,
    'craft',
    `投入炼卡炉：开始炼制绿装【${def.nameZh}】(${Math.round(task.durationSeconds / 3600)}小时)`,
    'green',
    nowMs
  );
  return next;
}

// ============================================================================
// 3. COMPLETE SET CRAFT (All pieces -> Complete Set Card for Album!)
// ============================================================================
export function canCraftCompleteSet(state: GameState, setId: string): boolean {
  const def = SET_BY_ID[setId];
  if (!def) return false;
  if (!hasFurnaceOrQueueCapacity(state)) return false;
  return def.items.every((it) => (state.setItems[it.id] ?? 0) >= 1);
}

export function craftCompleteSet(
  state: GameState,
  setId: string,
  nowMs = Date.now()
): GameState | null {
  if (!canCraftCompleteSet(state, setId)) return null;
  const def = SET_BY_ID[setId];
  const setItems = { ...state.setItems };
  for (const it of def.items) {
    setItems[it.id] = (setItems[it.id] ?? 0) - 1;
  }

  const task: FurnaceTask = {
    taskId: makeTaskId(),
    kind: 'set_complete',
    targetId: def.id,
    label: `${def.nameZh}（完整套装）`,
    icon: def.items[0].icon,
    durationSeconds: def.completeCraftTimeSeconds,
    startedAt: null,
    endsAt: null,
  };

  let next: GameState = { ...state, setItems };
  next = enqueueOrStart(next, task, nowMs);
  next.logs = appendLog(
    next,
    'craft',
    `投入炼卡炉：合成整套入册卡【${def.nameZh}】(${Math.round(task.durationSeconds / 3600)}小时)`,
    'gold',
    nowMs
  );
  return next;
}

// ============================================================================
// 4. RUNEWORD CRAFT
// ============================================================================
export function canCraftRuneword(state: GameState, runewordId: string): boolean {
  const def = RUNEWORD_BY_ID[runewordId];
  if (!def) return false;
  if (!hasFurnaceOrQueueCapacity(state)) return false;
  const needed = getRuneCountsNeeded(def);
  return Object.entries(needed).every(([rid, cnt]) => (state.runes[Number(rid)] ?? 0) >= cnt);
}

export function craftRuneword(
  state: GameState,
  runewordId: string,
  nowMs = Date.now()
): GameState | null {
  if (!canCraftRuneword(state, runewordId)) return null;
  const def = RUNEWORD_BY_ID[runewordId];
  const needed = getRuneCountsNeeded(def);
  const runes = { ...state.runes };
  for (const [rid, cnt] of Object.entries(needed)) {
    const id = Number(rid);
    runes[id] = (runes[id] ?? 0) - cnt;
  }

  const task: FurnaceTask = {
    taskId: makeTaskId(),
    kind: 'runeword',
    targetId: def.id,
    label: `${def.nameZh}（符文之语）`,
    icon: def.icon,
    durationSeconds: def.craftTimeSeconds,
    startedAt: null,
    endsAt: null,
  };

  let next: GameState = { ...state, runes };
  next = enqueueOrStart(next, task, nowMs);
  next.logs = appendLog(
    next,
    'craft',
    `投入炼卡炉：制作符文之语【${def.nameZh}】(${Math.round(task.durationSeconds / 3600)}小时)`,
    'gold',
    nowMs
  );
  return next;
}

// ============================================================================
// 5. WAREHOUSE REVERSE-CRAFT LOOKUP (Only returns CURRENTLY CRAFTABLE targets!)
// ============================================================================
export interface QuickCraftOption {
  kind: 'set_item' | 'set_complete' | 'runeword' | 'rune_upgrade';
  targetId: string;
  label: string;
  subLabel: string;
  icon: string;
  timeText: string;
}

export function getCraftableOptionsUsingItem(
  state: GameState,
  sourceKind: 'set_item' | 'rune' | 'runeword',
  sourceId: string
): QuickCraftOption[] {
  const results: QuickCraftOption[] = [];

  if (sourceKind === 'set_item') {
    // 1) Set items using this set_item
    for (const it of ALL_SET_ITEMS) {
      if (it.recipe.some((r) => r.type === 'set_item' && r.id === sourceId)) {
        if (canCraftSetItem(state, it.id)) {
          results.push({
            kind: 'set_item',
            targetId: it.id,
            label: it.nameZh,
            subLabel: '绿装散件合成',
            icon: it.icon,
            timeText: `${Math.round((it.craftTimeSeconds ?? 7200) / 3600)}小时`,
          });
        }
      }
    }
    // 2) Complete set using this set_item
    for (const s of SETS) {
      if (s.items.some((it) => it.id === sourceId) && canCraftCompleteSet(state, s.id)) {
        results.push({
          kind: 'set_complete',
          targetId: s.id,
          label: `${s.nameZh}（完整套装）`,
          subLabel: '整套入册卡合成',
          icon: s.items[0].icon,
          timeText: `${Math.round(s.completeCraftTimeSeconds / 3600)}小时`,
        });
      }
    }
  } else if (sourceKind === 'rune') {
    const rid = Number(sourceId);
    // 1) Rune upgrade
    if (canUpgradeRune(state, rid)) {
      const def = RUNE_BY_ID[rid];
      const nextRune = RUNE_BY_ID[def.upgradeTo!];
      results.push({
        kind: 'rune_upgrade',
        targetId: String(rid),
        label: `升级为 ${nextRune.nameZh} (#${nextRune.id})`,
        subLabel: `${def.nameZh} ×${def.upgradeCount}`,
        icon: nextRune.icon,
        timeText: def.requiresFurnace ? `${Math.round((def.upgradeTimeSeconds ?? 300) / 60)}分钟` : '瞬间完成',
      });
    }
    // 2) Runewords using this rune
    for (const rw of RUNEWORDS) {
      if (rw.runeIds.includes(rid) && canCraftRuneword(state, rw.id)) {
        results.push({
          kind: 'runeword',
          targetId: rw.id,
          label: `${rw.nameZh} (${rw.nameEn})`,
          subLabel: rw.runes.join(' + '),
          icon: rw.icon,
          timeText: `${Math.round(rw.craftTimeSeconds / 3600)}小时`,
        });
      }
    }
  } else if (sourceKind === 'runeword') {
    for (const it of ALL_SET_ITEMS) {
      if (it.recipe.some((r) => r.type === 'runeword' && r.id === sourceId)) {
        if (canCraftSetItem(state, it.id)) {
          results.push({
            kind: 'set_item',
            targetId: it.id,
            label: it.nameZh,
            subLabel: '消耗未加锁符文之语',
            icon: it.icon,
            timeText: `${Math.round((it.craftTimeSeconds ?? 7200) / 3600)}小时`,
          });
        }
      }
    }
  }

  return results;
}

export function toggleRunewordLock(state: GameState, uid: string): GameState {
  return {
    ...state,
    runewords: state.runewords.map((rw) =>
      rw.uid === uid ? { ...rw, locked: !rw.locked } : rw
    ),
  };
}

