import React, { useEffect, useState } from 'react';

interface DevActions {
  finishAllFurnaces: () => void;
  refreshStaminaAndForge: () => void;
  refreshMerchantsNow: () => void;
}

interface Props {
  enabled: boolean;
  onUnlock: () => void;
  onExit: () => void;
  actions: DevActions;
}

export const DevModeBar: React.FC<Props> = ({ enabled, onUnlock, onExit, actions }) => {
  const [promptOpen, setPromptOpen] = useState(false);
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (!enabled) {
          setPwd('');
          setErr('');
          setPromptOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pwd.trim() === 'chiennoir') {
      setPromptOpen(false);
      onUnlock();
    } else {
      setErr('密码错误');
    }
  };

  return (
    <>
      {promptOpen && (
        <div className="modal-overlay" onClick={() => setPromptOpen(false)}>
          <div
            className="modal-box"
            style={{ maxWidth: 340, padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#ffe69b', marginBottom: 8 }}>Dev Mode</h3>
            <p style={{ fontSize: 12, color: '#9e8d74', marginBottom: 12 }}>
              输入密码以启用「立即完成 / 立即刷新」时间跳过功能：
            </p>
            <form onSubmit={submit}>
              <input
                type="password"
                autoFocus
                value={pwd}
                onChange={(e) => setPwd(e.target.value)}
                placeholder="输入密码..."
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid #6b5234',
                  background: '#0d0a09',
                  color: '#fff',
                  marginBottom: 8,
                }}
              />
              {err && <div style={{ color: '#ff6b6b', fontSize: 12, marginBottom: 8 }}>{err}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn-primary" style={{ padding: '7px 12px' }}>
                  解锁
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '7px 12px' }}
                  onClick={() => setPromptOpen(false)}
                >
                  取消
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {enabled && (
        <div className="dev-bar">
          <span className="dev-tag">DEV MODE</span>
          <button className="dev-btn" onClick={actions.finishAllFurnaces}>
            ⚡ 立即完成全部炼卡
          </button>
          <button className="dev-btn" onClick={actions.refreshStaminaAndForge}>
            ⚡ 立即刷新体力与熔炉
          </button>
          <button className="dev-btn" onClick={actions.refreshMerchantsNow}>
            ⚡ 立即刷新商人周期
          </button>
          <button className="dev-btn" onClick={onExit} style={{ background: '#1a1a1a' }}>
            ✕ 退出
          </button>
        </div>
      )}
    </>
  );
};
