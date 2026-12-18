import React, { useEffect, useMemo, useState } from 'react';
import {
  ASSETS,
  BALANCE,
  RUNES,
  RUNEWORD_BY_ID,
  SETS,
  assetUrl,
} from './core/dataLoader';
import {
  getRunewordAlbumXp,
  getSetAlbumXp,
  registerCompleteSet,
  registerRuneword,
  setDisplayRuneword,
  swapRunewordWithAlbum,
} from './core/albumEngine';
import {
  apiGetGlobalMerchants,
  apiLoadState,
  apiSaveState,
  getSavedSession,
  saveSession,
  type AuthSession,
  type GlobalMerchantsPayload,
} from './core/apiClient';
import {
  cancelFurnaceSlot,
  craftCompleteSet,
  craftRuneword,
  craftRuneUpgrade,
  craftSetItem,
  toggleRunewordLock,
  type CraftableEntry,
} from './core/craftEngine';
import { runCountessChallenge, runCowSweep, runHellforgeClaim } from './core/dropEngine';
import { getLevelInfo } from './core/leveling';
import { grantLevelUpRewards, type LevelUpRewardSummary } from './core/levelRewards';
import { ALL_PERFECT_MEDAL_RW_IDS } from './core/medalEngine';
import {
  buyBulKathosItem,
  fulfillOrder,
  generateDailyOrder,
  generateTimedOrders,
  getMerchantBracket,
  type MerchantOrder,
} from './core/merchantEngine';
import { sound } from './core/sound';
import { storage } from './core/storage';
import {
  appendLog,
  claimFurnaceSlot,
  formatDuration,
  getCycleMerchants,
  settleState,
} from './core/timeEngine';
import type { ClaimedCraftResult, Difficulty, DropOutcome, GameState } from './core/types';
import { AlbumView } from './components/AlbumView';
import {
  AnnouncementModal,
  markAnnouncementShown,
  shouldAutoShowAnnouncement,
} from './components/AnnouncementModal';
import { AuthGate } from './components/AuthGate';
import { AuthModal } from './components/AuthModal';
import { ChallengeModal, type ChallengeKind } from './components/ChallengeModal';
import { DevModeBar } from './components/DevModeBar';
import { FurnaceModal } from './components/FurnaceModal';
import { MerchantModal } from './components/MerchantModal';
import { OnboardingModal } from './components/OnboardingModal';
import { TradeBoxBrowseModal } from './components/TradeBoxBrowseModal';
import { VisitAlbumModal } from './components/VisitAlbumModal';
import { WarehouseView, type WarehouseSubTab } from './components/WarehouseView';

type MainTab = 'furnace' | 'warehouse' | 'album';

