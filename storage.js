// 全局状态 + 通用工具 + IndexedDB 存储 + 存档导入导出
// 加载顺序：lib/lz-string.js → 本文件 → 其余模块

// ==================== 通用工具 ====================

// 把任意字符串安全地放进 innerHTML / 属性值（礼物码、鱼名、鱼缸名都来自用户，必须转义）
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

// 特殊鱼用 <img> 渲染；路径只允许 assets/ 下的安全字符，防止导入档注入任意 src
function isSpecialFishType(type) {
  return typeof type === 'string' && /^assets\/[\w./-]+$/.test(type);
}

// id 会被拼进 onclick / 传给 getElementById，只允许安全字符（导入档可被篡改）
function isSafeId(id) {
  return typeof id === 'string' && /^[\w-]+$/.test(id);
}

// 取第一个字素（一个完整 emoji），用于约束 AI 返回的礼物图标
function pickFirstGrapheme(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const first = new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(s)[Symbol.iterator]().next();
    return first.done ? null : first.value.segment;
  }
  return Array.from(s)[0];
}

// ==================== 羊皮纸弹窗骨架 ====================
// 所有面板类弹窗的统一外壳：撕边面板底图 + 标题纸带 + 关闭钮。
// bodyHTML 由调用方填充（注意在纸面上用墨色系内联样式，别再用白色系）。
// skin: 'chalk' 时使用石板黑板面板（自带标题纸带，正文粉笔白）。
// 返回 { overlay, body, close }。
function paperModal({ title = '', bodyHTML = '', width = 340, zClass = '', bodyStyle = '', onClose, skin = '' } = {}) {
  const overlay = document.createElement('div');
  overlay.className = ('modal-overlay ' + zClass).trim();

  const chalk = skin === 'chalk';
  const panel = document.createElement('div');
  panel.className = 'paper-panel' + (chalk ? ' paper-panel--chalk' : '');
  if (width) panel.style.width = width + 'px';
  const titleHTML = title
    ? (chalk
      ? '<div class="chalk-title">' + escapeHtml(title) + '</div>'
      : '<div class="paper-ribbon"><span>' + escapeHtml(title) + '</span></div>')
    : '';
  panel.innerHTML =
    '<button class="paper-close" title="关闭"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>' +
    titleHTML +
    '<div class="paper-body"' + (bodyStyle ? ' style="' + bodyStyle + '"' : '') + '>' + bodyHTML + '</div>';

  overlay.appendChild(panel);
  const close = () => { overlay.remove(); if (onClose) onClose(); };
  panel.querySelector('.paper-close').onclick = close;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.body.appendChild(overlay);
  return { overlay, body: panel.querySelector('.paper-body'), close };
}

// ==================== 常量与全局状态 ====================
const fishTypes = ['🐠', '🐟', '🦈', '🐙', '🦑', '🦀', '🦐', '🐚'];
const plantTypes = ['🍀', '🌱', '🌿', '🪸'];
// 特殊鱼定义：code -> { name, svg }
const SPECIAL_FISH = {
  'NIKI': { name: 'niki', svg: 'assets/special-fishes/niki.svg' }
};
let fishes = [];
let bubbles = [];
let plants = [];
let fishIdCounter = 0;
let lastAddFishTime = 0; // 上次添加鱼的时间
const ADD_FISH_COOLDOWN = 30 * 60 * 1000; // 30分钟冷却时间
let lastFeedFishTime = 0; // 上次喂鱼的时间
const FEED_FISH_COOLDOWN = 15 * 60 * 1000; // 15分钟喂鱼冷却时间
let nextPlantGenerateTime = 0; // 下次生成水草时间

// 手动投喂模式状态
let isFeedingMode = false;
let currentBait = null;
let baitCheckInterval = null;

// ==================== IndexedDB 数据库 ====================
const DB_NAME = 'FishTankDB';
const DB_VERSION = 2; // 升级版本号以支持多鱼缸
let db = null;
// 'ok'        正常
// 'degraded'  IndexedDB 打不开，降级到 localStorage（init 时会读回 fishTankFallback）
// 'failed'    数据读取失败/超时——禁止写入，避免用空状态覆盖真实存档
let storageState = 'ok';
const FALLBACK_KEY = 'fishTankFallback';
let saveFailedNotified = false;

