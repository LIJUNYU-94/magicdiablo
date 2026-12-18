import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import bcrypt from 'bcryptjs';
import { getUserRole, loadDb, saveDb } from './db.ts';
import {
  createInitialState,
  getCycleMerchants,
  settleState,
} from '../src/core/timeEngine.ts';
import { getLevelInfo } from '../src/core/leveling.ts';
import {
  generateDailyOrder,
  generateTimedOrders,
  getMerchantBracket,
} from '../src/core/merchantEngine.ts';
import type { GameState } from '../src/core/types.ts';

const app = express();
const PORT = Number(process.env.PORT || 3001);
const AUTH_SECRET = process.env.JWT_SECRET || 'horadric_archive_dev_secret_change_me';

app.use(express.json({ limit: '2mb' }));

// ============================================================================
// Lightweight HMAC-SHA256 stateless token (zero external JWT dependency)
// ============================================================================
function signToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({ u: username, iat: Date.now() }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined): string | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(payload)
    .digest('base64url');
  if (sig !== expected) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    return typeof decoded.u === 'string' ? decoded.u : null;
  } catch {
    return null;
  }
}

function getAuthUsername(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7).trim());
}

// ============================================================================
// API ROUTES
// ============================================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, serverTime: Date.now() });
});

app.post('/api/auth/register', async (req, res) => {
  const rawUser = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (rawUser.length < 2 || rawUser.length > 20) {
    res.status(400).json({ error: '用户名长度需在 2~20 个字符之间' });
    return;
  }
  if (password.length < 4) {
    res.status(400).json({ error: '密码长度至少为 4 位' });
    return;
  }

  const key = rawUser.toLowerCase();
  const db = loadDb();
  if (db.users[key]) {
    res.status(409).json({ error: '该用户名已被注册' });
    return;
  }

  const now = Date.now();
  const passwordHash = await bcrypt.hash(password, 10);
  const initialState = createInitialState(now);
  // Optionally import guest state if provided on first registration
  const providedState = req.body?.initialState as GameState | undefined;
  const state = providedState && typeof providedState.xp === 'number'
    ? settleState(providedState, now)
    : initialState;

  const role = key === 'admin' ? 'admin' : 'player';
  db.users[key] = {
    username: rawUser,
    passwordHash,
    role,
    createdAt: now,
    updatedAt: now,
    state,
  };
  saveDb(db);

  res.json({
    token: signToken(key),
    username: rawUser,
    role,
    isAdmin: role === 'admin',
    state,
    serverTime: now,
  });
});

app.post('/api/auth/login', async (req, res) => {
  const rawUser = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  const key = rawUser.toLowerCase();
  const db = loadDb();
  const user = db.users[key];
  if (!user) {
    res.status(401).json({ error: '用户名或密码错误' });
    return;
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    res.status(401).json({ error: '用户名或密码错误' });
    return;
  }

  const now = Date.now();
  const role = getUserRole(user);
  user.role = role;
  user.state = settleState(user.state, now);
  user.updatedAt = now;
  saveDb(db);

  res.json({
    token: signToken(key),
    username: user.username,
    role,
    isAdmin: role === 'admin',
    state: user.state,
    serverTime: now,
  });
});

app.get('/api/state', (req, res) => {
  const key = getAuthUsername(req);
  if (!key) {
    res.status(401).json({ error: '未登录' });
    return;
  }
  const db = loadDb();
  const user = db.users[key];
  if (!user) {
    res.status(404).json({ error: '账号不存在' });
    return;
  }
  const now = Date.now();
  const role = getUserRole(user);
  user.role = role;
  user.state = settleState(user.state, now);
  user.updatedAt = now;
  saveDb(db);
  res.json({
    username: user.username,
    role,
    isAdmin: role === 'admin',
    state: user.state,
    serverTime: now,
  });
});

