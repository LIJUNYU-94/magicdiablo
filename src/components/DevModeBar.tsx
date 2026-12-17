import React, { useState } from 'react';

interface DevActions {
  finishAllFurnaces: () => void;
  refreshStaminaAndForge: () => void;
  refreshMerchantsNow: () => void;
}

interface Props {
  isAdmin: boolean;
  actions: DevActions;
}

export const DevModeBar: React.FC<Props> = ({ isAdmin, actions }) => {
  const [collapsed, setCollapsed] = useState(false);

  if (!isAdmin) return null;

  if (collapsed) {
    return (
      <div className="dev-bar" style={{ padding: '4px 10px' }}>
        <button className="dev-btn" onClick={() => setCollapsed(false)}>
          ⚡ 展开 DEV
        </button>
      </div>
    );
  }

  return (
    <div className="dev-bar">
      <span className="dev-tag">ADMIN DEV</span>
      <button className="dev-btn" onClick={actions.finishAllFurnaces}>
        ⚡ 立即完成全部炼卡
      </button>
      <button className="dev-btn" onClick={actions.refreshStaminaAndForge}>
        ⚡ 立即刷新体力与熔炉
      </button>
      <button className="dev-btn" onClick={actions.refreshMerchantsNow}>
        ⚡ 立即刷新商人周期
      </button>
      <button className="dev-btn" onClick={() => setCollapsed(true)} style={{ background: '#1a1a1a' }}>
        收起
      </button>
    </div>
  );
};
