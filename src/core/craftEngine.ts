import {
  ALL_SET_ITEMS,
  BALANCE,
  RUNE_BY_ID,
  RUNES,
  RUNEWORD_BY_ID,
  RUNEWORDS,
  SET_BY_ID,
  SET_ITEM_BY_ID,
  SET_ITEM_PARENT,
  SETS,
} from './dataLoader';
import { getLevelInfo } from './leveling';
import { appendLog, rollRunewordInstance, settleState } from './timeEngine';
import type {
  FurnaceTask,
  GameState,
  RecipeIngredient,
  RunewordDef,
  RunewordInstance,
} from './types';

function makeTaskId(): string {
  return `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function hasFreeFurnaceSlot(state: GameState): boolean {
  const info = getLevelInfo(state.xp);
  const slots = state.furnaceSlots ?? [];
  for (let i = 0; i < info.totalSlots; i++) {
    if (!slots[i]) return true;
  }
  return false;
}

function insertIntoSlot(state: GameState, task: Omit<FurnaceTask, 'status'>, nowMs: number): GameState {
  const info = getLevelInfo(state.xp);
  const slots = [...(state.furnaceSlots ?? [])];
  while (slots.length < info.totalSlots) slots.push(null);

  const freeIdx = slots.findIndex((s, i) => i < info.totalSlots && s === null);
  if (freeIdx === -1) return state;

  slots[freeIdx] = {
    ...task,
    status: 'queued',
    startedAt: null,
    endsAt: null,
  };

  return settleState({ ...state, furnaceSlots: slots }, nowMs);
}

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
// 1. RUNE UPGRADE
// ============================================================================
export function hasMaterialsForRuneUpgrade(state: GameState, runeId: number): boolean {
  const def = RUNE_BY_ID[runeId];
  if (!def || def.upgradeTo === null || def.upgradeCount === null) return false;
  return (state.runes[runeId] ?? 0) >= def.upgradeCount;
}

export function canUpgradeRune(state: GameState, runeId: number): boolean {
  if (!hasMaterialsForRuneUpgrade(state, runeId)) return false;
  const def = RUNE_BY_ID[runeId];
  if (def.requiresFurnace && !hasFreeFurnaceSlot(state)) return false;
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

  let next: GameState = { ...state, runes };
  next = insertIntoSlot(
    next,
    {
      taskId: makeTaskId(),
      kind: 'rune_upgrade',
      targetId: String(targetRune.id),
      label: `符文升级：${targetRune.nameZh} (#${targetRune.id})`,
      icon: targetRune.icon,
      durationSeconds: def.upgradeTimeSeconds ?? 300,
      startedAt: null,
      endsAt: null,
    },
    nowMs
  );
  next.logs = appendLog(
    next,
    'craft',
    `投入炼卡槽：${def.nameZh} ×${def.upgradeCount} → ${targetRune.nameZh} (${Math.round((def.upgradeTimeSeconds ?? 300) / 60)}分钟)`,
    'orange',
    nowMs
  );
  return { nextState: next, instant: false };
}

// ============================================================================
// 2. SET ITEM CRAFT
// ============================================================================
export function hasMaterialsForSetItem(state: GameState, setItemId: string): boolean {
  const def = SET_ITEM_BY_ID[setItemId];
  if (!def || !def.craftable || !def.recipe.length) return false;
  return def.recipe.every((ing) => getIngredientOwned(state, ing) >= ing.count);
}

export function canCraftSetItem(state: GameState, setItemId: string): boolean {
  return hasMaterialsForSetItem(state, setItemId) && hasFreeFurnaceSlot(state);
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
  const consumedRunewords: RunewordInstance[] = [];

  for (const ing of def.recipe) {
    if (ing.type === 'set_item') {
      setItems[ing.id] = (setItems[ing.id] ?? 0) - ing.count;
    } else {
      let toRemove = ing.count;
      runewords = runewords.filter((rw) => {
        if (toRemove > 0 && rw.runewordId === ing.id && !rw.locked) {
          toRemove -= 1;
          consumedRunewords.push(rw);
          return false;
        }
        return true;
      });
    }
  }

  let next: GameState = { ...state, setItems, runewords };
  next = insertIntoSlot(
    next,
    {
      taskId: makeTaskId(),
      kind: 'set_item',
      targetId: def.id,
      label: def.nameZh,
      icon: def.icon,
      durationSeconds: def.craftTimeSeconds ?? 7200,
      startedAt: null,
      endsAt: null,
      consumedRunewords: consumedRunewords.length > 0 ? consumedRunewords : undefined,
    },
    nowMs
  );
  next.logs = appendLog(
    next,
    'craft',
    `投入炼卡槽：开始炼制绿装【${def.nameZh}】(${Math.round((def.craftTimeSeconds ?? 7200) / 3600)}小时)`,
    'green',
    nowMs
  );
  return next;
}

