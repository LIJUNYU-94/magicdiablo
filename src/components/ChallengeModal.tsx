import React, { useState } from 'react';
import { ASSETS, BALANCE, assetUrl } from '../core/dataLoader';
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
  onExecute: (kind: ChallengeKind, difficulty: Difficulty, times: number) => DropOutcome[];
}

const META: Record<ChallengeKind, { title: string; subtitle: string; banner: string }> = {
  cow: {
    title: '秘密奶牛关',
    subtitle: '消耗牛腿扫荡绿色装备 · 牛魔王套装专属产地',
    banner: '/assets/banners/cow_level_portal.png',
  },
  countess: {
    title: '遗忘之塔 · 女伯爵',
    subtitle: '消耗高塔体力挑战女伯爵 · 每次固定掉落 1 颗符文 + Bonus 概率',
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
  const [lastDrops, setLastDrops] = useState<DropOutcome[]>([]);
  const [rollSeq, setRollSeq] = useState(0);

  const meta = META[kind];
  const hellforgeCd = Math.max(0, state.hellforgeReadyAt - nowMs);
  const resourceLeft = kind === 'cow' ? state.cowLegs : state.towerStamina;

  const trigger = (times: number) => {
    const drops = onExecute(kind, difficulty, times);
    if (drops.length > 0) {
      setRollSeq((n) => n + 1);
      setLastDrops(drops);
    }
  };

  const bonusPct = (
    (BALANCE.dropRates.bonusBaseChance + levelInfo.level * BALANCE.dropRates.bonusPerLevel) *
    100
  ).toFixed(1);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-banner">
          <img src={meta.banner} alt={meta.title} />
          <button className="modal-close" onClick={onClose} title="关闭">
            ✕
          </button>
          <div className="modal-banner-grad">
            <h2 style={{ fontSize: 22, color: '#ffe69b', marginBottom: 4 }}>{meta.title}</h2>
            <div style={{ fontSize: 12.5, color: '#d8cbb4' }}>
              {meta.subtitle} · 当前 Bonus 概率 <strong style={{ color: '#ffdf6b' }}>{bonusPct}%</strong>
            </div>
          </div>
        </div>

        <div className="modal-body">
          {/* Difficulty Selector */}
          <div className="diff-row">
            {(['normal', 'nightmare', 'hell'] as Difficulty[]).map((d) => {
              const unlocked = levelInfo.unlockedDifficulties.includes(d);
              return (
                <button
                  key={d}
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

          {/* Action Buttons */}
          {kind === 'hellforge' ? (
            <div className="action-row">
              <button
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
            <div className="action-row">
              <button
                className="btn-primary"
                disabled={resourceLeft < 1}
                onClick={() => trigger(1)}
              >
                打 1 次（消耗 1 · 剩余 {resourceLeft}）
              </button>
              <button
                className="btn-secondary"
                disabled={resourceLeft < 5}
                onClick={() => trigger(5)}
              >
                打 5 次（消耗 5）
              </button>
            </div>
          )}

          {/* Animated Loot Drop Stage */}
          <div className="loot-stage">
            {lastDrops.length === 0 ? (
              <div style={{ color: '#8a7a64', fontSize: 13 }}>
                点击上方按钮开始挑战，战利品将在此处翻卡掉落并自动入库
              </div>
            ) : (
              lastDrops.map((drop, idx) => (
                <div
                  key={`${rollSeq}-${idx}`}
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
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

