import React, { useMemo, useState } from 'react';
import {
  RUNE_BY_ID,
  RUNES,
  RUNEWORD_BY_ID,
  SET_BY_ID,
  SET_ITEM_BY_ID,
  SET_ITEM_PARENT,
  assetUrl,
} from '../core/dataLoader';
import { getCraftableOptionsUsingItem, type QuickCraftOption } from '../core/craftEngine';
import type { GameState } from '../core/types';

type SubTab = 'set_items' | 'complete_sets' | 'runes' | 'runewords';

interface Props {
  state: GameState;
  onToggleLock: (uid: string) => void;
  onQuickCraft: (opt: QuickCraftOption) => void;
}

export const WarehouseView: React.FC<Props> = ({ state, onToggleLock, onQuickCraft }) => {
  const [subTab, setSubTab] = useState<SubTab>('set_items');
  const [rwFilter, setRwFilter] = useState('');
  const [onlyPerfect, setOnlyPerfect] = useState(false);
  const [quickModal, setQuickModal] = useState<{
    title: string;
    options: QuickCraftOption[];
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

  const openQuickCraft = (
    sourceKind: 'set_item' | 'rune' | 'runeword',
    sourceId: string,
    title: string
  ) => {
    const options = getCraftableOptionsUsingItem(state, sourceKind, sourceId);
    setQuickModal({ title, options });
  };

  return (
    <>
      <div className="room-header">
        <div>
          <div className="room-title">无限仓库</div>
          <div className="room-sub">
            点击任意绿装、符文或未加锁符文之语，可直接查看当前材料齐备的可合成项目
          </div>
        </div>
        <div className="fmodal-tabs">
          <button
            className={`fmodal-tab ${subTab === 'set_items' ? 'active' : ''}`}
            onClick={() => setSubTab('set_items')}
          >
            绿装散件 ({ownedSetItems.reduce((a, b) => a + b.qty, 0)})
          </button>
          <button
            className={`fmodal-tab ${subTab === 'complete_sets' ? 'active' : ''}`}
            onClick={() => setSubTab('complete_sets')}
          >
            完整套装 ({ownedCompleteSets.reduce((a, b) => a + b.qty, 0)})
          </button>
          <button
            className={`fmodal-tab ${subTab === 'runes' ? 'active' : ''}`}
            onClick={() => setSubTab('runes')}
          >
            符文 ({ownedRunes.reduce((a, b) => a + b.qty, 0)})
          </button>
          <button
            className={`fmodal-tab ${subTab === 'runewords' ? 'active' : ''}`}
            onClick={() => setSubTab('runewords')}
          >
            符文之语 ({state.runewords.length})
          </button>
        </div>
      </div>

      {subTab === 'set_items' && (
        ownedSetItems.length === 0 ? (
          <div style={{ color: '#8a7a64', fontSize: 13 }}>暂无绿装散件，点击右上角牛腿开始扫荡。</div>
        ) : (
          <div className="inv-grid">
            {ownedSetItems.map(({ item, parent, qty }) => {
              const craftableCount = getCraftableOptionsUsingItem(state, 'set_item', item.id).length;
              return (
                <div
                  key={item.id}
                  className={`inv-card green clickable-card ${craftableCount > 0 ? 'can-craft-glow' : ''}`}
                  onClick={() => openQuickCraft('set_item', item.id, item.nameZh)}
                  title={`${item.nameZh} (${parent.nameZh}) · 点击查看当前可合成`}
                >
                  <span className="inv-qty">×{qty}</span>
                  {craftableCount > 0 && <span className="craft-dot">可合</span>}
                  <img src={assetUrl(item.icon)} alt={item.nameZh} />
                  <div style={{ fontSize: 11, color: '#7eff7e', marginTop: 4 }}>{item.nameZh}</div>
                  <div style={{ fontSize: 9.5, color: '#9e8d74' }}>{parent.nameZh.slice(0, 5)}</div>
                </div>
              );
            })}
          </div>
        )
      )}

      {subTab === 'complete_sets' && (
        ownedCompleteSets.length === 0 ? (
          <div style={{ color: '#8a7a64', fontSize: 13 }}>
            暂无完整套装卡。集齐任意套装的全部部件后，在炼卡炉中合成整套卡即可在此查看并前往图鉴入册。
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
                <div style={{ fontSize: 10, color: '#ffe69b', marginTop: 2 }}>完整套装卡 · 待入册</div>
              </div>
            ))}
          </div>
        )
      )}

      {subTab === 'runes' && (
        ownedRunes.length === 0 ? (
          <div style={{ color: '#8a7a64', fontSize: 13 }}>暂无符文，点击右上角高塔或熔炉获取。</div>
        ) : (
          <div className="inv-grid">
            {ownedRunes.map(({ rune, qty }) => {
              const craftableCount = getCraftableOptionsUsingItem(state, 'rune', String(rune.id)).length;
              return (
                <div
                  key={rune.id}
                  className={`inv-card orange clickable-card ${craftableCount > 0 ? 'can-craft-glow' : ''}`}
                  onClick={() => openQuickCraft('rune', String(rune.id), `#${rune.id} ${rune.nameZh}`)}
                  title={`#${rune.id} ${rune.nameZh} (${rune.nameEn}) · 点击查看当前可合成`}
                >
                  <span className="inv-qty">×{qty}</span>
                  {craftableCount > 0 && <span className="craft-dot">可合</span>}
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

      {subTab === 'runewords' && (
        <div>
          <div className="set-picker-bar" style={{ marginBottom: 12 }}>
            <input
              className="dark-input"
              value={rwFilter}
              onChange={(e) => setRwFilter(e.target.value)}
              placeholder="筛选仓库里的符文之语..."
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
            <div style={{ color: '#8a7a64', fontSize: 13 }}>暂无符合条件的符文之语。</div>
          ) : (
            <div className="rw-craft-grid">
              {filteredRunewords.map((inst) => {
                const def = RUNEWORD_BY_ID[inst.runewordId];
                const variantObj = def.variants?.find((v) => v.key === inst.variantKey);
                const icon = variantObj ? variantObj.icon : def.icon;
                const vars = variantObj ? variantObj.variables : def.variables;
                const craftableCount = inst.locked
                  ? 0
                  : getCraftableOptionsUsingItem(state, 'runeword', inst.runewordId).length;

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
                        className="lock-btn"
                        onClick={() => onToggleLock(inst.uid)}
                        title={inst.locked ? '已加锁保护（不可被合成或误卖），点击解锁' : '点击加锁保护'}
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
                          <span style={{ color: '#8f7d65' }}>固定属性（无随机变量）</span>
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
                    {!inst.locked && craftableCount > 0 && (
                      <button
                        className="mini-craft-btn"
                        style={{ width: '100%' }}
                        onClick={() => openQuickCraft('runeword', inst.runewordId, def.nameZh)}
                      >
                        用于合成 ({craftableCount}项可用)
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* REVERSE QUICK-CRAFT MODAL (ONLY CURRENTLY CRAFTABLE RECIPES!) */}
      {quickModal && (
        <div className="modal-overlay" onClick={() => setQuickModal(null)}>
          <div
            className="modal-box"
            style={{ maxWidth: 480, padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ color: '#ffe69b', fontSize: 15 }}>
                使用【{quickModal.title}】可立刻合成
              </h3>
              <button
                className="modal-close"
                style={{ position: 'static' }}
                onClick={() => setQuickModal(null)}
              >
                ✕
              </button>
            </div>
            {quickModal.options.length === 0 ? (
              <div style={{ color: '#9e8d74', fontSize: 13, padding: '14px 0' }}>
                当前没有材料齐备（或炉位已满）的可合成配方。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
                {quickModal.options.map((opt) => (
                  <div
                    key={`${opt.kind}-${opt.targetId}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #5a4630',
                      background: '#17110e',
                    }}
                  >
                    <img
                      src={assetUrl(opt.icon)}
                      alt={opt.label}
                      style={{ width: 34, height: 40, objectFit: 'contain' }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#ffe69b' }}>
                        {opt.label}
                      </div>
                      <div style={{ fontSize: 11, color: '#9e8d74' }}>
                        {opt.subLabel} · {opt.timeText}
                      </div>
                    </div>
                    <button
                      className="mini-craft-btn gold"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      onClick={() => {
                        onQuickCraft(opt);
                        setQuickModal(null);
                      }}
                    >
                      合成
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

