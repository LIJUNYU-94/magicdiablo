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
  getAllCraftableNow,
  getIngredientOwned,
  getRuneCountsNeeded,
  hasFreeFurnaceSlot,
  type CraftableEntry,
} from '../core/craftEngine';
import { formatCraftDuration } from '../core/timeEngine';
import { getTradeTier } from '../core/tradeBox';
import type { GameState, RecipeIngredient, SetDef, SetTier } from '../core/types';

type CraftMode = 'craftable' | 'sets' | 'runes' | 'runewords';
type CraftableFilter = 'all' | 'unregistered' | 'set_complete' | 'set_item';

interface Props {
  state: GameState;
  initialSetId?: string | null;
  onClose: () => void;
  onCraftSetItem: (setItemId: string) => void;
  onCraftCompleteSet: (setId: string) => void;
  onUpgradeRune: (runeId: number) => void;
  onCraftRuneword: (runewordId: string) => void;
  onOpenTradeBoxBrowse: (searchItemId?: string | null) => void;
}

const SLOT_ZH: Record<string, string> = {
  Weapon: '武器',
  Armor: '铠甲',
  Helm: '头盔',
  Shield: '盾牌',
  Offhand: '副手',
  Belt: '腰带',
  Boots: '靴子',
  Gloves: '手套',
  Ring: '戒指',
  Amulet: '项链',
};

