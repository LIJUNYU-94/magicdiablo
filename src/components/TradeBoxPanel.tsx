import React, { useEffect, useMemo, useState } from 'react';
import { ALL_SET_ITEMS, SET_ITEM_BY_ID, SET_ITEM_PARENT, assetUrl } from '../core/dataLoader';
import {
  apiGetAllTradeBoxes,
  apiPutTradeBox,
  apiTakeTradeBox,
  type TradeBoxAllPayload,
} from '../core/apiClient';
import {
  getTradeTier,
  TRADE_TIER_LABEL,
  type TradeBoxSlot,
  type TradeTier,
} from '../core/tradeBox';
import type { GameState } from '../core/types';

interface Props {
  state: GameState;
  currentUsername: string;
  nowMs: number;
  onStateSync: (nextState: GameState) => void;
  onOpenBrowse: (searchItemId?: string | null) => void;
  onToast: (text: string) => void;
}

function fmtMinSec(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TradeBoxPanel: React.FC<Props> = ({
  state,
  currentUsername,
  nowMs,
  onStateSync,
  onOpenBrowse,
  onToast,
}) => {
  const [data, setData] = useState<TradeBoxAllPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [putSlotIdx, setPutSlotIdx] = useState<number | null>(null);
  const [putSearch, setPutSearch] = useState('');
  const [putTier, setPutTier] = useState<'all' | TradeTier>('all');
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoading(true);
    apiGetAllTradeBoxes()
      .then((res) => setData(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [currentUsername]);

  const myBox: (TradeBoxSlot | null)[] = data?.myBox ?? Array(8).fill(null);
  const filledCount = myBox.filter(Boolean).length;
  const otherTotalCards = useMemo(() => {
    if (!data) return 0;
    return data.boxes
      .filter((b) => b.username.toLowerCase() !== currentUsername.toLowerCase())
      .reduce((acc, b) => acc + b.filledCount, 0);
  }, [data, currentUsername]);

  const tradableWarehouseItems = useMemo(() => {
    const q = putSearch.trim().toLowerCase();
    return ALL_SET_ITEMS.filter((it) => {
      const qty = state.setItems[it.id] ?? 0;
      if (qty <= 0) return false;
      const tier = getTradeTier(it.id);
      if (!tier) return false;
      if (putTier !== 'all' && tier !== putTier) return false;
      if (!q) return true;
      const p = SET_ITEM_PARENT[it.id];
      return (
        it.nameZh.toLowerCase().includes(q) ||
        it.nameEn.toLowerCase().includes(q) ||
        p.nameZh.toLowerCase().includes(q)
      );
    }).sort((a, b) => (state.setItems[b.id] ?? 0) - (state.setItems[a.id] ?? 0));
  }, [state.setItems, putSearch, putTier]);

  const handlePut = async (setItemId: string) => {
    if (putSlotIdx === null || busy) return;
    setBusy(true);
    try {
      const res = await apiPutTradeBox(putSlotIdx, setItemId);
      onStateSync(res.state);
      setData((prev) => (prev ? { ...prev, myBox: res.myBox } : prev));
      setPutSlotIdx(null);
      onToast(`📦 已将【${SET_ITEM_BY_ID[setItemId]?.nameZh}】放入换卡箱`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : '放入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleTake = async (slotIdx: number) => {
    const slot = myBox[slotIdx];
    if (!slot || busy) return;
    if (slot.lockedUntil > nowMs) {
      onToast(`该槽位保护锁定中，剩余 ${fmtMinSec(slot.lockedUntil - nowMs)}`);
      return;
    }
    setBusy(true);
    try {
      const res = await apiTakeTradeBox(slotIdx);
      onStateSync(res.state);
      setData((prev) => (prev ? { ...prev, myBox: res.myBox } : prev));
      onToast(`已取回【${SET_ITEM_BY_ID[slot.setItemId]?.nameZh}】到仓库`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : '取回失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tradebox-panel">
      <div className="tradebox-head">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="tradebox-title">📦 我的绿装换卡箱 ({filledCount}/8)</span>
            <span className="tradebox-badge">同档位 1:1 自由互换 · 布尔凯索禁换</span>
          </div>
          <div style={{ fontSize: 11.5, color: '#9ec4b0', marginTop: 3 }}>
            把多余绿装放入下方 8 格供全服玩家即时交换；刚成交的槽位自动锁定 5 分钟
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-primary"
            style={{ padding: '6px 14px', fontSize: 12.5 }}
            onClick={() => onOpenBrowse(null)}
          >
            🌐 逛全服换卡箱 ({otherTotalCards} 件可看)
          </button>
          <button
            type="button"
            className="fmodal-tab"
            onClick={load}
            disabled={loading}
            title="刷新换卡箱状态"
          >
            {loading ? '...' : '↻ 刷新'}
          </button>
        </div>
      </div>

      <div className="tradebox-grid">
        {myBox.map((slot, idx) => {
          if (!slot) {
            return (
              <button
                key={idx}
                type="button"
                className="tradebox-slot empty"
                onClick={() => {
                  setPutSlotIdx(idx);
                  setPutSearch('');
                  setPutTier('all');
                }}
              >
                <span className="tradebox-slot-num">槽 {idx + 1}</span>
                <span style={{ fontSize: 20, color: '#5fa888' }}>＋</span>
                <span style={{ fontSize: 11, color: '#89b8a3' }}>放入绿装</span>
              </button>
            );
          }

          const it = SET_ITEM_BY_ID[slot.setItemId];
          const tier = getTradeTier(slot.setItemId);
          const lockedMs = Math.max(0, slot.lockedUntil - nowMs);
          const isLocked = lockedMs > 0;

          return (
            <div
              key={idx}
              className={`tradebox-slot filled ${isLocked ? 'locked' : 'clickable-card'}`}
              onClick={() => handleTake(idx)}
              title={isLocked ? `保护锁定中 (${fmtMinSec(lockedMs)})` : '点击取回仓库'}
            >
              <div className="tradebox-slot-top">
                <span>{tier ? TRADE_TIER_LABEL[tier].slice(0, 2) : ''}</span>
                {isLocked ? (
                  <span style={{ color: '#ffd86b' }}>🔒 {fmtMinSec(lockedMs)}</span>
                ) : (
                  <span style={{ color: '#9ec4b0' }}>点击取回</span>
                )}
              </div>
              <div className="tradebox-slot-art">
                <img src={assetUrl(it.icon)} alt={it.nameZh} />
              </div>
              <div className="tradebox-slot-name" title={it.nameZh}>
                {it.nameZh}
              </div>
              {slot.lastTradedBy && (
                <div className="tradebox-slot-from">来自 {slot.lastTradedBy}</div>
              )}
            </div>
          );
        })}
      </div>

      {data && data.myLogs.length > 0 && (
        <div className="tradebox-logs">
          {data.myLogs.slice(0, 3).map((lg) => {
            const gave = SET_ITEM_BY_ID[lg.buyerGaveId]?.nameZh ?? lg.buyerGaveId;
            const got = SET_ITEM_BY_ID[lg.sellerGaveId]?.nameZh ?? lg.sellerGaveId;
            const isMeBuyer = lg.buyer.toLowerCase() === currentUsername.toLowerCase();
            return (
              <div key={lg.id} className="tradebox-log-line">
                <span style={{ color: '#789e8c' }}>
                  [{new Date(lg.timestamp).toLocaleTimeString('zh-CN', { hour12: false })}]
                </span>{' '}
                {isMeBuyer ? (
                  <>
                    你用 <strong style={{ color: '#a8f0c6' }}>{gave}</strong> 换走了{' '}
                    <strong style={{ color: '#ffe69b' }}>{lg.seller}</strong> 的{' '}
                    <strong style={{ color: '#7eff7e' }}>{got}</strong>
                  </>
                ) : (
                  <>
                    <strong style={{ color: '#ffe69b' }}>{lg.buyer}</strong> 用{' '}
                    <strong style={{ color: '#7eff7e' }}>{gave}</strong> 换走了你的{' '}
                    <strong style={{ color: '#a8f0c6' }}>{got}</strong>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* PUT ITEM INTO TRADE BOX PICKER MODAL */}
      {putSlotIdx !== null && (
        <div className="modal-overlay" onClick={() => setPutSlotIdx(null)}>
          <div
            className="modal-box"
            style={{ maxWidth: 620, maxHeight: '82vh', display: 'flex', flexDirection: 'column', padding: 18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ color: '#7effc0', fontSize: 16 }}>
                📦 选择绿装放入换卡箱 · 槽 {putSlotIdx + 1}
              </h3>
              <button type="button" className="modal-close" style={{ position: 'static' }} onClick={() => setPutSlotIdx(null)}>
                ✕
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <input
                className="dark-input"
                style={{ flex: 1, minWidth: 160 }}
                value={putSearch}
                onChange={(e) => setPutSearch(e.target.value)}
                placeholder="搜索仓库中的绿装或套装名..."
              />
              <div className="fmodal-tabs">
                {(['all', 'normal', 'exceptional', 'elite_class', 'cow_king'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`fmodal-tab ${putTier === t ? 'active' : ''}`}
                    onClick={() => setPutTier(t)}
                  >
                    {t === 'all' ? '全部' : TRADE_TIER_LABEL[t].slice(0, 2)}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {tradableWarehouseItems.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 24, color: '#8f7d65', fontSize: 13 }}>
                  仓库中暂无符合条件的可放入绿装。
                </div>
              ) : (
                <div className="warehouse-grid">
                  {tradableWarehouseItems.map((it) => {
                    const qty = state.setItems[it.id] ?? 0;
                    const tier = getTradeTier(it.id)!;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        className="wh-card clickable-card"
                        style={{ textAlign: 'left', color: 'inherit' }}
                        disabled={busy}
                        onClick={() => handlePut(it.id)}
                      >
                        <div className="wh-top">
                          <span>{TRADE_TIER_LABEL[tier].slice(0, 2)}</span>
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