app.put('/api/state', (req, res) => {
  const key = getAuthUsername(req);
  if (!key) {
    res.status(401).json({ error: '未登录' });
    return;
  }
  const db = loadDb();
  const user = db.users[key];
  if (!user) {
    res.status(404).json({ error: '账号不存在' });
    return;
  }
  const incoming = req.body?.state as GameState | undefined;
  if (!incoming || typeof incoming.xp !== 'number') {
    res.status(400).json({ error: '无效存档数据' });
    return;
  }
  // Guard against stale tabs / cached local saves overwriting a newly reset cloud save!
  if (
    typeof user.state?.saveSeed === 'number' &&
    typeof incoming.saveSeed === 'number' &&
    incoming.saveSeed !== user.state.saveSeed
  ) {
    res.status(409).json({
      error: '云端存档已重置，请同步最新存档',
      code: 'STALE_SAVE_SEED',
      state: user.state,
      serverTime: Date.now(),
    });
    return;
  }
  const now = Date.now();
  user.state = incoming;
  user.updatedAt = now;
  saveDb(db);
  res.json({ ok: true, serverTime: now });
});

// Global unified merchants & orders (synchronized per level bracket: Lv.1-29 / 30-59 / 60-99!)
app.get('/api/merchants/global', (req, res) => {
  const db = loadDb();
  const offsetMs = Number(req.query.offsetMs || 0);
  const rawLevel = Number(req.query.level || 1);
  const level = Number.isFinite(rawLevel) && rawLevel >= 1 ? Math.floor(rawLevel) : 1;
  const effectiveNow = Date.now() + (Number.isFinite(offsetMs) ? offsetMs : 0);
  const info = getCycleMerchants(db.globalSeed, effectiveNow);
  const dailyOrders = [generateDailyOrder(db.globalSeed, info.dailyKey, level)];
  const timedOrders = generateTimedOrders(db.globalSeed, info.timedKey, level);

  res.json({
    serverTime: effectiveNow,
    globalSeed: db.globalSeed,
    bracket: getMerchantBracket(level),
    ...info,
    dailyOrders,
    timedOrders,
  });
});

// Admin-only: reset a specified player's game state back to fresh Lv.1 initial state
app.post('/api/admin/reset-user', (req, res) => {
  const callerKey = getAuthUsername(req);
  if (!callerKey) {
    res.status(401).json({ error: '未登录' });
    return;
  }
  const db = loadDb();
  const caller = db.users[callerKey];
  if (!caller || getUserRole(caller) !== 'admin') {
    res.status(403).json({ error: '仅管理员可执行此操作' });
    return;
  }
  const targetKey = String(req.body?.username ?? '').trim().toLowerCase();
  const target = db.users[targetKey];
  if (!target) {
    res.status(404).json({ error: '目标账号不存在' });
    return;
  }
  const now = Date.now();
  target.state = createInitialState(now);
  target.updatedAt = now;
  saveDb(db);
  res.json({ ok: true, username: target.username, serverTime: now });
});

// Public player directory for visiting other players' albums
app.get('/api/players', (_req, res) => {
  const db = loadDb();
  const players = Object.values(db.users)
    .map((u) => {
      const lv = getLevelInfo(u.state.xp);
      return {
        username: u.username,
        level: lv.level,
        title: lv.title,
        frame: lv.frame,
        setAlbumCount: Object.keys(u.state.setAlbum).length,
        runewordAlbumCount: Object.keys(u.state.runewordAlbum).length,
        honor: u.state.honor,
        updatedAt: u.updatedAt,
      };
    })
    .sort((a, b) => b.level - a.level || b.setAlbumCount - a.setAlbumCount);
  res.json({ players });
});

// Read-only view of another player's album
app.get('/api/players/:username/album', (req, res) => {
  const key = String(req.params.username || '').trim().toLowerCase();
  const db = loadDb();
  const user = db.users[key];
  if (!user) {
    res.status(404).json({ error: '玩家不存在' });
    return;
  }
  const lv = getLevelInfo(user.state.xp);
  res.json({
    username: user.username,
    level: lv.level,
    title: lv.title,
    frame: lv.frame,
    honor: user.state.honor,
    setAlbum: user.state.setAlbum,
    runewordAlbum: user.state.runewordAlbum,
  });
});

// ============================================================================
// STATIC FRONTEND HOSTING (Production / Railway single-service deployment)
// ============================================================================
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Horadric Archive Server] listening on http://0.0.0.0:${PORT}`);
});