// ==================== 多鱼缸系统 ====================
let currentTankId = 'default'; // 当前鱼缸ID
let currentTankName = '我的鱼缸'; // 当前鱼缸名称
let currentTankCreatedAt = Date.now(); // 当前鱼缸创建时间
let tanks = []; // 所有鱼缸列表

let bgAudio = null;
let bgMusicEnabled = false;

// 重力感应状态
let gravityEnabled = false;
let gravityX = 0; // X轴倾斜值 (-90 ~ 90)
let gravityY = 0; // Y轴倾斜值 (-90 ~ 90)
let gravitySensitivity = 0.3; // 重力感应灵敏度 (0.1~1.0)

const DEFAULT_STATS = {
  addFishClicks: 0,      // 点击添加鱼按钮次数
  feedFishClicks: 0,     // 点击喂鱼按钮次数
  successfulFeeds: 0,     // 成功喂鱼次数(鱼实际变大)
  plantsCollected: 0,     // 收集水草次数
  cleanCount: 0,          // 清理次数
  petFishClicks: 0,      // 点击鱼的次数(摸鱼)
  giftsSent: 0,           // 送礼次数
  giftsReceived: 0,       // 收礼次数
  legendBaitUsed: 0,      // 传说鱼饵使用次数
  magicBaitUsed: 0,      // 神奇鱼饵使用次数
  shrinkBaitUsed: 0,      // 缩小鱼饵使用次数
  restoreBaitUsed: 0      // 还原鱼饵使用次数
};
let stats = { ...DEFAULT_STATS };

// 礼物系统全局变量
const INITIAL_GIFT_COUNT = 1; // 初始礼物数
let giftCount = INITIAL_GIFT_COUNT; // 当前剩余礼物数
let totalGiftsSent = 0; // 历史送礼总数
let usedCodes = []; // 已使用的礼物码列表

// 开发者模式
const DEV_MODE_PASSWORD = 'fish666'; // 测试口令
const DEV_REWARD_AMOUNT = 3; // 每次奖励礼物数
let devClickCount = 0; // 连续点击次数
let devLastClickTime = 0; // 上次点击时间
let devDailyUsage = 0; // 今日已使用次数
let devLastUsageDate = ''; // 上次使用日期
let devModeUnlocked = false; // 开发者模式是否解锁(刷新重置)

// 礼物面板状态
let currentGiftPanel = null;
let currentGiftEmoji = '';
let currentReceivedGift = null;

// ==================== 离线事件系统状态 ====================
let offlineEventLog = []; // 事件日志（最多保留 EVENT_LOG_MAX 条，倒序）
let offlineStats = { totalTriggered: 0, totalRewards: 0, legendaryCount: 0 };
let dailyOnlineEventCount = 0; // 今日在线事件触发次数
let dailyOfflineEventCount = 0; // 今日离线事件触发次数
let dailyEventDate = ''; // 记录日期，跨天重置
let offlineHeartbeatTimer = null; // 兜底写时间戳的定时器

// 特殊鱼饵状态
let nextFeedMagicBait = false; // 下次喂鱼触发神奇鱼饵（2倍）
let nextFeedLegendBait = false; // 下次喂鱼触发传说鱼饵（10倍）
let nextFeedShrinkBait = false; // 下次喂鱼触发缩小鱼饵（1/2倍）
let nextFeedRestoreBait = false; // 下次喂鱼触发还原鱼饵（1倍）

// ==================== IndexedDB ====================

