import type { MerchantOrder } from './merchantEngine';
import type { GameState, MerchantDef, RunewordAlbumRecord, SetAlbumRecord } from './types';

const TOKEN_KEY = 'horadric_auth_token';
const USER_KEY = 'horadric_auth_username';

export interface AuthSession {
  token: string;
  username: string;
}

export interface GlobalMerchantsPayload {
  serverTime: number;
  globalSeed: number;
  dailyKey: string;
  timedKey: string;
  nextTimedRefreshAt: number;
  dailyMerchant: MerchantDef;
  timedMerchant: MerchantDef;
  dailyOrders: MerchantOrder[];
  timedOrders: MerchantOrder[];
}

export interface PlayerSummary {
  username: string;
  level: number;
  title: string;
  frame: 'normal' | 'nightmare' | 'hell' | 'legend';
  setAlbumCount: number;
  runewordAlbumCount: number;
  honor: number;
  updatedAt: number;
}

export interface PublicPlayerAlbum {
  username: string;
  level: number;
  title: string;
  frame: 'normal' | 'nightmare' | 'hell' | 'legend';
  honor: number;
  setAlbum: Record<string, SetAlbumRecord>;
  runewordAlbum: Record<string, RunewordAlbumRecord>;
}

export function getSavedSession(): AuthSession | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const username = localStorage.getItem(USER_KEY);
    if (token && username) return { token, username };
  } catch {
    // ignore
  }
  return null;
}

export function saveSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } else {
      localStorage.setItem(TOKEN_KEY, session.token);
      localStorage.setItem(USER_KEY, session.username);
    }
  } catch {
    // ignore
  }
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const session = getSavedSession();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (session?.token) {
    headers['Authorization'] = `Bearer ${session.token}`;
  }
  const resp = await fetch(url, { ...init, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `请求失败 (${resp.status})`);
  }
  return data as T;
}

export async function apiRegister(
  username: string,
  password: string,
  initialState?: GameState
): Promise<{ token: string; username: string; state: GameState; serverTime: number }> {
  const res = await apiFetch<{
    token: string;
    username: string;
    state: GameState;
    serverTime: number;
  }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password, initialState }),
  });
  saveSession({ token: res.token, username: res.username });
  return res;
}

export async function apiLogin(
  username: string,
  password: string
): Promise<{ token: string; username: string; state: GameState; serverTime: number }> {
  const res = await apiFetch<{
    token: string;
    username: string;
    state: GameState;
    serverTime: number;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  saveSession({ token: res.token, username: res.username });
  return res;
}

export async function apiLoadState(): Promise<{
  username: string;
  state: GameState;
  serverTime: number;
}> {
  return apiFetch('/api/state');
}

export async function apiSaveState(state: GameState): Promise<void> {
  await apiFetch('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state }),
  });
}

export async function apiGetGlobalMerchants(offsetMs = 0): Promise<GlobalMerchantsPayload> {
  return apiFetch(`/api/merchants/global?offsetMs=${encodeURIComponent(String(offsetMs))}`);
}

export async function apiListPlayers(): Promise<{ players: PlayerSummary[] }> {
  return apiFetch('/api/players');
}

export async function apiGetPlayerAlbum(username: string): Promise<PublicPlayerAlbum> {
  return apiFetch(`/api/players/${encodeURIComponent(username)}/album`);
}

