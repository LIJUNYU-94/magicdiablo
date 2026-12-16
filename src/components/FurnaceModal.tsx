import React, { useMemo, useState } from 'react';
import {
  RUNE_BY_ID,
  RUNES,
  RUNEWORD_BY_ID,
  RUNEWORDS,
  SET_BY_ID,
  SET_ITEM_BY_ID,
  SET_ITEM_PARENT,
  SETS,
  assetUrl,
} from '../core/dataLoader';
import {
  canCraftCompleteSet,
  canCraftRuneword,
  canCraftSetItem,
  canUpgradeRune,
  countUnlockedRuneword,
  getIngredientOwned,
  getRuneCountsNeeded,
  hasFurnaceOrQueueCapacity,
} from '../core/craftEngine';
import type { GameState, RecipeIngredient, SetDef } from '../core/types';

type CraftMode = 'sets' | 'runes' | 'runewords';

interface Props {
  state: GameState;
  initialMode?: CraftMode;
  onClose: () => void;
  onCraftSetItem: (setItemId: string) => void;
  onCraftCompleteSet: (setId: string) => void;
  onUpgradeRune: (runeId: number) => void;
  onCraftRuneword: (runewordId: string) => void;
}

export const FurnaceModal: React.FC<Props> = ({
  state,
  initialMode = 'sets',
  onClose,
  onCraftSetItem,
  onCraftCompleteSet,
  onUpgradeRune,
  onCraftRuneword,
}) => {
  const [mode, setMode] = useState<CraftMode>(initialMode);
  const [selectedSetId, setSelectedSetId] = useState<string>('tal_rashas_wrappings');
  const [rwSearch, setRwSearch] = useState('');
  const [onlyCraftableRw, setOnlyCraftableRw] = useState(false);

  const hasCapacity = hasFurnaceOrQueueCapacity(state);
  const currentSet: SetDef = SET_BY_ID[selectedSetId] ?? SETS[0];
  const canMakeComplete = canCraftCompleteSet(state, currentSet.id);
  const ownedPiecesCount = currentSet.items.filter((it) => (state.setItems[it.id] ?? 0) >= 1).length;

  const groupedSets = useMemo(() => {
    return {
      elite_class: SETS.filter((s) => s.tier === 'elite_class'),
      exceptional: SETS.filter((s) => s.tier === 'exceptional'),
      normal: SETS.filter((s) => s.tier === 'normal'),
    };
  }, []);

  const filteredRunewords = useMemo(() => {
    const q = rwSearch.trim().toLowerCase();
    return RUNEWORDS.filter((rw) => {
      if (onlyCraftableRw && !canCraftRuneword(state, rw.id)) return false;
      if (!q) return true;
      return (
        rw.nameZh.toLowerCase().includes(q) ||
        rw.nameEn.toLowerCase().includes(q) ||
        rw.runes.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [rwSearch, onlyCraftableRw, state]);

  const renderIngredientCard = (ing: RecipeIngredient, keyPrefix: string) => {
    const owned = getIngredientOwned(state, ing);
    const enough = owned >= ing.count;

    if (ing.type === 'set_item') {
      const item = SET_ITEM_BY_ID[ing.id];
      const parent = SET_ITEM_PARENT[ing.id];
      const tierClass = parent.tier === 'exceptional' ? 'exc' : 'norm';
      const canCraftThis = canCraftSetItem(state, item.id);
      const hrs = item.craftTimeSeconds ? Math.round(item.craftTimeSeconds / 3600) : null;

      return (
        <div key={`${keyPrefix}-${ing.id}`} className="tree-sub-unit">
          <div className={`mcard ${tierClass} ${enough ? 'has-stock' : 'low-stock'}`}>
            <div className="mcard-top">
              <span>{parent.nameZh.slice(0, 4)}</span>
              {hrs !== null && <span>{hrs}h</span>}
            </div>
            <div className="mcard-art">
              <img src={assetUrl(item.icon)} alt={item.nameZh} />
              <span className={`stock-pill ${enough ? 'ok' : 'lack'}`}>
                {owned}/{ing.count}
              </span>
            </div>
            <div className="mcard-foot">
              <div className="mcard-name" title={item.nameZh}>
                {item.nameZh}
              </div>
              {canCraftThis && (
                <button
                  className="mini-craft-btn"
                  onClick={() => onCraftSetItem(item.id)}
                >
                  合成
                </button>
              )}
            </div>
          </div>

          {/* Expand 1 more level if this ingredient is itself an exceptional craftable set item */}
          {item.craftable && item.recipe.length > 0 && (
            <>
              <div className="tree-line cyan" />
              <div className="tree-children sub">
                {item.recipe.map((subIng, idx) => renderIngredientCard(subIng, `${keyPrefix}-sub-${idx}`))}
              </div>
            </>
          )}
        </div>
      );
    } else {
      const rw = RUNEWORD_BY_ID[ing.id];
      const canCraftRw = canCraftRuneword(state, rw.id);
      const hrs = Math.round(rw.craftTimeSeconds / 3600);
      return (
        <div key={`${keyPrefix}-rw-${ing.id}`} className="tree-sub-unit">
          <div className={`mcard rw ${enough ? 'has-stock' : 'low-stock'}`}>
            <div className="mcard-top">
              <span>符文语</span>
              <span>{hrs}h</span>
            </div>
            <div className="mcard-art">
              <img src={assetUrl(rw.icon)} alt={rw.nameZh} />
              <span className={`stock-pill ${enough ? 'ok' : 'lack'}`}>
                {owned}/{ing.count}
              </span>
            </div>
            <div className="mcard-runes">
              {rw.runeIds.map((rid, idx) => (
                <img
                  key={`${rid}-${idx}`}
                  src={assetUrl(RUNE_BY_ID[rid].icon)}
                  alt={RUNE_BY_ID[rid].nameEn}
                  title={`${RUNE_BY_ID[rid].nameZh} (${RUNE_BY_ID[rid].nameEn})`}
                />
              ))}
            </div>
            <div className="mcard-foot">
              <div className="mcard-name" title={rw.nameZh}>
                {rw.nameZh}
              </div>
              {canCraftRw && (
                <button
                  className="mini-craft-btn gold"
                  onClick={() => onCraftRuneword(rw.id)}
                >
                  制作
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box furnace-modal-box" onClick={(e) => e.stopPropagation()}>
        {/* Header with 3 craft modes */}
        <div className="fmodal-header">
          <div className="fmodal-tabs">
            <button
              className={`fmodal-tab ${mode === 'sets' ? 'active' : ''}`}
              onClick={() => setMode('sets')}
            >
              绿色套装合成树
            </button>
            <button
              className={`fmodal-tab ${mode === 'runes' ? 'active' : ''}`}
              onClick={() => setMode('runes')}
            >
              符文升级
            </button>
            <button
              className={`fmodal-tab ${mode === 'runewords' ? 'active' : ''}`}
              onClick={() => setMode('runewords')}
            >
              符文之语 (98)
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {!hasCapacity && (
              <span style={{ fontSize: 12, color: '#ff8a6b' }}>
                炉位与等待队列已满（1~9号符文仍可瞬间合成）
              </span>
            )}
            <button className="modal-close" style={{ position: 'static' }} onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="fmodal-body">
          {/* MODE 1: GREEN SET SYNTHESIS TREE */}
          {mode === 'sets' && (
            <div>
              <div className="set-picker-bar">
                <label style={{ fontSize: 12.5, color: '#d8b56c', fontWeight: 700 }}>
                  选择套装：
                </label>
                <select
                  className="dark-select"
                  value={selectedSetId}
                  onChange={(e) => setSelectedSetId(e.target.value)}
                >
                  <optgroup label="高级 / 职业套装（8套）">
                    {groupedSets.elite_class.map((s) => (
                      <option key={s.id} value={s.id}>
                        ★ {s.nameZh} ({s.items.length}件)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="扩展套装（9套）">
                    {groupedSets.exceptional.map((s) => (
                      <option key={s.id} value={s.id}>
                        ◆ {s.nameZh} ({s.items.length}件)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="基础套装（17套）">
                    {groupedSets.normal.map((s) => (
                      <option key={s.id} value={s.id}>
                        ● {s.nameZh} ({s.items.length}件)
                      </option>
                    ))}
                  </optgroup>
                </select>
                <span style={{ fontSize: 12, color: '#9e8d74' }}>
                  整套已备齐部件：<strong style={{ color: '#ffe69b' }}>{ownedPiecesCount}/{currentSet.items.length}</strong>
                  {' · '}仅材料齐备的卡片会显示「合成」按钮
                </span>
              </div>

              {/* TOP COMPLETE SET MASTER VERTICAL CARD */}
              <div className="tree-master-row">
                <div className={`mcard master ${canMakeComplete ? 'ready' : ''}`}>
                  <div className="mcard-top">
                    <span>★ 完整套装卡</span>
                    <span>{Math.round(currentSet.completeCraftTimeSeconds / 3600)}h</span>
                  </div>
                  <div
                    className="master-mosaic-mini"
                    style={{ gridTemplateColumns: `repeat(${Math.min(currentSet.items.length, 6)}, 1fr)` }}
                  >
                    {currentSet.items.map((it) => {
                      const hasIt = (state.setItems[it.id] ?? 0) >= 1;
                      return (
                        <img
                          key={it.id}
                          src={assetUrl(it.icon)}
                          alt={it.nameZh}
                          style={{ opacity: hasIt ? 1 : 0.28, filter: hasIt ? 'none' : 'grayscale(1)' }}
                        />
                      );
                    })}
                  </div>
                  <div className="mcard-foot">
                    <div className="mcard-name" style={{ fontSize: 13.5, color: '#7eff7e' }}>
                      {currentSet.nameZh}
                    </div>
                    <div style={{ fontSize: 10, color: '#b49b76', marginTop: 2 }}>
                      仓库整套卡：{state.completeSets[currentSet.id] ?? 0} 套
                    </div>
                    {canMakeComplete && (
                      <button
                        className="mini-craft-btn master-btn"
                        onClick={() => onCraftCompleteSet(currentSet.id)}
                      >
                        合成整套 ({Math.round(currentSet.completeCraftTimeSeconds / 3600)}h)
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="tree-top-connector" />

              {/* SET PIECES COLUMNS */}
              <div
                className="tree-piece-cols"
                style={{ gridTemplateColumns: `repeat(${currentSet.items.length}, minmax(150px, 1fr))` }}
              >
                {currentSet.items.map((piece) => {
                  const owned = state.setItems[piece.id] ?? 0;
                  const canCraftPiece = canCraftSetItem(state, piece.id);
                  const hrs = piece.craftTimeSeconds
                    ? Math.round(piece.craftTimeSeconds / 3600)
                    : null;

                  return (
                    <div key={piece.id} className="tree-col">
                      <div className={`mcard elite ${owned >= 1 ? 'has-stock' : 'low-stock'}`}>
                        <div className="mcard-top">
                          <span>{piece.slot}</span>
                          {hrs !== null && <span>{hrs}h</span>}
                        </div>
                        <div className="mcard-art elite-art">
                          <img src={assetUrl(piece.icon)} alt={piece.nameZh} />
                          <span className={`stock-pill ${owned >= 1 ? 'ok' : 'lack'}`}>
                            {owned}/1
                          </span>
                        </div>
                        <div className="mcard-foot">
                          <div className="mcard-name">{piece.nameZh}</div>
                          {canCraftPiece && (
                            <button
                              className="mini-craft-btn"
                              onClick={() => onCraftSetItem(piece.id)}
                            >
                              合成 ({hrs}h)
                            </button>
                          )}
                        </div>
                      </div>

                      {piece.craftable && piece.recipe.length > 0 && (
                        <>
                          <div className="tree-line" />
                          <div className="tree-children">
                            {piece.recipe.map((ing, idx) =>
                              renderIngredientCard(ing, `${piece.id}-${idx}`)
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* MODE 2: RUNE UPGRADE */}
          {mode === 'runes' && (
            <div className="rune-upgrade-grid">
              {RUNES.filter((r) => r.upgradeTo !== null).map((r) => {
                const nextRune = RUNE_BY_ID[r.upgradeTo!];
                const owned = state.runes[r.id] ?? 0;
                const need = r.upgradeCount!;
                const canUp = canUpgradeRune(state, r.id);
                const timeTxt = !r.requiresFurnace
                  ? '⚡ 瞬间完成'
                  : `${Math.round((r.upgradeTimeSeconds ?? 300) / 60)} 分钟`;

                return (
                  <div key={r.id} className={`rune-up-card ${canUp ? 'ready' : ''}`}>
                    <div className="rune-up-pair">
                      <div className="rune-up-side">
                        <img src={assetUrl(r.icon)} alt={r.nameEn} />
                        <div style={{ fontSize: 11, color: '#ffb35c', fontWeight: 700 }}>
                          #{r.id} {r.nameZh}
                        </div>
                        <div style={{ fontSize: 10, color: owned >= need ? '#7eff7e' : '#8a7a64' }}>
                          {owned}/{need}
                        </div>
                      </div>
                      <div style={{ color: '#d8b56c', fontSize: 14, fontWeight: 800 }}>→</div>
                      <div className="rune-up-side">
                        <img src={assetUrl(nextRune.icon)} alt={nextRune.nameEn} />
                        <div style={{ fontSize: 11, color: '#ffe69b', fontWeight: 700 }}>
                          #{nextRune.id} {nextRune.nameZh}
                        </div>
                        <div style={{ fontSize: 10, color: '#9e8d74' }}>{timeTxt}</div>
                      </div>
                    </div>
                    {canUp && (
                      <button
                        className="mini-craft-btn gold"
                        style={{ width: '100%', marginTop: 6 }}
                        onClick={() => onUpgradeRune(r.id)}
                      >
                        {r.requiresFurnace ? '投入升级' : '⚡ 瞬间升级'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* MODE 3: RUNEWORDS */}
          {mode === 'runewords' && (
            <div>
              <div className="set-picker-bar">
                <input
                  className="dark-input"
                  value={rwSearch}
                  onChange={(e) => setRwSearch(e.target.value)}
                  placeholder="搜索符文之语名称或符文（如：精神 / Spirit / Ber）..."
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#e0d2ba', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={onlyCraftableRw}
                    onChange={(e) => setOnlyCraftableRw(e.target.checked)}
                  />
                  仅显示当前可制作
                </label>
                <span style={{ fontSize: 12, color: '#9e8d74' }}>
                  共 {filteredRunewords.length} 种
                </span>
              </div>

              <div className="rw-craft-grid">
                {filteredRunewords.map((rw) => {
                  const canMake = canCraftRuneword(state, rw.id);
                  const needed = getRuneCountsNeeded(rw);
                  const hrs = Math.round(rw.craftTimeSeconds / 3600);
                  const ownedUnlocked = countUnlockedRuneword(state, rw.id);

                  return (
                    <div key={rw.id} className={`mcard rw rw-wide ${canMake ? 'ready' : 'low-stock'}`}>
                      <div className="mcard-top">
                        <span>{rw.variants ? '多形态随机' : '符文之语'}</span>
                        <span>{hrs}h</span>
                      </div>
                      <div className="mcard-art" style={{ height: 56 }}>
                        <img src={assetUrl(rw.icon)} alt={rw.nameZh} />
                        {ownedUnlocked > 0 && (
                          <span className="stock-pill ok">仓:{ownedUnlocked}</span>
                        )}
                      </div>
                      <div className="mcard-runes" style={{ gap: 4, padding: '4px 6px' }}>
                        {rw.runeIds.map((rid, idx) => {
                          const rDef = RUNE_BY_ID[rid];
                          const ok = (state.runes[rid] ?? 0) >= (needed[rid] ?? 1);
                          return (
                            <span
                              key={`${rid}-${idx}`}
                              className={`rw-rune-dot ${ok ? 'ok' : 'lack'}`}
                              title={`${rDef.nameZh} (${rDef.nameEn}) 库存:${state.runes[rid] ?? 0}`}
                            >
                              <img src={assetUrl(rDef.icon)} alt={rDef.nameEn} />
                            </span>
                          );
                        })}
                      </div>
                      <div className="mcard-foot">
                        <div className="mcard-name" style={{ fontSize: 12 }}>
                          {rw.nameZh}
                        </div>
                        <div style={{ fontSize: 9.5, color: '#9e8d74' }}>{rw.nameEn}</div>
                        {canMake && (
                          <button
                            className="mini-craft-btn gold"
                            style={{ width: '100%', marginTop: 5 }}
                            onClick={() => onCraftRuneword(rw.id)}
                          >
                            制作 ({hrs}h)
                          </button>
                        )}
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
  );
};