// 初始化 IndexedDB 数据库
function initDB() {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const SHORT_TIMEOUT = 3000; // 3秒超时
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      console.error('[initDB] 超时 (3秒)');
      reject(new Error('IndexedDB init timeout'));
    }, SHORT_TIMEOUT);

    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => {
        clearTimeout(timeout);
        if (timedOut) return;
        console.error('IndexedDB 打开失败:', request.error);
        reject(request.error);
      };

      request.onsuccess = () => {
        clearTimeout(timeout);
        // 超时后才返回的连接不再使用，否则会在"读取失败"状态下又能写库
        if (timedOut) { request.result.close(); return; }
        db = request.result;
        console.log(`IndexedDB 数据库连接成功 (${Date.now() - startTime}ms)`);
        resolve(db);
      };

      request.onupgradeneeded = (event) => {
        const database = event.target.result;
        const oldVersion = event.oldVersion;
        console.log(`[initDB] 数据库升级: v${oldVersion} -> v${DB_VERSION}`);
        try {
          const stores = ['fishTankData', 'background', 'tanks', 'tankBackgrounds'];
          stores.forEach(storeName => {
            if (!database.objectStoreNames.contains(storeName)) {
              database.createObjectStore(storeName, { keyPath: 'id' });
            }
          });
        } catch (err) {
          console.error('[initDB] 升级失败:', err);
        }
      };
    } catch (error) {
      clearTimeout(timeout);
      console.error('[initDB] 初始化异常:', error);
      reject(error);
    }
  });
}

// 安全初始化：失败则降级到 localStorage
async function safeInitDB() {
  try {
    return await initDB();
  } catch (error) {
    console.warn('[safeInitDB] IndexedDB初始化失败，降级到 localStorage:', error);
    db = null;
    storageState = 'degraded';
    return null;
  }
}

// 当前全局状态的完整快照（localStorage 降级存储与 IndexedDB 的 gameData 共用）
function buildSnapshot() {
  return {
    fishes, plants, lastAddFishTime, lastFeedFishTime, achievements,
    nextPlantGenerateTime, stats,
    giftData: { giftCount, totalGiftsSent, usedCodes, devDailyUsage, devLastUsageDate },
    offlineEventLog, offlineStats,
    dailyData: { dailyOnlineEventCount, dailyOfflineEventCount, dailyEventDate },
    currentTankId,
    preferences: { bgMusicEnabled, gravityEnabled, gravitySensitivity }
  };
}

// 写入 localStorage 降级存储
function writeFallback() {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(buildSnapshot()));
    return true;
  } catch (e) {
    console.warn('[writeFallback] localStorage 写入失败:', e);
    return false;
  }
}

// 保存当前鱼缸数据到 IndexedDB
// storageState === 'failed' 时不写入（见变量注释）
function saveGameDataToDB() {
  if (storageState === 'failed') return Promise.resolve();
  if (storageState === 'degraded' || !db) {
    writeFallback();
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const startTime = Date.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      resolve();
    };
    const timeout = setTimeout(() => {
      console.warn('[saveGameDataToDB] 保存超时,写入localStorage备份');
      writeFallback();
      notifySaveFailed();
      finish();
    }, 2000); // 2秒超时

    try {
      const fishData = fishes.map(f => ({ id: f.id, type: f.type, x: f.x, y: f.y, dx: f.dx, dy: f.dy, feedCount: f.feedCount||0, isSpecial: f.isSpecial||false, collected: f.collected||false, name: f.name||'', description: f.description||'', collectedAt: f.collectedAt||null, sender: f.sender||'', blessing: f.blessing||'' }));
      const data = { id: 'gameData', ...buildSnapshot(), fishes: fishData, plants: [] };

      const transaction = db.transaction(['fishTankData', 'tanks'], 'readwrite');
      transaction.objectStore('fishTankData').put(data);

      const tankData = {
        id: currentTankId,
        name: currentTankName,
        fishes: fishData,
        plants: [],
        lastAddFishTime,
        lastFeedFishTime,
        nextPlantGenerateTime,
        createdAt: currentTankCreatedAt,
        lastFishId: fishIdCounter
      };
      transaction.objectStore('tanks').put(tankData);

      transaction.oncomplete = () => {
        console.log(`游戏数据已保存到 IndexedDB (${Date.now() - startTime}ms)`);
        finish();
      };
      const onError = () => {
        console.error('IndexedDB保存失败,已写入localStorage备份:', transaction.error);
        writeFallback();
        notifySaveFailed();
        finish();
      };
      transaction.onerror = onError;
      transaction.onabort = onError;
    } catch (error) {
      console.error('[saveGameDataToDB] 操作异常:', error);
      writeFallback();
      notifySaveFailed();
      finish();
    }
  });
}