export const App: React.FC = () => {
  const [timeOffsetMs, setTimeOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [session, setSession] = useState<AuthSession | null>(() => getSavedSession());
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const [state, setState] = useState<GameState>(() => storage.load(Date.now()));
  const [activeTab, setActiveTab] = useState<MainTab>('furnace');
  const [challengeModal, setChallengeModal] = useState<ChallengeKind | null>(null);
  const [furnaceModalOpen, setFurnaceModalOpen] = useState(false);
  const [furnaceInitialSetId, setFurnaceInitialSetId] = useState<string | null>(null);
  const [merchantModalMode, setMerchantModalMode] = useState<'daily' | 'timed' | null>(null);
  const [claimedPopup, setClaimedPopup] = useState<ClaimedCraftResult | null>(null);
  const [levelUpPopup, setLevelUpPopup] = useState<{
    fromLevel: number;
    toLevel: number;
    unlocks: string[];
    rewards?: LevelUpRewardSummary;
  } | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  const showToast = (text: string) => {
    const id = Date.now();
    setToast({ id, text });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 2400);
  };
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [warehouseSubTab, setWarehouseSubTab] = useState<WarehouseSubTab>('runes');
  const [warehouseMountKey, setWarehouseMountKey] = useState(0);
  const [tradeBoxBrowseItemId, setTradeBoxBrowseItemId] = useState<string | null | undefined>(undefined);
  const [globalMerchants, setGlobalMerchants] = useState<GlobalMerchantsPayload | null>(null);

  const effectiveNow = nowMs + timeOffsetMs;

  useEffect(() => {
    sound.setMuted(state.muted);
  }, [state.muted]);

  // Hydrate cloud state & authoritative role when logged in
  useEffect(() => {
    if (!session) {
      setCloudHydrated(false);
      return;
    }
    let cancelled = false;
    setCloudHydrated(false);
    apiLoadState()
      .then((res) => {
        if (cancelled) return;
        const settled = settleState(res.state, Date.now() + timeOffsetMs);
        setState(settled);
        storage.save(settled);
        setCloudHydrated(true);
        if (settled.tutorialSeen === false || (!settled.tutorialSeen && settled.xp === 0)) {
          setGuideOpen(true);
        } else if (shouldAutoShowAnnouncement()) {
          setAnnouncementOpen(true);
          markAnnouncementShown();
        }
        if (res.role !== session.role) {
          const updated: AuthSession = { ...session, role: res.role };
          setSession(updated);
          saveSession(updated);
        }
      })
      .catch(() => {
        // Keep cached state if temporarily offline; do not auto-overwrite cloud until hydrated
      });
    return () => {
      cancelled = true;
    };
  }, [session?.token]);

  const levelInfo = useMemo(() => getLevelInfo(state.xp), [state.xp]);
  const merchantBracket = getMerchantBracket(levelInfo.level);

  // Global unified merchants from server (synchronized per level bracket!)
  useEffect(() => {
    if (!session) return;
    let active = true;
    const loadGlobal = () => {
      apiGetGlobalMerchants(timeOffsetMs, levelInfo.level)
        .then((res) => {
          if (active) setGlobalMerchants(res);
        })
        .catch(() => {});
    };
    loadGlobal();
    const timer = window.setInterval(loadGlobal, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [session, timeOffsetMs, merchantBracket]);

  // 1s ticker + auto-settle (only after cloud state is hydrated!)
  useEffect(() => {
    if (!session || !cloudHydrated) return;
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
  }, [session, cloudHydrated, timeOffsetMs]);

  // Debounced cloud sync (strictly gated on cloudHydrated + handles 409 reset conflict)
  useEffect(() => {
    if (!session || !cloudHydrated) return;
    const t = window.setTimeout(() => {
      apiSaveState(state)
        .then((res) => {
          if (res?.conflict && res.state) {
            const settled = settleState(res.state, Date.now() + timeOffsetMs);
            setState(settled);
            storage.save(settled);
            if (settled.tutorialSeen === false || (!settled.tutorialSeen && settled.xp === 0)) {
              setGuideOpen(true);
            }
            showToast('检测到云端存档已重置，已自动同步最新进度');
          }
        })
        .catch(() => {});
    }, 700);
    return () => window.clearTimeout(t);
  }, [state, session, cloudHydrated]);

  const collectUnlocks = (fromLv: number, toLv: number): string[] => {
    const list: string[] = [];
    if (fromLv < 20 && toLv >= 20) list.push('🐄 解锁【秘密奶牛关】— 开始收集 34 套绿色装备！');
    if (fromLv < 25 && toLv >= 25) list.push('🔥 解锁【地狱熔炉】— 每 8 小时领取高阶符文与全绿装 Bonus！');
    if (fromLv < 26 && toLv >= 26)
      list.push('⚔️ 解锁【噩梦难度】、第 4 个炼卡槽（2 槽并发）、称号「噩梦行者」与蓝银边框！');
    if (fromLv < 51 && toLv >= 51)
      list.push('💀 解锁【地狱难度】、第 5 个炼卡槽（3 槽并发）、称号「地狱征服者」与烈焰边框！');
    if (fromLv < 75 && toLv >= 75) list.push('✨ 解锁第 6 个炼卡槽与称号「赫拉迪克导师」！');
    if (fromLv < 90 && toLv >= 90)
      list.push('👑 解锁第 7 个炼卡槽、称号「不朽秘录大师」与暗金荣耀边框！');
    if (fromLv < 99 && toLv >= 99) list.push('🏆 达成 Lv.99 满级！解锁终极称号「庇护所传奇」！');
    return list;
  };

  const commitState = (next: GameState) => {
    const now = Date.now() + timeOffsetMs;
    const prevLv = getLevelInfo(state.xp).level;
    let settled = settleState(next, now);
    const nextLv = getLevelInfo(settled.xp).level;
    let rewardSummary: LevelUpRewardSummary | undefined;
    if (nextLv > prevLv) {
      const granted = grantLevelUpRewards(settled, prevLv, nextLv, now);
      settled = granted.nextState;
      rewardSummary = granted.summary;
    }
    storage.save(settled);
    setState(settled);
    if (nextLv > prevLv) {
      sound.play('level_up');
      setLevelUpPopup({
        fromLevel: prevLv,
        toLevel: nextLv,
        unlocks: collectUnlocks(prevLv, nextLv),
        rewards: rewardSummary,
      });
    }
  };

  const localMerchantInfo = useMemo(
    () => getCycleMerchants(state.saveSeed, effectiveNow),
    [state.saveSeed, effectiveNow]
  );
  const merchantInfo = globalMerchants ?? localMerchantInfo;
  const dailyOrders = useMemo(
    () =>
      globalMerchants && globalMerchants.bracket === merchantBracket
        ? globalMerchants.dailyOrders
        : [generateDailyOrder(state.saveSeed, localMerchantInfo.dailyKey, levelInfo.level)],
    [globalMerchants, merchantBracket, state.saveSeed, localMerchantInfo.dailyKey, levelInfo.level]
  );
  const timedOrders = useMemo(
    () =>
      globalMerchants && globalMerchants.bracket === merchantBracket
        ? globalMerchants.timedOrders
        : generateTimedOrders(state.saveSeed, localMerchantInfo.timedKey, levelInfo.level),
    [globalMerchants, merchantBracket, state.saveSeed, localMerchantInfo.timedKey, levelInfo.level]
  );

  const hasNewRegisterable = useMemo(() => {
    const newSetReady = Object.entries(state.completeSets).some(
      ([setId, qty]) => qty > 0 && !state.setAlbum[setId]
    );
    if (newSetReady) return true;
    return state.runewords.some((rw) => {
      const rec = state.runewordAlbum[rw.runewordId];
      if (!rec) return true;
      if (
        rw.isPerfect &&
        ALL_PERFECT_MEDAL_RW_IDS.has(rw.runewordId) &&
        !rec.collection.some((c) => c.isPerfect)
      ) {
        return true;
      }
      return false;
    });
  }, [state.completeSets, state.setAlbum, state.runewords, state.runewordAlbum]);

  // Enforce login gate BEFORE entering the game!
  if (!session) {
    return (
      <AuthGate
        onSuccess={(newSession, cloudState) => {
          const settled = settleState(cloudState, Date.now());
          setSession(newSession);
          setState(settled);
          storage.save(settled);
          if (settled.tutorialSeen === false || (!settled.tutorialSeen && settled.xp === 0)) {
            setGuideOpen(true);
          } else if (shouldAutoShowAnnouncement()) {
            setAnnouncementOpen(true);
            markAnnouncementShown();
          }
        }}
      />
    );
  }

  const hellforgeCd = Math.max(0, state.hellforgeReadyAt - effectiveNow);
  const nextTimedCd = Math.max(0, merchantInfo.nextTimedRefreshAt - effectiveNow);

  const cowIntervalMs = BALANCE.stamina.cowLegRegenSeconds * 1000;
  const cowNextMs =
    state.cowLegs >= BALANCE.stamina.cowLegMax
      ? 0
      : Math.max(0, state.cowLegLastTickAt + cowIntervalMs - effectiveNow);
  const cowFullMs =
    state.cowLegs >= BALANCE.stamina.cowLegMax
      ? 0
      : cowNextMs + (BALANCE.stamina.cowLegMax - state.cowLegs - 1) * cowIntervalMs;

  const towerIntervalMs = BALANCE.stamina.towerRegenSeconds * 1000;
  const towerNextMs =
    state.towerStamina >= BALANCE.stamina.towerMax
      ? 0
      : Math.max(0, state.towerLastTickAt + towerIntervalMs - effectiveNow);
  const towerFullMs =
    state.towerStamina >= BALANCE.stamina.towerMax
      ? 0
      : towerNextMs + (BALANCE.stamina.towerMax - state.towerStamina - 1) * towerIntervalMs;

  const formatMinSec = (ms: number) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  // SYNCHRONOUS challenge execution (fixes React 19 batching empty-drops bug!)
  const handleChallengeExecute = (
    kind: ChallengeKind,
    difficulty: Difficulty,
    times: number
  ): { drops: DropOutcome[]; xpGained: number } => {
    const settled = settleState(state, effectiveNow);
    const prevLevel = getLevelInfo(settled.xp).level;
    const res =
      kind === 'cow'
        ? runCowSweep(settled, difficulty, times, effectiveNow)
        : kind === 'countess'
          ? runCountessChallenge(settled, difficulty, times, effectiveNow)
          : runHellforgeClaim(settled, difficulty, effectiveNow);

    if (res.drops.length > 0) {
      commitState(res.nextState);
      const newLevel = getLevelInfo(res.nextState.xp).level;
      if (newLevel > prevLevel) {
        sound.play('level_up');
      } else if (res.drops.some((d) => d.isBonus)) {
        sound.play('bonus_trigger');
      } else if (res.drops.some((d) => d.kind === 'rune' && Number(d.id) >= 20)) {
        sound.play('drop_high_rune');
      } else if (res.drops.some((d) => d.kind === 'set_item')) {
        sound.play('drop_set');
      } else {
        sound.play('drop_rune');
      }
    }
    return { drops: res.drops, xpGained: res.xpGained };
  };

  // Craft handlers
  const handleCraftSetItem = (setItemId: string) => {
    const next = craftSetItem(state, setItemId, effectiveNow);
    if (next) {
      sound.play('cube_craft');
      commitState(next);
      const used = (next.furnaceSlots ?? []).filter(Boolean).length;
      showToast(`🔥 已投入炼卡槽（当前槽位 ${used}/${levelInfo.totalSlots}）`);
    }
  };

  const handleCraftCompleteSet = (setId: string) => {
    const next = craftCompleteSet(state, setId, effectiveNow);
    if (next) {
      sound.play('cube_craft');
      commitState(next);
      const used = (next.furnaceSlots ?? []).filter(Boolean).length;
      showToast(`★ 已投入整套合成（当前槽位 ${used}/${levelInfo.totalSlots}）`);
    }
  };

  const handleUpgradeRune = (runeId: number) => {
    const res = craftRuneUpgrade(state, runeId, effectiveNow);
    if (res) {
      sound.play(res.instant ? 'drop_rune' : 'cube_craft');
      commitState(res.nextState);
      if (res.instant) {
        showToast('⚡ 符文瞬间升级成功，已存入仓库！');
      } else {
        const used = (res.nextState.furnaceSlots ?? []).filter(Boolean).length;
        showToast(`🔥 符文升级已投入炼卡槽（${used}/${levelInfo.totalSlots}）`);
      }
    }
  };

  const handleCraftRuneword = (runewordId: string) => {
    const next = craftRuneword(state, runewordId, effectiveNow);
    if (next) {
      sound.play('cube_craft');
      commitState(next);
      const used = (next.furnaceSlots ?? []).filter(Boolean).length;
      const rwName = RUNEWORD_BY_ID[runewordId]?.nameZh ?? '符文之语';
      showToast(`🔥 【${rwName}】已加入炼卡槽（${used}/${levelInfo.totalSlots}）`);
    }
  };

  const handleQuickCraft = (entry: CraftableEntry) => {
    if (entry.kind === 'set_item') handleCraftSetItem(entry.targetId);
    else if (entry.kind === 'set_complete') handleCraftCompleteSet(entry.targetId);
    else if (entry.kind === 'rune_upgrade') handleUpgradeRune(Number(entry.targetId));
    else if (entry.kind === 'runeword') handleCraftRuneword(entry.targetId);
  };

  const handleCancelSlot = (slotIdx: number) => {
    const task = (state.furnaceSlots ?? [])[slotIdx];
    if (!task || task.status === 'completed') return;
    if (
      task.status === 'running' &&
      !window.confirm(`确认取消正在炼制的【${task.label}】吗？\n材料将 100% 退还仓库，但已消耗的炼制时间不会保留。`)
    ) {
      return;
    }
    const next = cancelFurnaceSlot(state, slotIdx, effectiveNow);
    if (!next) return;
    commitState(next);
    showToast(`已取消【${task.label}】，材料已全额退还仓库`);
  };

  // Manual claim of completed furnace slot!
  const handleClaimSlot = (slotIdx: number) => {
    const res = claimFurnaceSlot(state, slotIdx, effectiveNow);
    if (res) {
      commitState(res.nextState);
      sound.play(res.reward.isPerfect ? 'bonus_trigger' : 'level_up');
      setClaimedPopup(res.reward);
    }
  };

  // Album handlers
  const handleRegisterSet = (setId: string) => {
    const res = registerCompleteSet(state, setId, effectiveNow);
    if (res) {
      sound.play('level_up');
      commitState(res.nextState);
    }
  };

  const handleRegisterRuneword = (warehouseUid: string) => {
    const res = registerRuneword(state, warehouseUid, effectiveNow);
    if (res) {
      sound.play('level_up');
      commitState(res.nextState);
    }
  };

  const handleSetDisplayRuneword = (runewordId: string, albumUid: string) => {
    commitState(setDisplayRuneword(state, runewordId, albumUid));
  };

  const handleSwapRuneword = (runewordId: string, albumUid: string, warehouseUid: string) => {
    const next = swapRunewordWithAlbum(state, runewordId, albumUid, warehouseUid, effectiveNow);
    if (next) {
      sound.play('drop_set');
      commitState(next);
    }
  };

  // Merchant handlers (return boolean so MerchantModal opens trade-success popup)
  const handleFulfillOrder = (order: MerchantOrder): boolean => {
    const next = fulfillOrder(state, order, effectiveNow);
    if (next) {
      sound.play(order.tier === 'extreme' ? 'bonus_trigger' : 'drop_high_rune');
      commitState(next);
      return true;
    }
    return false;
  };

  const handleBuyBulKathos = (setItemId: string, priceHonor: number): boolean => {
    const next = buyBulKathosItem(state, setItemId, priceHonor, effectiveNow);
    if (next) {
      sound.play('bonus_trigger');
      commitState(next);
      return true;
    }
    return false;
  };

  // Dev Mode: instant finish single slot / finish all / refresh stamina & forge / refresh merchants
  const finishSingleSlot = (slotIdx: number) => {
    const slots = (state.furnaceSlots ?? []).map((t, i) =>
      i === slotIdx && t && t.status === 'running' ? { ...t, endsAt: effectiveNow } : t
    );
    const settled = settleState({ ...state, furnaceSlots: slots }, effectiveNow);
    sound.play('cube_craft');
    commitState(settled);
  };

  const devActions = {
    finishAllFurnaces: () => {
      let cur = state;
      for (let guard = 0; guard < 10; guard++) {
        const hasRunning = (cur.furnaceSlots ?? []).some((t) => t?.status === 'running');
        if (!hasRunning) break;
        cur = settleState(
          {
            ...cur,
            furnaceSlots: (cur.furnaceSlots ?? []).map((t) =>
              t && t.status === 'running' ? { ...t, endsAt: effectiveNow } : t
            ),
          },
          effectiveNow
        );
      }
      sound.play('cube_craft');
      commitState(cur);
    },
    refreshStaminaAndForge: () => {
      commitState({
        ...state,
        cowLegs: BALANCE.stamina.cowLegMax,
        cowLegLastTickAt: effectiveNow,
        towerStamina: BALANCE.stamina.towerMax,
        towerLastTickAt: effectiveNow,
        hellforgeReadyAt: 0,
        logs: appendLog(state, 'system', '[DEV] 已立即刷新牛腿、高塔体力与地狱熔炉', 'gold', effectiveNow),
      });
    },
    refreshMerchantsNow: () => {
      const delta = 4 * 3600 * 1000;
      const newOffset = timeOffsetMs + delta;
      setTimeOffsetMs(newOffset);
      const targetNow = Date.now() + newOffset;
      const next = settleState(state, targetNow);
      next.logs = appendLog(next, 'system', '[DEV] 已立即刷新至下一商人周期', 'gold', targetNow);
      storage.save(next);
      setState(next);
    },
  };

  const totalWarehouseKinds =
    Object.values(state.setItems).filter((n) => n > 0).length +
    Object.values(state.completeSets).filter((n) => n > 0).length +
    RUNES.filter((r) => (state.runes[r.id] ?? 0) > 0).length +
    state.runewords.length;

  const unifiedSlots = state.furnaceSlots ?? [null, null, null];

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
              type="button"
              className={`main-tab ${!visitModalOpen && activeTab === 'furnace' ? 'active' : ''}`}
              onClick={() => {
                setVisitModalOpen(false);
                setActiveTab('furnace');
              }}
            >
              炼卡炉
            </button>
            <button
              type="button"
              className={`main-tab ${!visitModalOpen && activeTab === 'warehouse' ? 'active' : ''}`}
              onClick={() => {
                setVisitModalOpen(false);
                setActiveTab('warehouse');
              }}
            >
              仓库 ({totalWarehouseKinds})
            </button>
            <button
              type="button"
              className={`main-tab ${!visitModalOpen && activeTab === 'album' ? 'active' : ''} ${
                hasNewRegisterable ? 'tab-new-pulse' : ''
              }`}
              onClick={() => {
                setVisitModalOpen(false);
                setActiveTab('album');
              }}
            >
              图鉴 ({Object.keys(state.setAlbum).length}/{SETS.length})
              {hasNewRegisterable && <span className="tab-new-dot">新</span>}
            </button>
          </nav>
        </div>

        {/* TOP RIGHT: LEVEL + COUNTESS / COW (Lv.20) / HELLFORGE (Lv.25) + HONOR + AUDIO + ACCOUNT */}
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

          <div className="pill-tip-wrap">
            <button
              type="button"
              className="pill clickable"
              onClick={() => setChallengeModal('countess')}
            >
              <img src={assetUrl(ASSETS.resources.tower_stamina)} alt="高塔体力" />
              高塔 <strong>{state.towerStamina}/40</strong>
            </button>
            <div className="pill-tooltip">
              <div>遗忘之塔 · 女伯爵</div>
              {towerNextMs === 0 ? (
                <div style={{ color: '#7eff7e' }}>体力已满 (40/40)</div>
              ) : (
                <>
                  <div>下 1 点恢复：<strong>{formatMinSec(towerNextMs)}</strong></div>
                  <div style={{ color: '#9e8d74' }}>全部回满：{formatDuration(towerFullMs)}</div>
                </>
              )}
            </div>
          </div>

          <div className="pill-tip-wrap">
            <button
              type="button"
              className={`pill ${levelInfo.cowUnlocked ? 'clickable' : 'locked-pill'}`}
              disabled={!levelInfo.cowUnlocked}
              onClick={() => levelInfo.cowUnlocked && setChallengeModal('cow')}
            >
              <img src={assetUrl(ASSETS.resources.wirts_leg)} alt="牛腿" />
              {levelInfo.cowUnlocked ? (
                <>
                  牛腿 <strong>{state.cowLegs}/40</strong>
                </>
              ) : (
                <span>🔒 Lv.20</span>
              )}
            </button>
            <div className="pill-tooltip">
              <div>秘密奶牛关</div>
              {!levelInfo.cowUnlocked ? (
                <div style={{ color: '#ffad8a' }}>达到 Lv.20 解锁</div>
              ) : cowNextMs === 0 ? (
                <div style={{ color: '#7eff7e' }}>牛腿已满 (40/40)</div>
              ) : (
                <>
                  <div>下 1 条恢复：<strong>{formatMinSec(cowNextMs)}</strong></div>
                  <div style={{ color: '#9e8d74' }}>全部回满：{formatDuration(cowFullMs)}</div>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            className={`pill ${
              levelInfo.hellforgeUnlocked
                ? `clickable ${hellforgeCd === 0 ? 'ready-glow' : ''}`
                : 'locked-pill'
            }`}
            disabled={!levelInfo.hellforgeUnlocked}
            onClick={() => levelInfo.hellforgeUnlocked && setChallengeModal('hellforge')}
            title={levelInfo.hellforgeUnlocked ? '点击前往地狱熔炉' : '达到 Lv.25 解锁地狱熔炉'}
          >
            <img src={assetUrl(ASSETS.resources.hellforge_hammer)} alt="地狱熔炉" />
            {levelInfo.hellforgeUnlocked ? (
              <>
                熔炉 <strong>{hellforgeCd === 0 ? '可领' : formatDuration(hellforgeCd)}</strong>
              </>
            ) : (
              <span>🔒 Lv.25</span>
            )}
          </button>

          <div className="pill">
            <img src={assetUrl(ASSETS.resources.honor_badge)} alt="荣誉" />
            荣誉 <strong>{state.honor.toLocaleString()}</strong>
          </div>

          <button
            type="button"
            className="pill clickable"
            onClick={() => setGuideOpen(true)}
            title="新人指引与玩法说明"
          >
            ❓ 指南
          </button>

          <button
            type="button"
            className="pill clickable"
            onClick={() => {
              setAnnouncementOpen(true);
              markAnnouncementShown();
            }}
            title="查看更新公告与历史日志"
          >
            📢 公告
          </button>

          <button
            type="button"
            className="pill clickable"
            onClick={() => commitState({ ...state, muted: !state.muted })}
            title={state.muted ? '开启音效' : '静音'}
          >
            {state.muted ? '🔇' : '🔊'}
          </button>

          <button
            type="button"
            className="pill clickable"
            onClick={() => setAuthModalOpen(true)}
            title="云端账号"
          >
            ☁️ <strong>{session.username}</strong>
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      <div className="workspace">
        <main className="main-stage">
          {visitModalOpen ? (
            <VisitAlbumModal
              state={state}
              currentUsername={session.username}
              nowMs={effectiveNow}
              onClose={() => setVisitModalOpen(false)}
              onStateSync={(nextState) => {
                const settled = settleState(nextState, Date.now() + timeOffsetMs);
                setState(settled);
                storage.save(settled);
              }}
              onToast={showToast}
            />
          ) : (
            <>
              {activeTab === 'furnace' && (
            <>
              <div className="room-header">
                <div>
                  <div className="room-title">赫拉迪克炼卡室</div>
                  <div className="room-sub">
                    共 {levelInfo.totalSlots} 个统一炼卡槽（同时炼制 {levelInfo.maxConcurrent} 个，其余自动排队 · 炼完后点击取出）
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '7px 14px', fontSize: 12.5, flex: 'none' }}
                  onClick={() => setVisitModalOpen(true)}
                >
                  🌐 拜访其他玩家
                </button>
              </div>

              {/* UNIFIED IDENTICAL FURNACE SLOTS (NO SEPARATE QUEUE BOX!) */}
              <div className="unified-slots-grid">
                {Array.from({ length: levelInfo.totalSlots }).map((_, slotIdx) => {
                  const task = unifiedSlots[slotIdx] ?? null;

                  if (!task) {
                    return (
                      <div
                        key={slotIdx}
                        className="furnace-card idle"
                        onClick={() => {
                          setFurnaceInitialSetId(null);
                          setFurnaceModalOpen(true);
                        }}
                        style={{ cursor: 'pointer' }}
                      >
                        <div className="furnace-slot-tag">炼卡槽 {slotIdx + 1} · 空闲</div>
                        <div className="furnace-img-wrap">
                          <img src={assetUrl(ASSETS.entries.furnace)} alt="空闲槽" />
                        </div>
                        <div className="furnace-action-hint">＋ 点击投入炼卡</div>
                      </div>
                    );
                  }

                  if (task.status === 'completed') {
                    return (
                      <div
                        key={slotIdx}
                        className="furnace-card completed"
                        onClick={() => handleClaimSlot(slotIdx)}
                        style={{ cursor: 'pointer' }}
                      >
                        <div className="furnace-slot-tag" style={{ color: '#ffd700' }}>
                          炼卡槽 {slotIdx + 1} · ✨ 炼制完成
                        </div>
                        <div className="furnace-img-wrap completed-wrap">
                          <img
                            src={assetUrl(task.icon)}
                            alt={task.label}
                            style={{ objectFit: 'contain', padding: 10 }}
                          />
                        </div>
                        <div style={{ width: '100%' }}>
                          <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ffd700', marginBottom: 8 }}>
                            {task.label}
                          </div>
                          <button type="button" className="btn-primary" style={{ width: '100%', padding: '7px 10px', fontSize: 13 }}>
                            ✨ 点击取出成品
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (task.status === 'queued') {
                    return (
                      <div key={slotIdx} className="furnace-card queued">
                        <div className="furnace-slot-tag" style={{ color: '#58d1ff' }}>
                          炼卡槽 {slotIdx + 1} · ⏳ 等待炼制
                        </div>
                        <div className="furnace-img-wrap">
                          <img
                            src={assetUrl(task.icon)}
                            alt={task.label}
                            style={{ objectFit: 'contain', padding: 12, filter: 'none' }}
                          />
                        </div>
                        <div style={{ width: '100%' }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#bceeff' }}>
                            {task.label}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#9e8d74', marginTop: 4 }}>
                            预计耗时 {formatDuration(task.durationSeconds * 1000)}
                          </div>
                          <button
                            type="button"
                            className="cancel-slot-btn"
                            onClick={() => handleCancelSlot(slotIdx)}
                          >
                            ✕ 取消排队并退还材料
                          </button>
                        </div>
                      </div>
                    );
                  }

                  // status === 'running'
                  const remain = Math.max(0, (task.endsAt ?? effectiveNow) - effectiveNow);
                  const total = Math.max(1, (task.endsAt ?? effectiveNow) - (task.startedAt ?? effectiveNow));
                  const pct = Math.min(100, ((total - remain) / total) * 100);

                  return (
                    <div key={slotIdx} className="furnace-card active">
                      <div className="furnace-slot-tag" style={{ color: '#ffae42' }}>
                        炼卡槽 {slotIdx + 1} · 🔥 炼制中
                      </div>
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
                        <button
                          type="button"
                          className="cancel-slot-btn"
                          onClick={() => handleCancelSlot(slotIdx)}
                        >
                          ✕ 取消炼制并退还材料
                        </button>
                        {session.role === 'admin' && (
                          <button
                            type="button"
                            className="dev-btn"
                            style={{ marginTop: 8, width: '100%' }}
                            onClick={() => finishSingleSlot(slotIdx)}
                          >
                            ⚡ 立即完成此槽
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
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
              key={warehouseMountKey}
              state={state}
              currentUsername={session.username}
              nowMs={effectiveNow}
              initialSubTab={warehouseSubTab}
              onStateSync={(nextState) => {
                const settled = settleState(nextState, Date.now() + timeOffsetMs);
                setState(settled);
                storage.save(settled);
              }}
              onOpenTradeBoxBrowse={(itemId) => setTradeBoxBrowseItemId(itemId ?? null)}
              onToast={showToast}
              onToggleLock={(uid) => commitState(toggleRunewordLock(state, uid))}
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
              onOpenSetTree={(setId) => {
                setFurnaceInitialSetId(setId);
                setFurnaceModalOpen(true);
              }}
            />
          )}
            </>
          )}
        </main>

        {/* RIGHT RAIL: 2 MERCHANTS */}
        <aside className="merchant-rail">
          <div className="rail-heading">特殊商人</div>
          <div className="merchant-rail-list">
            <button
              type="button"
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
              type="button"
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

      {/* 16:9 CHALLENGE MODAL + SECOND-LAYER LOOT POPUP */}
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
          initialSetId={furnaceInitialSetId}
          onClose={() => {
            setFurnaceModalOpen(false);
            setFurnaceInitialSetId(null);
          }}
          onCraftSetItem={handleCraftSetItem}
          onCraftCompleteSet={handleCraftCompleteSet}
          onUpgradeRune={handleUpgradeRune}
          onCraftRuneword={handleCraftRuneword}
          onOpenTradeBoxBrowse={(itemId) => setTradeBoxBrowseItemId(itemId ?? null)}
        />
      )}

      {/* MANUAL CLAIM REWARD REVEAL POPUP */}
      {claimedPopup && (
        <div className="modal-overlay" style={{ zIndex: 150 }} onClick={() => setClaimedPopup(null)}>
          <div
            className="modal-box"
            style={{ maxWidth: 440, padding: 24, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: claimedPopup.isPerfect ? '#ffd700' : '#ffe69b', fontSize: 19, marginBottom: 12 }}>
              {claimedPopup.isPerfect ? '★ 满变极品炼成！' : '✨ 炼卡成品取出'}
            </h3>
            <div style={{ margin: '10px auto', width: 92, height: 102, background: '#090707', borderRadius: 10, border: '2px solid #d8b56c', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8 }}>
              <img src={assetUrl(claimedPopup.icon)} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#7eff7e', marginTop: 8 }}>
              {claimedPopup.title}
            </div>
            <div style={{ fontSize: 12, color: '#b49b76', marginTop: 3 }}>
              {claimedPopup.subtitle} · 经验 +{claimedPopup.xpGained} EXP
            </div>

            {claimedPopup.runewordInstance && (() => {
              const inst = claimedPopup.runewordInstance!;
              const def = RUNEWORD_BY_ID[inst.runewordId];
              const vObj = def.variants?.find((v) => v.key === inst.variantKey);
              const vars = vObj ? vObj.variables : def.variables;
              if (vars.length === 0) return null;
              return (
                <div style={{ marginTop: 12, padding: 10, borderRadius: 8, background: '#140f0c', border: '1px solid #5a4630', textAlign: 'left', fontSize: 12 }}>
                  {vars.map((v) => {
                    const val = inst.rolls[v.key];
                    const isMax = val === v.max;
                    return (
                      <div key={v.key} style={{ color: isMax ? '#ffd700' : '#e0d2ba', padding: '2px 0' }}>
                        {v.label}：<strong>{val}{v.unit}</strong>{' '}
                        <span style={{ color: '#8a7a64' }}>({v.min} ~ {v.max})</span>
                        {isMax && ' ★满'}
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {(() => {
              if (claimedPopup.kind === 'set_complete' && claimedPopup.targetId) {
                const setId = claimedPopup.targetId;
                const xpReward = getSetAlbumXp(setId);
                return (
                  <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ flex: 1 }}
                      onClick={() => {
                        handleRegisterSet(setId);
                        setClaimedPopup(null);
                        showToast(`★ 已整套入册！+${xpReward.toLocaleString()} EXP`);
                      }}
                    >
                      ★ 立即入册 (+{xpReward.toLocaleString()} EXP)
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '8px 14px' }}
                      onClick={() => setClaimedPopup(null)}
                    >
                      先放仓库
                    </button>
                  </div>
                );
              }

              if (claimedPopup.kind === 'runeword' && claimedPopup.runewordInstance) {
                const inst = claimedPopup.runewordInstance;
                const rec = state.runewordAlbum[inst.runewordId];
                const isUnregistered = !rec;
                const isNewPerfect = Boolean(
                  inst.isPerfect && rec && !rec.collection.some((c) => c.isPerfect)
                );
                if (isUnregistered || isNewPerfect) {
                  const xpReward = getRunewordAlbumXp(inst.runewordId);
                  return (
                    <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ flex: 1 }}
                        onClick={() => {
                          handleRegisterRuneword(inst.uid);
                          setClaimedPopup(null);
                          showToast(
                            `${isNewPerfect ? '★ 满变极品已入册！' : '★ 符文之语已入册！'}+${xpReward.toLocaleString()} EXP`
                          );
                        }}
                      >
                        {isNewPerfect ? '★ 极品立即入册' : '★ 立即入册'} (+{xpReward.toLocaleString()} EXP)
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '8px 14px' }}
                        onClick={() => setClaimedPopup(null)}
                      >
                        收入仓库
                      </button>
                    </div>
                  );
                }
              }

              return (
                <button
                  type="button"
                  className="btn-primary"
                  style={{ width: '100%', marginTop: 16 }}
                  onClick={() => setClaimedPopup(null)}
                >
                  收入仓库
                </button>
              );
            })()}
          </div>
        </div>
      )}

      {/* LEVEL UP & UNLOCK CELEBRATION POPUP */}
      {levelUpPopup && (
        <div
          className="modal-overlay"
          style={{ zIndex: 180 }}
          onClick={() => setLevelUpPopup(null)}
        >
          <div
            className="modal-box levelup-modal"
            style={{ maxWidth: 460, padding: 24, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 13, color: '#d8b56c', letterSpacing: 2, marginBottom: 4 }}>
              LEVEL UP
            </div>
            <h2 style={{ fontSize: 24, color: '#ffd700', marginBottom: 8 }}>
              🌟 等级提升！Lv.{levelUpPopup.fromLevel} → Lv.{levelUpPopup.toLevel}
            </h2>
            <div style={{ fontSize: 13, color: '#e8dcc8', marginBottom: 14 }}>
              当前称号：<strong style={{ color: '#ffe69b' }}>{levelInfo.title}</strong> · Bonus 概率提升至{' '}
              <strong style={{ color: '#7eff7e' }}>
                {((BALANCE.dropRates.bonusBaseChance + levelInfo.level * BALANCE.dropRates.bonusPerLevel) * 100).toFixed(1)}%
              </strong>
            </div>

            {levelUpPopup.unlocks.length > 0 && (
              <div className="unlock-box" style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#ffd700', marginBottom: 6 }}>
                  🎉 新功能与里程碑已解锁：
                </div>
                {levelUpPopup.unlocks.map((u, idx) => (
                  <div key={idx} style={{ fontSize: 12.5, color: '#e8ffe8', padding: '3px 0' }}>
                    {u}
                  </div>
                ))}
              </div>
            )}

            {levelUpPopup.rewards && (
              <div
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(18, 13, 11, 0.85)',
                  border: '1px solid #6b5234',
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#ffe69b', marginBottom: 8 }}>
                  🎁 升级奖励已自动发放：
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {levelUpPopup.rewards.towerStamina > 0 && (
                    <span className="status-mini-tag" style={{ color: '#ffb35c', borderColor: '#8d5b28' }}>
                      高塔体力 +{levelUpPopup.rewards.towerStamina}
                    </span>
                  )}
                  {levelUpPopup.rewards.cowLegs > 0 && (
                    <span className="status-mini-tag" style={{ color: '#7eff7e', borderColor: '#2d7a2d' }}>
                      牛腿 +{levelUpPopup.rewards.cowLegs}
                    </span>
                  )}
                  {levelUpPopup.rewards.honor > 0 && (
                    <span className="status-mini-tag" style={{ color: '#ffd700', borderColor: '#b38d2b' }}>
                      荣誉 +{levelUpPopup.rewards.honor}
                    </span>
                  )}
                </div>

                {levelUpPopup.rewards.runes.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                    {levelUpPopup.rewards.runes.map((r) => (
                      <div
                        key={r.runeId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '3px 7px',
                          borderRadius: 6,
                          background: '#17110e',
                          border: '1px solid #5a4630',
                          fontSize: 11.5,
                          color: '#ffb35c',
                        }}
                      >
                        <img src={assetUrl(r.icon)} alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
                        <span>{r.nameZh}</span>
                        <strong>×{r.count}</strong>
                      </div>
                    ))}
                  </div>
                )}

                {levelUpPopup.rewards.setItems.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {levelUpPopup.rewards.setItems.map((it) => (
                      <div
                        key={it.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '3px 7px',
                          borderRadius: 6,
                          background: '#101910',
                          border: '1px solid #2d7a2d',
                          fontSize: 11.5,
                          color: '#7eff7e',
                        }}
                      >
                        <img src={assetUrl(it.icon)} alt="" style={{ width: 16, height: 18, objectFit: 'contain' }} />
                        <span>{it.nameZh}</span>
                        <strong>×{it.count}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', marginTop: 16 }}
              onClick={() => setLevelUpPopup(null)}
            >
              太棒了
            </button>
          </div>
        </div>
      )}

      {/* MERCHANT MODAL */}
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
            const settled = settleState(cloudState, Date.now());
            setSession(newSession);
            setState(settled);
            storage.save(settled);
            setCloudHydrated(true);
          }}
          onLogout={() => {
            storage.clear();
            setCloudHydrated(false);
            setSession(null);
          }}
        />
      )}

      {/* NEW PLAYER ONBOARDING GUIDE */}
      {guideOpen && (
        <OnboardingModal
          onClose={() => {
            setGuideOpen(false);
            if (!state.tutorialSeen) {
              commitState({ ...state, tutorialSeen: true });
            }
          }}
        />
      )}

      {/* VERSION ANNOUNCEMENT & HISTORY MODAL */}
      {announcementOpen && (
        <AnnouncementModal
          onClose={() => setAnnouncementOpen(false)}
          onOpenTimedMerchant={() => setMerchantModalMode('timed')}
          onOpenTradeBox={() => {
            setWarehouseSubTab('set_items');
            setWarehouseMountKey((k) => k + 1);
            setActiveTab('warehouse');
          }}
        />
      )}

      {/* GLOBAL TRADE BOX BROWSER MODAL */}
      {tradeBoxBrowseItemId !== undefined && (
        <TradeBoxBrowseModal
          state={state}
          currentUsername={session.username}
          nowMs={effectiveNow}
          initialSearchItemId={tradeBoxBrowseItemId}
          onClose={() => setTradeBoxBrowseItemId(undefined)}
          onStateSync={(nextState) => {
            const settled = settleState(nextState, Date.now() + timeOffsetMs);
            setState(settled);
            storage.save(settled);
          }}
          onToast={showToast}
        />
      )}

      {/* TOP TOAST NOTIFICATION (ABOVE ALL MODALS!) */}
      {toast && (
        <div key={toast.id} className="toast-banner">
          {toast.text}
        </div>
      )}

      {/* ADMIN-ONLY DEV MODE */}
      <DevModeBar
        isAdmin={session.role === 'admin'}
        actions={devActions}
      />
    </div>
  );
};