// ============================================================================
// 3. COMPLETE SET CRAFT
// ============================================================================
export function hasMaterialsForCompleteSet(state: GameState, setId: string): boolean {
  const def = SET_BY_ID[setId];
  if (!def) return false;
  return def.items.every((it) => (state.setItems[it.id] ?? 0) >= 1);
}

export function canCraftCompleteSet(state: GameState, setId: string): boolean {
  return hasMaterialsForCompleteSet(state, setId) && hasFreeFurnaceSlot(state);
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

  let next: GameState = { ...state, setItems };
  next = insertIntoSlot(
    next,
    {
      taskId: makeTaskId(),
      kind: 'set_complete',
      targetId: def.id,
      label: `${def.nameZh}（完整套装）`,
      icon: def.items[0].icon,
      durationSeconds: def.completeCraftTimeSeconds,
      startedAt: null,
      endsAt: null,
    },
    nowMs
  );
  next.logs = appendLog(
    next,
    'craft',
    `投入炼卡槽：合成整套入册卡【${def.nameZh}】(${Math.round(def.completeCraftTimeSeconds / 3600)}小时)`,
    'gold',
    nowMs
  );
  return next;
}

// ============================================================================
// 4. RUNEWORD CRAFT
// ============================================================================
export function hasMaterialsForRuneword(state: GameState, runewordId: string): boolean {
  const def = RUNEWORD_BY_ID[runewordId];
  if (!def) return false;
  const needed = getRuneCountsNeeded(def);
  return Object.entries(needed).every(([rid, cnt]) => (state.runes[Number(rid)] ?? 0) >= cnt);
}

export function canCraftRuneword(state: GameState, runewordId: string): boolean {
  return hasMaterialsForRuneword(state, runewordId) && hasFreeFurnaceSlot(state);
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

  let next: GameState = { ...state, runes };
  next = insertIntoSlot(
    next,
    {
      taskId: makeTaskId(),
      kind: 'runeword',
      targetId: def.id,
      label: `${def.nameZh}（符文之语）`,
      icon: def.icon,
      durationSeconds: def.craftTimeSeconds,
      startedAt: null,
      endsAt: null,
    },
    nowMs
  );
  next.logs = appendLog(
    next,
    'craft',
    `投入炼卡槽：制作符文之语【${def.nameZh}】(${Math.round(def.craftTimeSeconds / 3600)}小时)`,
    'gold',
    nowMs
  );
  return next;
}

// ============================================================================
// 5. CATALOG OF EVERYTHING CURRENTLY CRAFTABLE (Default view when clicking furnace!)
// ============================================================================
export interface CraftableEntry {
  kind: 'set_complete' | 'set_item' | 'runeword' | 'rune_upgrade';
  targetId: string;
  label: string;
  subLabel: string;
  icon: string;
  timeText: string;
  canCraft: boolean;
  ownedCount: number;
  albumCount?: number;
  inFurnaceCount: number;
  ingredients: { label: string; icon: string; owned: number; needed: number }[];
}

