import React, { useState } from 'react';
import {
  ASSETS,
  RUNE_BY_ID,
  RUNEWORD_BY_ID,
  SET_ITEM_BY_ID,
  assetUrl,
} from '../core/dataLoader';
import {
  canFulfillOrder,
  getMerchantBracket,
  MERCHANT_BRACKET_LABEL,
  type MerchantOrder,
  type OrderRequirement,
  type OrderReward,
} from '../core/merchantEngine';
import { getLevelFromXp } from '../core/leveling';
import { formatDuration } from '../core/timeEngine';
import type { GameState, MerchantDef } from '../core/types';

interface Props {
  mode: 'daily' | 'timed';
  merchant: MerchantDef;
  orders: MerchantOrder[];
  nextRefreshMs: number;
  state: GameState;
  onClose: () => void;
  onFulfillOrder: (order: MerchantOrder) => boolean;
  onBuyBulKathos: (setItemId: string, priceHonor: number) => boolean;
}

export const MerchantModal: React.FC<Props> = ({
  mode,
  merchant,
  orders,
  nextRefreshMs,
  state,
  onClose,
  onFulfillOrder,
  onBuyBulKathos,
}) => {
  const [tradeSuccess, setTradeSuccess] = useState<{
    title: string;
    items: { label: string; icon: string }[];
    honorDelta?: number;
  } | null>(null);

  const renderReq = (req: OrderRequirement, idx: number) => {
    if (req.kind === 'set_item') {
      const it = SET_ITEM_BY_ID[req.id];
      const owned = state.setItems[req.id] ?? 0;
      return (
        <span key={idx} className={`trade-chip ${owned >= req.count ? 'ok' : 'lack'}`}>
          <img src={assetUrl(it.icon)} alt="" />
          {it.nameZh} ({owned}/{req.count})
        </span>
      );
    }
    if (req.kind === 'rune') {
      const r = RUNE_BY_ID[req.runeId];
      const owned = state.runes[req.runeId] ?? 0;
      return (
        <span key={idx} className={`trade-chip ${owned >= req.count ? 'ok' : 'lack'}`}>
          <img src={assetUrl(r.icon)} alt="" />
          {r.nameZh} ({owned}/{req.count})
        </span>
      );
    }
    const def = RUNEWORD_BY_ID[req.runewordId];
    return (
      <span key={idx} className="trade-chip rw-req">
        <img src={assetUrl(def.icon)} alt="" />
        {req.desc ?? `${def.nameZh} ×${req.count}`}
      </span>
    );
  };

  const renderReward = (rew: OrderReward, idx: number) => {
    if (rew.kind === 'rune') {
      const r = RUNE_BY_ID[rew.runeId];
      return (
        <span key={idx} className="trade-chip reward">
          <img src={assetUrl(r.icon)} alt="" />
          {r.nameZh} (#{r.id}) ×{rew.count}
        </span>
      );
    }
    const it = SET_ITEM_BY_ID[rew.id];
    return (
      <span key={idx} className="trade-chip reward">
        <img src={assetUrl(it.icon)} alt="" />
        {it.nameZh} ×{rew.count}
      </span>
    );
  };

  const handleOrderClick = (ord: MerchantOrder) => {
    const ok = onFulfillOrder(ord);
    if (ok) {
      const items = ord.rewards.map((rew) =>
        rew.kind === 'rune'
          ? {
              label: `${RUNE_BY_ID[rew.runeId].nameZh} (#${rew.runeId}) ×${rew.count}`,
              icon: RUNE_BY_ID[rew.runeId].icon,
            }
          : {
              label: `${SET_ITEM_BY_ID[rew.id].nameZh} ×${rew.count}`,
              icon: SET_ITEM_BY_ID[rew.id].icon,
            }
      );
      setTradeSuccess({
        title: `交易成功 · ${ord.title}`,
        items,
        honorDelta: ord.honorReward,
      });
    }
  };

  const handleBuyClick = (setItemId: string, priceHonor: number) => {
    const ok = onBuyBulKathos(setItemId, priceHonor);
    if (ok) {
      const it = SET_ITEM_BY_ID[setItemId];
      setTradeSuccess({
        title: `荣誉兑换成功！`,
        items: [{ label: `${it.nameZh} ×1`, icon: it.icon }],
        honorDelta: -priceHonor,
      });
    }
  };

  return (
    <>
      <div className="modal-overlay" onClick={onClose}>
        <div
          className="modal-box"
          style={{ maxWidth: 740, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="merchant-modal-head">
            <img className="mm-avatar" src={assetUrl(merchant.icon)} alt={merchant.nameZh} />
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ color: '#ffe69b', fontSize: 19 }}>{merchant.nameZh}</h2>
                <span style={{ fontSize: 12, color: '#b49b76' }}>· {merchant.title}</span>
                <span
                  className="status-mini-tag"
                  style={{ fontSize: 11, padding: '2px 7px', color: '#9ee8ff', borderColor: '#3a7fa0' }}
                >
                  {MERCHANT_BRACKET_LABEL[getMerchantBracket(getLevelFromXp(state.xp))]}
                </span>
                {merchant.hasHonorShop && (
                  <span
                    className="honor-tag"
                    style={{ position: 'static', fontSize: 11, padding: '2px 7px' }}
                  >
                    ★ 专属荣誉商店
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: '#d6c7ae', marginTop: 4 }}>
                {mode === 'daily'
                  ? '今日收购（每日 00:00 刷新 · 全天可无限次交易）'
                  : `定时收购（08/12/16/20点刷新 · 每条限 1 次 · 距下次刷新 ${formatDuration(nextRefreshMs)}）`}
              </div>
            </div>
            <button type="button" className="modal-close" style={{ position: 'static' }} onClick={onClose}>
              ✕
            </button>
          </div>

          <div className="fmodal-body">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {orders.map((ord) => {
                const done = !ord.repeatable && state.completedTimedOrderIds.includes(ord.id);
                const canDo = canFulfillOrder(state, ord);
                return (
                  <div
                    key={ord.id}
                    className={`order-row ${ord.tier === 'extreme' ? 'extreme' : ''} ${done ? 'done' : ''}`}
                  >
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: ord.tier === 'extreme' ? '#ffd700' : '#f5e6cc',
                          marginBottom: 6,
                        }}
                      >
                        {ord.title}
                      </div>
                      <div className="trade-flow">
                        <div className="trade-group">{ord.requirements.map(renderReq)}</div>
                        <span style={{ color: '#d8b56c', fontWeight: 800 }}>→</span>
                        <div className="trade-group">
                          {ord.rewards.map(renderReward)}
                          <span className="trade-chip honor-chip">
                            <img src={assetUrl(ASSETS.resources.honor_badge)} alt="" />
                            +{ord.honorReward} 荣誉
                          </span>
                        </div>
                      </div>
                    </div>
                    <div style={{ flexShrink: 0 }}>
                      {done ? (
                        <span style={{ fontSize: 12, color: '#7eff7e', fontWeight: 700 }}>
                          ✓ 已完成
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: '8px 16px', fontSize: 12.5 }}
                          disabled={!canDo}
                          onClick={() => handleOrderClick(ord)}
                        >
                          {ord.repeatable ? '交易' : '完成订单'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {merchant.hasHonorShop && merchant.honorShopItems && (
              <div className="honor-shop-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong style={{ color: '#ffd700', fontSize: 14 }}>
                    ★ 野蛮人专属荣誉商店（布尔凯索之子）
                  </strong>
                  <span style={{ fontSize: 12, color: '#ffe69b' }}>
                    当前荣誉：{state.honor.toLocaleString()}
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                  {merchant.honorShopItems.map((entry) => {
                    const it = SET_ITEM_BY_ID[entry.setItemId];
                    const affordable = state.honor >= entry.priceHonor;
                    const owned = state.setItems[entry.setItemId] ?? 0;
                    return (
                      <div key={entry.setItemId} className="honor-item-card">
                        <img src={assetUrl(it.icon)} alt={it.nameZh} />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#7eff7e' }}>
                            {it.nameZh}
                          </div>
                          <div style={{ fontSize: 11, color: '#9e8d74' }}>仓库已有：{owned} 件</div>
                          <button
                            type="button"
                            className="mini-craft-btn gold"
                            style={{ marginTop: 6, padding: '5px 10px' }}
                            disabled={!affordable}
                            onClick={() => handleBuyClick(entry.setItemId, entry.priceHonor)}
                          >
                            {entry.priceHonor.toLocaleString()} 荣誉兑换
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECOND-LAYER TRADE SUCCESS POPUP */}
      {tradeSuccess && (
        <div
          className="modal-overlay"
          style={{ zIndex: 150 }}
          onClick={() => setTradeSuccess(null)}
        >
          <div
            className="modal-box"
            style={{ maxWidth: 420, padding: 22, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#ffd700', fontSize: 18, marginBottom: 12 }}>
              ✨ {tradeSuccess.title}
            </h3>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              {tradeSuccess.items.map((it, i) => (
                <div key={i} className="loot-card rune" style={{ opacity: 1, animation: 'none', width: 112 }}>
                  <div className="loot-card-art">
                    <img src={assetUrl(it.icon)} alt={it.label} />
                  </div>
                  <div className="loot-card-name">{it.label}</div>
                </div>
              ))}
            </div>
            {tradeSuccess.honorDelta !== undefined && (
              <div style={{ fontSize: 13, color: '#ffe69b', marginBottom: 14 }}>
                荣誉点变动：
                <strong>
                  {tradeSuccess.honorDelta > 0
                    ? `+${tradeSuccess.honorDelta}`
                    : tradeSuccess.honorDelta}
                </strong>
              </div>
            )}
            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%' }}
              onClick={() => setTradeSuccess(null)}
            >
              确定
            </button>
          </div>
        </div>
      )}
    </>
  );
};
