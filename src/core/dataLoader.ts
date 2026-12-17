import runesJson from '../../data/runes.json';
import setsJson from '../../data/sets.json';
import runewordsJson from '../../data/runewords.json';
import merchantsJson from '../../data/merchants.json';
import balanceJson from '../../data/balance.json';
import manifestJson from '../../data/assets_manifest.json';
import levelRewardsJson from '../../data/level_rewards.json';
import type { MerchantDef, RuneDef, RunewordDef, SetDef, SetItemDef } from './types';

export const RUNES: RuneDef[] = runesJson.runes as RuneDef[];
export const RUNE_BY_ID: Record<number, RuneDef> = Object.fromEntries(
  RUNES.map((r) => [r.id, r])
);

export const SETS: SetDef[] = setsJson.sets as SetDef[];
export const SET_BY_ID: Record<string, SetDef> = Object.fromEntries(
  SETS.map((s) => [s.id, s])
);

export const ALL_SET_ITEMS: SetItemDef[] = SETS.flatMap((s) => s.items);
export const SET_ITEM_BY_ID: Record<string, SetItemDef> = Object.fromEntries(
  ALL_SET_ITEMS.map((it) => [it.id, it])
);
export const SET_ITEM_PARENT: Record<string, SetDef> = Object.fromEntries(
  SETS.flatMap((s) => s.items.map((it) => [it.id, s]))
);

export const RUNEWORDS: RunewordDef[] = runewordsJson.runewords as RunewordDef[];
export const RUNEWORD_BY_ID: Record<string, RunewordDef> = Object.fromEntries(
  RUNEWORDS.map((rw) => [rw.id, rw])
);

export const MERCHANTS: MerchantDef[] = merchantsJson.merchants as MerchantDef[];
export const MERCHANT_BY_ID: Record<string, MerchantDef> = Object.fromEntries(
  MERCHANTS.map((m) => [m.id, m])
);

export const BALANCE = balanceJson;
export const ASSETS = manifestJson;
export const LEVEL_REWARDS = levelRewardsJson.rewards as Record<
  string,
  {
    level: number;
    towerStamina: number;
    cowLegs: number;
    honor: number;
    fixedRunes: { runeId: number; count: number }[];
    randomRunes: { minId: number; maxId: number; count: number } | null;
    randomSets: { tier: 'normal' | 'exceptional' | 'elite_class'; count: number } | null;
    note: string;
  }
>;

export function assetUrl(relPath: string): string {
  return relPath.startsWith('/') ? relPath : `/${relPath}`;
}

