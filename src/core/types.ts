export type Difficulty = 'normal' | 'nightmare' | 'hell';

export type SetTier = 'normal' | 'exceptional' | 'elite_class';

export interface RuneDef {
  id: number;
  code: string;
  nameEn: string;
  nameZh: string;
  upgradeTo: number | null;
  upgradeCount: number | null;
  originalGemTier: 'none' | 'chipped' | 'flawed' | 'normal' | 'flawless' | null;
  upgradeTimeSeconds: number | null;
  requiresFurnace: boolean;
  icon: string;
}

export interface RecipeIngredient {
  type: 'set_item' | 'runeword';
  id: string;
  count: number;
}

export interface SetItemDef {
  id: string;
  nameEn: string;
  nameZh: string;
  slot: string;
  craftable: boolean;
  craftTimeSeconds: number | null;
  recipe: RecipeIngredient[];
  icon: string;
}

export interface SetDef {
  id: string;
  nameEn: string;
  nameZh: string;
  tier: SetTier;
  classRestriction: string | null;
  patch: string;
  specialRule?: string;
  completeCraftTimeSeconds: number;
  items: SetItemDef[];
}

export interface RunewordVariableDef {
  key: string;
  label: string;
  min: number;
  max: number;
  unit: string;
}

export interface RunewordVariantDef {
  key: string;
  label: string;
  icon: string;
  variables: RunewordVariableDef[];
}

export interface RunewordDef {
  id: string;
  nameEn: string;
  nameZh: string;
  patch: string;
  runes: string[];
  runeIds: number[];
  craftTimeSeconds: number;
  variables: RunewordVariableDef[];
  variants?: RunewordVariantDef[];
  icon: string;
  note?: string;
}

export interface MerchantDef {
  id: string;
  nameEn: string;
  nameZh: string;
  title: string;
  hasHonorShop: boolean;
  icon: string;
  honorShopItems?: { setItemId: string; priceHonor: number }[];
}

export interface RunewordInstance {
  uid: string;
  runewordId: string;
  variantKey?: string;
  variantLabel?: string;
  rolls: Record<string, number>;
  isPerfect: boolean;
  locked: boolean;
  createdAt: number;
}

export type FurnaceTaskKind = 'set_item' | 'set_complete' | 'runeword' | 'rune_upgrade';
export type FurnaceTaskStatus = 'queued' | 'running' | 'completed';

export interface FurnaceTask {
  taskId: string;
  kind: FurnaceTaskKind;
  targetId: string; // setItemId | setId | runewordId | runeId(string)
  label: string;
  icon: string;
  durationSeconds: number;
  status: FurnaceTaskStatus;
  startedAt: number | null;
  endsAt: number | null;
  /** Exact runeword instances consumed (so cancel refunds identical rolls without re-rolling) */
  consumedRunewords?: RunewordInstance[];
}

export interface ClaimedCraftResult {
  kind: FurnaceTaskKind;
  targetId?: string;
  title: string;
  subtitle: string;
  icon: string;
  xpGained: number;
  isPerfect?: boolean;
  runewordInstance?: RunewordInstance;
}

export interface SetAlbumRecord {
  firstRegisteredAt: number;
  count: number;
}

export interface RunewordAlbumRecord {
  firstRegisteredAt: number;
  count: number;
  displayUid: string;
  collection: RunewordInstance[];
}

export interface LogEntry {
  id: string;
  timestamp: number;
  category: 'drop' | 'craft' | 'album' | 'merchant' | 'system';
  text: string;
  highlight?: 'green' | 'orange' | 'gold' | 'bonus';
}

export interface DropOutcome {
  kind: 'set_item' | 'rune';
  id: string;
  nameZh: string;
  nameEn: string;
  icon: string;
  isBonus: boolean;
  isRare: boolean;
  tierLabel: string;
}

export interface GameState {
  version: number;
  saveSeed: number;
  xp: number;
  honor: number;

  // Stamina & Cooldowns (ms timestamps)
  cowLegs: number;
  cowLegLastTickAt: number;
  towerStamina: number;
  towerLastTickAt: number;
  hellforgeReadyAt: number;

  // Inventory
  setItems: Record<string, number>;
  completeSets: Record<string, number>;
  runes: Record<number, number>;
  runewords: RunewordInstance[];

  // Unified Furnace Slots (3..7 identical slots; first N run concurrently, rest wait, completed stay until manually claimed!)
  furnaceSlots: (FurnaceTask | null)[];
  // Legacy fields kept optional for seamless migration of existing cloud saves
  activeFurnaces?: (FurnaceTask | null)[];
  queue?: FurnaceTask[];

  // Albums
  setAlbum: Record<string, SetAlbumRecord>;
  runewordAlbum: Record<string, RunewordAlbumRecord>;

  // Merchant cycle tracking
  dailyCycleKey: string;
  timedCycleKey: string;
  completedTimedOrderIds: string[];

  muted: boolean;
  tutorialSeen?: boolean;
  lastSettledAt: number;
  logs: LogEntry[];
}
