import React, { useState } from 'react';
import { ASSETS, assetUrl } from '../core/dataLoader';
import { apiLogin, apiRegister, type AuthSession } from '../core/apiClient';
import type { GameState } from '../core/types';

interface Props {
  onSuccess: (session: AuthSession, state: GameState) => void;
}

export const AuthGate: React.FC<Props> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await apiLogin(username, password)
          : await apiRegister(username, password);
      onSuccess({ token: res.token, username: res.username, role: res.role }, res.state);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : '无法连接服务器，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-gate-screen">
      <div className="auth-gate-card">
        <div className="auth-gate-logo">
          <img src={assetUrl(ASSETS.ui.app_icon)} alt="庇护所秘录" />
          <h1>庇护所秘录</h1>
          <div className="brand-sub">HORADRIC ARCHIVE · 暗黑魔法卡片</div>
        </div>

        <div className="fmodal-tabs" style={{ justifyContent: 'center', marginBottom: 16 }}>
          <button
            type="button"
            className={`fmodal-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setErr('');
            }}
          >
            账号登录
          </button>
          <button
            type="button"
            className={`fmodal-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setErr('');
            }}
          >
            注册新账号
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            className="dark-input"
            style={{ width: '100%', minWidth: 0, padding: '10px 12px' }}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="用户名（2~20 字符）"
            autoFocus
            required
          />
          <input
            className="dark-input"
            style={{ width: '100%', minWidth: 0, padding: '10px 12px' }}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="密码（至少 4 位）"
            required
          />
          {err && (
            <div style={{ color: '#ff7070', fontSize: 12.5, textAlign: 'center' }}>{err}</div>
          )}
          <button className="btn-primary" type="submit" disabled={loading}>
            {loading ? '正在连接庇护所...' : mode === 'login' ? '进入庇护所' : '创建账号并开始冒险'}
          </button>
        </form>

        <div style={{ marginTop: 14, fontSize: 11.5, color: '#8f7d65', textAlign: 'center', lineHeight: 1.5 }}>
          云端自动存档 · 手机与电脑登录同一账号进度实时互通
        </div>
      </div>
    </div>
  );
};

