import React, { useMemo, useState } from 'react';
import {
  ASSETS,
  RUNE_BY_ID,
  RUNEWORD_BY_ID,
  RUNEWORDS,
  SETS,
  assetUrl,
} from '../core/dataLoader';
import {
  canRegisterCompleteSet,
  getRunewordAlbumXp,
  getSetAlbumXp,
} from '../core/albumEngine';
import {
  evaluateStateMedals,
  MEDAL_TIER_META,
  type MedalTier,
} from '../core/medalEngine';
import type { LevelInfo } from '../core/leveling';
import type { GameState, RunewordDef, RunewordInstance } from '../core/types';

type AlbumTab = 'sets' | 'runewords' | 'medals';
type SetFilterMode = 'all' | 'unregistered' | 'owned' | 'registerable';
type RwFilterMode = 'all' | 'unregistered' | 'owned' | 'registerable';
type MedalFilterMode = 'all' | 'unlocked' | 'locked' | MedalTier;

interface Props {
  state: GameState;
  levelInfo: LevelInfo;
  onRegisterSet: (setId: string) => void;
  onRegisterRuneword: (warehouseUid: string) => void;
  onSetDisplayRuneword: (runewordId: string, albumUid: string) => void;
  onSwapRuneword: (runewordId: string, albumUid: string, warehouseUid: string) => void;
  onOpenSetTree: (setId: string) => void;
  onOpenVisitModal: () => void;
}

