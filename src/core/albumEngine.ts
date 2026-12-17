import { BALANCE, RUNEWORD_BY_ID, SET_BY_ID } from './dataLoader';
import { appendLog, getRunewordTierHoursKey } from './timeEngine';
import type { GameState } from './types';

export function getSetAlbumXp(setId: string): number {
  const def = SET_BY_ID[setId];
  if (!def) return 1000;
  const special = BALANCE.xpRewards.albumRegister.specialSet as Record<string, number>;
  if (special[setId]) return special[setId];

  const pieceKey = String(def.items.length);
  if (def.tier === 'normal') {
    const map = BALANCE.xpRewards.albumRegister.normalSetByPieces as Record<string, number>;
    return map[pieceKey] ?? 1000;
  }
  if (def.tier === 'exceptional') {
    const map = BALANCE.xpRewards.albumRegister.exceptionalSetByPieces as Record<string, number>;
    return map[pieceKey] ?? 5000;
  }
  const map = BALANCE.xpRewards.albumRegister.eliteClassSetByPieces as Record<string, number>;
  return map[pieceKey] ?? 18000;
}

export function getRunewordAlbumXp(runewordId: string): number {
  const def = RUNEWORD_BY_ID[runewordId];
  if (!def) return 600;
  const tierKey = getRunewordTierHoursKey(def.runeIds);
  const map = BALANCE.xpRewards.albumRegister.runewordByHours as Record<string, number>;
  return map[tierKey] ?? 1800;
}

export function canRegisterCompleteSet(state: GameState, setId: string): boolean {
  return (state.completeSets[setId] ?? 0) >= 1;
}

export function registerCompleteSet(
  state: GameState,
  setId: string,
  nowMs = Date.now()
): { nextState: GameState; xpGained: number } | null {
  if (!canRegisterCompleteSet(state, setId)) return null;
  const def = SET_BY_ID[setId];
  const xpGained = getSetAlbumXp(setId);
  const prevRec = state.setAlbum[setId];
  const newCount = (prevRec?.count ?? 0) + 1;

  const next: GameState = {
    ...state,
    xp: state.xp + xpGained,
    completeSets: {
      ...state.completeSets,
      [setId]: (state.completeSets[setId] ?? 0) - 1,
    },
    setAlbum: {
      ...state.setAlbum,
      [setId]: {
        firstRegisteredAt: prevRec?.firstRegisteredAt ?? nowMs,
        count: newCount,
      },
    },
    logs: appendLog(
      state,
      'album',
      `图鉴入册：【${def.nameZh}】整套入册成功（累计第 ${newCount} 次）+${xpGained.toLocaleString()} EXP`,
      'gold',
      nowMs
    ),
  };

  return { nextState: next, xpGained };
}

export function registerRuneword(
  state: GameState,
  warehouseUid: string,
  nowMs = Date.now()
): { nextState: GameState; xpGained: number } | null {
  const inst = state.runewords.find((r) => r.uid === warehouseUid);
  if (!inst) return null;

  const def = RUNEWORD_BY_ID[inst.runewordId];
  const xpGained = getRunewordAlbumXp(inst.runewordId);
  const prevRec = state.runewordAlbum[inst.runewordId];
  const newCount = (prevRec?.count ?? 0) + 1;
  const nextCollection = [inst, ...(prevRec?.collection ?? [])];

  const next: GameState = {
    ...state,
    xp: state.xp + xpGained,
    runewords: state.runewords.filter((r) => r.uid !== warehouseUid),
    runewordAlbum: {
      ...state.runewordAlbum,
      [inst.runewordId]: {
        firstRegisteredAt: prevRec?.firstRegisteredAt ?? nowMs,
        count: newCount,
        displayUid: prevRec?.displayUid ?? inst.uid,
        collection: nextCollection,
      },
    },
    logs: appendLog(
      state,
      'album',
      `符文之语入册：【${def.nameZh}${inst.variantLabel ? `·${inst.variantLabel}` : ''}】入册成功（累计第 ${newCount} 次）+${xpGained.toLocaleString()} EXP`,
      inst.isPerfect ? 'bonus' : 'gold',
      nowMs
    ),
  };

  return { nextState: next, xpGained };
}

export function setDisplayRuneword(
  state: GameState,
  runewordId: string,
  albumUid: string
): GameState {
  const rec = state.runewordAlbum[runewordId];
  if (!rec || !rec.collection.some((c) => c.uid === albumUid)) return state;
  return {
    ...state,
    runewordAlbum: {
      ...state.runewordAlbum,
      [runewordId]: {
        ...rec,
        displayUid: albumUid,
      },
    },
  };
}

/**
 * Swap a runeword in the album with a same-name runeword in the warehouse.
 * Grants NO XP and does NOT increment album registration count.
 */
export function swapRunewordWithAlbum(
  state: GameState,
  runewordId: string,
  albumUid: string,
  warehouseUid: string,
  nowMs = Date.now()
): GameState | null {
  const rec = state.runewordAlbum[runewordId];
  if (!rec) return null;
  const albumInst = rec.collection.find((c) => c.uid === albumUid);
  const whInst = state.runewords.find(
    (w) => w.uid === warehouseUid && w.runewordId === runewordId
  );
  if (!albumInst || !whInst) return null;

  const def = RUNEWORD_BY_ID[runewordId];
  const nextCollection = rec.collection.map((c) => (c.uid === albumUid ? whInst : c));
  const nextWarehouse = state.runewords.map((w) => (w.uid === warehouseUid ? albumInst : w));
  const nextDisplayUid = rec.displayUid === albumUid ? whInst.uid : rec.displayUid;

  return {
    ...state,
    runewords: nextWarehouse,
    runewordAlbum: {
      ...state.runewordAlbum,
      [runewordId]: {
        ...rec,
        displayUid: nextDisplayUid,
        collection: nextCollection,
      },
    },
    logs: appendLog(
      state,
      'album',
      `图鉴交换：已将【${def.nameZh}】收藏品与仓库同名物品互换（无经验、不增次数）`,
      'gold',
      nowMs
    ),
  };
}

