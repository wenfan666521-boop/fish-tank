// 拆分自 logic.js - 在线/离线事件

  // 检查并重置每日事件计数
  function resetDailyEventLimits() {
    const today = new Date().toDateString();
    if (dailyEventDate !== today) {
      dailyOnlineEventCount = 0;
      dailyOfflineEventCount = 0;
      dailyEventDate = today;
    }
  }

  // ==================== 离线奖励系统 ====================

  // ==================== 在线事件系统 ====================
  // 触发在线事件（喂鱼/摸鱼时有概率触发）
  function triggerOnlineEvent(source) {
    resetDailyEventLimits();
    if (dailyOnlineEventCount >= 5) return; // 每日上限5次

    const candidates = EVENTS.filter(e =>
      e.trigger === 'online' && e.enabled &&
      (e.source ? e.source.includes(source) : false)
    );
    if (!candidates.length) return;
    dailyOnlineEventCount++;
    
    const totalWeight = candidates.reduce((s, e) => s + (e.weight || 1), 0);
    let rand = Math.random() * totalWeight;
    for (const event of candidates) {
      rand -= (event.weight || 1);
      if (rand <= 0) {
        const entry = { ...event, triggeredAt: new Date().toISOString(), read: false };
        offlineEventLog.unshift(entry);
        if (offlineEventLog.length > EVENT_LOG_MAX) offlineEventLog.pop();
        giftCount = Math.min(giftCount + entry.reward, 9999);
        offlineStats.totalRewards += entry.reward;
        // 同步礼物芯片显示
        if (typeof updateGiftCountDisplay === 'function') updateGiftCountDisplay();
        // 右上角浮动提示
        showEventToast(entry);
        // 异步保存
        saveGameDataToDB();
        return;
      }
    }
    // 保底：从候选中随机选一个（权重最高）
    if (candidates.length > 0) {
      const event = candidates[Math.floor(Math.random() * candidates.length)];
      const entry = { ...event, triggeredAt: new Date().toISOString(), read: false };
      offlineEventLog.unshift(entry);
      if (offlineEventLog.length > EVENT_LOG_MAX) offlineEventLog.pop();
      giftCount = Math.min(giftCount + entry.reward, 9999);
      offlineStats.totalRewards += entry.reward;
      if (typeof updateGiftCountDisplay === 'function') updateGiftCountDisplay();
      showEventToast(entry);
      saveGameDataToDB();
    }
  }

  // 在线事件浮动提示
  function showEventToast(event) {
    const existing = document.getElementById('eventToast');
    if (existing) existing.remove();
    
    const toast = document.createElement('div');
    toast.id = 'eventToast';
    toast.style.cssText = 'position:fixed;top:20px;right:20px;background:linear-gradient(135deg,rgba(26,26,46,0.95),rgba(22,33,62,0.95));border:1px solid #38bdf8;border-radius:12px;padding:12px 20px;color:#fff;font-size:14px;z-index:9999;box-shadow:0 4px 20px rgba(56,189,248,0.3);display:flex;align-items:center;gap:8px;opacity:1;transition:opacity 0.5s ease;';
    toast.innerHTML = '<span style="font-size:20px;">' + event.emoji + '</span><span> +' + event.reward + ' 🎁</span>';
    
    const closeBtn = document.createElement('span');
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = 'margin-left:8px;opacity:0.5;cursor:pointer;font-size:12px;';
    closeBtn.onclick = () => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 500); };
    toast.appendChild(closeBtn);
    
    document.body.appendChild(toast);
    
    // 3秒后淡出
    setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 500); }, 3000);
  }

  // 离线奖励主入口
  function checkOfflineReward() {
    const lastVisit = localStorage.getItem('lastVisitTime');
    console.log('[离线奖励检查] lastVisitTime:', lastVisit, '| 当前时间:', Date.now());
    if (!lastVisit) {
      console.log('[离线奖励] 无lastVisitTime，跳过');
      return;
    }
    const now = Date.now();
    const elapsed = now - parseInt(lastVisit);
    const minutes = Math.floor(elapsed / 60000);
    const hours = Math.floor(minutes / 60);
    console.log('[离线奖励] 离线分钟数:', minutes, '触发门槛:', OFFLINE_MIN_TRIGGER_MINUTES);
    if (minutes < OFFLINE_MIN_TRIGGER_MINUTES) {
      console.log('[离线奖励] 未达触发门槛，跳过');
      return;
    }
    const rule = REWARD_RULES.find(r => minutes >= r.minMinutes && minutes < r.maxMinutes);
    if (!rule) {
      console.log('[离线奖励] 无匹配规则，跳过');
      return;
    }
    console.log('[离线奖励] 触发！离线', hours, '小时，', minutes, '分钟，将抽奖', rule.draws, '次');
    const offlineStart = parseInt(localStorage.getItem("lastVisitTime")) || Date.now();
    const events = performOfflineDraws(hours, minutes, rule.draws, rule.giftCap, offlineStart);
    if (events.length > 0) {
      const totalGifts = events.reduce((sum, e) => sum + e.reward, 0);
      offlineStats.totalTriggered++;
      offlineStats.totalRewards += totalGifts;
      if (events.some(e => e.tier === 'legendary')) offlineStats.legendaryCount++;
      giftCount = Math.min(giftCount + totalGifts, 9999);
      showOfflineRewardModal(events, totalGifts, offlineStart);
    }
    // 检查完毕后立即更新 lastVisitTime，避免下次刷新重复触发
    saveLastVisitTime();
    saveGameDataToDB();
  }

  // 执行多次抽奖
  function performOfflineDraws(hours, minutes, draws, giftCap, offlineStartTime) {
    resetDailyEventLimits();
    const results = [];
    const now = Date.now();
    const offlineRange = now - offlineStartTime;
    for (let i = 0; i < draws; i++) {
      if (dailyOfflineEventCount >= 4) break; // 每日离线上限4次
      const tier = selectTier();
      const event = drawSingleEvent(tier, hours, minutes, offlineStartTime, offlineRange, now);
      if (event) {
        results.push(event);
        dailyOfflineEventCount++;
      }
      if (results.reduce((s, e) => s + e.reward, 0) >= giftCap) break;
    }
    return results;
  }

  // 按概率选等级
  function selectTier() {
    const rand = Math.random() * 100;
    let cumulative = 0;
    for (const [tier, prob] of Object.entries(EVENT_TIER_PROBABILITY)) {
      cumulative += prob;
      if (rand < cumulative) return tier;
    }
    return 'common';
  }

  // 从指定等级抽一个事件（按 weight 权重）
  function drawSingleEvent(tier, hours, minutes, offlineStartTime, offlineRange, now) {
    const candidates = EVENTS.filter(e => e.trigger !== "online" &&
      e.tier === tier && e.enabled && checkUnlockCondition(e.unlockCondition, hours, minutes)
    );
    if (!candidates.length) return null;
    const totalWeight = candidates.reduce((s, e) => s + (e.weight || 1), 0);
    let rand = Math.random() * totalWeight;
    for (const event of candidates) {
      rand -= (event.weight || 1);
      if (rand <= 0) {
        const desc = event.description
          .replace(/\{hours\}/g, String(hours))
          .replace(/\{minutes\}/g, String(minutes))
          .replace(/\{fishCount\}/g, String(fishes.length))
          .replace(/\{plantCount\}/g, String(plants.length));
        const randomOffset = Math.random() * offlineRange;
        const triggeredTime = new Date(offlineStartTime + randomOffset);
        const entry = { ...event, description: desc, triggeredAt: triggeredTime.toISOString(), read: false };
        offlineEventLog.unshift(entry);
        if (offlineEventLog.length > EVENT_LOG_MAX) offlineEventLog.pop();
        return entry;
      }
    }
    return candidates[candidates.length - 1];
  }

  // 检查解锁条件
  function checkUnlockCondition(cond, hours, minutes) {
    if (!cond) return true;
    const match = cond.match(/offline>=(\d+)h/);
    if (match) return hours >= parseInt(match[1]);
    return true;
  }

  // 离线奖励弹窗（羊皮纸 + 星光时间线）
  function showOfflineRewardModal(events, totalGifts, offlineStart) {
    const elapsed = Date.now() - offlineStart;
    const totalMinutes = Math.floor(elapsed / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    const timeStr = hours > 0 ? hours + ' 小时 ' + mins + ' 分钟' : mins + ' 分钟';

    const { overlay, body, close } = paperModal({ title: '你回来了', width: 340, zClass: 'modal-overlay--high', bodyStyle: 'text-align:center;' });
    overlay.id = 'offlineRewardOverlay';

    body.innerHTML = `
      <div style="font-size:13px;color:var(--paper-ink-dim);margin-bottom:14px;">你离开了 ${timeStr}</div>
      <div style="max-height:260px;overflow-y:auto;text-align:left;margin-bottom:14px;padding-left:20px;position:relative;">
        <div style="position:absolute;left:7px;top:0;bottom:0;width:2px;background:linear-gradient(to bottom,#b8762f,#8a5a1e);border-radius:1px;"></div>
        ${events.slice().sort((a, b) => new Date(a.triggeredAt) - new Date(b.triggeredAt)).map(e => {
          const t = new Date(e.triggeredAt);
          const timeStr = t.toLocaleTimeString('zh-CN', {hour:'2-digit',minute:'2-digit'});
          return `<div style="position:relative;padding-left:18px;margin-bottom:10px;">
            <div style="position:absolute;left:-7px;top:4px;width:12px;height:12px;background:#d99a4e;border-radius:50%;border:2px solid #f6ead2;"></div>
            <div style="background:rgba(90,60,30,0.10);border-radius:10px;padding:10px 12px;border:1.5px solid rgba(138,98,56,0.3);">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:14px;color:var(--paper-ink);">${e.emoji} ${e.name}</span>
                <span style="color:#a1741c;font-size:12px;font-weight:bold;">+${e.reward} 礼物</span>
              </div>
              <div style="font-size:11px;color:var(--paper-ink-dim);margin-top:2px;">${timeStr}</div>
            </div>
          </div>`;
        }).join('')}
      </div>
      <div style="font-size:11px;color:var(--paper-ink-dim);margin-bottom:12px;">去菜单「事件日志」查看详情</div>
      <button id="offlineRewardConfirmBtn" class="paper-btn paper-btn--primary" style="padding:11px 36px;font-size:15px;border-radius:22px;">${totalGifts > 0 ? '收下礼物 ✨' : '知道了'}</button>
    `;
    document.getElementById('offlineRewardConfirmBtn').onclick = () => {
      close();
      saveGameDataToDB();
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) { close(); saveGameDataToDB(); } });
  }

  // 事件日志页面（羊皮纸手账）
  function showOfflineEventLog() {
    const existing = document.getElementById('eventLogOverlay');
    if (existing) { existing.remove(); return; }
    const unreadCount = offlineEventLog.filter(e => !e.read).length;

    const { overlay, body } = paperModal({ title: '事件日志', width: 360, zClass: 'modal-overlay--high' });
    overlay.id = 'eventLogOverlay';

    const entries = offlineEventLog.length === 0
      ? '<div style="text-align:center;color:var(--paper-ink-dim);padding:36px 0;">还没有记录</div>'
      : offlineEventLog.slice().sort((a, b) => new Date(a.triggeredAt) - new Date(b.triggeredAt)).map(e => `
          <div style="background:rgba(90,60,30,0.08);border:1.5px solid rgba(90,60,30,0.2);border-radius:12px;padding:11px 13px;margin-bottom:8px;${!e.read ? 'border-left:3px solid #b8762f;' : ''}">
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
              <span style="font-size:14px;color:var(--paper-ink);">${e.emoji} ${e.name}</span>
              <span style="font-size:11px;color:var(--paper-ink-dim);">${new Date(e.triggeredAt).toLocaleString('zh-CN')}</span>
            </div>
            <div style="font-size:13px;color:var(--paper-ink);white-space:pre-line;">${e.description}</div>
            ${e.reward > 0 ? `<div style="color:#a1741c;font-size:12px;font-weight:bold;margin-top:4px;">+${e.reward} 礼物</div>` : ''}
          </div>
        `).join('');

    body.innerHTML = `
      <div style="font-size:12px;color:var(--paper-ink-dim);margin-bottom:10px;">${unreadCount ? `<span style="background:#b8432f;color:#ffe9dd;border-radius:10px;padding:1px 8px;font-size:11px;">${unreadCount} 条未读</span>` : ''}</div>
      <div style="max-height:44vh;overflow-y:auto;">${entries}</div>
      <div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--paper-line);font-size:11px;color:var(--paper-ink-dim);text-align:center;">
        共触发 ${offlineStats.totalTriggered} 次 | 累计获得 ${offlineStats.totalRewards} 礼物 | 传说事件 ${offlineStats.legendaryCount} 次
      </div>
    `;
    markEventsAsRead();
    renderOfflineUnreadBadge();
  }

  // 标记所有事件为已读
  function markEventsAsRead() {
    offlineEventLog.forEach(e => e.read = true);
    saveGameDataToDB();
  }

  // 渲染未读红点（菜单项）
  function renderOfflineUnreadBadge() {
    const badge = document.getElementById('offlineUnreadBadge');
    if (!badge) return;
    const unread = offlineEventLog.filter(e => !e.read).length;
    badge.style.display = unread > 0 ? 'inline-block' : 'none';
    badge.textContent = unread;
  }

  // 心跳：每5分钟更新一次 lastVisitTime
  function startOfflineHeartbeat() {
    setInterval(saveLastVisitTime, 5 * 60 * 1000);
  }

  // 保存访问时间戳
  function saveLastVisitTime() {
    localStorage.setItem('lastVisitTime', Date.now().toString());
    console.log('[心跳] lastVisitTime 已更新:', localStorage.getItem('lastVisitTime'), '| 时间:', new Date().toLocaleTimeString());
  }
