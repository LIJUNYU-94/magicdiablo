import React, { useEffect, useMemo, useState } from 'react';
import {
  ASSETS,
  BALANCE,
  RUNES,
  SETS,
  assetUrl,
} from './core/dataLoader';
import {
  registerCompleteSet,
  registerRuneword,
  setDisplayRuneword,
  swapRunewordWithAlbum,
} from './core/albumEngine';
import {
  craftCompleteSet,
  craftRuneword,
  craftRuneUpgrade,
  craftSetItem,
  toggleRunewordLock,
  type QuickCraftOption,
} from './core/craftEngine';
import { runCountessChallenge, runCowSweep, runHellforgeClaim } from './core/dropEngine';
import { getLevelInfo } from './core/leveling';
import {
  buyBulKathosItem,
  fulfillOrder,
  generateDailyOrder,
  generateTimedOrders,
  type MerchantOrder,
} from './core/merchantEngine';
import { sound } from './core/sound';
import { storage } from './core/storage';
import {
  appendLog,
  formatDuration,
  getCycleMerchants,
  settleState,
} from './core/timeEngine';
import type { Difficulty, DropOutcome, GameState } from './core/types';
import {
  apiGetGlobalMerchants,
  apiLoadState,
  apiSaveState,
  getSavedSession,
  type AuthSession,
  type GlobalMerchantsPayload,
} from './core/apiClient';
import { AlbumView } from './components/AlbumView';
import { AuthModal } from './components/AuthModal';
import { ChallengeModal, type ChallengeKind } from './components/ChallengeModal';
import { DevModeBar } from './components/DevModeBar';
import { FurnaceModal } from './components/FurnaceModal';
import { MerchantModal } from './components/MerchantModal';
import { VisitAlbumModal } from './components/VisitAlbumModal';
import { WarehouseView } from './components/WarehouseView';

type MainTab = 'furnace' | 'warehouse' | 'album';

