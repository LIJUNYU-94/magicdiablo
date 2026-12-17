import React, { useEffect, useState } from 'react';
import {
  ASSETS,
  RUNEWORD_BY_ID,
  RUNEWORDS,
  SETS,
  assetUrl,
} from '../core/dataLoader';
import {
  apiGetPlayerAlbum,
  apiListPlayers,
  type PlayerSummary,
  type PublicPlayerAlbum,
} from '../core/apiClient';

interface Props {
  onClose: () => void;
}

const VARIABLE_RUNEWORDS = RUNEWORDS.filter(
  (rw) =>
    (rw.variables && rw.variables.length > 0) ||
    Boolean(rw.variants && rw.variants.some((v) => v.variables && v.variables.length > 0))
);

export const VisitAlbumModal: React.FC<Props> = ({ onClose }) => {
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [selected, setSelected] = useState<PublicPlayerAlbum | null>(null);
  const [tab, setTab] = useState<'sets' | 'runewords' | 'perfect'>('sets');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    setLoading(true);
    apiListPlayers()
      .then((res) => setPlayers(res.players))
      .catch((e) => setErr(e instanceof Error ? e.message : '无法加载玩家列表（请确认已连接服务器）'))
      .finally(() => setLoading(false));
  }, []);

  const openPlayer = async (username: string) => {
    setErr('');
    setLoading(true);
    try {
      const album = await apiGetPlayerAlbum(username);
      setSelected(album);
      setTab('sets');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box furnace-modal-box"
        style={{ maxWidth: 960 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fmodal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {selected && (
              <button
                className="fmodal-tab"
                onClick={() => setSelected(null)}
              >
                ← 返回玩家列表
              </button>
            )}
            <h3 style={{ color: '#ffe69b', fontSize: 16 }}>
              {selected ? `参观图鉴 · ${selected.username}（只读）` : '🌐 参观本服玩家图鉴'}
            </h3>
          </div>
          <button className="modal-close" style={{ position: 'static' }} onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="fmodal-body">
          {err && <div style={{ color: '#ff7070', fontSize: 13, marginBottom: 12 }}>{err}</div>}
          {loading ? (
            <div style={{ color: '#9e8d74', fontSize: 13 }}>加载中...</div>
          ) : !selected ? (
            players.length === 0 ? (
              <div style={{ color: '#9e8d74', fontSize: 13 }}>
                暂无已注册玩家，先点击右上角「登录/注册」创建你的账号吧！
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
                {players.map((p) => (
                  <button
                    key={p.username}
                    className="order-row clickable-card"
                    style={{ textAlign: 'left', color: 'inherit' }}
                    onClick={() => openPlayer(p.username)}
                  >
                    <div className="profile-crest-wrap" style={{ width: 48, height: 48 }}>
                      <img className="profile-avatar" src={assetUrl(ASSETS.ui.app_icon)} alt="" />
                      <img className="profile-frame" src={assetUrl(ASSETS.ui.frames[p.frame])} alt="" />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#ffe69b' }}>
                        {p.username}
                      </div>
                      <div style={{ fontSize: 11, color: '#b49b76' }}>
                        Lv.{p.level} · {p.title}
                      </div>
                      <div style={{ fontSize: 11, color: '#7eff7e', marginTop: 2 }}>
                        绿装 {p.setAlbumCount}/34 · 符文语 {p.runewordAlbumCount}/98
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : (
            <div>
              <div className="album-profile-bar" style={{ marginBottom: 14 }}>
                <div className="profile-crest-wrap">
                  <img className="profile-avatar" src={assetUrl(ASSETS.ui.app_icon)} alt="" />
                  <img className="profile-frame" src={assetUrl(ASSETS.ui.frames[selected.frame])} alt="" />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#ffe69b' }}>
                    {selected.username} · Lv.{selected.level} · {selected.title}
                  </div>
                  <div style={{ fontSize: 12, color: '#b49b76', marginTop: 3 }}>
                    绿装入册 {Object.keys(selected.setAlbum).length}/34 · 符文之语{' '}
                    {Object.keys(selected.runewordAlbum).length}/98 · 荣誉 {selected.honor.toLocaleString()}
                  </div>
                </div>
                <div className="fmodal-tabs">
                  <button
                    className={`fmodal-tab ${tab === 'sets' ? 'active' : ''}`}
                    onClick={() => setTab('sets')}
                  >
                    绿装 ({Object.keys(selected.setAlbum).length}/34)
                  </button>
                  <button
                    className={`fmodal-tab ${tab === 'runewords' ? 'active' : ''}`}
                    onClick={() => setTab('runewords')}
                  >
                    符文之语展示 ({Object.keys(selected.runewordAlbum).length}/98)
                  </button>
                  <button
                    className={`fmodal-tab ${tab === 'perfect' ? 'active' : ''}`}
                    onClick={() => setTab('perfect')}
                  >
                    ★ 极品图鉴 (
                    {
                      VARIABLE_RUNEWORDS.filter((rw) =>
                        selected.runewordAlbum[rw.id]?.collection.some((c) => c.isPerfect)
                      ).length
                    }
                    /{VARIABLE_RUNEWORDS.length})
                  </button>
                </div>
              </div>

              {tab === 'sets' ? (
                <div className="album-set-grid">
                  {SETS.map((s) => {
                    const rec = selected.setAlbum[s.id];
                    return (
                      <div
                        key={s.id}
                        className={`album-set-card ${rec ? 'unlocked' : 'locked-album'}`}
                      >
                        <div className="album-card-top">
                          <span>{s.nameZh}</span>
                          <span>入册 {rec?.count ?? 0} 次</span>
                        </div>
                        <div
                          className="album-mosaic"
                          style={{ gridTemplateColumns: `repeat(${Math.min(s.items.length, 6)}, 1fr)` }}
                        >
                          {s.items.map((it) => (
                            <img key={it.id} src={assetUrl(it.icon)} alt={it.nameZh} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : tab === 'runewords' ? (
                <div className="rw-craft-grid">
                  {RUNEWORDS.filter((rw) => Boolean(selected.runewordAlbum[rw.id])).map((rw) => {
                    const rec = selected.runewordAlbum[rw.id];
                    const disp =
                      rec.collection.find((c) => c.uid === rec.displayUid) ?? rec.collection[0];
                    const def = RUNEWORD_BY_ID[rw.id];
                    const varObj = def.variants?.find((v) => v.key === disp?.variantKey);
                    const vars = varObj ? varObj.variables : def.variables;
                    const icon = varObj ? varObj.icon : def.icon;

                    return (
                      <div
                        key={rw.id}
                        className={`mcard rw rw-wide ${disp?.isPerfect ? 'perfect-glow' : ''}`}
                        style={{ padding: 8, textAlign: 'left' }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700, color: disp?.isPerfect ? '#ffd700' : '#f7e1b2' }}>
                          {disp?.isPerfect ? '★ ' : ''}
                          {rw.nameZh}
                          {disp?.variantLabel ? `·${disp.variantLabel}` : ''}
                        </div>
                        <div style={{ fontSize: 10, color: '#9e8d74', marginBottom: 4 }}>
                          入册 {rec.count} 次 · 藏 {rec.collection.length} 件
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <img src={assetUrl(icon)} alt="" style={{ width: 32, height: 38, objectFit: 'contain' }} />
                          <div style={{ fontSize: 10, color: '#dcd0bc', lineHeight: 1.4 }}>
                            {vars.length === 0
                              ? '固定属性'
                              : vars.map((v) => (
                                  <div key={v.key}>
                                    {v.label}: <strong>{disp?.rolls[v.key]}{v.unit}</strong>
                                  </div>
                                ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rw-craft-grid">
                  {VARIABLE_RUNEWORDS.filter((rw) =>
                    selected.runewordAlbum[rw.id]?.collection.some((c) => c.isPerfect)
                  ).map((rw) => {
                    const rec = selected.runewordAlbum[rw.id];
                    const perf = rec.collection.find((c) => c.isPerfect)!;
                    const def = RUNEWORD_BY_ID[rw.id];
                    const varObj = def.variants?.find((v) => v.key === perf.variantKey);
                    const vars = varObj ? varObj.variables : def.variables;
                    const icon = varObj ? varObj.icon : def.icon;

                    return (
                      <div
                        key={rw.id}
                        className="mcard rw rw-wide perfect-glow"
                        style={{ padding: 8, textAlign: 'left' }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#ffd700' }}>
                          ★ {rw.nameZh}
                          {perf.variantLabel ? `·${perf.variantLabel}` : ''}
                        </div>
                        <div style={{ fontSize: 10, color: '#d8b56c', marginBottom: 4 }}>
                          满变收藏 ×{rec.collection.filter((c) => c.isPerfect).length}
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <img src={assetUrl(icon)} alt="" style={{ width: 32, height: 38, objectFit: 'contain' }} />
                          <div style={{ fontSize: 10, color: '#ffe69b', lineHeight: 1.4 }}>
                            {vars.map((v) => (
                              <div key={v.key}>
                                {v.label}: <strong>{perf.rolls[v.key]}{v.unit}</strong>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