// 保存失败时提示一次（不阻塞，调用方都未 await 该 promise）
function notifySaveFailed() {
  if (saveFailedNotified) return;
  saveFailedNotified = true;
  if (typeof showToast === 'function') showToast('⚠️ 保存失败，本次改动可能丢失', 3000);
}

// 保存所有鱼缸数据到 IndexedDB（导入存档时批量写入）
async function saveAllTanks() {
  if (!db) return;
  const transaction = db.transaction(['tanks'], 'readwrite');
  const store = transaction.objectStore('tanks');
  return new Promise((resolve, reject) => {
    const clearRequest = store.clear();
    clearRequest.onsuccess = () => {
      tanks.forEach(tank => {
        store.put({
          id: tank.id,
          name: tank.name,
          fishes: tank.fishes || [],
          plants: [],
          lastAddFishTime: tank.lastAddFishTime || 0,
          lastFeedFishTime: tank.lastFeedFishTime || 0,
          nextPlantGenerateTime: tank.nextPlantGenerateTime || Date.now(),
          createdAt: tank.createdAt || Date.now(),
          lastFishId: tank.lastFishId || 0
        });
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    };
    clearRequest.onerror = () => reject(clearRequest.error);
  });
}

// 保存单个鱼缸数据（降级模式下为空操作）
function saveTankData(tankId, tankData) {
  if (!db) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['tanks'], 'readwrite');
    const request = transaction.objectStore('tanks').put({ id: tankId, ...tankData });
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// 加载单个鱼缸数据。失败/超时会 reject —— 调用方必须区分"没有数据"和"读不到"
function loadTankData(tankId) {
  if (!db) return Promise.reject(new Error('DB not initialized'));

  return new Promise((resolve, reject) => {
    const TIMEOUT = 1000; // 1秒超时
    let settled = false;
    const fail = (reason) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(new Error(reason));
    };
    const timeout = setTimeout(() => fail(`加载超时: ${tankId}`), TIMEOUT);

    try {
      const transaction = db.transaction(['tanks'], 'readonly');
      const request = transaction.objectStore('tanks').get(tankId);

      request.onsuccess = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve(request.result || null);
      };
      request.onerror = () => fail(`加载失败: ${tankId}`);
    } catch (error) {
      fail(`操作异常: ${error.message}`);
    }
  });
}

// 加载所有鱼缸列表。失败/超时会 reject，不能返回空数组（调用方会当成"没有鱼缸"而新建并覆盖）
function loadAllTanks() {
  if (!db) return Promise.reject(new Error('DB not initialized'));

  return new Promise((resolve, reject) => {
    const TIMEOUT = 2000; // 2秒超时
    let settled = false;
    const fail = (reason) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(new Error(reason));
    };
    const timeout = setTimeout(() => fail('加载超时'), TIMEOUT);

    try {
      const all = [];
      const transaction = db.transaction(['tanks'], 'readonly');
      const store = transaction.objectStore('tanks');

      const cursorRequest = store.openCursor();
      cursorRequest.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          all.push(cursor.value);
          cursor.continue();
        } else {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          // id 非法的鱼缸无法安全寻址，直接忽略
          const safe = all.filter(t => t && isSafeId(t.id));
          if (safe.length !== all.length) {
            console.warn('[loadAllTanks] 忽略了', all.length - safe.length, '个 id 非法的鱼缸');
          }
          resolve(safe);
        }
      };
      cursorRequest.onerror = () => fail('加载失败');
    } catch (error) {
      fail(`操作异常: ${error.message}`);
    }
  });
}

// 删除鱼缸（降级模式下为空操作）
function deleteTank(tankId) {
  if (!db) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['tanks', 'tankBackgrounds'], 'readwrite');
    transaction.objectStore('tanks').delete(tankId);
    transaction.objectStore('tankBackgrounds').delete(tankId);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

// 从 IndexedDB 加载全局游戏数据
function loadGameDataFromDB() {
  if (!db) return Promise.reject(new Error('DB not initialized'));
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['fishTankData'], 'readonly');
    const request = transaction.objectStore('fishTankData').get('gameData');
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

