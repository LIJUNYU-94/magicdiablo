import React, { useState } from 'react';
import { ASSETS, assetUrl } from '../core/dataLoader';

interface Props {
  onClose: () => void;
}

const PAGES = [
  {
    badge: '欢迎来到庇护所秘录 · 1 / 3',
    title: '这是一款什么样的游戏？',
    icon: ASSETS.ui.app_icon,
    lead: '《暗黑破坏神2》×《QQ魔法卡片》风收集养成游戏——无需刷图打怪，轻松收集、合成与集册！',
    bullets: [
      {
        label: '收集材料',
        text: '每天点一点遗忘之塔、秘密奶牛关和地狱熔炉，收获 33 种经典符文与绿色套装散件。',
      },
      {
        label: '赫拉迪克炼卡',
        text: '将低级材料投入炼卡炉，逐级合出高阶绿装、整套入册卡，以及 98 种带随机变量的符文之语。',
      },
      {
        label: '点亮卡册 & 互访',
        text: '将成品放入「图鉴」攒满 34 套绿装与 98 符文之语，冲击四档荣誉勋章，还能随时参观其他玩家的卡册！',
      },
    ],
  },
  {
    badge: '开局上手指南 · 2 / 3',
    title: '刚进游戏怎么玩？（4 步起飞）',
    icon: ASSETS.entries.furnace,
    lead: '前期节奏非常轻快，按下面 4 步很快就能升到 20 级解锁奶牛关：',
    bullets: [
      {
        label: '① 先打「高塔」女伯爵',
        text: '点击右上角「高塔」消耗体力挑战女伯爵，获取初期低级符文（#19 以下符文均支持 0 秒瞬间升级）。',
      },
      {
        label: '② 秒合初级符文之语',
        text: '点击空闲炼卡槽，在默认「✨ 当前可合成」里制作钢铁、天底、隐秘、叶子、精神、眼光等初级符文之语（仅需几秒~1 分钟即可出炉）。',
      },
      {
        label: '③ 取出成品并去「图鉴」入册',
        text: '炼完后点击槽位取出成品，看到顶部「图鉴」闪金光时点进去入册，可拿大额经验飞速升级！',
      },
      {
        label: '④ 顺手看右侧商人收购',
        text: '右侧两位商人会发布日常与限时收购单，交付闲置材料换取荣誉点（野蛮人商店可兑换布尔凯索绿装）。',
      },
    ],
  },
  {
    badge: '里程碑与终极目标 · 3 / 3',
    title: '你的庇护所收藏之路',
    icon: ASSETS.resources.honor_badge,
    lead: '随着等级提升，更多玩法、槽位与荣誉将逐步解锁：',
    bullets: [
      {
        label: 'Lv.20 / Lv.25 解锁新入口',
        text: 'Lv.20 开启「秘密奶牛关」（产出绿装与牛场 Bonus 符文），Lv.25 开启「地狱熔炉」（每 8 小时一次高阶福利）。',
      },
      {
        label: 'Lv.26 / Lv.51 进阶难度与多槽并发',
        text: '解锁噩梦与地狱难度、更多炼卡槽与并发数量，以及专属称号与高阶图鉴边框。',
      },
      {
        label: '🏅 四档荣誉勋章 & 🌐 参观他人',
        text: '收集白银、黄金、白金、钻石四档勋章（含满变极品符文之语与 Lv.99 满级），并在图鉴中点击「参观他人图鉴」欣赏全服收藏！',
      },
    ],
  },
];

export const OnboardingModal: React.FC<Props> = ({ onClose }) => {
  const [pageIdx, setPageIdx] = useState(0);
  const page = PAGES[pageIdx];
  const isLast = pageIdx === PAGES.length - 1;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box"
        style={{ maxWidth: 540, padding: 24 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              color: '#ffd86b',
              padding: '2px 9px',
              borderRadius: 999,
              background: 'rgba(255, 216, 107, 0.14)',
              border: '1px solid rgba(255, 216, 107, 0.4)',
            }}
          >
            {page.badge}
          </span>
          <button
            type="button"
            className="modal-close"
            style={{ position: 'static' }}
            onClick={onClose}
            title="跳过指引"
          >
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
          <img
            src={assetUrl(page.icon)}
            alt=""
            style={{
              width: 56,
              height: 56,
              borderRadius: 10,
              border: '1.5px solid #d8b56c',
              objectFit: 'cover',
              flexShrink: 0,
            }}
          />
          <div>
            <h2 style={{ fontSize: 19, color: '#ffe69b', margin: 0 }}>{page.title}</h2>
            <div style={{ fontSize: 12.5, color: '#cfc0a6', marginTop: 4, lineHeight: 1.5 }}>
              {page.lead}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
          {page.bullets.map((b, idx) => (
            <div
              key={idx}
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: 'rgba(18, 13, 11, 0.85)',
                border: '1px solid #4a3928',
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: '#7eff7e', marginBottom: 3 }}>
                {b.label}
              </div>
              <div style={{ fontSize: 12, color: '#dfd2bc', lineHeight: 1.55 }}>{b.text}</div>
            </div>
          ))}
        </div>

        {/* Step dots + controls */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {PAGES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setPageIdx(i)}
                style={{
                  width: i === pageIdx ? 22 : 8,
                  height: 8,
                  borderRadius: 999,
                  border: 'none',
                  background: i === pageIdx ? '#ffd86b' : '#4d3c2a',
                  cursor: 'pointer',
                  transition: 'width 0.18s ease',
                }}
                aria-label={`第 ${i + 1} 页`}
              />
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            {pageIdx > 0 ? (
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '7px 14px', fontSize: 12.5 }}
                onClick={() => setPageIdx((p) => p - 1)}
              >
                上一步
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '7px 14px', fontSize: 12.5 }}
                onClick={onClose}
              >
                跳过
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '7px 18px', fontSize: 12.5 }}
                onClick={() => setPageIdx((p) => p + 1)}
              >
                下一步 →
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '7px 18px', fontSize: 12.5 }}
                onClick={onClose}
              >
                开始冒险！
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
