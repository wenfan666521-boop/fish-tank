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
        initParallax();
        probeWideAssets();
        initLayerResizeWatch();
        setInterval(generateBubble, 2000);
        setInterval(updateFishPositions, 100);
        setInterval(updateAddFishButton, 1000);
        setInterval(updateFeedFishButton, 1000);
        setInterval(schedulePlantGenerate, 1000);
        updateAddFishButton();
        updateFeedFishButton();
        updateGiftCountDisplay();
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

  // ==================== 三层视差 ====================
  // 鼠标/触摸 + 重力感应驱动，三层不同幅度：远景慢、中景中、前景反向最快
  const PARALLAX_LAYERS = [
    { id: 'layerFar', fx: 10, fy: 6 },
    { id: 'layerMid', fx: 22, fy: 12 },
    { id: 'layerFront', fx: -42, fy: -22 },
  ];
  const parallaxTarget = { x: 0, y: 0 };   // 目标值 -1 ~ 1
  const parallaxCur = { x: 0, y: 0 };      // 当前值（每帧向目标缓动）
  let parallaxTimer = null;

  function initParallax() {
    PARALLAX_LAYERS.forEach(l => { l.el = document.getElementById(l.id); });
    const tank = document.getElementById('fishTank');
    if (!tank || !PARALLAX_LAYERS[0].el) return;

    tank.addEventListener('pointermove', (e) => {
      const r = tank.getBoundingClientRect();
      parallaxTarget.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
      parallaxTarget.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    });
    tank.addEventListener('pointerleave', () => { parallaxTarget.x = 0; parallaxTarget.y = 0; });
    tank.addEventListener('touchmove', (e) => {
      if (!e.touches[0]) return;
      const r = tank.getBoundingClientRect();
      parallaxTarget.x = ((e.touches[0].clientX - r.left) / r.width - 0.5) * 2;
      parallaxTarget.y = ((e.touches[0].clientY - r.top) / r.height - 0.5) * 2;
    }, { passive: true });

    parallaxTimer = setInterval(applyParallax, 50);
  }

  function applyParallax() {
    // 重力感应叠加（开启时手机倾斜即视差）
    const gx = gravityEnabled ? gravityX / 45 : 0;
    const gy = gravityEnabled ? gravityY / 45 : 0;
    const tx = Math.max(-1, Math.min(1, parallaxTarget.x + gx));
    const ty = Math.max(-1, Math.min(1, parallaxTarget.y + gy));
    parallaxCur.x += (tx - parallaxCur.x) * 0.08;
    parallaxCur.y += (ty - parallaxCur.y) * 0.08;
    PARALLAX_LAYERS.forEach(l => {
      if (l.el) l.el.style.transform = `translate3d(${(parallaxCur.x * l.fx).toFixed(1)}px, ${(parallaxCur.y * l.fy).toFixed(1)}px, 0)`;
    });
  }

  // ==================== 双端素材自适应 ====================
  // 竖版（高≥宽×1.05）用 9:16 素材；横版（宽>高×1.05）优先用 -wide 版本，
  // 横版素材缺失时逐层自动回退竖版（探测结果缓存，不重复发起请求）
  const LAYER_ASSETS = {
    layerFar:   { p: 'assets/ui/layers/bg-far.png',      l: 'assets/ui/layers/bg-far-wide.png' },
    layerMid:   { p: 'assets/ui/layers/mid-fish.png',     l: 'assets/ui/layers/mid-fish-wide.png' },
    layerFront: { p: 'assets/ui/layers/front-plants.png', l: 'assets/ui/layers/front-plants-wide.png' },
  };
  const wideAssetOk = {}; // id -> true/false/-1(检测中)
  let parallaxResizeTimer = null;

  function layerSrc(id, landscape) {
    const a = LAYER_ASSETS[id];
    if (!landscape) return a.p;
    if (wideAssetOk[id] === undefined || wideAssetOk[id] === -1) return a.p;
    return wideAssetOk[id] ? a.l : a.p;
  }

  function applyLayerSet() {
    const landscape = window.innerWidth / window.innerHeight >= 1.05;
    PARALLAX_LAYERS.forEach(l => {
      if (!l.el) return;
      const img = l.el.querySelector('img');
      if (img) { const s = layerSrc(l.id, landscape); if (img.getAttribute('src') !== s) img.src = s; }
    });
  }

  function probeWideAssets() {
    PARALLAX_LAYERS.forEach(l => {
      wideAssetOk[l.id] = -1;
      const probe = new Image();
      probe.onload = () => { wideAssetOk[l.id] = true; applyLayerSet(); };
      probe.onerror = () => { wideAssetOk[l.id] = false; applyLayerSet(); };
      probe.src = LAYER_ASSETS[l.id].l;
    });
  }

  function initLayerResizeWatch() {
    window.addEventListener('resize', () => {
      clearTimeout(parallaxResizeTimer);
      parallaxResizeTimer = setTimeout(applyLayerSet, 200);
    });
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

  // 更新鱼缸标题（标题条上不再放「切换鱼缸」入口，入口在右侧圆点）
  function updateTankTitle() {
    const titleEl = document.getElementById('tankTitle');
    if (titleEl) {
      titleEl.innerHTML = `${escapeHtml(currentTankName)} <span id="devHint" style="font-size:12px;opacity:0;"></span>`;
    }
  }

  // 展开 / 收起右侧按钮坞（同时控制标题条与礼物芯片的滑入滑出）
  function toggleDock() {
    document.querySelector('.app-container')?.classList.toggle('dock-open');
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

      const { overlay, body, close } = paperModal({ title: '鱼缸列表', width: 350 });
      overlay.id = 'tankSelectorOverlay';

      const makeButton = (label, cls, onclick) => {
        const btn = document.createElement('button');
        btn.className = 'paper-btn' + (cls ? ' ' + cls : '');
        btn.style.cssText = 'padding:6px 12px;font-size:12px;';
        btn.textContent = label;
        btn.onclick = onclick;
        return btn;
      };

      const list = document.createElement('div');
      list.style.cssText = 'display:flex;flex-direction:column;gap:10px;margin-bottom:16px;';

      tanks.forEach(tank => {
        const isCurrent = tank.id === currentTankId;
        const fishCount = tank.fishes?.length || 0;
        const createdAt = new Date(tank.createdAt).toLocaleDateString();

        const card = document.createElement('div');
        card.style.cssText = `padding:13px 14px;border-radius:12px;background:${isCurrent ? 'rgba(184,118,47,0.16)' : 'rgba(90,60,30,0.08)'};margin-bottom:2px;border:${isCurrent ? '2px solid #b8762f' : '1.5px solid rgba(90,60,30,0.22)'};`;

        const head = document.createElement('div');
        head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;cursor:pointer;';
        head.onclick = () => switchTank(tank.id);

        const name = document.createElement('span');
        name.style.cssText = 'font-weight:bold;font-size:15px;';
        name.textContent = `${isCurrent ? '〔当前〕' : ''}${tank.name ?? '未命名鱼缸'}`;

        const count = document.createElement('span');
        count.style.cssText = 'font-size:12px;color:var(--paper-ink-dim);';
        count.textContent = `${fishCount} 条鱼`;

        head.appendChild(name);
        head.appendChild(count);

        const created = document.createElement('div');
        created.style.cssText = 'font-size:11px;color:var(--paper-ink-dim);margin-top:5px;margin-bottom:10px;';
        created.textContent = `创建于 ${createdAt}`;

        const actions = document.createElement('div');
        actions.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';
        actions.appendChild(makeButton('✏️ 重命名', '', () => showRenameTankPanel(tank.id)));
        if (tanks.length > 1) {
          actions.appendChild(makeButton('🗑️ 删除', 'paper-btn--danger', () => showDeleteTankConfirm(tank.id)));
        }

        card.appendChild(head);
        card.appendChild(created);
        card.appendChild(actions);
        list.appendChild(card);
      });

      body.appendChild(list);

      const footer = document.createElement('div');
      footer.style.cssText = 'display:flex;gap:10px;';
      footer.appendChild(makeButton('➕ 新建鱼缸', 'paper-btn--primary', () => { footer.style.display = 'none'; showCreateTankPanel(); }));
      footer.appendChild(makeButton('关闭', '', () => close()));
      footer.querySelector('button').style.flex = '1';
      footer.lastChild.style.flex = '1';
      body.appendChild(footer);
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

    const { overlay, body } = paperModal({ title: '重命名鱼缸', width: 330, zClass: 'modal-overlay--top' });
    overlay.id = 'renameTankOverlay';

    body.innerHTML = `
      <div style="font-size:13px;color:var(--paper-ink-dim);margin-bottom:12px;text-align:center;">当前名称：${escapeHtml(tank.name)}</div>
      <input type="text" id="renameTankName" class="paper-input" placeholder="请输入新的鱼缸名称" value="${escapeHtml(tank.name)}" style="margin-bottom:16px;" />
      <div style="display:flex;gap:10px;">
        <button class="paper-btn paper-btn--primary" style="flex:1;" onclick="renameTank('${tankId}')">确认</button>
        <button class="paper-btn" style="flex:1;" onclick="document.getElementById('renameTankOverlay').remove();showTankSelector();">取消</button>
      </div>
    `;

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

    const { overlay, body } = paperModal({ title: '确认删除', width: 330, zClass: 'modal-overlay--top' });
    overlay.id = 'deleteTankOverlay';

    body.innerHTML = `
      <div style="font-size:14px;text-align:center;margin-bottom:18px;line-height:1.7;">
        确定要删除鱼缸「<span style="color:#8a5a1e;font-weight:bold;">${escapeHtml(tank.name)}</span>」吗？<br>
        <span style="color:#a4402e;">该鱼缸中的 ${tank.fishes?.length || 0} 条鱼将永久丢失！</span>
      </div>
      <div style="display:flex;gap:10px;">
        <button class="paper-btn paper-btn--danger" style="flex:1;" onclick="executeDeleteTank('${tankId}')">确认删除</button>
        <button class="paper-btn" style="flex:1;" onclick="document.getElementById('deleteTankOverlay').remove();showTankSelector();">取消</button>
      </div>
    `;
  }

  // 显示新建鱼缸弹窗
  function showCreateTankPanel() {
    document.getElementById('tankSelectorOverlay')?.remove();

    const { overlay, body } = paperModal({ title: '新建鱼缸', width: 330, zClass: 'modal-overlay--top' });
    overlay.id = 'createTankOverlay';

    body.innerHTML = `
      <input type="text" id="newTankName" class="paper-input" placeholder="请输入鱼缸名称" value="鱼缸 ${tanks.length + 1}" style="margin-bottom:16px;" />
      <div style="display:flex;gap:10px;">
        <button class="paper-btn paper-btn--primary" style="flex:1;" onclick="createNewTank()">创建</button>
        <button class="paper-btn" style="flex:1;" onclick="document.getElementById('createTankOverlay').remove();showTankSelector();">取消</button>
      </div>
    `;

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

    const { overlay, body } = paperModal({ title: '鱼缸背景', width: 300, bodyStyle: 'text-align:center;' });
    overlay.id = 'backgroundPanelOverlay';

    body.innerHTML = `
      <input type="file" id="bgFileInput" accept="image/*" style="display:none;" onchange="handleBackgroundUpload(this.files[0])">
      <button class="paper-btn paper-btn--primary" style="width:100%;margin-bottom:10px;" onclick="document.getElementById('bgFileInput').click()">上传背景图片</button>
      <button class="paper-btn" style="width:100%;margin-bottom:10px;" onclick="resetTankBackground()">恢复默认背景</button>
      <button class="paper-btn" style="width:100%;" onclick="document.getElementById('backgroundPanelOverlay').remove()">关闭</button>
    `;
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
      tank.classList.add('has-background', 'has-user-bg'); // 自定义背景：隐藏三层视差
      if (saveToDB && url.startsWith('data:')) saveBackgroundToDB(url).catch(err => console.error('saveBackgroundToDB 失败:', err));
    } else {
      // 重置为默认背景
      tank.style.backgroundImage = '';
      tank.classList.remove('has-background', 'has-user-bg');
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

  // 显示菜单（羊皮纸面板 + 手绘风 SVG 图标）
  function showMenu() {
    const icon = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
    const icons = {
      trophy: '<path d="M7 4h10v4a5 5 0 0 1-10 0Z"/><path d="M7 5H4.5A2.5 2.5 0 0 0 7 9.5M17 5h2.5A2.5 2.5 0 0 1 17 9.5M12 13v3m-3.5 4h7m-6-4h5l1 4h-7Z"/>',
      scroll: '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5.5A1.5 1.5 0 0 1 6.5 4"/><path d="M9 9h7M9 13h7M9 17h4"/>',
      star: '<path d="M12 4l2 4.8 5 .6-3.7 3.4 1 5-4.3-2.6-4.3 2.6 1-5L4 9.4l5-.6Z"/>',
      lens: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="M15 15l5 5"/>',
      broom: '<path d="M14 4l6 6-8.5 8.5a3 3 0 0 1-4.2 0L5 16.2a3 3 0 0 1 0-4.2Z"/><path d="M12 6l6 6M8 14l2.5 2.5"/>',
      chest: '<rect x="4" y="9" width="16" height="10" rx="1.5"/><path d="M4 9c0-2.8 3.6-5 8-5s8 2.2 8 5M12 12v3m-2 0h4"/>',
      gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 4.5v2.4M12 17.1v2.4M4.5 12h2.4M17.1 12h2.4M6.7 6.7l1.7 1.7M15.6 15.6l1.7 1.7M17.3 6.7l-1.7 1.7M8.4 15.6l-1.7 1.7"/>',
    };
    const row = (fn, svg, label, extra) =>
      '<button class="paper-menu-row" onclick="' + fn + ';this.closest(\'.modal-overlay\').remove();">' + icon(svg) + '<span style="flex:1;text-align:left;">' + label + '</span>' + (extra || '') + '</button>';

    const { body } = paperModal({ title: '菜单', width: 300, skin: 'chalk' });
    body.innerHTML =
      row('showAchievements()', icons.trophy, '成就列表') +
      row('showOfflineEventLog()', icons.scroll, '事件日志', '<span id="offlineUnreadBadge" style="display:none;background:#b8432f;color:#ffe9dd;border-radius:10px;padding:1px 7px;font-size:11px;"></span>') +
      row('showCollectionList()', icons.star, '收藏列表') +
      row('if(window.KLE_ITEMS){KLE_ITEMS.togglePanel();}', icons.lens, '寻物任务') +
      row('cleanTank()', icons.broom, '清理鱼缸') +
      row('showSavePanel()', icons.chest, '存档管理') +
      row('showSettingsPanel()', icons.gear, '设置');

    // 菜单是每次新建的，未读红点要在这里渲染
    renderOfflineUnreadBadge();
  }

  // 显示设置面板（羊皮纸 + 手绘风 SVG 图标）
  function showSettingsPanel() {
    const icon = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
    const row = (fn, svg, label) =>
      '<button class="paper-menu-row" onclick="this.closest(\'.modal-overlay\').remove();' + fn + ';">' + icon(svg) + '<span style="flex:1;text-align:left;">' + label + '</span></button>';

    const { body } = paperModal({ title: '设置', width: 300, zClass: 'modal-overlay--top' });
    body.innerHTML =
      row('toggleFullscreen()', icon('<path d="M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5"/>'), '全屏模式') +
      row('showTankSelector()', icon('<path d="M3 12c3-4 7-6 11-6 3 0 5 1 7 2v8c-2 1-4 2-7 2-4 0-8-2-11-6Z"/><circle cx="16.2" cy="11" r="0.9" fill="currentColor" stroke="none"/>'), '鱼缸管理') +
      row('showBackgroundPanel()', icon('<path d="M3 18l6-8 4 5 3-3 5 6Z"/><circle cx="16.5" cy="7.5" r="1.6"/>'), '背景设置') +
      row('toggleBackgroundMusic()', icon('<path d="M9 18V6l10-2v11"/><circle cx="7" cy="18" r="2.2"/><circle cx="17" cy="15" r="2.2"/>'), '背景音乐 ' + (bgMusicEnabled ? 'ON' : 'OFF')) +
      row('toggleGravity()', icon('<circle cx="12" cy="12" r="8"/><path d="M12 6l2 6-2 6-2-6Z"/>'), '重力感应 ' + (gravityEnabled ? 'ON' : 'OFF')) +
      '<div style="padding:12px;background:rgba(90,60,30,0.10);border-radius:10px;">' +
      '<div style="font-size:12px;margin-bottom:8px;color:var(--paper-ink);">灵敏度: <span id="sensitivityValue">' + gravitySensitivity.toFixed(1) + '</span></div>' +
      // oninput 只更新显示；松手时（onchange）才保存，避免拖动过程中连续写库
      '<input type="range" min="0.1" max="1.0" step="0.1" value="' + gravitySensitivity + '" oninput="setGravitySensitivity(this.value)" onchange="saveGameDataToDB()" style="width:100%;height:6px;cursor:pointer;accent-color:#b8762f;">' +
      '</div>' +
      '<div style="padding:12px;background:rgba(90,60,30,0.10);border-radius:10px;text-align:left;margin-top:10px;">' +
      '<div style="font-size:12px;margin-bottom:8px;color:var(--paper-ink);">百炼 AI 密钥（选填）</div>' +
      '<input type="password" id="aiKeyInput" class="paper-input" placeholder="留空则使用本地匹配" value="' + escapeHtml(localStorage.getItem('fishTankAIKey') || '') + '" style="font-size:12px;">' +
      '<button class="paper-btn" style="margin-top:8px;width:100%;padding:7px;font-size:12px;" onclick="saveAIKey()">保存密钥</button>' +
      '</div>';
  }

  // 显示收藏列表
  function showCollectionList() {
    const collectedFish = fishes.filter(f => f.collected);

    let listHTML = '';
    if (collectedFish.length === 0) {
      listHTML = '<div style="text-align:center;padding:36px 16px;color:var(--paper-ink-dim);">还没有收藏的鱼哦～<br>长按一条鱼即可收藏！</div>';
    } else {
      collectedFish.forEach(f => {
        const icon = isSpecialFishType(f.type)
          ? `<img src="${escapeHtml(f.type)}" style="width:32px;height:32px;vertical-align:middle;">`
          : escapeHtml(f.type);
        listHTML += `<div style="padding:13px 14px;background:rgba(90,60,30,0.08);border:1.5px solid rgba(90,60,30,0.22);border-radius:12px;margin-bottom:10px;cursor:pointer;" onclick="focusOnFish('${f.id}');this.closest('.modal-overlay').remove();">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
            <span style="font-size:26px;">${icon}</span>
            <span style="font-size:15px;font-weight:bold;">${escapeHtml(f.name || ('鱼 #' + f.id.split('-')[1]))}</span>
          </div>
          ${f.description ? '<div style="font-size:12px;color:var(--paper-ink-dim);margin-left:36px;">' + escapeHtml(f.description) + '</div>' : ''}
          ${f.sender ? '<div style="font-size:10px;color:var(--paper-ink-dim);margin-left:36px;margin-top:4px;">来自: ' + escapeHtml(f.sender) + '</div>' : ''}
          ${f.blessing ? '<div style="font-size:11px;margin-left:36px;margin-top:3px;color:#8a5a1e;font-style:italic;">💬 "' + escapeHtml(f.blessing) + '"</div>' : ''}
          <div style="font-size:10px;color:var(--paper-ink-dim);margin-left:36px;">收藏于 ${new Date(f.collectedAt).toLocaleDateString()}</div>
        </div>`;
      });
    }

    const { body } = paperModal({ title: '收藏列表', width: 320 });
    body.innerHTML = `
      <div style="text-align:center;font-size:13px;color:var(--paper-ink-dim);margin-bottom:12px;">共 ${collectedFish.length} 条</div>
      <div style="max-height:380px;overflow-y:auto;">${listHTML}</div>
      <button class="paper-btn" style="margin-top:12px;width:100%;" onclick="this.closest('.modal-overlay').remove()">关闭</button>
    `;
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
    // 计算普通成就
    const normalUnlocked = achievements.filter(id => ACHIEVEMENTS.some(a => a.id === id));
    const unlockedCount = normalUnlocked.length + achievements.filter(id => SECRET_ACHIEVEMENTS.some(a => a.id === id)).length;
    const totalCount = ACHIEVEMENTS.length + SECRET_ACHIEVEMENTS.length;

    let listHTML = '';

    // 普通成就列表
    ACHIEVEMENTS.forEach(a => {
      const isUnlocked = normalUnlocked.includes(a.id);
      if (isUnlocked) {
        listHTML += `<div style="padding:13px 14px;background:rgba(184,118,47,0.14);border:1.5px solid rgba(138,98,56,0.35);border-radius:12px;margin-bottom:10px;">
          <div style="font-size:16px;font-weight:bold;margin-bottom:5px;color:#8a5a1e;">${a.name}</div>
          <div style="font-size:12px;color:var(--paper-ink);margin-bottom:5px;">${a.description}</div>
          <div style="font-size:11px;color:var(--paper-ink-dim);">解锁条件: ${a.unlockHint}</div>
        </div>`;
      } else {
        listHTML += `<div style="padding:11px 14px;background:rgba(90,60,30,0.06);border:1.5px dashed rgba(90,60,30,0.25);border-radius:12px;margin-bottom:8px;opacity:0.55;">
          <div style="font-size:14px;color:var(--paper-ink-dim);">🔒 ${a.name}</div>
        </div>`;
      }
    });

    // 隐藏成就列表(解锁后才显示,带金色边框和✨前缀)
    SECRET_ACHIEVEMENTS.forEach(a => {
      if (!achievements.includes(a.id)) return; // 未解锁的不显示
      listHTML += `<div style="padding:13px 14px;background:rgba(251,191,36,0.12);border:1.5px solid rgba(251,191,36,0.55);border-radius:12px;margin-bottom:10px;">
        <div style="font-size:12px;color:#a1741c;margin-bottom:4px;">✨ 隐藏成就</div>
        <div style="font-size:16px;font-weight:bold;margin-bottom:5px;color:#8a5a1e;">${a.name}</div>
        <div style="font-size:12px;color:var(--paper-ink);font-style:italic;">"${a.description}"</div>
      </div>`;
    });

    const { body } = paperModal({ title: '成就列表', width: 340 });
    body.innerHTML = `
      <div style="text-align:center;font-size:13px;color:var(--paper-ink-dim);margin-bottom:12px;">(${unlockedCount}/${totalCount})</div>
      <div style="max-height:400px;overflow-y:auto;">${listHTML}</div>
      <button class="paper-btn paper-btn--primary" style="margin-top:12px;width:100%;" onclick="this.closest('.modal-overlay').remove()">关闭</button>
    `;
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
