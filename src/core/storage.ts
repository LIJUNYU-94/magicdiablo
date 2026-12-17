import { createInitialState, settleState } from './timeEngine';
import type { GameState } from './types';

const STORAGE_KEY = 'horadric_archive_save_v1';

export interface GameStorageAdapter {
  load(nowMs?: number): GameState;
  save(state: GameState): void;
  reset(nowMs?: number): GameState;
  clear(): void;
}

class LocalStorageAdapter implements GameStorageAdapter {
  load(nowMs = Date.now()): GameState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = createInitialState(nowMs);
        this.save(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw) as GameState;
      const settled = settleState(parsed, nowMs);
      this.save(settled);
      return settled;
    } catch {
      const fresh = createInitialState(nowMs);
      this.save(fresh);
      return fresh;
    }
  }

  save(state: GameState): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota error
    }
  }

  reset(nowMs = Date.now()): GameState {
    const fresh = createInitialState(nowMs);
    this.save(fresh);
    return fresh;
  }

  clear(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export const storage: GameStorageAdapter = new LocalStorageAdapter();

