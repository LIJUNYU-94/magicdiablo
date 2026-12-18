import React, { useEffect, useMemo, useState } from 'react';
import {
  ALL_SET_ITEMS,
  ASSETS,
  RUNEWORD_BY_ID,
  RUNEWORDS,
  SET_ITEM_BY_ID,
  SET_ITEM_PARENT,
  SETS,
  assetUrl,
} from '../core/dataLoader';
import {
  apiGetPlayerAlbum,
  apiListPlayers,
  apiSwapTradeBox,
  type PlayerSummary,
  type PublicPlayerAlbum,
} from '../core/apiClient';
import { evaluateMedals, MEDAL_TIER_META } from '../core/medalEngine';
import { formatDuration } from '../core/timeEngine';
import { getTradeTier, TRADE_TIER_LABEL, type TradeTier } from '../core/tradeBox';
import type { GameState } from '../core/types';

interface Props {
  state: GameState;
  currentUsername: string;
  nowMs: number;
  onClose: () => void;
  onStateSync: (nextState: GameState) => void;
  onToast: (text: string) => void;
}

type VisitTab = 'furnace' | 'tradebox' | 'sets' | 'runewords' | 'medals';

function fmtMinSec(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VisitAlbumModal: React.FC<Props> = ({
  state,
  currentUsername,
  nowMs,
  onClose,
  onStateSync,
  onToast,
}) => {
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [selected, setSelected] = useState<PublicPlayerAlbum | null>(null);
  const [tab, setTab] = useState<VisitTab>('furnace');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [swapTarget, setSwapTarget] = useState<{
    slotIndex: number;
    setItemId: string;
    tier: TradeTier;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiListPlayers()
      .then((res) => setPlayers(res.players))
      .catch((e) => setErr(e instanceof Error ? e.message : '无法加载玩家列表'))
      .finally(() => setLoading(false));
  }, []);

  const openPlayer = async (username: string) => {
    setErr('');
    setLoading(true);
    try {
      const profile = await apiGetPlayerAlbum(username);
      setSelected(profile);
      setTab('furnace');
      setSwapTarget(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  };

  const isVisitingSelf =
    selected !== null &&
    selected.username.toLowerCase() === currentUsername.toLowerCase();

  const myOfferCandidates = useMemo(() => {
    if (!swapTarget) return [];
    return ALL_SET_ITEMS.filter((it) => {
      if (it.id === swapTarget.setItemId) return false;
      if ((state.setItems[it.id] ?? 0) < 1) return false;
      return getTradeTier(it.id) === swapTarget.tier;
    }).sort((a, b) => (state.setItems[b.id] ?? 0) - (state.setItems[a.id] ?? 0));
  }, [swapTarget, state.setItems]);

  const handleConfirmSwap = async (offerSetItemId: string) => {
    if (!selected || !swapTarget || busy) return;
    setBusy(true);
    try {
      const res = await apiSwapTradeBox(
        selected.username,
        swapTarget.slotIndex,
        offerSetItemId
      );
      onStateSync(res.state);
      setSelected((prev) => (prev ? { ...prev, tradeBox: res.targetBox } : prev));
      const gotName = SET_ITEM_BY_ID[res.receivedId]?.nameZh ?? res.receivedId;
      const gaveName = SET_ITEM_BY_ID[res.gaveId]?.nameZh ?? res.gaveId;
      onToast(`🤝 交换成功！用【${gaveName}】换到了【${gotName}】`);
      setSwapTarget(null);
    } catch (e) {
      onToast(e instanceof Error ? e.message : '交换失败');
      if (selected) openPlayer(selected.username);
    } finally {
      setBusy(false);
    }
  };

  const tradeBoxFilled = (selected?.tradeBox ?? []).filter(Boolean).length;
  const unlockedMedals = useMemo(() => {
    if (!selected) return [];
    return evaluateMedals({
      level: selected.level,
      setAlbum: selected.setAlbum,
      runewordAlbum: selected.runewordAlbum,
    }).filter((m) => m.unlocked);
  }, [selected]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box furnace-modal-box"
        style={{ maxWidth: 980 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fmodal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {selected && (
              <button
                type="button"
                className="fmodal-tab"
                onClick={() => {
                  setSelected(null);
                  setSwapTarget(null);
                }}
              >
                ← 返回玩家列表
              </button>
            )}
            <h3 style={{ color: '#ffe69b', fontSize: 16 }}>
              {selected ? `🌐 拜访玩家 · ${selected.username}` : '🌐 拜访本服其他玩家'}
            </h3>
          </div>
          <button type="button" className="modal-close" style={{ position: 'static' }} onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="fmodal-body">
          {err && <div style={{ color: '#ff7070', fontSize: 13, marginBottom: 12 }}>{err}</div>}
          {loading ? (
            <div style={{ color: '#9e8d74', fontSize: 13 }}>加载中...</div>
          ) : !selected ? (
            players.length === 0 ? (
              <div style={{ color: '#9e8d74', fontSize: 13 }}>暂无其他玩家。</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
                {players.map((p) => {
                  const isMe = p.username.toLowerCase() === currentUsername.toLowerCase();
                  return (
                    <button
                      key={p.username}
                      type="button"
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
                          {isMe && (
                            <span style={{ fontSize: 10.5, color: '#7effc0', marginLeft: 6 }}>(我)</span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: '#b49b76' }}>
                          Lv.{p.level} · {p.title}
                        </div>
                        <div style={{ fontSize: 11, color: '#7eff7e', marginTop: 2 }}>
                          绿装 {p.setAlbumCount}/34 · 符文语 {p.runewordAlbumCount}/98
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div>
              <div className="album-profile-bar" style={{ marginBottom: 14 }}>
                <div className="profile-crest-wrap">
                  <img className="profile-avatar" src={assetUrl(ASSETS.ui.app_icon)} alt="" />
                  <img className="profile-frame" src={assetUrl(ASSETS.ui.frames[selected.frame])} alt="" />
                </div>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#ffe69b' }}>
                    {selected.username} · Lv.{selected.level} · {selected.title}
                  </div>
                  <div style={{ fontSize: 12, color: '#b49b76', marginTop: 3 }}>
                    绿装 {Object.keys(selected.setAlbum).length}/34 · 符文语{' '}
                    {Object.keys(selected.runewordAlbum).length}/98 · 勋章 {unlockedMedals.length} · 荣誉{' '}
                    {selected.honor.toLocaleString()}
                  </div>
                </div>
                <div className="fmodal-tabs" style={{ flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`fmodal-tab ${tab === 'furnace' ? 'active' : ''}`}
                    onClick={() => setTab('furnace')}
                  >
                    🔥 炼卡室 & 动态
                  </button>
                  <button
                    type="button"
                    className={`fmodal-tab ${tab === 'tradebox' ? 'active' : ''}`}
                    onClick={() => setTab('tradebox')}
                  >
                    📦 换卡箱 ({tradeBoxFilled}/8)
                  </button>
                  <button
                    type="button"
                    className={`fmodal-tab ${tab === 'sets' ? 'active' : ''}`}
                    onClick={() => setTab('sets')}
                  >
                    绿装 ({Object.keys(selected.setAlbum).length}/34)
                  </button>
                  <button
                    type="button"
                    className={`fmodal-tab ${tab === 'runewords' ? 'active' : ''}`}
                    onClick={() => setTab('runewords')}
                  >
                    符文之语 ({Object.keys(selected.runewordAlbum).length}/98)
                  </button>
                  <button
                    type="button"
                    className={`fmodal-tab ${tab === 'medals' ? 'active' : ''}`}
                    onClick={() => setTab('medals')}
                  >
                    🏅 勋章 ({unlockedMedals.length})
                  </button>
                </div>
              </div>

              {/* TAB 1: FURNACE SLOTS & RECENT ADVENTURE LOGS */}
              {tab === 'furnace' && (
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ffe69b', marginBottom: 8 }}>
                    🔥 {selected.username} 的赫拉迪克炼卡室（共 {selected.totalSlots ?? 3} 槽）
                  </div>
                  <div className="unified-slots-grid" style={{ marginBottom: 16 }}>
                    {Array.from({ length: selected.totalSlots ?? 3 }).map((_, idx) => {
                      const task = (selected.furnaceSlots ?? [])[idx] ?? null;
                      if (!task) {
                        return (
                          <div key={idx} className="furnace-card idle" style={{ minHeight: 160 }}>
                            <div className="furnace-slot-tag">炼卡槽 {idx + 1} · 空闲</div>
                            <div className="furnace-img-wrap" style={{ height: 74 }}>
                              <img src={assetUrl(ASSETS.entries.furnace)} alt="空闲" />
                            </div>
                            <div style={{ fontSize: 11.5, color: '#7c6c58' }}>暂无炼制任务</div>
                          </div>
                        );
                      }
                      if (task.status === 'completed') {
                        return (
                          <div key={idx} className="furnace-card completed" style={{ minHeight: 160 }}>
                            <div className="furnace-slot-tag" style={{ color: '#ffd700' }}>
                              炼卡槽 {idx + 1} · ✨ 炼制完成
                            </div>
                            <div className="furnace-img-wrap completed-wrap" style={{ height: 74 }}>
                              <img src={assetUrl(task.icon)} alt={task.label} style={{ objectFit: 'contain', padding: 6 }} />
                            </div>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#ffd700' }}>{task.label}</div>
                            <div style={{ fontSize: 11, color: '#d8b56c' }}>等待主人取出</div>
                          </div>
                        );
                      }
                      if (task.status === 'queued') {
                        return (
                          <div key={idx} className="furnace-card queued" style={{ minHeight: 160 }}>
                            <div className="furnace-slot-tag" style={{ color: '#58d1ff' }}>
                              炼卡槽 {idx + 1} · ⏳ 等待炼制
                            </div>
                            <div className="furnace-img-wrap" style={{ height: 74 }}>
                              <img src={assetUrl(task.icon)} alt={task.label} style={{ objectFit: 'contain', padding: 6, filter: 'none' }} />
                            </div>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#bceeff' }}>{task.label}</div>
                            <div style={{ fontSize: 11, color: '#9e8d74' }}>
                              耗时 {formatDuration(task.durationSeconds * 1000)}
                            </div>
                          </div>
                        );
                      }
                      const remain = Math.max(0, (task.endsAt ?? nowMs) - nowMs);
                      const total = Math.max(1, (task.endsAt ?? nowMs) - (task.startedAt ?? nowMs));
                      const pct = Math.min(100, ((total - remain) / total) * 100);
                      return (
                        <div key={idx} className="furnace-card active" style={{ minHeight: 160 }}>
                          <div className="furnace-slot-tag" style={{ color: '#ffae42' }}>
                            炼卡槽 {idx + 1} · 🔥 炼制中
                          </div>
                          <div className="furnace-img-wrap" style={{ height: 74 }}>
                            <img src={assetUrl(task.icon)} alt={task.label} style={{ objectFit: 'contain', padding: 6 }} />
                          </div>
                          <div style={{ width: '100%' }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#7eff7e', marginBottom: 4 }}>
                              {task.label}
                            </div>
                            <div className="progress-track">
                              <div className="progress-fill" style={{ width: `${pct}%` }} />
                            </div>
                            <div style={{ fontSize: 11.5, color: '#ffe69b', fontFamily: 'monospace' }}>
                              剩余 {formatDuration(remain)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="log-panel" style={{ maxHeight: 240 }}>
                    <div className="log-title">📜 最近冒险与产出记录</div>
                    {(selected.logs ?? []).length === 0 ? (
                      <div style={{ fontSize: 12, color: '#8f7d65' }}>暂无记录</div>
                    ) : (
                      (selected.logs ?? []).map((entry) => (
                        <div key={entry.id} className={`log-line ${entry.highlight ?? ''}`}>
                          [{new Date(entry.timestamp).toLocaleTimeString('zh-CN', { hour12: false })}] {entry.text}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: PLAYER'S 8-SLOT TRADE BOX (INTERACTIVE 1:1 SWAP!) */}
              {tab === 'tradebox' && (
                <div className="tradebox-panel" style={{ marginBottom: 0 }}>
                  <div className="tradebox-head">
                    <div>
                      <span className="tradebox-title">
                        📦 {selected.username} 的绿装换卡箱 ({tradeBoxFilled}/8)
                      </span>
                      <div style={{ fontSize: 11.5, color: '#9ec4b0', marginTop: 3 }}>
                        {isVisitingSelf
                          ? '这是你自己的换卡箱（可在「仓库 → 绿装散件」中放入或取回）'
                          : '点击任意未锁定的绿装，直接用你仓库里的同档位绿装 1:1 即时互换'}
                      </div>
                    </div>
                  </div>

                  <div className="tradebox-grid">
                    {(selected.tradeBox ?? Array(8).fill(null)).map((slot, idx) => {
                      if (!slot) {
                        return (
                          <div key={idx} className="tradebox-slot empty readonly">
                            <span style={{ fontSize: 10.5, color: '#50645a' }}>空槽</span>
                          </div>
                        );
                      }
                      const it = SET_ITEM_BY_ID[slot.setItemId];
                      const tier = getTradeTier(slot.setItemId);
                      const lockedMs = Math.max(0, slot.lockedUntil - nowMs);
                      const isLocked = lockedMs > 0;
                      return (
                        <div
                          key={idx}
                          className={`tradebox-slot filled ${isLocked ? 'locked' : isVisitingSelf ? '' : 'clickable-card'}`}
                          onClick={() => {
                            if (isVisitingSelf) return;
                            if (isLocked) {
                              onToast(`该槽位刚完成交换，保护锁定中（剩余 ${fmtMinSec(lockedMs)}）`);
                              return;
                            }
                            if (!tier) return;
                            setSwapTarget({ slotIndex: idx, setItemId: slot.setItemId, tier });
                          }}
                        >
                          <div className="tradebox-slot-top">
                            <span>{tier ? TRADE_TIER_LABEL[tier].slice(0, 2) : ''}</span>
                            {isLocked ? (
                              <span style={{ color: '#ffd86b' }}>🔒 {fmtMinSec(lockedMs)}</span>
                            ) : (
                              <span style={{ color: '#7effc0' }}>{isVisitingSelf ? '展示中' : '点击交换'}</span>
                            )}
                          </div>
                          <div className="tradebox-slot-art">
                            <img src={assetUrl(it.icon)} alt={it.nameZh} />
                          </div>
                          <div className="tradebox-slot-name" title={it.nameZh}>
                            {it.nameZh}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: GREEN SETS ALBUM */}
              {tab === 'sets' && (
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
              )}

              {/* TAB 4: RUNEWORDS ALBUM */}
              {tab === 'runewords' && (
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
                                    {v.label}: <strong>{disp?.rolls[v.key]}{v.unit}</strong>{' '}
                                    <span style={{ color: '#8f7d65', fontSize: 9 }}>
                                      ({v.min}~{v.max}{v.unit})
                                    </span>
                                  </div>
                                ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TAB 5: HONOR MEDALS */}
              {tab === 'medals' && (
                <div className="medal-grid">
                  {unlockedMedals.length === 0 ? (
                    <div style={{ color: '#8f7d65', fontSize: 13 }}>该玩家暂未点亮任何荣誉勋章。</div>
                  ) : (
                    unlockedMedals.map((m) => {
                      const meta = MEDAL_TIER_META[m.tier];
                      return (
                        <div key={m.id} className={`medal-card medal-${m.tier} unlocked`}>
                          <div className="medal-card-top">
                            <span style={{ color: meta.color }}>
                              {meta.emoji} {meta.label}
                            </span>
                            <span style={{ color: '#7eff7e', fontWeight: 700 }}>{m.progressText}</span>
                          </div>
                          <div className="medal-card-body">
                            <div className="medal-icon-wrap">
                              <img src={assetUrl(m.icon)} alt={m.title} />
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div className="medal-title" style={{ color: meta.color }}>
                                {m.title}
                              </div>
                              <div className="medal-sub">{m.subtitle}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* SECOND-LAYER PICKER FOR DIRECT SWAP INSIDE VISIT MODAL */}
      {selected && swapTarget && (
        <div
          className="modal-overlay"
          style={{ zIndex: 190 }}
          onClick={() => setSwapTarget(null)}
        >
          <div
            className="modal-box"
            style={{ maxWidth: 580, maxHeight: '80vh', display: 'flex', flexDirection: 'column', padding: 18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div>
                <h3 style={{ color: '#7effc0', fontSize: 16 }}>
                  🤝 与 {selected.username} 交换【{SET_ITEM_BY_ID[swapTarget.setItemId]?.nameZh}】
                </h3>
                <div style={{ fontSize: 12, color: '#9ec4b0', marginTop: 2 }}>
                  请从你的仓库选择 1 件同档位【{TRADE_TIER_LABEL[swapTarget.tier]}】进行 1:1 即时互换
                </div>
              </div>
              <button type="button" className="modal-close" style={{ position: 'static' }} onClick={() => setSwapTarget(null)}>
                ✕
              </button>
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {myOfferCandidates.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 24, color: '#ffad8a', fontSize: 13 }}>
                  你仓库里目前没有其他可交换的【{TRADE_TIER_LABEL[swapTarget.tier]}】。
                </div>
              ) : (
                <div className="warehouse-grid">
                  {myOfferCandidates.map((it) => {
                    const qty = state.setItems[it.id] ?? 0;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        className="wh-card clickable-card"
                        style={{ textAlign: 'left', color: 'inherit' }}
                        disabled={busy}
                        onClick={() => handleConfirmSwap(it.id)}
                      >
                        <div className="wh-top">
                          <span>点击换出</span>
                          <span style={{ color: '#7eff7e' }}>仓 ×{qty}</span>
                        </div>
                        <div className="wh-art">
                          <img src={assetUrl(it.icon)} alt={it.nameZh} />
                        </div>
                        <div className="wh-name">{it.nameZh}</div>
                        <div className="wh-sub">{SET_ITEM_PARENT[it.id].nameZh}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