function getTargetStatus(
  state: GameState,
  kind: CraftableEntry['kind'],
  targetId: string
): { ownedCount: number; albumCount?: number; inFurnaceCount: number } {
  const slots = state.furnaceSlots ?? [];
  if (kind === 'set_complete') {
    return {
      ownedCount: state.completeSets[targetId] ?? 0,
      albumCount: state.setAlbum[targetId]?.count ?? 0,
      inFurnaceCount: slots.filter((s) => s?.kind === 'set_complete' && s.targetId === targetId).length,
    };
  }
  if (kind === 'set_item') {
    return {
      ownedCount: state.setItems[targetId] ?? 0,
      inFurnaceCount: slots.filter((s) => s?.kind === 'set_item' && s.targetId === targetId).length,
    };
  }
  if (kind === 'runeword') {
    return {
      ownedCount: state.runewords.filter((rw) => rw.runewordId === targetId).length,
      albumCount: state.runewordAlbum[targetId]?.count ?? 0,
      inFurnaceCount: slots.filter((s) => s?.kind === 'runeword' && s.targetId === targetId).length,
    };
  }
  // rune_upgrade: targetId is source runeId, actual output rune is upgradeTo
  const srcRune = RUNE_BY_ID[Number(targetId)];
  const outId = srcRune?.upgradeTo;
  return {
    ownedCount: outId ? state.runes[outId] ?? 0 : 0,
    inFurnaceCount: outId
      ? slots.filter((s) => s?.kind === 'rune_upgrade' && Number(s.targetId) === outId).length
      : 0,
  };
}

export function getAllCraftableNow(state: GameState): CraftableEntry[] {
  const list: CraftableEntry[] = [];
  const hasSlot = hasFreeFurnaceSlot(state);

  // 1) Complete sets whose materials are ready
  for (const s of SETS) {
    if (hasMaterialsForCompleteSet(state, s.id)) {
      list.push({
        kind: 'set_complete',
        targetId: s.id,
        label: `★ ${s.nameZh}（完整套装）`,
        subLabel: '整套入册卡',
        icon: s.items[0].icon,
        timeText: `${Math.round(s.completeCraftTimeSeconds / 3600)}小时`,
        canCraft: hasSlot,
        ...getTargetStatus(state, 'set_complete', s.id),
        ingredients: s.items.map((it) => ({
          label: it.nameZh,
          icon: it.icon,
          owned: state.setItems[it.id] ?? 0,
          needed: 1,
        })),
      });
    }
  }

  // 2) Set items whose materials are ready
  for (const it of ALL_SET_ITEMS) {
    if (hasMaterialsForSetItem(state, it.id)) {
      const parent = SET_ITEM_PARENT[it.id];
      list.push({
        kind: 'set_item',
        targetId: it.id,
        label: it.nameZh,
        subLabel: `${parent.nameZh} · ${it.slot}`,
        icon: it.icon,
        timeText: `${Math.round((it.craftTimeSeconds ?? 7200) / 3600)}小时`,
        canCraft: hasSlot,
        ...getTargetStatus(state, 'set_item', it.id),
        ingredients: it.recipe.map((ing) => ({
          label: ing.type === 'set_item' ? SET_ITEM_BY_ID[ing.id].nameZh : RUNEWORD_BY_ID[ing.id].nameZh,
          icon: ing.type === 'set_item' ? SET_ITEM_BY_ID[ing.id].icon : RUNEWORD_BY_ID[ing.id].icon,
          owned: getIngredientOwned(state, ing),
          needed: ing.count,
        })),
      });
    }
  }

  // 3) Runewords whose materials are ready
  for (const rw of RUNEWORDS) {
    if (hasMaterialsForRuneword(state, rw.id)) {
      const needed = getRuneCountsNeeded(rw);
      list.push({
        kind: 'runeword',
        targetId: rw.id,
        label: `${rw.nameZh} (${rw.nameEn})`,
        subLabel: rw.runes.join(' + '),
        icon: rw.icon,
        timeText: `${Math.round(rw.craftTimeSeconds / 3600)}小时`,
        canCraft: hasSlot,
        ...getTargetStatus(state, 'runeword', rw.id),
        ingredients: Object.entries(needed).map(([rid, cnt]) => {
          const r = RUNE_BY_ID[Number(rid)];
          return { label: r.nameZh, icon: r.icon, owned: state.runes[r.id] ?? 0, needed: cnt };
        }),
      });
    }
  }

  // Note: Rune upgrades have their own dedicated "符文升级" tab and are intentionally excluded from "当前可合成"

  // Prioritize: 1) Unregistered in album (albumCount === 0) & not owned/crafting
  //             2) Unowned items (ownedCount === 0 & inFurnaceCount === 0)
  //             3) Unregistered in album
  //             4) Everything else
  const priorityScore = (e: CraftableEntry): number => {
    const unreg = e.albumCount === 0;
    const unowned = e.ownedCount === 0 && e.inFurnaceCount === 0;
    if (unreg && unowned) return 0;
    if (unowned) return 1;
    if (unreg) return 2;
    if (e.ownedCount === 0) return 3;
    return 4;
  };

  return list.sort((a, b) => priorityScore(a) - priorityScore(b));
}

