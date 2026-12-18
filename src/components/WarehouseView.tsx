import React, { useMemo, useState } from 'react';
import {
  RUNES,
  RUNEWORD_BY_ID,
  SET_BY_ID,
  SET_ITEM_BY_ID,
  SET_ITEM_PARENT,
  assetUrl,
} from '../core/dataLoader';
import { getAllRecipesUsingItem, type CraftableEntry } from '../core/craftEngine';
import { getTradeTier } from '../core/tradeBox';
import type { GameState, SetDef } from '../core/types';
import { TradeBoxPanel } from './TradeBoxPanel';

export type WarehouseSubTab = 'set_items' | 'complete_sets' | 'runes' | 'runewords';

interface Props {
  state: GameState;
  currentUsername: string;
  nowMs: number;
  initialSubTab?: WarehouseSubTab;
  onStateSync: (nextState: GameState) => void;
  onOpenTradeBoxBrowse: (searchItemId?: string | null) => void;
  onToast: (text: string) => void;
  onToggleLock: (uid: string) => void;
  onQuickCraft: (entry: CraftableEntry) => void;
}

export const WarehouseView: React.FC<Props> = ({
  state,
  currentUsername,
  nowMs,
  initialSubTab = 'runes',
  onStateSync,
  onOpenTradeBoxBrowse,
  onToast,
  onToggleLock,
  onQuickCraft,
}) => {
  const [subTab, setSubTab] = useState<WarehouseSubTab>(initialSubTab);
  const [rwFilter, setRwFilter] = useState('');
  const [onlyPerfect, setOnlyPerfect] = useState(false);
  const [detailModal, setDetailModal] = useState<{
    title: string;
    subtitle: string;
    icon: string;
    parentSet?: SetDef;
    recipes: CraftableEntry[];
  } | null>(null);

  const ownedSetItems = useMemo(
    () =>
      Object.entries(state.setItems)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => ({ item: SET_ITEM_BY_ID[id], parent: SET_ITEM_PARENT[id], qty }))
        .filter((x) => Boolean(x.item)),
    [state.setItems]
  );

  const ownedCompleteSets = useMemo(
    () =>
      Object.entries(state.completeSets)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => ({ set: SET_BY_ID[id], qty }))
        .filter((x) => Boolean(x.set)),
    [state.completeSets]
  );

  const ownedRunes = useMemo(
    () => RUNES.map((r) => ({ rune: r, qty: state.runes[r.id] ?? 0 })).filter((x) => x.qty > 0),
    [state.runes]
  );

  const filteredRunewords = useMemo(() => {
    const q = rwFilter.trim().toLowerCase();
    return state.runewords.filter((inst) => {
      if (onlyPerfect && !inst.isPerfect) return false;
      if (!q) return true;
      const def = RUNEWORD_BY_ID[inst.runewordId];
      return def.nameZh.toLowerCase().includes(q) || def.nameEn.toLowerCase().includes(q);
    });
  }, [state.runewords, rwFilter, onlyPerfect]);

  const openDetail = (
    sourceKind: 'set_item' | 'rune' | 'runeword',
    sourceId: string,
    title: string,
    subtitle: string,
    icon: string,
    parentSet?: SetDef
  ) => {
    const recipes = getAllRecipesUsingItem(state, sourceKind, sourceId);
    setDetailModal({ title, subtitle, icon, parentSet, recipes });
  };

  return (
    <>
      <div className="room-header">
        <div>
          <div className="room-title">仓库</div>
          <div className="room-sub">
            点击任意物品可查看所属套装收集进度与全部合成去向（亮色可直接投入炼卡，灰色显示缺少材料）
          </div>
        </div>
        <div className="fmodal-tabs">
          <button
            type="button"
            className={`fmodal-tab ${subTab === 'runes' ? 'active' : ''}`}
            onClick={() => setSubTab('runes')}
          >
            符文 ({ownedRunes.reduce((a, b) => a + b.qty, 0)})
          </button>
          <button
            type="button"
            className={`fmodal-tab ${subTab === 'runewords' ? 'active' : ''}`}
            onClick={() => setSubTab('runewords')}
          >
            符文之语 ({state.runewords.length})
          </button>
          <button
            type="button"
            className={`fmodal-tab ${subTab === 'set_items' ? 'active' : ''}`}
            onClick={() => setSubTab('set_items')}
          >
            绿装散件 ({ownedSetItems.reduce((a, b) => a + b.qty, 0)})
          </button>
          <button
            type="button"
            className={`fmodal-tab ${subTab === 'complete_sets' ? 'active' : ''}`}
            onClick={() => setSubTab('complete_sets')}
          >
            完整套装 ({ownedCompleteSets.reduce((a, b) => a + b.qty, 0)})
          </button>
        </div>
      </div>

      {subTab === 'runes' && (
        ownedRunes.length === 0 ? (
          <div style={{ color: '#8a7a64', fontSize: 13 }}>暂无符文，点击右上角「高塔」挑战女伯爵获取。</div>
        ) : (
          <div className="inv-grid">
            {ownedRunes.map(({ rune, qty }) => {
              const recipes = getAllRecipesUsingItem(state, 'rune', String(rune.id));
              const readyCount = recipes.filter((r) => r.canCraft).length;
              return (
                <div
                  key={rune.id}
                  className={`inv-card orange clickable-card ${readyCount > 0 ? 'can-craft-glow' : ''}`}
                  onClick={() =>
                    openDetail(
                      'rune',
                      String(rune.id),
                      `#${rune.id} ${rune.nameZh}`,
                      `${rune.nameEn} · 当前持有 ${qty} 颗`,
                      rune.icon
                    )
                  }
                >
                  <span className="inv-qty">×{qty}</span>
                  {readyCount > 0 && <span className="craft-dot">可合</span>}
                  <img src={assetUrl(rune.icon)} alt={rune.nameZh} />
                  <div style={{ fontSize: 11, color: '#ffb35c', marginTop: 4 }}>
                    #{rune.id} {rune.nameZh}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {subTab === 'set_items' && (
        <div>
          <TradeBoxPanel
            state={state}
            currentUsername={currentUsername}
            nowMs={nowMs}
            onStateSync={onStateSync}
            onOpenBrowse={onOpenTradeBoxBrowse}
            onToast={onToast}
          />
          {ownedSetItems.length === 0 ? (
            <div style={{ color: '#8a7a64', fontSize: 13 }}>
              暂无绿装散件（达到 Lv.20 解锁奶牛关后即可大量收集）。
            </div>
          ) : (
            <div className="inv-grid">
              {ownedSetItems.map(({ item, parent, qty }) => {
                const recipes = getAllRecipesUsingItem(state, 'set_item', item.id);
                const readyCount = recipes.filter((r) => r.canCraft).length;
                return (
                  <div
                    key={item.id}
                    className={`inv-card green clickable-card ${readyCount > 0 ? 'can-craft-glow' : ''}`}
                    onClick={() =>
                      openDetail(
                        'set_item',
                        item.id,
                        item.nameZh,
                        `${parent.nameZh} · ${item.slot} · 持有 ${qty} 件`,
                        item.icon,
                        parent
                      )
                    }
                  >
                    <span className="inv-qty">×{qty}</span>
                    {readyCount > 0 && <span className="craft-dot">可合</span>}
                    <img src={assetUrl(item.icon)} alt={item.nameZh} />
                    <div style={{ fontSize: 11, color: '#7eff7e', marginTop: 4 }}>{item.nameZh}</div>
                    <div style={{ fontSize: 9.5, color: '#9e8d74' }}>{parent.nameZh.slice(0, 5)}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'complete_sets' && (
        ownedCompleteSets.length === 0 ? (
          <div style={{ color: '#8a7a64', fontSize: 13 }}>
            暂无完整套装卡。集齐任意套装的全部部件并在炼卡槽合成整套后，可前往「图鉴」入册。
          </div>
        ) : (
          <div className="inv-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {ownedCompleteSets.map(({ set, qty }) => (
              <div key={set.id} className="inv-card gold-card" style={{ padding: 10 }}>
                <span className="inv-qty">×{qty}</span>
                <img src={assetUrl(set.items[0].icon)} alt={set.nameZh} />
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#7eff7e', marginTop: 6 }}>
                  ★ {set.nameZh}
                </div>
                <div style={{ fontSize: 10, color: '#ffe69b', marginTop: 2 }}>完整套装卡 · 去图鉴入册</div>
              </div>
            ))}
          </div>
        )
      )}

      {subTab === 'runewords' && (
        <div>
          <div className="set-picker-bar" style={{ marginBottom: 12 }}>
            <input
              className="dark-input"
              value={rwFilter}
              onChange={(e) => setRwFilter(e.target.value)}
              placeholder="筛选符文之语..."
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#ffe69b', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={onlyPerfect}
                onChange={(e) => setOnlyPerfect(e.target.checked)}
              />
              仅看满变极品 ★
            </label>
          </div>
          {filteredRunewords.length === 0 ? (
            <div style={{ color: '#8a7a64', fontSize: 13 }}>暂无符文之语，可在炼卡槽中用符文制作。</div>
          ) : (
            <div className="rw-craft-grid">
              {filteredRunewords.map((inst) => {
                const def = RUNEWORD_BY_ID[inst.runewordId];
                const variantObj = def.variants?.find((v) => v.key === inst.variantKey);
                const icon = variantObj ? variantObj.icon : def.icon;
                const vars = variantObj ? variantObj.variables : def.variables;
                const recipes = inst.locked
                  ? []
                  : getAllRecipesUsingItem(state, 'runeword', inst.runewordId);

                return (
                  <div
                    key={inst.uid}
                    className={`mcard rw rw-wide ${inst.isPerfect ? 'perfect-glow' : ''}`}
                    style={{ textAlign: 'left', padding: 8 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <strong style={{ fontSize: 12.5, color: inst.isPerfect ? '#ffd700' : '#f7e1b2' }}>
                        {inst.isPerfect ? '★ ' : ''}
                        {def.nameZh}
                        {inst.variantLabel ? `·${inst.variantLabel}` : ''}
                      </strong>
                      <button
                        type="button"
                        className="lock-btn"
                        onClick={() => onToggleLock(inst.uid)}
                        title={inst.locked ? '已加锁保护，点击解锁' : '点击加锁保护'}
                      >
                        {inst.locked ? '🔒' : '🔓'}
                      </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <img
                        src={assetUrl(icon)}
                        alt={def.nameZh}
                        style={{ width: 38, height: 46, objectFit: 'contain', background: '#080606', borderRadius: 4, padding: 2 }}
                      />
                      <div style={{ fontSize: 10.5, color: '#d6c7ae', lineHeight: 1.45, flex: 1 }}>
                        {vars.length === 0 ? (
                          <span style={{ color: '#8f7d65' }}>固定属性</span>
                        ) : (
                          vars.map((v) => {
                            const val = inst.rolls[v.key];
                            const isMax = val === v.max;
                            return (
                              <div key={v.key} style={{ color: isMax ? '#ffd700' : '#d6c7ae' }}>
                                {v.label}: <strong>{val}{v.unit}</strong>{' '}
                                <span style={{ color: '#786a58' }}>({v.min}-{v.max})</span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                    {!inst.locked && recipes.length > 0 && (
                      <button
                        type="button"
                        className="mini-craft-btn"
                        style={{ width: '100%' }}
                        onClick={() =>
                          openDetail(
                            'runeword',
                            inst.runewordId,
                            def.nameZh,
                            '可用于合成高级绿装（需未加锁）',
                            icon
                          )
                        }
                      >
                        查看合成去向 ({recipes.length})
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ITEM DETAIL & ALL RECIPES (SET COLLECTION + CRAFTABLE HIGHLIGHTED / LACKING GREYED WITH MISSING DETAILS) */}
      {detailModal && (
        <div className="modal-overlay" onClick={() => setDetailModal(null)}>
          <div
            className="modal-box"
            style={{ maxWidth: 640, maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="fmodal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img
                  src={assetUrl(detailModal.icon)}
                  alt=""
                  style={{ width: 42, height: 48, objectFit: 'contain', background: '#090707', borderRadius: 6, padding: 3 }}
                />
                <div>
                  <h3 style={{ color: '#ffe69b', fontSize: 16 }}>{detailModal.title}</h3>
                  <div style={{ fontSize: 12, color: '#b49b76' }}>{detailModal.subtitle}</div>
                </div>
              </div>
              <button
                type="button"
                className="modal-close"
                style={{ position: 'static' }}
                onClick={() => setDetailModal(null)}
              >
                ✕
              </button>
            </div>

            <div className="fmodal-body">
              {/* Parent Set Collection Overview */}
              {detailModal.parentSet && (
                <div className="set-progress-panel">
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#7eff7e', marginBottom: 8 }}>
                    所属套装收集情况：{detailModal.parentSet.nameZh}（
                    {detailModal.parentSet.items.filter((it) => (state.setItems[it.id] ?? 0) > 0).length}
                    /{detailModal.parentSet.items.length}）
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {detailModal.parentSet.items.map((it) => {
                      const cnt = state.setItems[it.id] ?? 0;
                      const tradable = getTradeTier(it.id) === 'normal';
                      return (
                        <div
                          key={it.id}
                          className={`trade-chip ${cnt > 0 ? 'ok' : 'lack'}`}
                          style={{ padding: '4px 8px', gap: 6 }}
                        >
                          <img src={assetUrl(it.icon)} alt="" />
                          <span>
                            {it.nameZh} ×{cnt}
                          </span>
                          {cnt === 0 && tradable && (
                            <button
                              type="button"
                              className="tradebox-mini-link"
                              onClick={() => onOpenTradeBoxBrowse(it.id)}
                            >
                              🔍 换卡箱
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* All Recipes Using This Item */}
              <div style={{ fontSize: 13, fontWeight: 700, color: '#d8b56c', marginBottom: 8 }}>
                可参与的合成配方（{detailModal.recipes.filter((r) => r.canCraft).length} 项可立即合成 / 共 {detailModal.recipes.length} 项）
              </div>
              {detailModal.recipes.length === 0 ? (
                <div style={{ color: '#8a7a64', fontSize: 12.5 }}>
                  此物品不作为其他配方的材料（可用于整套入册或商人交易）。
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {detailModal.recipes.map((rec) => (
                    <div
                      key={`${rec.kind}-${rec.targetId}`}
                      className={`recipe-detail-row ${rec.canCraft ? 'ready' : 'disabled'}`}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                          <img
                            src={assetUrl(rec.icon)}
                            alt=""
                            style={{ width: 26, height: 30, objectFit: 'contain' }}
                          />
                          <strong style={{ fontSize: 13, color: rec.canCraft ? '#ffe69b' : '#9c8f7d' }}>
                            {rec.label}
                          </strong>
                          <span style={{ fontSize: 11, color: '#8f7d65' }}>· {rec.timeText}</span>
                          <span className="status-mini-tag">
                            {rec.kind === 'rune_upgrade' ? `目标已有 ${rec.ownedCount}` : `仓有 ${rec.ownedCount}`}
                          </span>
                          {rec.albumCount !== undefined && (
                            <span className={`status-mini-tag ${rec.albumCount === 0 ? 'new-tag' : 'album-tag'}`}>
                              {rec.albumCount === 0 ? '★ 未入册' : `入册 ${rec.albumCount} 次`}
                            </span>
                          )}
                          {rec.inFurnaceCount > 0 && (
                            <span className="status-mini-tag furnace-tag">
                              炼卡槽 ×{rec.inFurnaceCount}
                            </span>
                          )}
                        </div>
                        <div className="trade-group">
                          {rec.ingredients.map((ing, i) => {
                            const ok = ing.owned >= ing.needed;
                            return (
                              <span key={i} className={`trade-chip ${ok ? 'ok' : 'lack'}`}>
                                <img src={assetUrl(ing.icon)} alt="" />
                                {ing.label} {ing.owned}/{ing.needed}
                                {!ok && ` (缺${ing.needed - ing.owned})`}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      <div style={{ flexShrink: 0 }}>
                        {rec.canCraft ? (
                          <button
                            type="button"
                            className="mini-craft-btn gold"
                            style={{ padding: '7px 14px', fontSize: 12 }}
                            onClick={() => {
                              onQuickCraft(rec);
                              setDetailModal(null);
                            }}
                          >
                            投入炼卡
                          </button>
                        ) : (
                          <span style={{ fontSize: 11.5, color: '#7d6b58' }}>材料不足</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