export const FurnaceModal: React.FC<Props> = ({
  state,
  initialSetId = null,
  onClose,
  onCraftSetItem,
  onCraftCompleteSet,
  onUpgradeRune,
  onCraftRuneword,
  onOpenTradeBoxBrowse,
}) => {
  // Default opens directly on "✨ 当前可合成" unless jumped from Album to a specific set!
  const [mode, setMode] = useState<CraftMode>(() => (initialSetId ? 'sets' : 'craftable'));
  const [craftableFilter, setCraftableFilter] = useState<CraftableFilter>('all');
  const [setTierFilter, setSetTierFilter] = useState<SetTier>(() =>
    initialSetId && SET_BY_ID[initialSetId] ? SET_BY_ID[initialSetId].tier : 'elite_class'
  );
  const [selectedSetId, setSelectedSetId] = useState<string | null>(() => initialSetId);
  const [focusedPieceId, setFocusedPieceId] = useState<string | null>(null);
  const [rwSearch, setRwSearch] = useState('');
  const [onlyCraftableRw, setOnlyCraftableRw] = useState(false);

  const hasCapacity = hasFreeFurnaceSlot(state);
  const craftableNow = useMemo(() => getAllCraftableNow(state), [state]);
  const filteredCraftableNow = useMemo(() => {
    if (craftableFilter === 'unregistered') {
      return craftableNow.filter((e) => e.albumCount === 0);
    }
    if (craftableFilter === 'set_complete') {
      return craftableNow.filter((e) => e.kind === 'set_complete');
    }
    if (craftableFilter === 'set_item') {
      return craftableNow.filter((e) => e.kind === 'set_item');
    }
    return craftableNow;
  }, [craftableNow, craftableFilter]);

  const currentSet: SetDef | null = selectedSetId ? SET_BY_ID[selectedSetId] ?? null : null;
  const focusedPiece = useMemo(() => {
    if (!currentSet) return null;
    if (focusedPieceId && currentSet.items.some((it) => it.id === focusedPieceId)) {
      return currentSet.items.find((it) => it.id === focusedPieceId)!;
    }
    // Default focus on first craftable or missing piece
    return (
      currentSet.items.find((it) => canCraftSetItem(state, it.id)) ??
      currentSet.items.find((it) => (state.setItems[it.id] ?? 0) === 0) ??
      currentSet.items[0]
    );
  }, [currentSet, focusedPieceId, state]);

  const setsInTier = useMemo(() => {
    return SETS.filter((s) => s.tier === setTierFilter).sort((a, b) => {
      const aUnreg = (state.setAlbum[a.id]?.count ?? 0) === 0 ? 0 : 1;
      const bUnreg = (state.setAlbum[b.id]?.count ?? 0) === 0 ? 0 : 1;
      if (aUnreg !== bUnreg) return aUnreg - bUnreg;
      const aAny =
        canCraftCompleteSet(state, a.id) || a.items.some((it) => canCraftSetItem(state, it.id))
          ? 0
          : 1;
      const bAny =
        canCraftCompleteSet(state, b.id) || b.items.some((it) => canCraftSetItem(state, it.id))
          ? 0
          : 1;
      return aAny - bAny;
    });
  }, [setTierFilter, state]);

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
    }).sort((a, b) => {
      const aCan = canCraftRuneword(state, a.id) ? 0 : 1;
      const bCan = canCraftRuneword(state, b.id) ? 0 : 1;
      if (aCan !== bCan) return aCan - bCan;
      const aUnreg = (state.runewordAlbum[a.id]?.count ?? 0) === 0 ? 0 : 1;
      const bUnreg = (state.runewordAlbum[b.id]?.count ?? 0) === 0 ? 0 : 1;
      if (aUnreg !== bUnreg) return aUnreg - bUnreg;
      const aUnowned = state.runewords.some((x) => x.runewordId === a.id) ? 1 : 0;
      const bUnowned = state.runewords.some((x) => x.runewordId === b.id) ? 1 : 0;
      return aUnowned - bUnowned;
    });
  }, [rwSearch, onlyCraftableRw, state]);

  const executeCraftEntry = (entry: CraftableEntry) => {
    if (entry.kind === 'set_complete') onCraftCompleteSet(entry.targetId);
    else if (entry.kind === 'set_item') onCraftSetItem(entry.targetId);
    else if (entry.kind === 'runeword') onCraftRuneword(entry.targetId);
    else if (entry.kind === 'rune_upgrade') onUpgradeRune(Number(entry.targetId));
  };

  const renderFocusBranch = (ing: RecipeIngredient, keyPrefix: string) => {
    const owned = getIngredientOwned(state, ing);
    const enough = owned >= ing.count;

    if (ing.type === 'set_item') {
      const item = SET_ITEM_BY_ID[ing.id];
      const parent = SET_ITEM_PARENT[ing.id];
      const tierClass = parent.tier === 'exceptional' ? 'exc' : 'norm';
      const canCraftThis = canCraftSetItem(state, item.id);
      const timeLabel = item.craftTimeSeconds ? formatCraftDuration(item.craftTimeSeconds) : null;

      return (
        <div key={`${keyPrefix}-${ing.id}`} className="focus-branch-col">
          <div className={`mcard ${tierClass} ${enough ? 'has-stock' : 'low-stock'}`} style={{ width: 112 }}>
            <div className="mcard-top">
              <span className="ellipsis-text">{SLOT_ZH[item.slot] ?? item.slot}</span>
              {timeLabel !== null && <span>{timeLabel}</span>}
            </div>
            <div className="mcard-art">
              <img src={assetUrl(item.icon)} alt={item.nameZh} />
              <span className={`stock-pill ${enough ? 'ok' : 'lack'}`}>
                {owned}/{ing.count}
              </span>
            </div>
            <div className="mcard-foot">
              <div className="mcard-name" title={`${item.nameZh} (${parent.nameZh})`}>
                {item.nameZh}
              </div>
              <div style={{ fontSize: 9.5, color: '#9e8d74' }} className="ellipsis-text">
                {parent.nameZh}
              </div>
              {canCraftThis && (
                <button
                  type="button"
                  className="mini-craft-btn"
                  style={{ width: '100%' }}
                  onClick={() => onCraftSetItem(item.id)}
                >
                  合成 ({timeLabel})
                </button>
              )}
              {owned === 0 && getTradeTier(item.id) === 'normal' && (
                <button
                  type="button"
                  className="tradebox-mini-link"
                  style={{ width: '100%', marginTop: 4 }}
                  onClick={() => onOpenTradeBoxBrowse(item.id)}
                >
                  🔍 去换卡箱看看
                </button>
              )}
            </div>
          </div>

          {item.craftable && item.recipe.length > 0 && (
            <>
              <div className="tree-line cyan" />
              <div className="focus-leaf-row">
                {item.recipe.map((subIng, idx) => renderFocusBranch(subIng, `${keyPrefix}-sub-${idx}`))}
              </div>
            </>
          )}
        </div>
      );
    } else {
      const rw = RUNEWORD_BY_ID[ing.id];
      const canCraftRw = canCraftRuneword(state, rw.id);
      const rwTime = formatCraftDuration(rw.craftTimeSeconds);
      const neededRunes = getRuneCountsNeeded(rw);
      return (
        <div key={`${keyPrefix}-rw-${ing.id}`} className="focus-branch-col">
          <div className={`mcard rw ${enough ? 'has-stock' : 'low-stock'}`} style={{ width: 118 }}>
            <div className="mcard-top">
              <span>符文之语</span>
              <span>{rwTime}</span>
            </div>
            <div className="mcard-art">
              <img src={assetUrl(rw.icon)} alt={rw.nameZh} />
              <span className={`stock-pill ${enough ? 'ok' : 'lack'}`}>
                {owned}/{ing.count}
              </span>
            </div>
            <div className="mcard-runes" style={{ gap: 3 }}>
              {rw.runeIds.map((rid, idx) => {
                const rDef = RUNE_BY_ID[rid];
                const ok = (state.runes[rid] ?? 0) >= (neededRunes[rid] ?? 1);
                return (
                  <span
                    key={`${rid}-${idx}`}
                    className={`rw-rune-dot ${ok ? 'ok' : 'lack'}`}
                    title={`${rDef.nameZh} 库存:${state.runes[rid] ?? 0}`}
                  >
                    <img src={assetUrl(rDef.icon)} alt={rDef.nameEn} />
                  </span>
                );
              })}
            </div>
            <div className="mcard-foot">
              <div className="mcard-name" title={rw.nameZh}>
                {rw.nameZh}
              </div>
              {canCraftRw && (
                <button
                  type="button"
                  className="mini-craft-btn gold"
                  style={{ width: '100%' }}
                  onClick={() => onCraftRuneword(rw.id)}
                >
                  制作 ({rwTime})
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
        <div className="fmodal-header">
          <div className="fmodal-tabs">
            <button
              type="button"
              className={`fmodal-tab ${mode === 'craftable' ? 'active' : ''}`}
              onClick={() => setMode('craftable')}
            >
              ✨ 当前可合成 ({craftableNow.length})
            </button>
            <button
              type="button"
              className={`fmodal-tab ${mode === 'sets' ? 'active' : ''}`}
              onClick={() => setMode('sets')}
            >
              绿色套装树
            </button>
            <button
              type="button"
              className={`fmodal-tab ${mode === 'runes' ? 'active' : ''}`}
              onClick={() => setMode('runes')}
            >
              符文升级
            </button>
            <button
              type="button"
              className={`fmodal-tab ${mode === 'runewords' ? 'active' : ''}`}
              onClick={() => setMode('runewords')}
            >
              符文之语 (98)
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!hasCapacity && (
              <span style={{ fontSize: 12, color: '#ff8a6b' }}>
                炼卡槽已满（1~9号符文仍可瞬间升级）
              </span>
            )}
            <button type="button" className="modal-close" style={{ position: 'static' }} onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <div className="fmodal-body">
          {/* MODE 0 (DEFAULT): EVERYTHING CURRENTLY CRAFTABLE WITH 4 FILTERS */}
          {mode === 'craftable' && (
            <div>
              <div className="fmodal-tabs" style={{ marginBottom: 14 }}>
                <button
                  type="button"
                  className={`fmodal-tab ${craftableFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setCraftableFilter('all')}
                >
                  全部 ({craftableNow.length})
                </button>
                <button
                  type="button"
                  className={`fmodal-tab ${craftableFilter === 'unregistered' ? 'active' : ''}`}
                  onClick={() => setCraftableFilter('unregistered')}
                >
                  ★ 未入册 ({craftableNow.filter((e) => e.albumCount === 0).length})
                </button>
                <button
                  type="button"
                  className={`fmodal-tab ${craftableFilter === 'set_complete' ? 'active' : ''}`}
                  onClick={() => setCraftableFilter('set_complete')}
                >
                  全套 ({craftableNow.filter((e) => e.kind === 'set_complete').length})
                </button>
                <button
                  type="button"
                  className={`fmodal-tab ${craftableFilter === 'set_item' ? 'active' : ''}`}
                  onClick={() => setCraftableFilter('set_item')}
                >
                  单件 ({craftableNow.filter((e) => e.kind === 'set_item').length})
                </button>
              </div>

              {filteredCraftableNow.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '36px 16px', color: '#9e8d74' }}>
                  <div style={{ fontSize: 15, color: '#e8dcc8', marginBottom: 8 }}>
                    当前筛选下暂无材料齐备的可合成项目
                  </div>
                  <div style={{ fontSize: 12.5 }}>
                    提示：前期可先挑战右上角「高塔」收集 1~8 号符文，Lv.20 解锁奶牛关收集绿装！
                  </div>
                </div>
              ) : (
                <div className="craftable-now-grid">
                  {filteredCraftableNow.map((entry) => (
                    <div key={`${entry.kind}-${entry.targetId}`} className="craftable-now-card">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        <img
                          src={assetUrl(entry.icon)}
                          alt={entry.label}
                          style={{
                            width: 44,
                            height: 50,
                            objectFit: 'contain',
                            background: '#090707',
                            borderRadius: 6,
                            padding: 3,
                            border: '1px solid #6b5234',
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ffe69b' }}>
                            {entry.label}
                          </div>
                          <div style={{ fontSize: 11, color: '#b49b76' }}>
                            {entry.subLabel} · 耗时 {entry.timeText}
                          </div>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
                            <span className="status-mini-tag">
                              {entry.kind === 'rune_upgrade' ? `目标已有 ${entry.ownedCount}` : `仓有 ${entry.ownedCount}`}
                            </span>
                            {entry.albumCount !== undefined && (
                              <span className={`status-mini-tag ${entry.albumCount === 0 ? 'new-tag' : 'album-tag'}`}>
                                {entry.albumCount === 0 ? '★ 未入册' : `已入册 ${entry.albumCount} 次`}
                              </span>
                            )}
                            {entry.inFurnaceCount > 0 && (
                              <span className="status-mini-tag furnace-tag">
                                炼卡槽 ×{entry.inFurnaceCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="trade-group" style={{ marginBottom: 10 }}>
                        {entry.ingredients.map((ing, idx) => (
                          <span key={idx} className="trade-chip ok">
                            <img src={assetUrl(ing.icon)} alt="" />
                            {ing.label} {ing.owned}/{ing.needed}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={!entry.canCraft}
                        style={{ width: '100%', padding: '7px 12px', fontSize: 12.5 }}
                        onClick={() => executeCraftEntry(entry)}
                      >
                        {entry.canCraft ? `投入炼卡（${entry.timeText}）` : '炼卡槽已满（请先取出或等待）'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MODE 1: VISUAL SET PICKER (NO NATIVE <select>!) + SYNTHESIS TREE */}
          {mode === 'sets' && (
            !currentSet ? (
              <div>
                <div className="fmodal-tabs" style={{ marginBottom: 14 }}>
                  <button
                    type="button"
                    className={`fmodal-tab ${setTierFilter === 'elite_class' ? 'active' : ''}`}
                    onClick={() => setSetTierFilter('elite_class')}
                  >
                    ★ 职业套装 (8)
                  </button>
                  <button
                    type="button"
                    className={`fmodal-tab ${setTierFilter === 'exceptional' ? 'active' : ''}`}
                    onClick={() => setSetTierFilter('exceptional')}
                  >
                    ◆ 扩展套装 (9)
                  </button>
                  <button
                    type="button"
                    className={`fmodal-tab ${setTierFilter === 'normal' ? 'active' : ''}`}
                    onClick={() => setSetTierFilter('normal')}
                  >
                    ● 基础套装 (17)
                  </button>
                </div>

                <div className="album-set-grid">
                  {setsInTier.map((s) => {
                    const ownedCount = s.items.filter((it) => (state.setItems[it.id] ?? 0) >= 1).length;
                    const albumCnt = state.setAlbum[s.id]?.count ?? 0;
                    const completeOwned = state.completeSets[s.id] ?? 0;
                    const anyCraftable =
                      canCraftCompleteSet(state, s.id) ||
                      s.items.some((it) => canCraftSetItem(state, it.id));
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className={`album-set-card clickable-card ${anyCraftable ? 'can-register' : ''}`}
                        style={{ textAlign: 'left', color: 'inherit', opacity: 1 }}
                        onClick={() => {
                          setSelectedSetId(s.id);
                          setFocusedPieceId(null);
                        }}
                      >
                        <div className="album-card-top">
                          <span style={{ color: anyCraftable ? '#7eff7e' : '#c8b698' }}>
                            {anyCraftable ? '✨ 有可合成项' : `${s.items.length} 件套`}
                          </span>
                          <span>
                            散件 {ownedCount}/{s.items.length}
                          </span>
                        </div>
                        <div
                          className="album-mosaic"
                          style={{ gridTemplateColumns: `repeat(${Math.min(s.items.length, 6)}, 1fr)` }}
                        >
                          {s.items.map((it) => {
                            const has = (state.setItems[it.id] ?? 0) > 0;
                            return (
                              <img
                                key={it.id}
                                src={assetUrl(it.icon)}
                                alt={it.nameZh}
                                style={{ opacity: has ? 1 : 0.32, filter: has ? 'none' : 'grayscale(1)' }}
                              />
                            );
                          })}
                        </div>
                        <div className="album-card-foot">
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#7eff7e' }}>
                            {s.nameZh}
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'center', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
                            <span className={`status-mini-tag ${albumCnt === 0 ? 'new-tag' : 'album-tag'}`}>
                              {albumCnt === 0 ? '★ 未入册' : `已入册 ${albumCnt} 次`}
                            </span>
                            {completeOwned > 0 && (
                              <span className="status-mini-tag">整套卡 ×{completeOwned}</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div>
                <div className="set-picker-bar">
                  <button
                    type="button"
                    className="fmodal-tab"
                    onClick={() => setSelectedSetId(null)}
                  >
                    ← 返回选择其他套装
                  </button>
                  <strong style={{ color: '#7eff7e', fontSize: 15 }}>
                    ★ {currentSet.nameZh} ({currentSet.nameEn})
                  </strong>
                  <span style={{ fontSize: 12, color: '#9e8d74' }}>
                    仅材料齐备的卡片亮出「合成」按钮
                  </span>
                </div>

                {/* TOP COMPLETE SET MASTER VERTICAL CARD */}
                <div className="tree-master-row">
                  <div className={`mcard master ${canCraftCompleteSet(state, currentSet.id) ? 'ready' : ''}`}>
                    <div className="mcard-top">
                      <span>★ 完整套装卡</span>
                      <span>{formatCraftDuration(currentSet.completeCraftTimeSeconds)}</span>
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
                      <div style={{ display: 'flex', justifyContent: 'center', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
                        <span className="status-mini-tag">
                          整套卡 ×{state.completeSets[currentSet.id] ?? 0}
                        </span>
                        <span
                          className={`status-mini-tag ${
                            (state.setAlbum[currentSet.id]?.count ?? 0) === 0 ? 'new-tag' : 'album-tag'
                          }`}
                        >
                          {(state.setAlbum[currentSet.id]?.count ?? 0) === 0
                            ? '★ 未入册'
                            : `已入册 ${state.setAlbum[currentSet.id]?.count} 次`}
                        </span>
                      </div>
                      {canCraftCompleteSet(state, currentSet.id) && (
                        <button
                          type="button"
                          className="mini-craft-btn master-btn"
                          onClick={() => onCraftCompleteSet(currentSet.id)}
                        >
                          合成整套 ({formatCraftDuration(currentSet.completeCraftTimeSeconds)})
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="tree-top-connector" />

                {/* LEVEL 2: CLICKABLE PIECE SELECTOR ROW */}
                <div className="tree-overview-row">
                  {currentSet.items.map((piece) => {
                    const owned = state.setItems[piece.id] ?? 0;
                    const canCraftPiece = canCraftSetItem(state, piece.id);
                    const pieceTime = piece.craftTimeSeconds
                      ? formatCraftDuration(piece.craftTimeSeconds)
                      : null;
                    const isFocused = focusedPiece?.id === piece.id;

                    return (
                      <div
                        key={piece.id}
                        className={`mcard elite clickable-card ${owned >= 1 ? 'has-stock' : 'low-stock'} ${
                          isFocused ? 'focused-piece' : ''
                        }`}
                        onClick={() => setFocusedPieceId(piece.id)}
                      >
                        <div className="mcard-top">
                          <span>{SLOT_ZH[piece.slot] ?? piece.slot}</span>
                          {pieceTime !== null && <span>{pieceTime}</span>}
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
                              type="button"
                              className="mini-craft-btn"
                              style={{ width: '100%' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onCraftSetItem(piece.id);
                              }}
                            >
                              合成 ({pieceTime})
                            </button>
                          )}
                          {owned === 0 && getTradeTier(piece.id) === 'normal' && (
                            <button
                              type="button"
                              className="tradebox-mini-link"
                              style={{ width: '100%', marginTop: 4 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenTradeBoxBrowse(piece.id);
                              }}
                            >
                              🔍 去换卡箱看看
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* FULL-WIDTH FOCUSED PIECE BREAKDOWN (ZERO WRAPPING / ZERO MISALIGNMENT!) */}
                {focusedPiece && (
                  <div className="focus-tree-panel">
                    <div className="focus-tree-header">
                      <div>
                        <strong style={{ color: '#7eff7e', fontSize: 15 }}>
                          当前查看：{focusedPiece.nameZh}
                        </strong>
                        <span style={{ fontSize: 12, color: '#9e8d74', marginLeft: 8 }}>
                          （点击上方任意散件切换查看其完整合成路线）
                        </span>
                      </div>
                      {canCraftSetItem(state, focusedPiece.id) && (
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: '6px 16px', fontSize: 12.5, flex: 'none' }}
                          onClick={() => onCraftSetItem(focusedPiece.id)}
                        >
                          投入炼卡 · {focusedPiece.nameZh} ({formatCraftDuration(focusedPiece.craftTimeSeconds ?? 900)})
                        </button>
                      )}
                    </div>

                    {!focusedPiece.craftable || focusedPiece.recipe.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '18px 0', color: currentSet.id === 'bul_kathos_children' ? '#ffd86b' : '#9e8d74', fontSize: 13 }}>
                        {currentSet.id === 'bul_kathos_children'
                          ? '🛡️ 布尔凯索专属装备：不可合成，仅可通过「野蛮人商人」荣誉商店兑换（每件 5,000 荣誉点）。'
                          : currentSet.id === 'cow_kings_leathers'
                            ? '🐄 牛魔王专属装备：不可合成，仅限「秘密奶牛关」掉落。'
                            : '此件为基础绿装，无需下级合成（可通过秘密奶牛关、地狱熔炉 Bonus 或升级奖励获取）。'}
                      </div>
                    ) : (
                      <div className="focus-tree-root">
                        <div className="focus-branches-row">
                          {focusedPiece.recipe.map((ing, idx) =>
                            renderFocusBranch(ing, `focus-${focusedPiece.id}-${idx}`)
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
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
                  : formatCraftDuration(r.upgradeTimeSeconds ?? 300);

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
                        type="button"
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
                  placeholder="搜索符文之语或符文（如：隐秘 / 精神 / Tal）..."
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#e0d2ba', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={onlyCraftableRw}
                    onChange={(e) => setOnlyCraftableRw(e.target.checked)}
                  />
                  仅显示当前可制作
                </label>
                <span style={{ fontSize: 12, color: '#9e8d74' }}>共 {filteredRunewords.length} 种</span>
              </div>

              <div className="rw-craft-grid">
                {filteredRunewords.map((rw) => {
                  const canMake = canCraftRuneword(state, rw.id);
                  const needed = getRuneCountsNeeded(rw);
                  const rwTime = formatCraftDuration(rw.craftTimeSeconds);
                  const ownedTotal = state.runewords.filter((x) => x.runewordId === rw.id).length;
                  const albumCnt = state.runewordAlbum[rw.id]?.count ?? 0;

                  return (
                    <div
                      key={rw.id}
                      className={`mcard rw rw-wide ${
                        albumCnt > 0 ? 'rw-registered' : 'rw-unregistered'
                      } ${canMake ? 'ready' : ''}`}
                    >
                      <div className="mcard-top">
                        <span>{albumCnt === 0 ? '★ 未入册' : `入册 ${albumCnt} 次`}</span>
                        <span>{rwTime}</span>
                      </div>
                      <div className="mcard-art" style={{ height: 56 }}>
                        <img src={assetUrl(rw.icon)} alt={rw.nameZh} />
                        <span className={`stock-pill ${ownedTotal > 0 ? 'ok' : 'lack'}`}>
                          仓:{ownedTotal}
                        </span>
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
                            type="button"
                            className="mini-craft-btn gold"
                            style={{ width: '100%', marginTop: 5 }}
                            onClick={() => onCraftRuneword(rw.id)}
                          >
                            制作 ({rwTime})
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