/**
 * Warehouse item detail lookup: returns ALL recipes that use this item (both craftable and lacking),
 * sorted with craftable recipes first, with exact owned/needed breakdown for every material!
 */
export function getAllRecipesUsingItem(
  state: GameState,
  sourceKind: 'set_item' | 'rune' | 'runeword',
  sourceId: string
): CraftableEntry[] {
  const results: CraftableEntry[] = [];

  if (sourceKind === 'set_item') {
    const parent = SET_ITEM_PARENT[sourceId];
    if (parent) {
      results.push({
        kind: 'set_complete',
        targetId: parent.id,
        label: `★ ${parent.nameZh}（完整套装）`,
        subLabel: '整套合成 → 图鉴入册',
        icon: parent.items[0].icon,
        timeText: `${Math.round(parent.completeCraftTimeSeconds / 3600)}小时`,
        canCraft: canCraftCompleteSet(state, parent.id),
        ...getTargetStatus(state, 'set_complete', parent.id),
        ingredients: parent.items.map((it) => ({
          label: it.nameZh,
          icon: it.icon,
          owned: state.setItems[it.id] ?? 0,
          needed: 1,
        })),
      });
    }
    for (const it of ALL_SET_ITEMS) {
      if (it.recipe.some((r) => r.type === 'set_item' && r.id === sourceId)) {
        const p = SET_ITEM_PARENT[it.id];
        results.push({
          kind: 'set_item',
          targetId: it.id,
          label: it.nameZh,
          subLabel: `${p.nameZh} · ${it.slot}`,
          icon: it.icon,
          timeText: `${Math.round((it.craftTimeSeconds ?? 7200) / 3600)}小时`,
          canCraft: canCraftSetItem(state, it.id),
          ...getTargetStatus(state, 'set_item', it.id),
          ingredients: it.recipe.map((ing) => ({
            label: ing.type === 'set_item' ? SET_ITEM_BY_ID[ing.id].nameZh : RUNEWORD_BY_ID[ing.id].nameZh,
            icon: ing.type === 'set_item' ? SET_ITEM_BY_ID[ing.id].icon : RUNEWORD_BY_ID[ing.id].icon,
            owned: getIngredientOwned(state, ing),
            needed: ing.count,
          })),
        });
      }
    }
  } else if (sourceKind === 'rune') {
    const rid = Number(sourceId);
    const r = RUNE_BY_ID[rid];
    if (r && r.upgradeTo !== null && r.upgradeCount !== null) {
      const nextR = RUNE_BY_ID[r.upgradeTo];
      results.push({
        kind: 'rune_upgrade',
        targetId: String(rid),
        label: `升级为 ${nextR.nameZh} (#${nextR.id})`,
        subLabel: `${r.nameZh} ×${r.upgradeCount}`,
        icon: nextR.icon,
        timeText: r.requiresFurnace ? `${Math.round((r.upgradeTimeSeconds ?? 300) / 60)}分钟` : '⚡ 瞬间完成',
        canCraft: canUpgradeRune(state, rid),
        ...getTargetStatus(state, 'rune_upgrade', String(rid)),
        ingredients: [
          { label: r.nameZh, icon: r.icon, owned: state.runes[rid] ?? 0, needed: r.upgradeCount },
        ],
      });
    }
    for (const rw of RUNEWORDS) {
      if (rw.runeIds.includes(rid)) {
        const needed = getRuneCountsNeeded(rw);
        results.push({
          kind: 'runeword',
          targetId: rw.id,
          label: `${rw.nameZh} (${rw.nameEn})`,
          subLabel: rw.runes.join(' + '),
          icon: rw.icon,
          timeText: `${Math.round(rw.craftTimeSeconds / 3600)}小时`,
          canCraft: canCraftRuneword(state, rw.id),
          ...getTargetStatus(state, 'runeword', rw.id),
          ingredients: Object.entries(needed).map(([k, cnt]) => {
            const rd = RUNE_BY_ID[Number(k)];
            return { label: rd.nameZh, icon: rd.icon, owned: state.runes[rd.id] ?? 0, needed: cnt };
          }),
        });
      }
    }
  } else if (sourceKind === 'runeword') {
    for (const it of ALL_SET_ITEMS) {
      if (it.recipe.some((r) => r.type === 'runeword' && r.id === sourceId)) {
        const p = SET_ITEM_PARENT[it.id];
        results.push({
          kind: 'set_item',
          targetId: it.id,
          label: it.nameZh,
          subLabel: `${p.nameZh} · ${it.slot}`,
          icon: it.icon,
          timeText: `${Math.round((it.craftTimeSeconds ?? 7200) / 3600)}小时`,
          canCraft: canCraftSetItem(state, it.id),
          ...getTargetStatus(state, 'set_item', it.id),
          ingredients: it.recipe.map((ing) => ({
            label: ing.type === 'set_item' ? SET_ITEM_BY_ID[ing.id].nameZh : RUNEWORD_BY_ID[ing.id].nameZh,
            icon: ing.type === 'set_item' ? SET_ITEM_BY_ID[ing.id].icon : RUNEWORD_BY_ID[ing.id].icon,
            owned: getIngredientOwned(state, ing),
            needed: ing.count,
          })),
        });
      }
    }
  }

  return results.sort((a, b) => Number(b.canCraft) - Number(a.canCraft));
}