// 保存背景图到 IndexedDB (当前鱼缸)
function saveBackgroundToDB(dataUrl) {
  if (!db) return Promise.reject(new Error('DB not initialized'));
  return new Promise((resolve, reject) => {
    try {
      const base64 = dataUrl.split(',')[1];
      const binary = atob(base64);
      const array = [];
      for (let i = 0; i < binary.length; i++) {
        array.push(binary.charCodeAt(i));
      }
      const mimeType = dataUrl.split(';')[0].split(':')[1] || 'image/jpeg';
      const blob = new Blob([new Uint8Array(array)], { type: mimeType });

      // 只保存到 tankBackgrounds 存储（按鱼缸ID隔离），不写入旧的 'background' 存储
      const transaction = db.transaction(['tankBackgrounds'], 'readwrite');
      transaction.objectStore('tankBackgrounds').put({ id: currentTankId, blob, timestamp: Date.now() });
      transaction.oncomplete = () => { console.log('背景图已保存到 IndexedDB'); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    } catch (err) {
      reject(err);
    }
  });
}

// 从 IndexedDB 加载背景图 (当前鱼缸)，没有则返回 null
function loadBackgroundFromDB() {
  if (!db) return Promise.resolve(null);
  return new Promise((resolve) => {
    const transaction = db.transaction(['tankBackgrounds'], 'readonly');
    const request = transaction.objectStore('tankBackgrounds').get(currentTankId);
    request.onsuccess = () => {
      if (request.result?.blob) {
        resolve(URL.createObjectURL(request.result.blob));
        return;
      }
      // 回退到旧版本的全局背景
      const oldRequest = db.transaction(['background'], 'readonly').objectStore('background').get('tankBackground');
      oldRequest.onsuccess = () => resolve(oldRequest.result?.blob ? URL.createObjectURL(oldRequest.result.blob) : null);
      oldRequest.onerror = () => resolve(null);
    };
    request.onerror = () => resolve(null);
  });
}

// ==================== 存档导入导出 ====================

// 显示存档管理面板
function showSavePanel() {
  const { overlay, body, close } = paperModal({ title: '存档管理', width: 280 });
  overlay.id = 'savePanelOverlay';

  body.innerHTML =
      '<div style="display:flex;flex-direction:column;gap:10px;">' +
      '<button class="paper-btn" onclick="exportSave()">导出存档</button>' +
      '<button class="paper-btn" onclick="document.getElementById(\'saveFileInput\').click()">导入存档</button>' +
      '</div>' +
      '<button class="paper-btn" style="margin-top:18px;width:100%;" onclick="document.getElementById(\'savePanelOverlay\').remove()">关闭</button>' +
      '<input type="file" id="saveFileInput" accept=".json" style="display:none;" onchange="importSave(this.files[0])">';
}

// 导出存档（支持多鱼缸）
// 先落盘再从库里读最新数据：内存里的 tanks 只在少数时机刷新，直接导出会漏掉当前缸新加的鱼
async function exportSave() {
  if (storageState !== 'ok') {
    alert('存储不可用，无法导出存档');
    return;
  }
  try {
    await saveGameDataToDB();
    tanks = await loadAllTanks();
  } catch (err) {
    console.error('[exportSave] 读取存档失败:', err);
    alert('导出失败：读取存档出错，请重试');
    return;
  }

  // 导出时移除每个鱼缸的 plants（水草不需要存档）
  const tanksForExport = tanks.map(tank => ({
    ...tank,
    plants: []
  }));

  const saveData = {
    version: 2, // 升级版本号，标识新格式
    exportTime: new Date().toISOString(),
    tanks: tanksForExport, // 所有鱼缸数据（不含水草）
    currentTankId: currentTankId, // 当前激活的鱼缸
    stats: stats,
    achievements: achievements,
    giftCount: giftCount,
    usedCodes: usedCodes
  };

  const json = JSON.stringify(saveData, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  a.href = url;
  a.download = `fish_tank_save_${date}.json`;
  a.click();
  // 立刻 revoke 会让部分浏览器的下载失败
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  alert('存档已导出！（包含 ' + tanks.length + ' 个鱼缸）');
}

// 导入存档（支持多鱼缸）
function importSave(file) {
  if (!file) return;
  if (storageState !== 'ok') {
    alert('存储不可用，无法导入存档');
    return;
  }
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      // 去除 UTF-8 BOM 头（\uFEFF），避免某些设备导出的文件带有BOM导致解析失败
      let text = e.target.result;
      if (text.charCodeAt(0) === 0xFEFF) {
        text = text.slice(1);
      }
      const data = JSON.parse(text);

      // 兼容旧版本（v1只有fishes，没有tanks）
      if (data.version >= 2 && Array.isArray(data.tanks) && data.currentTankId) {
        // 新格式：完整多鱼缸数据（id 非法的鱼缸会被丢弃）
        tanks = data.tanks.filter(t => t && isSafeId(t.id));
        if (tanks.length === 0) throw new Error('Invalid save file');
        currentTankId = data.currentTankId;

        // 找到当前鱼缸的数据
        const currentTank = tanks.find(t => t.id === currentTankId);
        if (currentTank) {
          fishes = currentTank.fishes || [];
          currentTankName = currentTank.name || '我的鱼缸';
        }
      } else if (Array.isArray(data.fishes) && data.stats) {
        // 旧格式（v1）：只有单个鱼缸数据，转换成多鱼缸格式
        tanks = [{
          id: 'default',
          name: '我的鱼缸',
          fishes: data.fishes || [],
          plants: [],
          lastAddFishTime: 0,
          lastFeedFishTime: 0,
          nextPlantGenerateTime: Date.now(),
          createdAt: Date.now(),
          lastFishId: 0
        }];
        currentTankId = 'default';
        fishes = data.fishes || [];
      } else {
        throw new Error('Invalid save file');
      }

      stats = { ...stats, ...data.stats };
      achievements = Array.isArray(data.achievements) ? data.achievements : [];
      giftCount = data.giftCount || 1;
      usedCodes = Array.isArray(data.usedCodes) ? data.usedCodes : [];

      // 保存到 IndexedDB
      await saveAllTanks();
      // 同步全局数据（成就、统计、礼物等）到 fishTankData，让 init() 能读到
      await saveGameDataToDB();

      location.reload();
    } catch (err) {
      alert('存档导入失败：文件格式错误');
    }
  };
  reader.readAsText(file);
}

