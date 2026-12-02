// 核心初始化 + 读档恢复 + UI管理 + 鱼缸切换

  // 初始化 (优化版本 - 快速装配：先出 UI，再异步读档)
  async function init() {
    console.log('[init] 开始初始化...');
    const startTime = Date.now();

    try {
      updateTankTitle();
      attemptLoadInitialState().finally(() => {
        console.log('[init] 数据加载阶段结束:', Date.now() - startTime, 'ms');
      });

      // 优化: 延迟启动定时器，避免初始化阻塞
      setTimeout(() => {
        initMarineSnow();
        setInterval(generateBubble, 2000);
        setInterval(updateFishPositions, 100);
        setInterval(updateAddFishButton, 1000);
        setInterval(updateFeedFishButton, 1000);
        setInterval(schedulePlantGenerate, 1000);
        updateAddFishButton();
        updateFeedFishButton();
        schedulePlantGenerate();
      }, 100);

      resetDailyEventLimits();

      // 优化: 延迟初始化音乐和重力感应
      setTimeout(() => {
        initBackgroundMusic();
        if (gravityEnabled) {
          initGravitySensor();
        }
      }, 300);

      initSwipeGesture();

      // 优化: 增加离线奖励检查的延迟
      console.log('[init] 计划 1200ms 后执行 checkOfflineReward');
      setTimeout(checkOfflineReward, 1200);

      console.log('[init] 计划 2000ms 后执行 startOfflineHeartbeat');
      setTimeout(() => {
        console.log('[init] 开始执行 startOfflineHeartbeat');
        startOfflineHeartbeat();
      }, 2000);

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          console.log('[可见性] 页面重新可见，触发离线奖励检查');
          checkOfflineReward();
        }
      });

      console.log('[init] 初始化完成:', Date.now() - startTime, 'ms');
    } catch (err) {
      console.error('[init] 严重错误:', err);
    }
  }

  // ==================== 读档 ====================

  // 读档并恢复界面。失败时进入 'failed'：显示横幅并禁止写入，避免空状态覆盖真实存档
  async function attemptLoadInitialState() {
    try {
      await loadInitialState();
    } catch (err) {
      console.error('[init] 数据加载失败:', err);
      storageState = 'failed';
      currentTankName = '我的鱼缸';
      updateTankTitle();
      showStorageBanner('failed');
    }
  }

  async function loadInitialState() {
    if (!db) await safeInitDB();

    if (storageState === 'degraded') {
      // IndexedDB 打不开：尝试从 localStorage 备份恢复（只有当前鱼缸的数据）
      let fallback = null;
      try {
        fallback = JSON.parse(localStorage.getItem(FALLBACK_KEY) || 'null');
      } catch (e) {
        console.warn('[init] localStorage 备份损坏，忽略:', e);
      }
      currentTankName = '我的鱼缸';
      if (fallback) applyGameData(fallback, true);
      updateTankTitle();
      showStorageBanner('degraded');
      return;
    }

    // 全局数据与鱼缸列表互不依赖，并行读取；任一失败都会 reject
    const [dbData, loadedTanks] = await Promise.all([loadGameDataFromDB(), loadAllTanks()]);
    tanks = loadedTanks;

    if (tanks.length === 0) {
      // 没有鱼缸（首次运行），创建默认鱼缸
      const now = Date.now();
      const defaultTank = {
        id: 'default',
        name: '我的鱼缸',
        fishes: [],
        plants: [],
        lastAddFishTime: 0,
        lastFeedFishTime: 0,
        nextPlantGenerateTime: now + Math.random() * 20 * 1000,
        createdAt: now,
        lastFishId: 0
      };
      await saveTankData('default', defaultTank);
      tanks = [defaultTank];
    }

    // 先加载全局数据（得到正确的 currentTankId）
    if (dbData) {
      applyGameData(dbData, false);
    }

    // 当前鱼缸不存在（被删/存档损坏）时回退到第一个
    if (!tanks.some(t => t.id === currentTankId)) {
      currentTankId = tanks[0].id;
    }

    const tankData = await loadTankData(currentTankId);
    console.log('[init] 加载目标缸数据:', currentTankId, 'fishes数量:', (tankData?.fishes || []).length);
    applyTankData(tankData);
    // 读档前标题是用默认名画的，这里按真实缸名重画
    updateTankTitle();

    // 优化: 延迟加载背景，不影响初始装配
    setTimeout(async () => {
      const bgUrl = await loadBackgroundFromDB();
      if (bgUrl) setTankBackground(bgUrl, false);
    }, 200);

    hideStorageBanner();
  }

  // 横幅上的「重试」
  async function retryLoadInitialState() {
    const btn = document.querySelector('#storageBanner button');
    if (btn) { btn.disabled = true; btn.textContent = '重试中…'; }
    storageState = 'ok'; // loadInitialState 里打不开库会重新置为 degraded
    await attemptLoadInitialState();
  }

  // 存储异常横幅：插在 .app-container 顶部把内容往下顶（不遮挡标题和菜单），直到状态恢复
  function showStorageBanner(kind) {
    hideStorageBanner();
    const banner = document.createElement('div');
    banner.id = 'storageBanner';
    banner.className = 'storage-banner';

    const text = document.createElement('span');
    text.textContent = kind === 'failed'
      ? '⚠️ 存档读取失败，为保护数据本次不会保存任何改动'
      : '⚠️ 数据库不可用，改动暂存本地，可能丢失';
    banner.appendChild(text);

    if (kind === 'failed') {
      const retry = document.createElement('button');
      retry.className = 'storage-banner__btn';
      retry.textContent = '重试';
      retry.onclick = retryLoadInitialState;
      banner.appendChild(retry);
    }

    document.querySelector('.app-container').prepend(banner);
  }

  function hideStorageBanner() {
    document.getElementById('storageBanner')?.remove();
  }

  // 保存百炼 AI 密钥（设置面板调用）
  function saveAIKey() {
    const input = document.getElementById('aiKeyInput');
    if (!input) return;
    const val = input.value.trim();
    if (val) {
      localStorage.setItem('fishTankAIKey', val);
      showToast('🔑 AI 密钥已保存');
    } else {
      localStorage.removeItem('fishTankAIKey');
      showToast('🔑 已清除，将使用本地匹配');
    }
  }

  function initBackgroundMusic() {
    // 背景音乐放在 assets/audio/ 下，文件缺失时静默失败，不报错
    bgAudio = new Audio('assets/audio/aquarium-piano-slow.mp3');
    bgAudio.loop = true;
    bgAudio.volume = 0.3;
    bgAudio.addEventListener('error', () => { /* 音乐文件缺失，忽略 */ });
    if (bgMusicEnabled) { bgAudio.muted = false; bgAudio.play().catch(() => {}); } else { bgAudio.muted = true; }
  }

  function toggleBackgroundMusic() {
    bgMusicEnabled = !bgMusicEnabled;
    if (bgAudio) { bgMusicEnabled ? bgAudio.play().catch(() => {}) : bgAudio.pause(); }
    saveGameDataToDB();
    showSettingsPanel();
  }

  // 全屏切换函数（使用浏览器 Fullscreen API，避免依赖不存在的页面）
  function toggleFullscreen() {
    const el = document.documentElement;
    const requestFs = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    const exitFs = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    try {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        if (requestFs) requestFs.call(el).catch(() => {});
      } else if (exitFs) {
        exitFs.call(document).catch(() => {});
      }
    } catch (e) {
      showToast('当前环境不支持全屏');
    }
  }

  // 海雪（marine snow）：深海氛围的标志性微粒，随机分布后靠 CSS 动画循环
  function initMarineSnow() {
    const tank = document.getElementById('tankWater');
    if (!tank || document.getElementById('marineSnow')) return;
    const layer = document.createElement('div');
    layer.id = 'marineSnow';
    layer.className = 'tank-snow';
    for (let i = 0; i < 26; i++) {
      const flake = document.createElement('span');
      flake.className = 'snowflake';
      flake.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
      flake.style.setProperty('--s', (1.5 + Math.random() * 2.5).toFixed(1) + 'px');
      flake.style.setProperty('--d', Math.round(18 + Math.random() * 26) + 's');
      flake.style.setProperty('--delay', '-' + (Math.random() * 44).toFixed(1) + 's'); // 负延迟让开场就是满屏雪
      flake.style.setProperty('--o', (0.15 + Math.random() * 0.45).toFixed(2));
      flake.style.setProperty('--sway', Math.round(-60 + Math.random() * 120) + 'px');
      layer.appendChild(flake);
    }
    tank.appendChild(layer);
  }

  // 滑动切换鱼缸手势
  function initSwipeGesture() {
    const tankArea = document.querySelector('.app-container');
    let startX = 0;
    let startY = 0;
    const SWIPE_THRESHOLD = 80; // 滑动触发阈值

    tankArea.addEventListener('touchstart', (e) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });

    tankArea.addEventListener('touchend', async (e) => {
      const endX = e.changedTouches[0].clientX;
      const endY = e.changedTouches[0].clientY;
      const deltaX = endX - startX;
      const deltaY = endY - startY;

      // 只处理水平滑动，且垂直滑动距离不超过水平的一半
      if (Math.abs(deltaX) > Math.abs(deltaY) * 2 && Math.abs(deltaX) > SWIPE_THRESHOLD) {
        const currentIndex = tanks.findIndex(t => t.id === currentTankId);
        if (currentIndex === -1) return;

        let targetIndex;
        if (deltaX > 0) {
          // 向右滑 → 上一个鱼缸
          targetIndex = currentIndex - 1;
          if (targetIndex < 0) targetIndex = tanks.length - 1;
        } else {
          // 向左滑 → 下一个鱼缸
          targetIndex = currentIndex + 1;
          if (targetIndex >= tanks.length) targetIndex = 0;
        }

        if (tanks[targetIndex]) {
          await switchTank(tanks[targetIndex].id);
        }
      }
    }, { passive: true });
  }

  // 渲染所有鱼和植物
  function renderFishesAndPlants() {
    const tank = document.getElementById('tankWater');
    // 清空现有鱼和植物（保留计数器和提示元素）
    tank.querySelectorAll('.fish').forEach(el => el.remove());
    tank.querySelectorAll('.plant').forEach(el => el.remove());

    // 更新鱼数量显示
    updateFishCount();

    // 渲染鱼
    fishes.forEach(fish => tank.appendChild(buildFishEl(fish)));

    // 渲染植物
    plants.forEach(plant => {
      const plantEl = document.createElement('div');
      plantEl.className = 'plant';
      plantEl.textContent = plant.type;
      plantEl.style.left = plant.x + 'px';
      plantEl.style.bottom = '10px';
      plantEl.style.fontSize = '24px';
      plantEl.style.position = 'absolute';
      plantEl.style.cursor = 'pointer';
      plantEl.style.transition = 'transform 0.2s';
      plantEl.id = plant.id;
      plantEl.onclick = () => collectPlant(plant.id);
      tank.appendChild(plantEl);
    });
  }

  // 把鱼缸数据应用到全局状态并重新渲染（init 与 switchTank 共用）
  function applyTankData(tankData) {
    currentTankId = tankData.id;
    currentTankName = tankData.name;
    currentTankCreatedAt = tankData.createdAt;
    fishes = (tankData.fishes || []).filter(f => f && typeof f === 'object');
    plants = [];
    lastAddFishTime = tankData.lastAddFishTime || 0;
    lastFeedFishTime = tankData.lastFeedFishTime || 0;
    nextPlantGenerateTime = tankData.nextPlantGenerateTime || Date.now();
    fishIdCounter = tankData.lastFishId || 0;
    if (fishes.length > 0 && fishIdCounter === 0) {
      const maxId = Math.max(...fishes.map(f => {
        const match = String(f.id).match(/fish-(\d+)/);
        return match ? parseInt(match[1]) + 1 : 0;
      }));
      fishIdCounter = Math.max(fishIdCounter, maxId);
    }
    // 非法 id 的鱼重新编号（导入档可被篡改，而 id 会被拼进 onclick）
    fishes.forEach(f => { if (!isSafeId(f.id)) f.id = 'fish-' + (fishIdCounter++); });

    // 上一缸的鱼饵/投喂模式不跟着带过来
    if (isFeedingMode) exitFeedingMode();

    renderFishesAndPlants();
  }

  // 更新鱼缸标题
  function updateTankTitle() {
    const titleEl = document.getElementById('tankTitle');
    if (titleEl) {
      titleEl.innerHTML = `🐠 ${escapeHtml(currentTankName)} <span onclick="event.stopPropagation();showTankSelector()" id="tankCountBadge" style="font-size:12px;opacity:0.7;margin-left:8px;cursor:pointer;padding:4px 8px;background:rgba(255,255,255,0.1);border-radius:12px;">切换鱼缸</span> <span id="devHint" style="font-size:12px;opacity:0;"></span>`;
    }
  }

  // 显示鱼缸选择器
  // 列表用 DOM API 构建：鱼缸名来自用户/导入档，不能拼进 innerHTML 或 onclick 字符串
  function showTankSelector() {
    if (storageState !== 'ok') {
      showToast('数据库不可用，暂时无法管理鱼缸');
      return;
    }

    loadAllTanks().then(allTanks => {
      tanks = allTanks;
      updateTankTitle();

      const overlay = document.createElement('div');
      overlay.id = 'tankSelectorOverlay';
      overlay.className = 'modal-overlay';
      overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

      const panel = document.createElement('div');
      panel.style.cssText = 'background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:30px;border-radius:20px;color:#fff;width:350px;max-height:80vh;overflow-y:auto;';

      const makeButton = (label, cssText, onclick) => {
        const btn = document.createElement('button');
        btn.style.cssText = cssText;
        btn.textContent = label;
        btn.onclick = onclick;
        return btn;
      };
      const smallBtnCss = (bg, color) => `padding:6px 12px;border:none;border-radius:8px;background:${bg};color:${color};cursor:pointer;font-size:12px;`;
      const bigBtnCss = (bg) => `flex:1;padding:12px;border:none;border-radius:10px;background:${bg};color:#fff;cursor:pointer;font-size:14px;`;

      const title = document.createElement('div');
      title.style.cssText = 'font-size:20px;font-weight:bold;margin-bottom:20px;text-align:center;';
      title.textContent = '🐠 鱼缸列表';
      panel.appendChild(title);

      const list = document.createElement('div');
      list.style.cssText = 'display:flex;flex-direction:column;gap:10px;margin-bottom:20px;';

      tanks.forEach(tank => {
        const isCurrent = tank.id === currentTankId;
        const fishCount = tank.fishes?.length || 0;
        const createdAt = new Date(tank.createdAt).toLocaleDateString();

        const card = document.createElement('div');
        card.style.cssText = `padding:15px;border-radius:12px;background:${isCurrent ? 'rgba(102,126,234,0.3)' : 'rgba(255,255,255,0.1)'};margin-bottom:10px;border:${isCurrent ? '2px solid #667eea' : '2px solid transparent'};`;

        const head = document.createElement('div');
        head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;cursor:pointer;';
        head.onclick = () => switchTank(tank.id);

        const name = document.createElement('span');
        name.style.cssText = 'font-weight:bold;font-size:16px;';
        name.textContent = `${isCurrent ? '📍 ' : ''}${tank.name ?? '未命名鱼缸'}`;

        const count = document.createElement('span');
        count.style.cssText = 'font-size:12px;opacity:0.7;';
        count.textContent = `🐟 ${fishCount} 条鱼`;

        head.appendChild(name);
        head.appendChild(count);

        const created = document.createElement('div');
        created.style.cssText = 'font-size:11px;opacity:0.5;margin-top:5px;margin-bottom:10px;';
        created.textContent = `创建于 ${createdAt}`;

        const actions = document.createElement('div');
        actions.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';
        actions.appendChild(makeButton('✏️ 重命名', smallBtnCss('rgba(255,255,255,0.15)', '#fff'), () => showRenameTankPanel(tank.id)));
        if (tanks.length > 1) {
          actions.appendChild(makeButton('🗑️ 删除', smallBtnCss('rgba(255,107,107,0.3)', '#ff6b6b'), () => showDeleteTankConfirm(tank.id)));
        }

        card.appendChild(head);
        card.appendChild(created);
        card.appendChild(actions);
        list.appendChild(card);
      });

      panel.appendChild(list);

      const footer = document.createElement('div');
      footer.style.cssText = 'display:flex;gap:10px;';
      footer.appendChild(makeButton('➕ 新建鱼缸', bigBtnCss('linear-gradient(135deg,#0ea5e9 0%,#0369a1 100%)'), () => showCreateTankPanel()));
      footer.appendChild(makeButton('关闭', bigBtnCss('rgba(255,255,255,0.1)'), () => overlay.remove()));
      panel.appendChild(footer);

      overlay.appendChild(panel);
      document.body.appendChild(overlay);
    }).catch(err => {
      console.error('[showTankSelector] 读取鱼缸列表失败:', err);
      showToast('读取鱼缸列表失败');
    });
  }

  // 显示重命名鱼缸弹窗
  function showRenameTankPanel(tankId) {
    const tank = tanks.find(t => t.id === tankId);
    if (!tank) return;

    document.getElementById('tankSelectorOverlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'renameTankOverlay';
    overlay.className = 'modal-overlay modal-overlay--top';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    const panel = document.createElement('div');
    panel.style.cssText = 'background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:30px;border-radius:20px;color:#fff;width:350px;';

    panel.innerHTML = `
      <div style="font-size:20px;font-weight:bold;margin-bottom:20px;text-align:center;">✏️ 重命名鱼缸</div>
      <div style="font-size:14px;opacity:0.7;margin-bottom:15px;text-align:center;">当前名称：${escapeHtml(tank.name)}</div>
      <input type="text" id="renameTankName" placeholder="请输入新的鱼缸名称" value="${escapeHtml(tank.name)}" style="width:100%;padding:15px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;margin-bottom:20px;font-size:14px;" />
      <div style="display:flex;gap:10px;">
        <button onclick="renameTank('${tankId}')" style="flex:1;padding:12px;border:none;border-radius:10px;background:linear-gradient(135deg,#0ea5e9 0%,#0369a1 100%);color:#fff;cursor:pointer;font-size:14px;">确认</button>
        <button onclick="document.getElementById('renameTankOverlay').remove();showTankSelector();" style="flex:1;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">取消</button>
      </div>
    `;

    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    document.getElementById('renameTankName').focus();
    document.getElementById('renameTankName').select();
  }

  // 显示删除鱼缸确认弹窗
  function showDeleteTankConfirm(tankId) {
    if (tanks.length <= 1) {
      showToast('至少需要保留一个鱼缸！');
      return;
    }

    const tank = tanks.find(t => t.id === tankId);
    if (!tank) return;

    document.getElementById('tankSelectorOverlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'deleteTankOverlay';
    overlay.className = 'modal-overlay modal-overlay--top';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    const panel = document.createElement('div');
    panel.style.cssText = 'background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:30px;border-radius:20px;color:#fff;width:350px;';

    panel.innerHTML = `
      <div style="font-size:20px;font-weight:bold;margin-bottom:20px;text-align:center;">🗑️ 确认删除</div>
      <div style="font-size:14px;text-align:center;margin-bottom:20px;line-height:1.6;">
        确定要删除鱼缸「<span style="color:#667eea;font-weight:bold;">${escapeHtml(tank.name)}</span>」吗？<br>
        <span style="color:#ff6b6b;opacity:0.8;">该鱼缸中的 ${tank.fishes?.length || 0} 条鱼将永久丢失！</span>
      </div>
      <div style="display:flex;gap:10px;">
        <button onclick="executeDeleteTank('${tankId}')" style="flex:1;padding:12px;border:none;border-radius:10px;background:#ff6b6b;color:#fff;cursor:pointer;font-size:14px;">确认删除</button>
        <button onclick="document.getElementById('deleteTankOverlay').remove();showTankSelector();" style="flex:1;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">取消</button>
      </div>
    `;

    overlay.appendChild(panel);
    document.body.appendChild(overlay);
  }

  // 显示新建鱼缸弹窗
  function showCreateTankPanel() {
    document.getElementById('tankSelectorOverlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'createTankOverlay';
    overlay.className = 'modal-overlay modal-overlay--top';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    const panel = document.createElement('div');
    panel.style.cssText = 'background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:30px;border-radius:20px;color:#fff;width:350px;';

    panel.innerHTML = `
      <div style="font-size:20px;font-weight:bold;margin-bottom:20px;text-align:center;">🐠 新建鱼缸</div>
      <input type="text" id="newTankName" placeholder="请输入鱼缸名称" value="鱼缸 ${tanks.length + 1}" style="width:100%;padding:15px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;margin-bottom:20px;font-size:14px;" />
      <div style="display:flex;gap:10px;">
        <button onclick="createNewTank()" style="flex:1;padding:12px;border:none;border-radius:10px;background:linear-gradient(135deg,#0ea5e9 0%,#0369a1 100%);color:#fff;cursor:pointer;font-size:14px;">创建</button>
        <button onclick="document.getElementById('createTankOverlay').remove();showTankSelector();" style="flex:1;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">取消</button>
      </div>
    `;

    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    document.getElementById('newTankName').focus();
    document.getElementById('newTankName').select();
  }

  // 切换鱼缸
  // opts.skipSave: 跳过"保存当前缸"这一步。删除当前缸后切换时必须跳过，否则会把它写回去
  async function switchTank(tankId, { isNew = false, skipSave = false } = {}) {
    if (tankId === currentTankId) return;
    console.log('[switchTank] 开始切换，当前缸:', currentTankId, '-> 目标缸:', tankId, '当前fishes数量:', fishes.length);
    if (!skipSave) {
      await saveGameDataToDB();
      console.log('[switchTank] 保存完成');
    }

    let tankData = null;
    try {
      tankData = await loadTankData(tankId);
    } catch (err) {
      console.error('[switchTank] 读取目标鱼缸失败:', err);
      showToast('切换失败：读取鱼缸数据出错');
    }

    if (tankData) {
      applyTankData(tankData);
      updateTankTitle();
      updateAddFishButton();
      updateFeedFishButton();
      if (isNew) {
        resetTankBackground(false);
      } else {
        const bgUrl = await loadBackgroundFromDB();
        setTankBackground(bgUrl, false);
      }
    }
    document.getElementById('tankSelectorOverlay')?.remove();
  }

  // 重命名鱼缸
  async function renameTank(tankId) {
    const newName = document.getElementById('renameTankName').value.trim();
    if (!newName) return;
    const tank = tanks.find(t => t.id === tankId);
    if (!tank) return;
    tank.name = newName;
    await saveTankData(tankId, tank);
    if (tankId === currentTankId) {
      currentTankName = newName;
      updateTankTitle();
    }
    document.getElementById('renameTankOverlay')?.remove();
    tanks = await loadAllTanks();
    showTankSelector();
  }

  // 执行删除鱼缸
  async function executeDeleteTank(tankId) {
    document.getElementById('deleteTankOverlay')?.remove();
    const wasCurrent = tankId === currentTankId;
    try {
      await deleteTank(tankId);
      tanks = await loadAllTanks();
    } catch (err) {
      console.error('[executeDeleteTank] 删除鱼缸失败:', err);
      showToast('删除失败，请重试');
      return;
    }
    if (wasCurrent && tanks.length > 0) {
      // 刚删的就是当前缸：切换时不能再保存，否则会把它写回库里
      await switchTank(tanks[0].id, { skipSave: true });
    }
    updateTankTitle();
    showTankSelector();
  }

  // 创建新鱼缸
  async function createNewTank() {
    const tankName = document.getElementById('newTankName').value.trim();
    if (!tankName) return;
    document.getElementById('createTankOverlay')?.remove();
    const now = Date.now();
    const tankId = 'tank_' + now;
    const newTank = {
      id: tankId,
      name: tankName,
      fishes: [],
      plants: [],
      lastAddFishTime: 0,
      lastFeedFishTime: 0,
      nextPlantGenerateTime: now + Math.random() * 20 * 1000,
      createdAt: now,
      lastFishId: 0
    };
    await saveTankData(tankId, newTank);
    await switchTank(tankId, { isNew: true });
    tanks = await loadAllTanks();
    updateTankTitle();
  }

  // 显示背景设置面板
  function showBackgroundPanel() {
    const existing = document.getElementById('backgroundPanelOverlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'backgroundPanelOverlay';
    overlay.className = 'modal-overlay';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    const panel = document.createElement('div');
    panel.style.cssText = 'background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:30px;border-radius:20px;color:#fff;width:320px;text-align:center;';
    panel.innerHTML = `
      <div style="font-size:24px;margin-bottom:20px;">🖼️ 鱼缸背景</div>
      <input type="file" id="bgFileInput" accept="image/*" style="display:none;" onchange="handleBackgroundUpload(this.files[0])">
      <button onclick="document.getElementById('bgFileInput').click()" style="width:100%;padding:12px;border:none;border-radius:10px;background:linear-gradient(135deg,#0ea5e9 0%,#0369a1 100%);color:#fff;cursor:pointer;font-size:14px;margin-bottom:10px;">📤 上传背景图片</button>
      <button onclick="resetTankBackground()" style="width:100%;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;margin-bottom:10px;">🔄 恢复默认背景</button>
      <button onclick="document.getElementById('backgroundPanelOverlay').remove()" style="width:100%;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">关闭</button>
    `;

    overlay.appendChild(panel);
    document.body.appendChild(overlay);
  }

  // 处理背景图片上传
  function handleBackgroundUpload(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      setTankBackground(e.target.result, true);
      document.getElementById('backgroundPanelOverlay')?.remove();
    };
    reader.readAsDataURL(file);
  }

  // 设置鱼缸背景 (url: 图片URL, saveToDB: 是否保存到数据库)
  function setTankBackground(url, saveToDB = false) {
    const tank = document.getElementById('fishTank');
    if (url) {
      tank.style.backgroundImage = `url('${url}')`;
      tank.style.backgroundSize = 'cover';
      tank.style.backgroundPosition = 'center center';
      tank.style.backgroundRepeat = 'no-repeat';
      tank.classList.add('has-background');
      if (saveToDB && url.startsWith('data:')) saveBackgroundToDB(url).catch(err => console.error('saveBackgroundToDB 失败:', err));
    } else {
      // 重置为默认背景
      tank.style.backgroundImage = '';
      tank.classList.remove('has-background');
    }
  }

  // 重置鱼缸背景为默认
  function resetTankBackground(showMessage = true) {
    setTankBackground(null, false); // 不保存到DB，保存操作下面单独处理
    // 从数据库删除当前鱼缸的背景
    if (db) {
      const transaction = db.transaction(['tankBackgrounds'], 'readwrite');
      transaction.objectStore('tankBackgrounds').delete(currentTankId);
    }
    document.getElementById('backgroundPanelOverlay')?.remove();
    if (showMessage) {
      showToast('🔄 已恢复默认背景');
    }
  }

  // 显示菜单
  function showMenu() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    overlay.innerHTML = '<div style="position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:30px;border-radius:20px;color:#fff;width:280px;box-shadow:0 15px 50px rgba(0,0,0,0.5);">' +
      '<div style="text-align:center;font-size:18px;font-weight:bold;margin-bottom:20px;">☰ 菜单</div>' +
      '<div style="display:flex;flex-direction:column;gap:10px;">' +
      '<button onclick="showAchievements();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">🏆 成就列表</button>' +
      '<button onclick="showOfflineEventLog();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;position:relative;">📜 事件日志 <span id="offlineUnreadBadge" style="display:none;background:red;border-radius:10px;padding:2px 6px;font-size:11px;vertical-align:middle;"></span></button>' +
      '<button onclick="showCollectionList();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">📋 收藏列表</button>' +
      '<button onclick="if(window.KLE_ITEMS){KLE_ITEMS.togglePanel();}this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">🎒 寻物任务</button>' +
      '<button onclick="cleanTank();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">🧹 清理鱼缸</button>' +
      '<button onclick="showSavePanel();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">📦 存档管理</button>' +
      '<button onclick="showSettingsPanel();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">⚙️ 设置</button>' +
      '</div>' +
      '<button onclick="this.parentNode.parentNode.remove()" style="margin-top:20px;width:100%;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">关闭</button>' +
      '</div>';

    document.body.appendChild(overlay);
    // 菜单是每次新建的，未读红点要在这里渲染
    renderOfflineUnreadBadge();
  }

  // 显示设置面板
  function showSettingsPanel() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay modal-overlay--top';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    overlay.innerHTML = '<div style="background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:30px;border-radius:20px;color:#fff;width:300px;box-shadow:0 15px 50px rgba(0,0,0,0.5);">' +
      '<div style="text-align:center;font-size:18px;font-weight:bold;margin-bottom:20px;">⚙️ 设置</div>' +
      '<div style="display:flex;flex-direction:column;gap:10px;">' +
      '<button onclick="toggleFullscreen();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">🖥️ 全屏模式</button>' +
      '<button onclick="showTankSelector();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">🐠 鱼缸管理</button>' +
      '<button onclick="showBackgroundPanel();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">🖼️ 背景设置</button>' +
      '<button onclick="toggleBackgroundMusic();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">🎵 背景音乐 ' + (bgMusicEnabled ? 'ON' : 'OFF') + '</button>' +
      '<button onclick="toggleGravity();this.parentNode.parentNode.parentNode.remove();" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">🧭 重力感应 ' + (gravityEnabled ? 'ON' : 'OFF') + '</button>' +
      '<div style="padding:12px;background:rgba(255,255,255,0.05);border-radius:10px;">' +
      '<div style="font-size:12px;margin-bottom:8px;">🎚️ 灵敏度: <span id="sensitivityValue">' + gravitySensitivity.toFixed(1) + '</span></div>' +
      // oninput 只更新显示；松手时（onchange）才保存，避免拖动过程中连续写库
      '<input type="range" min="0.1" max="1.0" step="0.1" value="' + gravitySensitivity + '" oninput="setGravitySensitivity(this.value)" onchange="saveGameDataToDB()" style="width:100%;height:6px;cursor:pointer;">' +
      '</div>' +
      '</div>' +
      '<div style="padding:12px;background:rgba(255,255,255,0.05);border-radius:10px;text-align:left;">' +
      '<div style="font-size:12px;margin-bottom:8px;">🔑 百炼 AI 密钥（选填）</div>' +
      '<input type="password" id="aiKeyInput" placeholder="留空则使用本地匹配" value="' + escapeHtml(localStorage.getItem('fishTankAIKey') || '') + '" style="width:100%;padding:8px;border:none;border-radius:8px;background:rgba(255,255,255,0.1);color:#fff;font-size:12px;box-sizing:border-box;">' +
      '<button onclick="saveAIKey()" style="margin-top:8px;width:100%;padding:8px;border:none;border-radius:8px;background:rgba(255,255,255,0.15);color:#fff;cursor:pointer;font-size:12px;">保存密钥</button>' +
      '</div>' +
      '<button onclick="this.parentNode.parentNode.remove()" style="margin-top:20px;width:100%;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">关闭</button>' +
      '</div>';

    document.body.appendChild(overlay);
  }

  // 显示收藏列表
  function showCollectionList() {
    const collectedFish = fishes.filter(f => f.collected);

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    let listHTML = '';
    if (collectedFish.length === 0) {
      listHTML = '<div style="text-align:center;padding:40px 20px;opacity:0.7;">还没有收藏的鱼哦～<br>悬停或长按一条鱼即可收藏！</div>';
    } else {
      collectedFish.forEach(f => {
        const icon = isSpecialFishType(f.type)
          ? `<img src="${escapeHtml(f.type)}" style="width:32px;height:32px;vertical-align:middle;">`
          : escapeHtml(f.type);
        listHTML += `<div style="padding:15px;background:rgba(255,255,255,0.1);border-radius:10px;margin-bottom:10px;cursor:pointer;" onclick="focusOnFish('${f.id}');this.parentNode.parentNode.parentNode.remove();">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
            <span style="font-size:28px;">${icon}</span>
            <span style="font-size:16px;font-weight:bold;">⭐ ${escapeHtml(f.name || ('鱼 #' + f.id.split('-')[1]))}</span>
          </div>
          ${f.description ? '<div style="font-size:12px;opacity:0.7;margin-left:38px;">' + escapeHtml(f.description) + '</div>' : ''}
          ${f.sender ? '<div style="font-size:10px;opacity:0.6;margin-left:38px;margin-top:4px;">来自: ' + escapeHtml(f.sender) + '</div>' : ''}
          ${f.blessing ? '<div style="font-size:11px;opacity:0.85;margin-left:38px;margin-top:3px;color:#F7DC6F;font-style:italic;">💬 "' + escapeHtml(f.blessing) + '"</div>' : ''}
          <div style="font-size:10px;opacity:0.5;margin-left:38px;">收藏于 ${new Date(f.collectedAt).toLocaleDateString()}</div>
        </div>`;
      });
    }

    overlay.innerHTML = `
      <div style="background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:30px;border-radius:20px;color:#fff;width:320px;max-height:500px;overflow-y:auto;box-shadow:0 15px 50px rgba(0,0,0,0.5);">
        <div style="text-align:center;font-size:18px;font-weight:bold;margin-bottom:20px;">📋 收藏列表 (${collectedFish.length})</div>
        <div style="max-height:400px;overflow-y:auto;">
          ${listHTML}
        </div>
        <button onclick="this.parentNode.parentNode.remove()" style="margin-top:15px;width:100%;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">关闭</button>
      </div>
    `;

    document.body.appendChild(overlay);
  }

  // 高亮某条鱼（鱼缸本身不可滚动，只做闪烁定位）
  function focusOnFish(fishId) {
    const fishEl = document.getElementById(fishId);
    if (!fishEl) return;
    // 高亮闪烁效果
    fishEl.style.transition = 'transform 0.3s, filter 0.3s';
    fishEl.style.transform = 'scale(1.5)';
    fishEl.style.filter = 'drop-shadow(0 0 20px gold)';
    setTimeout(() => {
      fishEl.style.transform = '';
      fishEl.style.filter = '';
    }, 1500);
  }

  // 显示成就列表弹窗
  function showAchievements() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    // 计算普通成就
    const normalUnlocked = achievements.filter(id => ACHIEVEMENTS.some(a => a.id === id));
    const secretUnlocked = achievements.filter(id => SECRET_ACHIEVEMENTS.some(a => a.id === id));
    const unlockedCount = normalUnlocked.length + secretUnlocked.length;
    const totalCount = ACHIEVEMENTS.length + SECRET_ACHIEVEMENTS.length;

    let listHTML = '';

    // 普通成就列表
    ACHIEVEMENTS.forEach(a => {
      const isUnlocked = normalUnlocked.includes(a.id);
      if (isUnlocked) {
        listHTML += `<div style="padding:15px;background:rgba(255,255,255,0.15);border-radius:10px;margin-bottom:10px;">
          <div style="font-size:18px;margin-bottom:5px;">🏆 ${a.name}</div>
          <div style="font-size:12px;opacity:0.8;margin-bottom:5px;">${a.description}</div>
          <div style="font-size:11px;opacity:0.6;color:#aaa;">解锁条件: ${a.unlockHint}</div>
        </div>`;
      } else {
        listHTML += `<div style="padding:12px 15px;background:rgba(255,255,255,0.05);border-radius:10px;margin-bottom:8px;opacity:0.4;">
          <div style="font-size:16px;">🔒 ${a.name}</div>
        </div>`;
      }
    });

    // 隐藏成就列表(解锁后才显示,带金色边框和✨前缀)
    SECRET_ACHIEVEMENTS.forEach(a => {
      if (!achievements.includes(a.id)) return; // 未解锁的不显示
      listHTML += `<div style="padding:15px;background:rgba(255,215,0,0.1);border-radius:10px;margin-bottom:10px;border:1px solid rgba(255,215,0,0.4);">
        <div style="font-size:12px;opacity:0.6;color:#F7DC6F;margin-bottom:5px;">✨ 隐藏成就</div>
        <div style="font-size:18px;margin-bottom:5px;">✨ ${a.name}</div>
        <div style="font-size:12px;opacity:0.8;margin-bottom:5px;font-style:italic;">"${a.description}"</div>
      </div>`;
    });

    const popup = document.createElement('div');
    popup.style.cssText = 'background:linear-gradient(160deg,#0a2a47 0%,#04121f 100%);padding:25px;border-radius:20px;color:#fff;width:340px;max-height:450px;overflow-y:auto;';
    popup.innerHTML = `
      <div style="text-align:center;font-size:18px;font-weight:700;margin-bottom:5px;">🏆 成就列表</div>
      <div style="text-align:center;font-size:14px;opacity:0.7;margin-bottom:20px;">(${unlockedCount}/${totalCount})</div>
      ${listHTML}
      <button onclick="this.parentNode.parentNode.remove()" style="width:100%;margin-top:15px;padding:12px;border:none;border-radius:10px;background:linear-gradient(135deg,#0ea5e9 0%,#0369a1 100%);color:#fff;cursor:pointer;font-size:14px;">关闭</button>
    `;

    overlay.appendChild(popup);
    document.body.appendChild(overlay);
  }

  // 初始化重力感应
  function initGravitySensor() {
    if (window.DeviceOrientationEvent) {
      // iOS 13+ 需要用户授权
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        DeviceOrientationEvent.requestPermission()
          .then(response => {
            if (response === 'granted') {
              window.addEventListener('deviceorientation', handleDeviceOrientation);
            }
          })
          .catch(console.error);
      } else {
        // 其他系统直接监听
        window.addEventListener('deviceorientation', handleDeviceOrientation);
      }
    }
  }

  // 处理设备倾斜
  function handleDeviceOrientation(event) {
    if (!gravityEnabled) return;

    // beta: 前后倾斜 (-180 ~ 180)
    // gamma: 左右倾斜 (-90 ~ 90)
    gravityY = event.beta || 0;
    gravityX = event.gamma || 0;
  }

  // 切换重力感应
  function toggleGravity() {
    gravityEnabled = !gravityEnabled;

    if (gravityEnabled) {
      initGravitySensor();
      // 重置重力值，避免突然抖动
      gravityX = 0;
      gravityY = 0;
    }

    saveGameDataToDB();
    showSettingsPanel();
    showToast(gravityEnabled ? '🧭 重力感应已开启' : '🧭 重力感应已关闭');
  }

  // 设置重力灵敏度（只更新内存；保存由滑块的 onchange 触发）
  function setGravitySensitivity(value) {
    gravitySensitivity = parseFloat(value);
    document.getElementById('sensitivityValue').textContent = gravitySensitivity.toFixed(1);
    showToast(`🧭 灵敏度已调整为 ${gravitySensitivity.toFixed(1)}`);
  }

  init();
