import React, { useState } from 'react';
import { apiLogin, apiRegister, saveSession, type AuthSession } from '../core/apiClient';
import type { GameState } from '../core/types';

interface Props {
  session: AuthSession | null;
  currentState: GameState;
  onClose: () => void;
  onAuthSuccess: (session: AuthSession, state: GameState) => void;
  onLogout: () => void;
}

export const AuthModal: React.FC<Props> = ({
  session,
  currentState,
  onClose,
  onAuthSuccess,
  onLogout,
}) => {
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
          : await apiRegister(username, password, currentState);
      onAuthSuccess({ token: res.token, username: res.username, role: res.role }, res.state);
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : '连接服务器失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box"
        style={{ maxWidth: 400, padding: 22 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ color: '#ffe69b', fontSize: 17 }}>
            {session ? '云端账号' : mode === 'login' ? '账号登录' : '注册新账号'}
          </h3>
          <button className="modal-close" style={{ position: 'static' }} onClick={onClose}>
            ✕
          </button>
        </div>

        {session ? (
          <div>
            <p style={{ fontSize: 13.5, color: '#e8dcc8', marginBottom: 8 }}>
              当前已登录：<strong style={{ color: '#7eff7e' }}>{session.username}</strong>
              {session.role === 'admin' && (
                <span
                  style={{
                    marginLeft: 8,
                    fontSize: 11,
                    padding: '1px 6px',
                    borderRadius: 4,
                    background: 'rgba(255,215,0,0.16)',
                    border: '1px solid #d8b56c',
                    color: '#ffd700',
                  }}
                >
                  管理员 · Dev 权限
                </span>
              )}
            </p>
            <p style={{ fontSize: 12, color: '#9e8d74', marginBottom: 18, lineHeight: 1.6 }}>
              您的进度会自动同步到云端服务器，手机和电脑登录同一账号即可无缝衔接，并可在图鉴页面参观其他玩家的收藏。
            </p>
            <button
              className="btn-secondary"
              style={{ width: '100%' }}
              onClick={() => {
                saveSession(null);
                onLogout();
                onClose();
              }}
            >
              退出登录
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="fmodal-tabs" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`fmodal-tab ${mode === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setMode('login');
                  setErr('');
                }}
              >
                登录
              </button>
              <button
                type="button"
                className={`fmodal-tab ${mode === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setMode('register');
                  setErr('');
                }}
              >
                注册（同步当前进度）
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                className="dark-input"
                style={{ width: '100%', minWidth: 0 }}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="用户名（2~20字符）"
                autoFocus
                required
              />
              <input
                className="dark-input"
                style={{ width: '100%', minWidth: 0 }}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="密码（至少4位）"
                required
              />
              {err && <div style={{ color: '#ff7070', fontSize: 12 }}>{err}</div>}
              <button className="btn-primary" type="submit" disabled={loading}>
                {loading ? '处理中...' : mode === 'login' ? '登录并拉取云端存档' : '注册并开启云同步'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