export const AlbumView: React.FC<Props> = ({
  state,
  levelInfo,
  onRegisterSet,
  onRegisterRuneword,
  onSetDisplayRuneword,
  onSwapRuneword,
  onOpenSetTree,
  onOpenVisitModal,
}) => {
  const newSetCount = useMemo(
    () => SETS.filter((s) => !state.setAlbum[s.id] && (state.completeSets[s.id] ?? 0) > 0).length,
    [state.setAlbum, state.completeSets]
  );
  const newRwCount = useMemo(() => {
    const uniq = new Set<string>();
    for (const w of state.runewords) {
      if (!state.runewordAlbum[w.runewordId]) uniq.add(w.runewordId);
    }
    return uniq.size;
  }, [state.runewords, state.runewordAlbum]);

  const medals = useMemo(() => evaluateStateMedals(state), [state]);
  const unlockedMedalCount = useMemo(() => medals.filter((m) => m.unlocked).length, [medals]);
  const newMedalCount = useMemo(
    () => medals.filter((m) => !m.unlocked && m.hasWarehousePerfect).length,
    [medals]
  );

  const [tab, setTab] = useState<AlbumTab>(() => {
    if (newSetCount > 0) return 'sets';
    if (newRwCount > 0) return 'runewords';
    if (newMedalCount > 0) return 'medals';
    return 'sets';
  });
  const [setFilterMode, setSetFilterMode] = useState<SetFilterMode>('all');
  const [rwQuery, setRwQuery] = useState('');
  const [rwFilterMode, setRwFilterMode] = useState<RwFilterMode>('all');
  const [medalFilter, setMedalFilter] = useState<MedalFilterMode>('all');
  const [activeRwId, setActiveRwId] = useState<string | null>(null);
  const [swapTargetAlbumUid, setSwapTargetAlbumUid] = useState<string | null>(null);

  const frameUrl = assetUrl(ASSETS.ui.frames[levelInfo.frame]);
  const completedSetCount = Object.keys(state.setAlbum).length;
  const completedRwCount = Object.keys(state.runewordAlbum).length;

  const filteredSets = useMemo(() => {
    return SETS.filter((s) => {
      const inAlbum = Boolean(state.setAlbum[s.id]);
      const canReg = canRegisterCompleteSet(state, s.id);
      if (setFilterMode === 'owned' && !inAlbum) return false;
      if (setFilterMode === 'unregistered' && inAlbum) return false;
      if (setFilterMode === 'registerable' && !canReg) return false;
      return true;
    });
  }, [setFilterMode, state]);

  const filteredRws = useMemo(() => {
    const q = rwQuery.trim().toLowerCase();
    return RUNEWORDS.filter((rw) => {
      const inAlbum = Boolean(state.runewordAlbum[rw.id]);
      const inWarehouse = state.runewords.some((w) => w.runewordId === rw.id);
      if (rwFilterMode === 'owned' && !inAlbum) return false;
      if (rwFilterMode === 'unregistered' && inAlbum) return false;
      if (rwFilterMode === 'registerable' && !inWarehouse) return false;
      if (!q) return true;
      return rw.nameZh.toLowerCase().includes(q) || rw.nameEn.toLowerCase().includes(q);
    });
  }, [rwQuery, rwFilterMode, state.runewordAlbum, state.runewords]);

  const filteredMedals = useMemo(() => {
    return medals.filter((m) => {
      if (medalFilter === 'unlocked') return m.unlocked;
      if (medalFilter === 'locked') return !m.unlocked;
      if (medalFilter === 'all') return true;
      return m.tier === medalFilter;
    });
  }, [medals, medalFilter]);

  const activeRwDef: RunewordDef | null = activeRwId ? RUNEWORD_BY_ID[activeRwId] : null;
  const activeRwRec = activeRwId ? state.runewordAlbum[activeRwId] : undefined;
  const activeRwWarehouse = useMemo(
    () => (activeRwId ? state.runewords.filter((w) => w.runewordId === activeRwId) : []),
    [activeRwId, state.runewords]
  );

  const renderVarSummary = (def: RunewordDef, inst: RunewordInstance) => {
    const variantObj = def.variants?.find((v) => v.key === inst.variantKey);
    const vars = variantObj ? variantObj.variables : def.variables;
    if (vars.length === 0) return <span style={{ color: '#8f7d65' }}>固定属性</span>;
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 3 }}>
        {vars.map((v) => {
          const val = inst.rolls[v.key];
          const isMax = val === v.max;
          return (
            <span
              key={v.key}
              style={{
                fontSize: 10.5,
                padding: '1px 5px',
                borderRadius: 4,
                background: isMax ? 'rgba(255,215,0,0.16)' : 'rgba(255,255,255,0.05)',
                border: isMax ? '1px solid #ffd700' : '1px solid #443525',
                color: isMax ? '#ffd700' : '#dcd0bc',
              }}
            >
              {v.label}: <strong>{val}{v.unit}</strong>{' '}
              <span style={{ color: isMax ? '#ffe69b' : '#8f7d65', fontSize: 9.5 }}>
                ({v.min}~{v.max}{v.unit})
              </span>
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <>
      {/* PLAYER ALBUM HONOR BANNER WITH UNLOCKED GOTHIC FRAME */}
      <div className="album-profile-bar">
        <div className="profile-crest-wrap">
          <img className="profile-avatar" src={assetUrl(ASSETS.ui.app_icon)} alt="" />
          <img className="profile-frame" src={frameUrl} alt={levelInfo.frame} />
        </div>
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#ffe69b' }}>
            Lv.{levelInfo.level} · {levelInfo.title}
          </div>
          <div style={{ fontSize: 12, color: '#b49b76', marginTop: 3 }}>
            绿装图鉴 <strong style={{ color: '#7eff7e' }}>{completedSetCount}/{SETS.length}</strong>
            {' · '}符文之语{' '}
            <strong style={{ color: '#f7e1b2' }}>{completedRwCount}/{RUNEWORDS.length}</strong>
            {' · '}荣誉勋章{' '}
            <strong style={{ color: '#e5b8ff' }}>{unlockedMedalCount}/{medals.length}</strong>
            {' · '}荣誉 <strong style={{ color: '#ffe69b' }}>{state.honor.toLocaleString()}</strong>
          </div>
        </div>
        <div className="fmodal-tabs">
          <button
            className={`fmodal-tab ${tab === 'sets' ? 'active' : ''} ${
              newSetCount > 0 ? 'tab-new-pulse' : ''
            }`}
            onClick={() => setTab('sets')}
          >
            绿装图鉴 ({completedSetCount}/34)
            {newSetCount > 0 && <span className="tab-new-dot">新 {newSetCount}</span>}
          </button>
          <button
            className={`fmodal-tab ${tab === 'runewords' ? 'active' : ''} ${
              newRwCount > 0 ? 'tab-new-pulse' : ''
            }`}
            onClick={() => setTab('runewords')}
          >
            符文之语图鉴 ({completedRwCount}/98)
            {newRwCount > 0 && <span className="tab-new-dot">新 {newRwCount}</span>}
          </button>
          <button
            className={`fmodal-tab ${tab === 'medals' ? 'active' : ''} ${
              newMedalCount > 0 ? 'tab-new-pulse' : ''
            }`}
            onClick={() => setTab('medals')}
          >
            🏅 荣誉勋章 ({unlockedMedalCount}/{medals.length})
            {newMedalCount > 0 && <span className="tab-new-dot">新 {newMedalCount}</span>}
          </button>
          <button
            className="fmodal-tab"
            style={{ borderColor: '#d8b56c', color: '#ffe69b' }}
            onClick={onOpenVisitModal}
          >
            🌐 参观他人图鉴
          </button>
        </div>
      </div>

      {/* TAB 1: 34 GREEN SETS ALBUM */}
      {tab === 'sets' && (
        <div>
          <div className="set-picker-bar" style={{ marginBottom: 12 }}>
            <div className="fmodal-tabs">
              <button
                className={`fmodal-tab ${setFilterMode === 'all' ? 'active' : ''}`}
                onClick={() => setSetFilterMode('all')}
              >
                全部 ({SETS.length})
              </button>
              <button
                className={`fmodal-tab ${setFilterMode === 'unregistered' ? 'active' : ''}`}
                onClick={() => setSetFilterMode('unregistered')}
              >
                未入册 ({SETS.length - completedSetCount})
              </button>
              <button
                className={`fmodal-tab ${setFilterMode === 'owned' ? 'active' : ''}`}
                onClick={() => setSetFilterMode('owned')}
              >
                已入册 ({completedSetCount})
              </button>
              <button
                className={`fmodal-tab ${setFilterMode === 'registerable' ? 'active' : ''}`}
                onClick={() => setSetFilterMode('registerable')}
              >
                仓库可入册
              </button>
            </div>
          </div>

          <div className="album-set-grid">
            {filteredSets.map((s) => {
            const rec = state.setAlbum[s.id];
            const readyFull = state.completeSets[s.id] ?? 0;
            const canReg = canRegisterCompleteSet(state, s.id);
            const xpReward = getSetAlbumXp(s.id);
            const tierTag =
              s.tier === 'elite_class' ? '职业套装' : s.tier === 'exceptional' ? '扩展套装' : '基础套装';

            return (
              <div
                key={s.id}
                className={`album-set-card clickable-card ${rec ? 'unlocked' : 'locked-album'} ${canReg ? 'can-register' : ''}`}
                onClick={() => onOpenSetTree(s.id)}
                title="点击查看套装合成路线与收集进度"
              >
                <div className="album-card-top">
                  <span>{tierTag}</span>
                  <span>入册 {rec?.count ?? 0} 次</span>
                </div>
                <div
                  className="album-mosaic"
                  style={{ gridTemplateColumns: `repeat(${Math.min(s.items.length, 6)}, 1fr)` }}
                >
                  {s.items.map((it) => (
                    <img
                      key={it.id}
                      src={assetUrl(it.icon)}
                      alt={it.nameZh}
                      title={it.nameZh}
                    />
                  ))}
                </div>
                <div className="album-card-foot">
                  <div style={{ fontSize: 13, fontWeight: 700, color: rec || canReg ? '#7eff7e' : '#9e8d74' }}>
                    {s.nameZh}
                  </div>
                  <div style={{ fontSize: 10, color: '#8f7d65', marginTop: 2 }}>
                    {s.id === 'bul_kathos_children' ? (
                      <span style={{ color: '#ffd86b' }}>🛡️ 仅野蛮人商人荣誉兑换</span>
                    ) : s.id === 'cow_kings_leathers' ? (
                      <span style={{ color: '#9ee8ff' }}>🐄 仅限秘密奶牛关掉落</span>
                    ) : rec ? (
                      `首次：${new Date(rec.firstRegisteredAt).toLocaleDateString('zh-CN')}`
                    ) : (
                      '点击查看合成路线'
                    )}
                  </div>
                  {canReg && (
                    <button
                      className="mini-craft-btn master-btn"
                      style={{ marginTop: 7 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRegisterSet(s.id);
                      }}
                    >
                      ★ 整套入册 (+{xpReward.toLocaleString()} EXP · 仓:{readyFull})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* TAB 2: 98 RUNEWORDS ALBUM */}
      {tab === 'runewords' && (
        <div>
          <div className="set-picker-bar" style={{ marginBottom: 12 }}>
            <input
              className="dark-input"
              value={rwQuery}
              onChange={(e) => setRwQuery(e.target.value)}
              placeholder="搜索符文之语图鉴..."
            />
            <div className="fmodal-tabs">
              <button
                className={`fmodal-tab ${rwFilterMode === 'all' ? 'active' : ''}`}
                onClick={() => setRwFilterMode('all')}
              >
                全部 (98)
              </button>
              <button
                className={`fmodal-tab ${rwFilterMode === 'unregistered' ? 'active' : ''}`}
                onClick={() => setRwFilterMode('unregistered')}
              >
                未入册 ({RUNEWORDS.length - completedRwCount})
              </button>
              <button
                className={`fmodal-tab ${rwFilterMode === 'owned' ? 'active' : ''}`}
                onClick={() => setRwFilterMode('owned')}
              >
                已入册 ({completedRwCount})
              </button>
              <button
                className={`fmodal-tab ${rwFilterMode === 'registerable' ? 'active' : ''}`}
                onClick={() => setRwFilterMode('registerable')}
              >
                仓库可入册
              </button>
            </div>
          </div>

          <div className="rw-craft-grid">
            {filteredRws.map((rw) => {
              const rec = state.runewordAlbum[rw.id];
              const whCount = state.runewords.filter((w) => w.runewordId === rw.id).length;
              const displayInst = rec?.collection.find((c) => c.uid === rec.displayUid) ?? rec?.collection[0];
              const dispIcon =
                displayInst?.variantKey && rw.variants
                  ? rw.variants.find((v) => v.key === displayInst.variantKey)?.icon ?? rw.icon
                  : rw.icon;

              return (
                <div
                  key={rw.id}
                  className={`mcard rw rw-wide clickable-card ${
                    rec ? 'rw-registered' : 'rw-unregistered'
                  } ${displayInst?.isPerfect ? 'perfect-glow' : ''} ${
                    whCount > 0 ? 'can-register' : ''
                  }`}
                  onClick={() => {
                    setActiveRwId(rw.id);
                    setSwapTargetAlbumUid(null);
                  }}
                >
                  <div className="mcard-top">
                    <span>{rec ? `入册 ${rec.count} 次` : '未入册'}</span>
                    <span>{rec ? `藏 ${rec.collection.length} 件` : whCount > 0 ? `仓:${whCount}` : ''}</span>
                  </div>
                  <div className="mcard-art" style={{ height: 56 }}>
                    <img
                      src={assetUrl(dispIcon)}
                      alt={rw.nameZh}
                      style={{ filter: rec ? 'none' : 'grayscale(1) opacity(0.45)' }}
                    />
                    {whCount > 0 && <span className="stock-pill ok">可入册×{whCount}</span>}
                  </div>
                  <div className="mcard-runes">
                    {rw.runeIds.map((rid, idx) => (
                      <img key={`${rid}-${idx}`} src={assetUrl(RUNE_BY_ID[rid].icon)} alt="" />
                    ))}
                  </div>
                  <div className="mcard-foot">
                    <div className="mcard-name" style={{ fontSize: 12 }}>
                      {displayInst?.isPerfect ? '★ ' : ''}
                      {rw.nameZh}
                      {displayInst?.variantLabel ? `·${displayInst.variantLabel}` : ''}
                    </div>
                    <div style={{ fontSize: 9.5, color: '#9e8d74' }}>{rw.nameEn}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: HONOR MEDALS WALL (SILVER / GOLD / PLATINUM / DIAMOND) */}
      {tab === 'medals' && (
        <div>
          <div className="set-picker-bar" style={{ marginBottom: 14 }}>
            <div className="fmodal-tabs" style={{ flexWrap: 'wrap' }}>
              <button
                className={`fmodal-tab ${medalFilter === 'all' ? 'active' : ''}`}
                onClick={() => setMedalFilter('all')}
              >
                全部 ({medals.length})
              </button>
              <button
                className={`fmodal-tab ${medalFilter === 'unlocked' ? 'active' : ''}`}
                onClick={() => setMedalFilter('unlocked')}
              >
                已点亮 ({unlockedMedalCount})
              </button>
              <button
                className={`fmodal-tab ${medalFilter === 'locked' ? 'active' : ''}`}
                onClick={() => setMedalFilter('locked')}
              >
                未点亮 ({medals.length - unlockedMedalCount})
              </button>
              {(['silver', 'gold', 'platinum', 'diamond'] as MedalTier[]).map((t) => {
                const meta = MEDAL_TIER_META[t];
                const tList = medals.filter((m) => m.tier === t);
                const tDone = tList.filter((m) => m.unlocked).length;
                return (
                  <button
                    key={t}
                    className={`fmodal-tab ${medalFilter === t ? 'active' : ''}`}
                    style={medalFilter === t ? { borderColor: meta.border, color: meta.color } : undefined}
                    onClick={() => setMedalFilter(t)}
                  >
                    {meta.emoji} {meta.label} ({tDone}/{tList.length})
                  </button>
                );
              })}
            </div>
          </div>

          {(['diamond', 'platinum', 'gold', 'silver'] as MedalTier[]).map((tier) => {
            const group = filteredMedals.filter((m) => m.tier === tier);
            if (group.length === 0) return null;
            const meta = MEDAL_TIER_META[tier];
            const unlockedInGroup = group.filter((m) => m.unlocked).length;
            return (
              <div key={tier} style={{ marginBottom: 18 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 10,
                    paddingBottom: 6,
                    borderBottom: `1px solid ${meta.border}55`,
                  }}
                >
                  <span style={{ fontSize: 15, fontWeight: 800, color: meta.color }}>
                    {meta.emoji} {meta.label}
                  </span>
                  <span style={{ fontSize: 12, color: '#9e8d74' }}>
                    已点亮 {unlockedInGroup} / {group.length}
                  </span>
                </div>

                <div className="medal-grid">
                  {group.map((m) => (
                    <div
                      key={m.id}
                      className={`medal-card medal-${m.tier} ${m.unlocked ? 'unlocked' : 'locked'} ${
                        m.runewordId ? 'clickable-card' : ''
                      } ${!m.unlocked && m.hasWarehousePerfect ? 'can-register' : ''}`}
                      onClick={() => {
                        if (m.runewordId) {
                          setActiveRwId(m.runewordId);
                          setSwapTargetAlbumUid(null);
                        }
                      }}
                    >
                      <div className="medal-card-top">
                        <span style={{ color: m.unlocked ? meta.color : '#8b7a64' }}>
                          {meta.emoji} {meta.label}
                        </span>
                        <span
                          style={{
                            color: m.unlocked
                              ? '#7eff7e'
                              : m.hasWarehousePerfect
                                ? '#ffd700'
                                : '#7c6c58',
                            fontWeight: 700,
                          }}
                        >
                          {m.progressText}
                        </span>
                      </div>
                      <div className="medal-card-body">
                        <div className="medal-icon-wrap">
                          <img
                            src={assetUrl(m.icon)}
                            alt={m.title}
                            style={{ filter: m.unlocked ? 'none' : 'grayscale(1) opacity(0.38)' }}
                          />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            className="medal-title"
                            style={{ color: m.unlocked ? meta.color : '#b8a892' }}
                          >
                            {m.title}
                          </div>
                          <div className="medal-sub">{m.subtitle}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* RUNEWORD ALBUM DETAIL / REGISTER / DISPLAY / SWAP MODAL */}
      {activeRwDef && (
        <div
          className="modal-overlay"
          onClick={() => {
            setActiveRwId(null);
            setSwapTargetAlbumUid(null);
          }}
        >
          <div
            className="modal-box"
            style={{ maxWidth: 680, padding: 20, maxHeight: '86vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <h3 style={{ color: '#ffe69b', fontSize: 17 }}>
                  {activeRwDef.nameZh} ({activeRwDef.nameEn})
                </h3>
                <div style={{ fontSize: 12, color: '#9e8d74', marginTop: 2 }}>
                  配方：{activeRwDef.runes.join(' + ')} · 入册奖励 +{getRunewordAlbumXp(activeRwDef.id).toLocaleString()} EXP
                  {activeRwRec && ` · 累计入册 ${activeRwRec.count} 次`}
                </div>
              </div>
              <button
                className="modal-close"
                style={{ position: 'static' }}
                onClick={() => setActiveRwId(null)}
              >
                ✕
              </button>
            </div>

            {/* Variable Ranges Overview (helpful for both Runeword Album & Honor Medals!) */}
            <div
              style={{
                marginBottom: 14,
                padding: '9px 12px',
                borderRadius: 8,
                background: '#130e0b',
                border: '1px solid #4d3c2b',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#ffe69b', marginBottom: 6 }}>
                变量范围（满变标准）
              </div>
              {activeRwDef.variants && activeRwDef.variants.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {activeRwDef.variants.map((vr) => (
                    <div key={vr.key} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#9ee8ff',
                          minWidth: 44,
                        }}
                      >
                        [{vr.label}]
                      </span>
                      {vr.variables.length === 0 ? (
                        <span style={{ fontSize: 11, color: '#8f7d65' }}>固定属性</span>
                      ) : (
                        vr.variables.map((v) => (
                          <span
                            key={v.key}
                            style={{
                              fontSize: 11,
                              padding: '1px 6px',
                              borderRadius: 4,
                              background: 'rgba(255,215,0,0.08)',
                              border: '1px solid #594630',
                              color: '#e8dcc8',
                            }}
                          >
                            {v.label}：<strong style={{ color: '#ffd86b' }}>{v.min}~{v.max}{v.unit}</strong>
                          </span>
                        ))
                      )}
                    </div>
                  ))}
                </div>
              ) : activeRwDef.variables.length === 0 ? (
                <div style={{ fontSize: 11.5, color: '#8f7d65' }}>此符文之语为固定属性，无随机变量。</div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {activeRwDef.variables.map((v) => (
                    <span
                      key={v.key}
                      style={{
                        fontSize: 11,
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'rgba(255,215,0,0.08)',
                        border: '1px solid #594630',
                        color: '#e8dcc8',
                      }}
                    >
                      {v.label}：<strong style={{ color: '#ffd86b' }}>{v.min}~{v.max}{v.unit}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Warehouse items available to register */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#7eff7e', marginBottom: 8 }}>
                仓库中同名物品（{activeRwWarehouse.length} 件）
              </div>
              {activeRwWarehouse.length === 0 ? (
                <div style={{ fontSize: 12, color: '#8a7a64' }}>仓库中暂无此符文之语。</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {activeRwWarehouse.map((inst) => (
                    <div
                      key={inst.uid}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 7,
                        border: '1px solid #574531',
                        background: '#17110e',
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: inst.isPerfect ? '#ffd700' : '#f7e1b2' }}>
                          {inst.isPerfect ? '★ 满变 ' : ''}
                          {activeRwDef.nameZh}
                          {inst.variantLabel ? `（${inst.variantLabel}）` : ''}
                        </div>
                        {renderVarSummary(activeRwDef, inst)}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {swapTargetAlbumUid ? (
                          <button
                            className="mini-craft-btn gold"
                            style={{ padding: '5px 10px' }}
                            onClick={() => {
                              onSwapRuneword(activeRwDef.id, swapTargetAlbumUid, inst.uid);
                              setSwapTargetAlbumUid(null);
                            }}
                          >
                            确认与此件互换
                          </button>
                        ) : (
                          <button
                            className="mini-craft-btn"
                            style={{ padding: '5px 10px' }}
                            onClick={() => onRegisterRuneword(inst.uid)}
                          >
                            入册 (+{getRunewordAlbumXp(activeRwDef.id).toLocaleString()} EXP)
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Album Collection (multi-copy + display + swap) */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#ffe69b', marginBottom: 8 }}>
                图鉴收藏品（{activeRwRec?.collection.length ?? 0} 件）
                {swapTargetAlbumUid && (
                  <span style={{ fontSize: 11.5, color: '#ffad8a', marginLeft: 8 }}>
                    请在上方仓库列表中点击“确认与此件互换” ·{' '}
                    <button
                      style={{ background: 'none', border: 'none', color: '#58d1ff', textDecoration: 'underline' }}
                      onClick={() => setSwapTargetAlbumUid(null)}
                    >
                      取消交换
                    </button>
                  </span>
                )}
              </div>
              {!activeRwRec || activeRwRec.collection.length === 0 ? (
                <div style={{ fontSize: 12, color: '#8a7a64' }}>图鉴尚未收录此符文之语。</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {activeRwRec.collection.map((inst) => {
                    const isDisplay = activeRwRec.displayUid === inst.uid;
                    return (
                      <div
                        key={inst.uid}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 7,
                          border: isDisplay ? '1.5px solid #ffd700' : '1px solid #443525',
                          background: isDisplay ? 'rgba(62,44,12,0.55)' : '#120d0b',
                        }}
                      >
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: isDisplay ? '#ffd700' : '#f0e2c8' }}>
                            {isDisplay ? '👑 当前展示品 · ' : ''}
                            {inst.isPerfect ? '★ 满变 ' : ''}
                            {activeRwDef.nameZh}
                            {inst.variantLabel ? `（${inst.variantLabel}）` : ''}
                          </div>
                          {renderVarSummary(activeRwDef, inst)}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          {!isDisplay && (
                            <button
                              className="mini-craft-btn gold"
                              style={{ padding: '4px 8px' }}
                              onClick={() => onSetDisplayRuneword(activeRwDef.id, inst.uid)}
                            >
                              设为展示
                            </button>
                          )}
                          {activeRwWarehouse.length > 0 && (
                            <button
                              className="mini-craft-btn"
                              style={{ padding: '4px 8px' }}
                              onClick={() => setSwapTargetAlbumUid(inst.uid)}
                            >
                              与仓库交换
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

