import fs from 'node:fs';
import path from 'node:path';
import type { GameState } from '../src/core/types.ts';
import type { TradeBoxLog, TradeBoxSlot } from '../src/core/tradeBox.ts';

export type UserRole = 'admin' | 'player';

export interface UserRecord {
  username: string;
  passwordHash: string;
  role?: UserRole;
  createdAt: number;
  updatedAt: number;
  state: GameState;
  tradeBox?: (TradeBoxSlot | null)[];
  tradeLogs?: TradeBoxLog[];
}

export function getUserRole(user: Pick<UserRecord, 'username' | 'role'>): UserRole {
  if (user.role === 'admin' || user.username.toLowerCase() === 'admin') {
    return 'admin';
  }
  return 'player';
}

interface DbSchema {
  version: number;
  globalSeed: number;
  users: Record<string, UserRecord>;
}

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'server_data');
const DB_FILE = path.join(DATA_DIR, 'horadric_db.json');

let cache: DbSchema | null = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb(): DbSchema {
  if (cache) return cache;
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      cache = JSON.parse(raw) as DbSchema;
      return cache;
    } catch {
      // Fall through to fresh db if corrupted
    }
  }
  cache = {
    version: 1,
    globalSeed: 20261216,
    users: {},
  };
  saveDb(cache);
  return cache;
}

/** Atomic write via temp file + rename to prevent corruption on crash */
export function saveDb(db: DbSchema): void {
  ensureDir();
  cache = db;
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
}

