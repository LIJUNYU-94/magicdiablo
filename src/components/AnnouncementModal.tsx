import React, { useState } from 'react';

export const LATEST_ANNOUNCEMENT_VERSION = 'v1.0.1';
const LAST_SHOWN_KEY = 'horadric_announcement_last_shown_at';
export const ANNOUNCEMENT_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function shouldAutoShowAnnouncement(nowMs = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(LAST_SHOWN_KEY);
    if (!raw) return true;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return true;
    return nowMs - ts >= ANNOUNCEMENT_INTERVAL_MS;
  } catch {
    return false;
  }
}

export function markAnnouncementShown(nowMs = Date.now()): void {
  try {
    localStorage.setItem(LAST_SHOWN_KEY, String(nowMs));
  } catch {
    // ignore
  }
}

interface Props {
  onClose: () => void;
  onOpenTimedMerchant: () => void;
  onOpenTradeBox: () => void;
}

interface AnnouncementEntry {
  version: string;
  date: string;
  title: string;
  isLatest?: boolean;
  sections: {
    heading: string;
    bullets: string[];
    actionLabel?: string;
    actionKind?: 'timed_merchant' | 'trade_box';
  }[];
}

const ANNOUNCEMENTS: AnnouncementEntry[] = [
  {
    version: 'v1.0.1',
    date: '2026-12-18',
    title: '版本 v1.0.1 更新公告',
    isLatest: true,
    sections: [
      {
        heading: '1. 🏪 NPC 商人收购升级',
        bullets: [
          '刷新规则：右侧上方「今日收购」每日 00:00 刷新（无限次）；下方「定时收购」每日 4 刷（08 / 12 / 16 / 20 点，每单限 1 次）。',
          '本次优化：按等级分为 1~29 / 30~59 / 60+ 级三档，收购种类更丰富、高变单绝不收满变，后期更有双高符重奖！多逛 NPC 常有意外惊喜。',
        ],
        actionLabel: '🏪 查看定时商人 →',
        actionKind: 'timed_merchant',
      },
      {
        heading: '2. 📦 新增「绿装换卡箱」',
        bullets: [
          '怎么用：仓库 → 绿装散件最上方新增 8 格换卡箱，可放入多余绿装供全服互换，也能随时逛别人箱子。',
          '规则：严格同档位 1:1 即时互换（基础 / 扩展 / 精华 / 牛魔王各自互换，布尔凯索禁换）；逛别人箱子直接用仓库里的同档卡一键换走，成交槽位锁定 5 分钟。炼卡缺件时也可直接点「去换卡箱看看」全服找卡！',
        ],
        actionLabel: '📦 查看换卡箱 →',
        actionKind: 'trade_box',
      },
    ],
  },
  {
    version: 'v1.0.0',
    date: '2026-12-16',
    title: '版本 v1.0.0 正式上线',
    sections: [
      {
        heading: '🎉 庇护所秘录正式开服',
        bullets: [
          '收录《暗黑2：狱火重生（含术士之治）》全部 34 套绿装、33 颗符文与 98 个符文之语。',
          '开放遗忘之塔、秘密奶牛关（Lv.20）、地狱熔炉（Lv.25）、赫拉迪克炼卡室、图鉴与四档荣誉勋章、全服参观他人图鉴及 Lv.2~Lv.99 升级奖励。',
        ],
      },
    ],
  },
];

export const AnnouncementModal: React.FC<Props> = ({
  onClose,
  onOpenTimedMerchant,
  onOpenTradeBox,
}) => {
  const [selectedVersion, setSelectedVersion] = useState(ANNOUNCEMENTS[0].version);
  const current = ANNOUNCEMENTS.find((a) => a.version === selectedVersion) ?? ANNOUNCEMENTS[0];

  const handleAction = (kind?: 'timed_merchant' | 'trade_box') => {
    onClose();
    if (kind === 'timed_merchant') onOpenTimedMerchant();
    else if (kind === 'trade_box') onOpenTradeBox();
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 175 }} onClick={onClose}>
      <div
        className="modal-box"
        style={{ maxWidth: 560, padding: 22, maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 18 }}>📢</span>
            <h2 style={{ fontSize: 18, color: '#ffe69b', margin: 0 }}>{current.title}</h2>
          </div>
          <button
            type="button"
            className="modal-close"
            style={{ position: 'static' }}
            onClick={onClose}
            title="关闭公告"
          >
            ✕
          </button>
        </div>

        {/* Version History Tabs */}
        <div className="fmodal-tabs" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
          {ANNOUNCEMENTS.map((a) => (
            <button
              key={a.version}
              type="button"
              className={`fmodal-tab ${selectedVersion === a.version ? 'active' : ''}`}
              onClick={() => setSelectedVersion(a.version)}
            >
              {a.version}
              {a.isLatest ? ' · 最新' : ' · 历史'}
            </button>
          ))}
          <span style={{ fontSize: 11.5, color: '#8f7d65', marginLeft: 'auto', alignSelf: 'center' }}>
            {current.date}
          </span>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {current.sections.map((sec, idx) => (
            <div
              key={idx}
              style={{
                padding: '12px 14px',
                borderRadius: 9,
                background: 'rgba(18, 13, 11, 0.88)',
                border: '1px solid #594630',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 800, color: '#ffd86b', marginBottom: 7 }}>
                {sec.heading}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {sec.bullets.map((b, bIdx) => (
                  <div
                    key={bIdx}
                    style={{ fontSize: 12.5, color: '#e2d5bf', lineHeight: 1.6, paddingLeft: 10, borderLeft: '2px solid #6b5234' }}
                  >
                    {b}
                  </div>
                ))}
              </div>
              {sec.actionLabel && sec.actionKind && (
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ padding: '6px 14px', fontSize: 12.5 }}
                    onClick={() => handleAction(sec.actionKind)}
                  >
                    {sec.actionLabel}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        <button
          type="button"
          className="btn-secondary"
          style={{ width: '100%', marginTop: 14, padding: '8px 12px' }}
          onClick={onClose}
        >
          我知道了
        </button>
      </div>
    </div>
  );
};