// 应用游戏数据
function applyGameData(data, overwriteFishAndPlants = true) {
  if (!data) return;

  lastAddFishTime = data.lastAddFishTime || 0;
  lastFeedFishTime = data.lastFeedFishTime || 0;
  achievements = Array.isArray(data.achievements) ? data.achievements : [];
  nextPlantGenerateTime = data.nextPlantGenerateTime || 0;
  // 合并而非整体替换：旧存档缺少的新字段落到默认值，而不是 undefined（否则计数会变成 NaN）
  stats = { ...DEFAULT_STATS, ...(data.stats || {}) };
  offlineEventLog = Array.isArray(data.offlineEventLog) ? data.offlineEventLog : [];
  offlineStats = data.offlineStats || { totalTriggered: 0, totalRewards: 0, legendaryCount: 0 };
  if (data.dailyData) {
    dailyOnlineEventCount = data.dailyData.dailyOnlineEventCount || 0;
    dailyOfflineEventCount = data.dailyData.dailyOfflineEventCount || 0;
    dailyEventDate = data.dailyData.dailyEventDate || '';
  }
  if (data.giftData) {
    giftCount = data.giftData.giftCount ?? INITIAL_GIFT_COUNT;
    totalGiftsSent = data.giftData.totalGiftsSent || 0;
    usedCodes = data.giftData.usedCodes || [];
    devDailyUsage = data.giftData.devDailyUsage || 0;
    devLastUsageDate = data.giftData.devLastUsageDate || '';
  }
  if (isSafeId(data.currentTankId)) {
    currentTankId = data.currentTankId;
  }
  if (data.preferences) {
    bgMusicEnabled = data.preferences.bgMusicEnabled ?? false;
    gravityEnabled = data.preferences.gravityEnabled ?? false;
    gravitySensitivity = data.preferences.gravitySensitivity ?? 0.3;
  }

  if (overwriteFishAndPlants) {
    fishes = data.fishes || [];
    plants = [];
    renderFishesAndPlants();
  }

  updateFishCount();
}
