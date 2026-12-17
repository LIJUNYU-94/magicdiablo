import React, { useState } from 'react';
import { BALANCE, assetUrl } from '../core/dataLoader';
import type { LevelInfo } from '../core/leveling';
import { formatDuration } from '../core/timeEngine';
import type { Difficulty, DropOutcome, GameState } from '../core/types';

export type ChallengeKind = 'cow' | 'countess' | 'hellforge';

interface Props {
  kind: ChallengeKind;
  state: GameState;
  levelInfo: LevelInfo;
  nowMs: number;
  onClose: () => void;
  onExecute: (
    kind: ChallengeKind,
    difficulty: Difficulty,
    times: number
  ) => { drops: DropOutcome[]; xpGained: number };
}

const META: Record<ChallengeKind, { title: string; subtitle: string; banner: string }> = {
  cow: {
    title: '秘密奶牛关',
    subtitle: '消耗牛腿扫荡绿色装备 · 牛魔王专属产地 · Bonus 65% 出符文',
    banner: '/assets/banners/cow_level_portal.png',
  },
  countess: {
    title: '遗忘之塔 · 女伯爵',
    subtitle: '消耗高塔体力挑战女伯爵 · 每次掉落 1 颗符文 + Bonus 概率',
    banner: '/assets/banners/forgotten_tower.png',
  },
  hellforge: {
    title: '地狱熔炉',
    subtitle: '每 8 小时可敲击 1 次 · Bonus 池包含除牛魔王外的全部绿装',
    banner: '/assets/banners/hellforge.png',
  },
};

const DIFF_LABELS: Record<Difficulty, { name: string; reqLv: number }> = {
  normal: { name: '普通', reqLv: 1 },
  nightmare: { name: '噩梦', reqLv: 26 },
  hell: { name: '地狱', reqLv: 51 },
};

export const ChallengeModal: React.FC<Props> = ({
  kind,
  state,
  levelInfo,
  nowMs,
  onClose,
  onExecute,
}) => {
  const highestUnlocked =
    levelInfo.unlockedDifficulties[levelInfo.unlockedDifficulties.length - 1];
  const [difficulty, setDifficulty] = useState<Difficulty>(highestUnlocked);
  // Second-layer independent loot popup!
  const [lootPopup, setLootPopup] = useState<{
    drops: DropOutcome[];
    xpGained: number;
    seq: number;
  } | null>(null);

  const meta = META[kind];
  const hellforgeCd = Math.max(0, state.hellforgeReadyAt - nowMs);
  const resourceLeft = kind === 'cow' ? state.cowLegs : state.towerStamina;

  const trigger = (times: number) => {
    const res = onExecute(kind, difficulty, times);
    if (res.drops.length > 0) {
      setLootPopup({ drops: res.drops, xpGained: res.xpGained, seq: Date.now() });
    }
  };

  const bonusPct = (
    (BALANCE.dropRates.bonusBaseChance + levelInfo.level * BALANCE.dropRates.bonusPerLevel) *
    100
  ).toFixed(1);

  return (
    <>
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal-box" onClick={(e) => e.stopPropagation()}>
          <div className="modal-banner">
            <img src={meta.banner} alt={meta.title} />
            <div className="modal-banner-grad">
              <h2 style={{ fontSize: 22, color: '#ffe69b', marginBottom: 4 }}>{meta.title}</h2>
              <div style={{ fontSize: 12.5, color: '#d8cbb4' }}>
                {meta.subtitle} · 当前 Bonus 概率{' '}
                <strong style={{ color: '#ffdf6b' }}>{bonusPct}%</strong>
              </div>
            </div>
            <button
              type="button"
              className="modal-close"
              style={{ zIndex: 5 }}
              onClick={onClose}
              title="关闭"
            >
              ✕
            </button>
          </div>

          <div className="modal-body">
            <div className="diff-row">
              {(['normal', 'nightmare', 'hell'] as Difficulty[]).map((d) => {
                const unlocked = levelInfo.unlockedDifficulties.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    className={`diff-btn ${difficulty === d ? 'active' : ''}`}
                    disabled={!unlocked}
                    onClick={() => setDifficulty(d)}
                  >
                    {DIFF_LABELS[d].name}
                    {!unlocked ? ` (Lv.${DIFF_LABELS[d].reqLv}解锁)` : ''}
                  </button>
                );
              })}
            </div>

            {kind === 'hellforge' ? (
              <div className="action-row" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={hellforgeCd > 0}
                  onClick={() => trigger(1)}
                >
                  {hellforgeCd > 0
                    ? `熔炉冷却中 · 剩余 ${formatDuration(hellforgeCd)}`
                    : '敲击地狱熔炉（立即领取）'}
                </button>
              </div>
            ) : (
              <div className="action-row" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={resourceLeft < 1}
                  onClick={() => trigger(1)}
                >
                  打 1 次（剩余 {resourceLeft}）
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={resourceLeft < 5}
                  onClick={() => trigger(5)}
                >
                  打 5 次（消耗 5）
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECOND-LAYER INDEPENDENT LOOT POPUP */}
      {lootPopup && (
        <div
          className="modal-overlay"
          style={{ zIndex: 140 }}
          onClick={() => setLootPopup(null)}
        >
          <div
            className="modal-box"
            style={{ maxWidth: 620, padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <h3 style={{ color: '#ffe69b', fontSize: 18 }}>✨ 挑战收获</h3>
                <div style={{ fontSize: 12, color: '#b49b76', marginTop: 2 }}>
                  共获得 {lootPopup.drops.length} 件战利品 · 经验 +{lootPopup.xpGained} EXP（已自动存入仓库）
                </div>
              </div>
              <button
                type="button"
                className="modal-close"
                style={{ position: 'static' }}
                onClick={() => setLootPopup(null)}
              >
                ✕
              </button>
            </div>

            <div className="loot-stage" style={{ marginBottom: 14 }}>
              {lootPopup.drops.map((drop, idx) => (
                <div
                  key={`${lootPopup.seq}-${idx}`}
                  className={`loot-card ${drop.kind} ${drop.isRare ? 'rare' : ''} ${
                    drop.isBonus ? 'bonus' : ''
                  }`}
                  style={{ animationDelay: `${idx * 75}ms` }}
                >
                  <div className="loot-card-top">
                    {drop.isBonus ? '★ BONUS' : drop.tierLabel}
                  </div>
                  <div className="loot-card-art">
                    <img src={assetUrl(drop.icon)} alt={drop.nameZh} />
                  </div>
                  <div className="loot-card-name" title={`${drop.nameZh} (${drop.nameEn})`}>
                    {drop.nameZh}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%' }}
              onClick={() => setLootPopup(null)}
            >
              收下并关闭
            </button>
          </div>
        </div>
      )}
    </>
  );
};