export const App: React.FC = () => {
  const [timeOffsetMs, setTimeOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [state, setState] = useState<GameState>(() => storage.load(Date.now()));
  const [activeTab, setActiveTab] = useState<MainTab>('furnace');
  const [challengeModal, setChallengeModal] = useState<ChallengeKind | null>(null);
  const [furnaceModalOpen, setFurnaceModalOpen] = useState(false);
  const [merchantModalMode, setMerchantModalMode] = useState<'daily' | 'timed' | null>(null);
  const [devMode, setDevMode] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(() => getSavedSession());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [globalMerchants, setGlobalMerchants] = useState<GlobalMerchantsPayload | null>(null);

  const effectiveNow = nowMs + timeOffsetMs;

  // On mount, if logged in, hydrate state from cloud server
  useEffect(() => {
    if (!session) return;
    apiLoadState()
      .then((res) => {
        setState(res.state);
        storage.save(res.state);
      })
      .catch(() => {
        // offline fallback to local storage
      });
  }, [session?.token]);

  // Fetch global unified merchants from server (silently falls back to local seed if offline)
  useEffect(() => {
    let active = true;
    const loadGlobal = () => {
      apiGetGlobalMerchants(timeOffsetMs)
        .then((res) => {
          if (active) setGlobalMerchants(res);
        })
        .catch(() => {
          // offline fallback
        });
    };
    loadGlobal();
    const timer = window.setInterval(loadGlobal, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [timeOffsetMs]);

  // Debounced cloud sync whenever state changes while signed in
  useEffect(() => {
    if (!session) return;
    const t = window.setTimeout(() => {
      apiSaveState(state).catch(() => {
        // ignore transient network error
      });
    }, 800);
    return () => window.clearTimeout(t);
  }, [state, session]);

  useEffect(() => {
    sound.setMuted(state.muted);
  }, [state.muted]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      setState((prev) => {
        const settled = settleState(prev, current + timeOffsetMs);
        if (settled !== prev) {
          storage.save(settled);
        }
        return settled;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timeOffsetMs]);

  const updateState = (updater: (prev: GameState) => GameState) => {
    setState((prev) => {
      const next = settleState(updater(prev), Date.now() + timeOffsetMs);
      storage.save(next);
      return next;
    });
  };

  const levelInfo = useMemo(() => getLevelInfo(state.xp), [state.xp]);
  const localMerchantInfo = useMemo(
    () => getCycleMerchants(state.saveSeed, effectiveNow),
    [state.saveSeed, effectiveNow]
  );
  const merchantInfo = globalMerchants ?? localMerchantInfo;
  const dailyOrders = useMemo(
    () =>
      globalMerchants
        ? globalMerchants.dailyOrders
        : [generateDailyOrder(state.saveSeed, localMerchantInfo.dailyKey)],
    [globalMerchants, state.saveSeed, localMerchantInfo.dailyKey]
  );
  const timedOrders = useMemo(
    () =>
      globalMerchants
        ? globalMerchants.timedOrders
        : generateTimedOrders(state.saveSeed, localMerchantInfo.timedKey),
    [globalMerchants, state.saveSeed, localMerchantInfo.timedKey]
  );

  const hellforgeCd = Math.max(0, state.hellforgeReadyAt - effectiveNow);
  const nextTimedCd = Math.max(0, merchantInfo.nextTimedRefreshAt - effectiveNow);

  const handleChallengeExecute = (
    kind: ChallengeKind,
    difficulty: Difficulty,
    times: number
  ): DropOutcome[] => {
    let drops: DropOutcome[] = [];
    const prevLevel = levelInfo.level;

    setState((prev) => {
      const settled = settleState(prev, effectiveNow);
      const res =
        kind === 'cow'
          ? runCowSweep(settled, difficulty, times, effectiveNow)
          : kind === 'countess'
            ? runCountessChallenge(settled, difficulty, times, effectiveNow)
            : runHellforgeClaim(settled, difficulty, effectiveNow);
      drops = res.drops;
      storage.save(res.nextState);

      const newLevel = getLevelInfo(res.nextState.xp).level;
      if (newLevel > prevLevel) {
        sound.play('level_up');
      } else if (drops.some((d) => d.isBonus)) {
        sound.play('bonus_trigger');
      } else if (drops.some((d) => d.kind === 'rune' && Number(d.id) >= 20)) {
        sound.play('drop_high_rune');
      } else if (drops.some((d) => d.kind === 'set_item')) {
        sound.play('drop_set');
      } else if (drops.length > 0) {
        sound.play('drop_rune');
      }
      return res.nextState;
    });

    return drops;
  };

  // Craft handlers
  const handleCraftSetItem = (setItemId: string) => {
    updateState((prev) => {
      const next = craftSetItem(prev, setItemId, effectiveNow);
      if (next) sound.play('cube_craft');
      return next ?? prev;
    });
  };

  const handleCraftCompleteSet = (setId: string) => {
    updateState((prev) => {
      const next = craftCompleteSet(prev, setId, effectiveNow);
      if (next) sound.play('cube_craft');
      return next ?? prev;
    });
  };

  const handleUpgradeRune = (runeId: number) => {
    updateState((prev) => {
      const res = craftRuneUpgrade(prev, runeId, effectiveNow);
      if (res) {
        sound.play(res.instant ? 'drop_rune' : 'cube_craft');
        return res.nextState;
      }
      return prev;
    });
  };

  const handleCraftRuneword = (runewordId: string) => {
    updateState((prev) => {
      const next = craftRuneword(prev, runewordId, effectiveNow);
      if (next) sound.play('cube_craft');
      return next ?? prev;
    });
  };

  const handleQuickCraft = (opt: QuickCraftOption) => {
    if (opt.kind === 'set_item') handleCraftSetItem(opt.targetId);
    else if (opt.kind === 'set_complete') handleCraftCompleteSet(opt.targetId);
    else if (opt.kind === 'rune_upgrade') handleUpgradeRune(Number(opt.targetId));
    else if (opt.kind === 'runeword') handleCraftRuneword(opt.targetId);
  };

  // Album handlers
  const handleRegisterSet = (setId: string) => {
    updateState((prev) => {
      const res = registerCompleteSet(prev, setId, effectiveNow);
      if (res) {
        sound.play('level_up');
        return res.nextState;
      }
      return prev;
    });
  };

  const handleRegisterRuneword = (warehouseUid: string) => {
    updateState((prev) => {
      const res = registerRuneword(prev, warehouseUid, effectiveNow);
      if (res) {
        sound.play('level_up');
        return res.nextState;
      }
      return prev;
    });
  };

  const handleSetDisplayRuneword = (runewordId: string, albumUid: string) => {
    updateState((prev) => setDisplayRuneword(prev, runewordId, albumUid));
  };

  const handleSwapRuneword = (runewordId: string, albumUid: string, warehouseUid: string) => {
    updateState((prev) => {
      const next = swapRunewordWithAlbum(prev, runewordId, albumUid, warehouseUid, effectiveNow);
      if (next) sound.play('drop_set');
      return next ?? prev;
    });
  };

  // Merchant handlers
  const handleFulfillOrder = (order: MerchantOrder) => {
    updateState((prev) => {
      const next = fulfillOrder(prev, order, effectiveNow);
      if (next) {
        sound.play(order.tier === 'extreme' ? 'bonus_trigger' : 'drop_high_rune');
        return next;
      }
      return prev;
    });
  };

  const handleBuyBulKathos = (setItemId: string, priceHonor: number) => {
    updateState((prev) => {
      const next = buyBulKathosItem(prev, setItemId, priceHonor, effectiveNow);
      if (next) {
        sound.play('bonus_trigger');
        return next;
      }
      return prev;
    });
  };

  // Dev Mode: instant finish single furnace, finish all, refresh stamina/forge, refresh merchants
  const finishSingleFurnace = (slotIdx: number) => {
    updateState((prev) => {
      const active = prev.activeFurnaces.map((f, i) =>
        i === slotIdx && f ? { ...f, endsAt: effectiveNow } : f
      );
      const settled = settleState({ ...prev, activeFurnaces: active }, effectiveNow + 100);
      sound.play('cube_craft');
      return settled;
    });
  };

  const devActions = {
    finishAllFurnaces: () => {
      updateState((prev) => {
        let cur = prev;
        for (let guard = 0; guard < 12; guard++) {
          if (!cur.activeFurnaces.some((f) => f !== null)) break;
          cur = settleState(
            {
              ...cur,
              activeFurnaces: cur.activeFurnaces.map((f) =>
                f ? { ...f, endsAt: effectiveNow } : null
              ),
            },
            effectiveNow + 100
          );
        }
        sound.play('cube_craft');
        return cur;
      });
    },
    refreshStaminaAndForge: () => {
      updateState((prev) => ({
        ...prev,
        cowLegs: BALANCE.stamina.cowLegMax,
        cowLegLastTickAt: effectiveNow,
        towerStamina: BALANCE.stamina.towerMax,
        towerLastTickAt: effectiveNow,
        hellforgeReadyAt: 0,
        logs: appendLog(prev, 'system', '[DEV] 已立即刷新牛腿、高塔体力与地狱熔炉', 'gold', effectiveNow),
      }));
    },
    refreshMerchantsNow: () => {
      const delta = 4 * 3600 * 1000;
      const newOffset = timeOffsetMs + delta;
      setTimeOffsetMs(newOffset);
      const targetNow = Date.now() + newOffset;
      setState((prev) => {
        const next = settleState(prev, targetNow);
        next.logs = appendLog(next, 'system', '[DEV] 已立即刷新至下一商人周期', 'gold', targetNow);
        storage.save(next);
        return next;
      });
    },
  };

  const totalWarehouseKinds =
    Object.values(state.setItems).filter((n) => n > 0).length +
    Object.values(state.completeSets).filter((n) => n > 0).length +
    RUNES.filter((r) => (state.runes[r.id] ?? 0) > 0).length +
    state.runewords.length;

  return (
    <div className="app-root">
      {/* TOP BAR */}
      <header className="topbar">
        <div className="left-group">
          <div className="brand">
            <img src={assetUrl(ASSETS.ui.app_icon)} alt="庇护所秘录" />
            <div>
              <div className="brand-title">庇护所秘录</div>
              <div className="brand-sub">HORADRIC ARCHIVE</div>
            </div>
          </div>

          <nav className="main-tabs">
            <button
              className={`main-tab ${activeTab === 'furnace' ? 'active' : ''}`}
              onClick={() => setActiveTab('furnace')}
            >
              炼卡炉
            </button>
            <button
              className={`main-tab ${activeTab === 'warehouse' ? 'active' : ''}`}
              onClick={() => setActiveTab('warehouse')}
            >
              仓库 ({totalWarehouseKinds})
            </button>
            <button
              className={`main-tab ${activeTab === 'album' ? 'active' : ''}`}
              onClick={() => setActiveTab('album')}
            >
              图鉴 ({Object.keys(state.setAlbum).length}/{SETS.length})
            </button>
          </nav>
        </div>

        {/* TOP RIGHT: LEVEL + CLICKABLE COW / TOWER / HELLFORGE + HONOR + AUDIO */}
        <div className="status-pills">
          <div className="pill lv-pill" title={`${levelInfo.title} · 总经验 ${state.xp.toLocaleString()}`}>
            <div className="lv-pill-top">
              <span>
                Lv.<strong>{levelInfo.level}</strong> · {levelInfo.title}
              </span>
              <span style={{ color: '#b49b76' }}>{levelInfo.progressPct.toFixed(0)}%</span>
            </div>
            <div className="lv-bar">
              <div className="lv-bar-fill" style={{ width: `${levelInfo.progressPct}%` }} />
            </div>
          </div>

          <button
            className="pill clickable"
            onClick={() => setChallengeModal('cow')}
            title="点击进入秘密奶牛关"
          >
            <img src={assetUrl(ASSETS.resources.wirts_leg)} alt="牛腿" />
            牛腿 <strong>{state.cowLegs}/40</strong>
          </button>

          <button
            className="pill clickable"
            onClick={() => setChallengeModal('countess')}
            title="点击进入遗忘之塔挑战女伯爵"
          >
            <img src={assetUrl(ASSETS.resources.tower_stamina)} alt="高塔体力" />
            高塔 <strong>{state.towerStamina}/40</strong>
          </button>

          <button
            className={`pill clickable ${hellforgeCd === 0 ? 'ready-glow' : ''}`}
            onClick={() => setChallengeModal('hellforge')}
            title="点击前往地狱熔炉"
          >
            <img src={assetUrl(ASSETS.resources.hellforge_hammer)} alt="地狱熔炉" />
            熔炉 <strong>{hellforgeCd === 0 ? '可领' : formatDuration(hellforgeCd)}</strong>
          </button>

          <div className="pill">
            <img src={assetUrl(ASSETS.resources.honor_badge)} alt="荣誉" />
            荣誉 <strong>{state.honor.toLocaleString()}</strong>
          </div>

          <button
            className="pill clickable"
            onClick={() => updateState((p) => ({ ...p, muted: !p.muted }))}
            title={state.muted ? '开启音效' : '静音'}
          >
            {state.muted ? '🔇' : '🔊'}
          </button>

          <button
            className="pill clickable"
            onClick={() => setAuthModalOpen(true)}
            title="云端账号登录与同步"
          >
            ☁️ <strong>{session ? session.username : '登录'}</strong>
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE: STAGE + RIGHT 2 MERCHANTS */}
      <div className="workspace">
        <main className="main-stage">
          {activeTab === 'furnace' && (
            <>
              <div className="room-header">
                <div>
                  <div className="room-title">赫拉迪克炼卡室</div>
                  <div className="room-sub">
                    已解锁 {levelInfo.furnaceCount} 炉 · {levelInfo.queueCapacity} 等待槽（点击空闲炉位弹出炼卡合成树）
                  </div>
                </div>
                <div className="desktop-hint">
                  自动存档 · Ctrl+Shift+D 开启 Dev Mode
                </div>
              </div>

              {/* 3 BIG HORADRIC FURNACES */}
              <div className="furnace-room-grid">
                {[0, 1, 2].map((slotIdx) => {
                  const unlocked = slotIdx < levelInfo.furnaceCount;
                  const unlockLv = slotIdx === 1 ? 26 : 51;
                  const task = unlocked ? state.activeFurnaces[slotIdx] ?? null : null;

                  if (!unlocked) {
                    return (
                      <div key={slotIdx} className="furnace-card locked">
                        <div className="furnace-slot-tag">炼卡炉 {slotIdx + 1} · 未解锁</div>
                        <div className="furnace-img-wrap">
                          <img src={assetUrl(ASSETS.entries.furnace)} alt="未解锁炉位" />
                        </div>
                        <div style={{ fontSize: 13, color: '#8f7d65' }}>
                          🔒 达到 Lv.{unlockLv} 解锁
                        </div>
                      </div>
                    );
                  }

                  if (task && task.startedAt !== null && task.endsAt !== null) {
                    const remain = Math.max(0, task.endsAt - effectiveNow);
                    const total = Math.max(1, task.endsAt - task.startedAt);
                    const pct = Math.min(100, ((total - remain) / total) * 100);
                    return (
                      <div key={slotIdx} className="furnace-card active">
                        <div className="furnace-slot-tag">炼卡炉 {slotIdx + 1} · 炼制中</div>
                        <div className="furnace-img-wrap">
                          <img src={assetUrl(ASSETS.entries.furnace)} alt="炼制中" />
                        </div>
                        <div style={{ width: '100%' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                            <img
                              src={assetUrl(task.icon)}
                              alt=""
                              style={{ width: 22, height: 26, objectFit: 'contain' }}
                            />
                            <span style={{ fontSize: 13.5, fontWeight: 700, color: '#7eff7e' }}>
                              {task.label}
                            </span>
                          </div>
                          <div className="progress-track">
                            <div className="progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                          <div style={{ fontSize: 12, color: '#ffe69b', fontFamily: 'monospace' }}>
                            剩余 {formatDuration(remain)}
                          </div>
                          {devMode && (
                            <button
                              className="dev-btn"
                              style={{ marginTop: 8, width: '100%' }}
                              onClick={() => finishSingleFurnace(slotIdx)}
                            >
                              ⚡ 立即完成此炉
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={slotIdx}
                      className="furnace-card idle"
                      onClick={() => setFurnaceModalOpen(true)}
                      style={{ cursor: 'pointer' }}
                    >
                      <div className="furnace-slot-tag">炼卡炉 {slotIdx + 1} · 空闲</div>
                      <div className="furnace-img-wrap">
                        <img src={assetUrl(ASSETS.entries.furnace)} alt="空闲炉位" />
                      </div>
                      <div className="furnace-action-hint">＋ 点击投入炼卡配方</div>
                    </div>
                  );
                })}
              </div>

              {/* WAITING QUEUE SLOTS */}
              <div className="queue-section">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, flexWrap: 'wrap', gap: 4 }}>
                  <strong style={{ color: '#d8b56c' }}>
                    等待队列（{state.queue.length} / {levelInfo.queueCapacity}）
                  </strong>
                  <span style={{ color: '#9e8d74' }}>
                    离线自动连续推进 · Lv.75/90 各 +1 槽
                  </span>
                </div>
                <div className="queue-row">
                  {[0, 1, 2, 3].map((qIdx) => {
                    const unlocked = qIdx < levelInfo.queueCapacity;
                    const reqLv = qIdx === 2 ? 75 : 90;
                    const qTask = state.queue[qIdx];
                    if (!unlocked) {
                      return (
                        <div key={qIdx} className="queue-slot locked">
                          <div>🔒 Lv.{reqLv} 解锁</div>
                        </div>
                      );
                    }
                    if (qTask) {
                      return (
                        <div key={qIdx} className="queue-slot">
                          <img
                            src={assetUrl(qTask.icon)}
                            alt=""
                            style={{ width: 28, height: 34, objectFit: 'contain', marginBottom: 4 }}
                          />
                          <strong style={{ color: '#bceeff', fontSize: 12 }}>{qTask.label}</strong>
                          <span style={{ color: '#d8b56c', fontSize: 11, marginTop: 2 }}>
                            等待中 · {formatDuration(qTask.durationSeconds * 1000)}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={qIdx}
                        className="queue-slot"
                        style={{ cursor: 'pointer', color: '#7d6e5b' }}
                        onClick={() => setFurnaceModalOpen(true)}
                      >
                        ＋ 空闲等待槽 {qIdx + 1}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* LIVE ACTIVITY LOG */}
              <div className="log-box">
                <div style={{ fontSize: 12, color: '#d8b56c', fontWeight: 700, marginBottom: 6 }}>
                  冒险与产出日志
                </div>
                {state.logs.map((log) => (
                  <div key={log.id} className="log-item">
                    <span className="log-time">
                      [{new Date(log.timestamp).toLocaleTimeString('zh-CN', { hour12: false })}]
                    </span>
                    <span className={`log-text ${log.highlight ?? ''}`}>{log.text}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'warehouse' && (
            <WarehouseView
              state={state}
              onToggleLock={(uid) => updateState((p) => toggleRunewordLock(p, uid))}
              onQuickCraft={handleQuickCraft}
            />
          )}

          {activeTab === 'album' && (
            <AlbumView
              state={state}
              levelInfo={levelInfo}
              onRegisterSet={handleRegisterSet}
              onRegisterRuneword={handleRegisterRuneword}
              onSetDisplayRuneword={handleSetDisplayRuneword}
              onSwapRuneword={handleSwapRuneword}
              onOpenVisitModal={() => setVisitModalOpen(true)}
            />
          )}
        </main>

        {/* RIGHT RAIL: ONLY 2 MERCHANTS (DAILY + TIMED) */}
        <aside className="merchant-rail">
          <div className="rail-heading">特殊商人</div>

          <div className="merchant-rail-list">
            <button
              className={`merchant-card-btn ${merchantInfo.dailyMerchant.hasHonorShop ? 'honor' : ''}`}
              onClick={() => setMerchantModalMode('daily')}
            >
              <div className="merchant-type">今日收购 · 全天</div>
              <div className="merchant-avatar">
                <img
                  src={assetUrl(merchantInfo.dailyMerchant.icon)}
                  alt={merchantInfo.dailyMerchant.nameZh}
                />
                {merchantInfo.dailyMerchant.hasHonorShop && <span className="honor-tag">荣誉店</span>}
              </div>
              <div className="merchant-name">{merchantInfo.dailyMerchant.nameZh}</div>
              <div className="merchant-timer">00:00 刷新</div>
            </button>

            <button
              className={`merchant-card-btn ${merchantInfo.timedMerchant.hasHonorShop ? 'honor' : ''}`}
              onClick={() => setMerchantModalMode('timed')}
            >
              <div className="merchant-type">定时收购 · 限次</div>
              <div className="merchant-avatar">
                <img
                  src={assetUrl(merchantInfo.timedMerchant.icon)}
                  alt={merchantInfo.timedMerchant.nameZh}
                />
                {merchantInfo.timedMerchant.hasHonorShop && <span className="honor-tag">荣誉店</span>}
              </div>
              <div className="merchant-name">{merchantInfo.timedMerchant.nameZh}</div>
              <div className="merchant-timer">{formatDuration(nextTimedCd)}</div>
            </button>
          </div>
        </aside>
      </div>

      {/* 16:9 CHALLENGE MODAL */}
      {challengeModal && (
        <ChallengeModal
          kind={challengeModal}
          state={state}
          levelInfo={levelInfo}
          nowMs={effectiveNow}
          onClose={() => setChallengeModal(null)}
          onExecute={handleChallengeExecute}
        />
      )}

      {/* BLURRED FURNACE CRAFT MODAL */}
      {furnaceModalOpen && (
        <FurnaceModal
          state={state}
          onClose={() => setFurnaceModalOpen(false)}
          onCraftSetItem={handleCraftSetItem}
          onCraftCompleteSet={handleCraftCompleteSet}
          onUpgradeRune={handleUpgradeRune}
          onCraftRuneword={handleCraftRuneword}
        />
      )}

      {/* MERCHANT TRADING & HONOR SHOP MODAL */}
      {merchantModalMode && (
        <MerchantModal
          mode={merchantModalMode}
          merchant={
            merchantModalMode === 'daily'
              ? merchantInfo.dailyMerchant
              : merchantInfo.timedMerchant
          }
          orders={merchantModalMode === 'daily' ? dailyOrders : timedOrders}
          nextRefreshMs={nextTimedCd}
          state={state}
          onClose={() => setMerchantModalMode(null)}
          onFulfillOrder={handleFulfillOrder}
          onBuyBulKathos={handleBuyBulKathos}
        />
      )}

      {/* CLOUD AUTH MODAL */}
      {authModalOpen && (
        <AuthModal
          session={session}
          currentState={state}
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={(newSession, cloudState) => {
            setSession(newSession);
            setState(cloudState);
            storage.save(cloudState);
          }}
          onLogout={() => setSession(null)}
        />
      )}

      {/* VISIT OTHER PLAYERS' ALBUMS MODAL */}
      {visitModalOpen && <VisitAlbumModal onClose={() => setVisitModalOpen(false)} />}

      {/* SIMPLIFIED DEV MODE */}
      <DevModeBar
        enabled={devMode}
        onUnlock={() => setDevMode(true)}
        onExit={() => setDevMode(false)}
        actions={devActions}
      />
    </div>
  );
};