export function toggleRunewordLock(state: GameState, uid: string): GameState {
  return {
    ...state,
    runewords: state.runewords.map((rw) =>
      rw.uid === uid ? { ...rw, locked: !rw.locked } : rw
    ),
  };
}

/**
 * Cancel a queued or running furnace slot and refund 100% of consumed materials.
 * Completed slots cannot be cancelled (they should be claimed).
 */
export function cancelFurnaceSlot(
  state: GameState,
  slotIndex: number,
  nowMs = Date.now()
): GameState | null {
  const slots = [...(state.furnaceSlots ?? [])];
  const task = slots[slotIndex];
  if (!task || task.status === 'completed') return null;

  const runes = { ...state.runes };
  const setItems = { ...state.setItems };
  const runewords = [...state.runewords];

  if (task.kind === 'rune_upgrade') {
    const targetId = Number(task.targetId);
    const srcRune = RUNE_BY_ID[targetId - 1];
    if (srcRune && srcRune.upgradeCount) {
      runes[srcRune.id] = (runes[srcRune.id] ?? 0) + srcRune.upgradeCount;
    }
  } else if (task.kind === 'set_item') {
    const def = SET_ITEM_BY_ID[task.targetId];
    if (def) {
      for (const ing of def.recipe) {
        if (ing.type === 'set_item') {
          setItems[ing.id] = (setItems[ing.id] ?? 0) + ing.count;
        }
      }
      if (task.consumedRunewords && task.consumedRunewords.length > 0) {
        runewords.push(...task.consumedRunewords);
      } else {
        // Fallback for legacy slots created before consumedRunewords tracking
        for (const ing of def.recipe) {
          if (ing.type === 'runeword') {
            for (let k = 0; k < ing.count; k++) {
              runewords.push(rollRunewordInstance(ing.id, nowMs));
            }
          }
        }
      }
    }
  } else if (task.kind === 'set_complete') {
    const def = SET_BY_ID[task.targetId];
    if (def) {
      for (const it of def.items) {
        setItems[it.id] = (setItems[it.id] ?? 0) + 1;
      }
    }
  } else if (task.kind === 'runeword') {
    const def = RUNEWORD_BY_ID[task.targetId];
    if (def) {
      const needed = getRuneCountsNeeded(def);
      for (const [rid, cnt] of Object.entries(needed)) {
        const id = Number(rid);
        runes[id] = (runes[id] ?? 0) + cnt;
      }
    }
  }

  slots[slotIndex] = null;
  let next: GameState = {
    ...state,
    runes,
    setItems,
    runewords,
    furnaceSlots: slots,
    logs: appendLog(
      state,
      'craft',
      `已取消炼卡槽 ${slotIndex + 1}【${task.label}】，材料已全额退还仓库`,
      undefined,
      nowMs
    ),
  };
  // Re-settle so any waiting queued slot immediately ignites if a running slot was freed
  next = settleState(next, nowMs);
  return next;
}
