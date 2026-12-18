import { SET_ITEM_PARENT } from './dataLoader';

export type TradeTier = 'normal' | 'exceptional' | 'elite_class' | 'cow_king';

export const TRADE_BOX_SIZE = 8;
export const TRADE_LOCK_MS = 5 * 60 * 1000; // 5 minutes

export interface TradeBoxSlot {
  setItemId: string;
  placedAt: number;
  lockedUntil: number;
  lastTradedBy?: string;
}

export interface TradeBoxLog {
  id: string;
  timestamp: number;
  buyer: string;
  seller: string;
  buyerGaveId: string;
  sellerGaveId: string;
}

export const TRADE_TIER_LABEL: Record<TradeTier, string> = {
  normal: '基础绿装',
  exceptional: '扩展绿装',
  elite_class: '精华职业绿装',
  cow_king: '牛魔王专属',
};

/** Returns the strict 1:1 trade tier for a set item, or null if non-tradable (Bul-Kathos). */
export function getTradeTier(setItemId: string): TradeTier | null {
  const parent = SET_ITEM_PARENT[setItemId];
  if (!parent) return null;
  if (parent.id === 'bul_kathos_children') return null;
  if (parent.id === 'cow_kings_leathers') return 'cow_king';
  return parent.tier;
}

export function normalizeTradeBox(raw?: (TradeBoxSlot | null)[] | null): (TradeBoxSlot | null)[] {
  const arr: (TradeBoxSlot | null)[] = Array.isArray(raw) ? raw.slice(0, TRADE_BOX_SIZE) : [];
  while (arr.length < TRADE_BOX_SIZE) arr.push(null);
  return arr;
}
