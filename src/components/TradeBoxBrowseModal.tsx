import React, { useEffect, useMemo, useState } from 'react';
import { ALL_SET_ITEMS, SET_ITEM_BY_ID, SET_ITEM_PARENT, assetUrl } from '../core/dataLoader';
import {
  apiGetAllTradeBoxes,
  apiSwapTradeBox,
  type PlayerTradeBoxSummary,
} from '../core/apiClient';
import {
  getTradeTier,
  TRADE_TIER_LABEL,
  type TradeTier,
} from '../core/tradeBox';
import type { GameState } from '../core/types';

interface Props {
  state: GameState;
  currentUsername: string;
  nowMs: number;
  initialSearchItemId?: string | null;
  onClose: () => void;
  onStateSync: (nextState: GameState) => void;
  onToast: (text: string) => void;
}

function fmtMinSec(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TradeBoxBrowseModal: React.FC<Props> = ({
  state,
  currentUsername,
  nowMs,
  initialSearchItemId = null,
  onClose,
  onStateSync,
  onToast,
}) => {
  const [boxes, setBoxes] = useState<PlayerTradeBoxSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [searchItemId, setSearchItemId] = useState<string | null>(initialSearchItemId);
  const [tierFilter, setTierFilter] = useState<'all' | TradeTier>('all');
  const [swapTarget, setSwapTarget] = useState<{
    username: string;
    slotIndex: number;
    setItemId: string;
    tier: TradeTier;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoading(true);
    setErr('');
    apiGetAllTradeBoxes()
      .then((res) => setBoxes(res.boxes))
      .catch((e) => setErr(e instanceof Error ? e.message : '加载换卡箱失败'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const otherBoxes = useMemo(() => {
    const others = boxes.filter(
      (b) => b.username.toLowerCase() !== currentUsername.toLowerCase()
    );
    return others
      .filter((b) => {
        if (searchItemId) {
          return b.slots.some((s) => s?.setItemId === searchItemId);
        }
        if (tierFilter !== 'all') {
          return b.slots.some((s) => s && getTradeTier(s.setItemId) === tierFilter);
        }
        return b.filledCount > 0;
      })
      .sort((a, b) => b.filledCount - a.filledCount || b.level - a.level);
  }, [boxes, currentUsername, searchItemId, tierFilter]);

  const myOfferCandidates = useMemo(() => {
    if (!swapTarget) return [];
    return ALL_SET_ITEMS.filter((it) => {
      if (it.id === swapTarget.setItemId) return false;
      if ((state.setItems[it.id] ?? 0) < 1) return false;
      return getTradeTier(it.id) === swapTarget.tier;
    }).sort((a, b) => (state.setItems[b.id] ?? 0) - (state.setItems[a.id] ?? 0));
  }, [swapTarget, state.setItems]);

  const handleConfirmSwap = async (offerSetItemId: string) => {
    if (!swapTarget || busy) return;
    setBusy(true);
    try {
      const res = await apiSwapTradeBox(
        swapTarget.username,
        swapTarget.slotIndex,
        offerSetItemId
      );
      onStateSync(res.state);
      setBoxes((prev) =>
        prev.map((b) =>
          b.username.toLowerCase() === swapTarget.username.toLowerCase()
            ? { ...b, slots: res.targetBox, filledCount: res.targetBox.filter(Boolean).length }
            : b
        )
      );
      const gotName = SET_ITEM_BY_ID[res.receivedId]?.nameZh ?? res.receivedId;
      const gaveName = SET_ITEM_BY_ID[res.gaveId]?.nameZh ?? res.gaveId;
      onToast(`🤝 交换成功！用【${gaveName}】换到了【${gotName}】`);
      setSwapTarget(null);
    } catch (e) {
      onToast(e instanceof Error ? e.message : '交换失败');
      load();
    } finally {
      setBusy(false);
    }
  };

  const targetItemDef = searchItemId ? SET_ITEM_BY_ID[searchItemId] : null;

  return (
    <div className="modal-overlay" style={{ zIndex: 170 }} onClick={onClose}>
      <div
        className="modal-box furnace-modal-box"
        style={{ maxWidth: 940 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fmodal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ color: '#7effc0', fontSize: 16 }}>🌐 全服绿装换卡箱</h3>
            <span style={{ fontSize: 12, color: '#9ec4b0' }}>
              同档位 1:1 即时互换 · 直接从你仓库选卡即可换走
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className="fmodal-tab" onClick={load} disabled={loading}>
              ↻ 刷新
            </button>
            <button type="button" className="modal-close" style={{ position: 'static' }} onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <div className="fmodal-body">
          {targetItemDef && (
            <div className="tradebox-search-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <img src={assetUrl(targetItemDef.icon)} alt="" style={{ width: 24, height: 28, objectFit: 'contain' }} />
                <span>
                  正在全服换卡箱寻找：<strong style={{ color: '#7eff7e' }}>{targetItemDef.nameZh}</strong>
                  {' '}（{TRADE_TIER_LABEL[getTradeTier(targetItemDef.id) ?? 'normal']}）
                </span>
              </div>
              <button
                type="button"
                className="fmodal-tab"
                onClick={() => setSearchItemId(null)}
              >
                查看全服全部箱子
              </button>
            </div>
          )}

          {!targetItemDef && (
            <div className="fmodal-tabs" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
              {(['all', 'normal', 'exceptional', 'elite_class', 'cow_king'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`fmodal-tab ${tierFilter === t ? 'active' : ''}`}
                  onClick={() => setTierFilter(t)}
                >
                  {t === 'all' ? '全部档位' : TRADE_TIER_LABEL[t]}
                </button>
              ))}
            </div>
          )}

          {err && <div style={{ color: '#ff7070', fontSize: 13, marginBottom: 10 }}>{err}</div>}

          {loading ? (
            <div style={{ color: '#9e8d74', fontSize: 13, padding: 20, textAlign: 'center' }}>
              正在读取全服换卡箱...
            </div>
          ) : otherBoxes.length === 0 ? (
            <div style={{ color: '#9e8d74', fontSize: 13, padding: 28, textAlign: 'center', lineHeight: 1.7 }}>
              {targetItemDef ? (
                <>
                  当前全服其他玩家的换卡箱里暂时还没有 <strong style={{ color: '#ffe69b' }}>{targetItemDef.nameZh}</strong>。
                  <br />
                  你可以点上方「查看全服全部箱子」逛逛别的卡，或提醒群友放进换卡箱！
                </>
              ) : (
                '当前暂无其他玩家在换卡箱放入符合条件的绿装，快去把自己多余的绿装放进换卡箱吧！'
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {otherBoxes.map((b) => (
                <div key={b.username} className="tradebox-other-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#ffe69b' }}>
                      {b.username}{' '}
                      <span style={{ fontSize: 11.5, fontWeight: 400, color: '#b49b76' }}>
                        · Lv.{b.level} {b.title}
                      </span>
                    </div>
                    <span style={{ fontSize: 11.5, color: '#89b8a3' }}>
                      已放 {b.filledCount}/8 格
                    </span>
                  </div>
                  <div className="tradebox-grid">
                    {b.slots.map((slot, idx) => {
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
                      const isHighlight = searchItemId === slot.setItemId;
                      return (
                        <div
                          key={idx}
                          className={`tradebox-slot filled ${isLocked ? 'locked' : 'clickable-card'} ${
                            isHighlight ? 'search-hit' : ''
                          }`}
                          onClick={() => {
                            if (isLocked) {
                              onToast(`该槽位刚完成交换，保护锁定中（剩余 ${fmtMinSec(lockedMs)}）`);
                              return;
                            }
                            if (!tier) return;
                            setSwapTarget({
                              username: b.username,
                              slotIndex: idx,
                              setItemId: slot.setItemId,
                              tier,
                            });
                          }}
                        >
                          <div className="tradebox-slot-top">
                            <span>{tier ? TRADE_TIER_LABEL[tier].slice(0, 2) : ''}</span>
                            {isLocked ? (
                              <span style={{ color: '#ffd86b' }}>🔒 {fmtMinSec(lockedMs)}</span>
                            ) : (
                              <span style={{ color: '#7effc0' }}>可换</span>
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
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SECOND-LAYER PICKER: CHOOSE YOUR WAREHOUSE ITEM TO SWAP 1:1 */}
      {swapTarget && (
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
                  🤝 与 {swapTarget.username} 交换【{SET_ITEM_BY_ID[swapTarget.setItemId]?.nameZh}】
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
