// 拆分自 logic.js - 全局变量 + IndexedDB + 存档
// 必须最先加载

const LZString = {
  compressToBase64: function(input) {
    if (input == null) return "";
    const res = LZString._compress(input, 6, function(a){return "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".charAt(a);});
    switch (res.length % 4) {
      default: 
      case 0: return res;
      case 1: return res + "===";
      case 2: return res + "==";
      case 3: return res + "=";
    }
  },
  decompressFromBase64: function(input) {
    if (input == null) return "";
    if (input == "") return null;
    return LZString._decompress(input.length, 32, function(index){ return "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".indexOf(input.charAt(index)); });
  },
  _compress: function(uncompressed, bitsPerChar, getCharFromInt) {
    if (uncompressed == null) return "";
    var i, value, context_dictionary= {}, context_dictionaryToCreate= {}, context_c="", context_wc="", context_w="", context_enlargeIn= 2, context_dictSize= 3, context_numBits= 2, context_data=[], context_data_val=0, context_data_position=0, ii;
    for (ii = 0; ii < uncompressed.length; ii += 1) {
      context_c = uncompressed.charAt(ii);
      if (!Object.prototype.hasOwnProperty.call(context_dictionary,context_c)) {
        context_dictionary[context_c] = context_dictSize++;
        context_dictionaryToCreate[context_c] = true;
      }
      context_wc = context_w + context_c;
      if (Object.prototype.hasOwnProperty.call(context_dictionary,context_wc)) {
        context_w = context_wc;
      } else {
        if (Object.prototype.hasOwnProperty.call(context_dictionaryToCreate,context_w)) {
          if (context_w.charCodeAt(0)<256) {
            for (i=0 ; i<context_numBits ; i++) { context_data_val = (context_data_val << 1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } }
            value = context_w.charCodeAt(0);
            for (i=0 ; i<8 ; i++) { context_data_val = (context_data_val << 1) | (value&1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = value >> 1; }
          } else {
            value = 1;
            for (i=0 ; i<context_numBits ; i++) { context_data_val = (context_data_val << 1) | value; if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = 0; }
            value = context_w.charCodeAt(0);
            for (i=0 ; i<16 ; i++) { context_data_val = (context_data_val << 1) | (value&1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = value >> 1; }
          }
          context_enlargeIn--; if (context_enlargeIn == 0) { context_enlargeIn = Math.pow(2, context_numBits); context_numBits++; }
          delete context_dictionaryToCreate[context_w];
        } else {
          value = context_dictionary[context_w];
          for (i=0 ; i<context_numBits ; i++) { context_data_val = (context_data_val << 1) | (value&1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = value >> 1; }
        }
        context_enlargeIn--; if (context_enlargeIn == 0) { context_enlargeIn = Math.pow(2, context_numBits); context_numBits++; }
        context_dictionary[context_wc] = context_dictSize++;
        context_w = String(context_c);
      }
    }
    if (context_w !== "") {
      if (Object.prototype.hasOwnProperty.call(context_dictionaryToCreate,context_w)) {
        if (context_w.charCodeAt(0)<256) {
          for (i=0 ; i<context_numBits ; i++) { context_data_val = (context_data_val << 1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } }
          value = context_w.charCodeAt(0);
          for (i=0 ; i<8 ; i++) { context_data_val = (context_data_val << 1) | (value&1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = value >> 1; }
        } else {
          value = 1;
          for (i=0 ; i<context_numBits ; i++) { context_data_val = (context_data_val << 1) | value; if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = 0; }
          value = context_w.charCodeAt(0);
          for (i=0 ; i<16 ; i++) { context_data_val = (context_data_val << 1) | (value&1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = value >> 1; }
        }
        context_enlargeIn--; if (context_enlargeIn == 0) { context_enlargeIn = Math.pow(2, context_numBits); context_numBits++; }
        delete context_dictionaryToCreate[context_w];
      } else {
        value = context_dictionary[context_w];
        for (i=0 ; i<context_numBits ; i++) { context_data_val = (context_data_val << 1) | (value&1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = value >> 1; }
      }
      context_enlargeIn--; if (context_enlargeIn == 0) { context_enlargeIn = Math.pow(2, context_numBits); context_numBits++; }
    }
    value = 2;
    for (i=0 ; i<context_numBits ; i++) { context_data_val = (context_data_val << 1) | (value&1); if (context_data_position == bitsPerChar-1) { context_data_position = 0; context_data.push(getCharFromInt(context_data_val)); context_data_val = 0; } else { context_data_position++; } value = value >> 1; }
    while (true){ context_data_val = (context_data_val << 1); if (context_data_position == bitsPerChar-1) { context_data.push(getCharFromInt(context_data_val)); break; } else context_data_position++; }
    return context_data.join("");
  },
  _decompress: function(length, resetValue, getNextValue) {
    var dictionary = [], next, enlargeIn = 4, dictSize = 4, numBits = 3, entry = "", result = [], i, w, bits, resb, maxpower, power, c, data = {val:getNextValue(0), position:resetValue, index:1};
    for (i = 0; i < 3; i += 1) { dictionary[i] = i; }
    bits = 0; maxpower = Math.pow(2,2); power=1;
    while (power!=maxpower) { resb = data.val & data.position; data.position >>= 1; if (data.position == 0) { data.position = resetValue; data.val = getNextValue(data.index++); } bits |= (resb>0 ? 1 : 0) * power; power <<= 1; }
    switch (next = bits) { case 0: bits = 0; maxpower = Math.pow(2,8); power=1; while (power!=maxpower) { resb = data.val & data.position; data.position >>= 1; if (data.position == 0) { data.position = resetValue; data.val = getNextValue(data.index++); } bits |= (resb>0 ? 1 : 0) * power; power <<= 1; } c = String.fromCharCode(bits); break; case 1: bits = 0; maxpower = Math.pow(2,16); power=1; while (power!=maxpower) { resb = data.val & data.position; data.position >>= 1; if (data.position == 0) { data.position = resetValue; data.val = getNextValue(data.index++); } bits |= (resb>0 ? 1 : 0) * power; power <<= 1; } c = String.fromCharCode(bits); break; case 2: return ""; }
    dictionary[3] = c; w = c; result.push(c);
    while (true) {
      if (data.index > length) return "";
      bits = 0; maxpower = Math.pow(2,numBits); power=1;
      while (power!=maxpower) { resb = data.val & data.position; data.position >>= 1; if (data.position == 0) { data.position = resetValue; data.val = getNextValue(data.index++); } bits |= (resb>0 ? 1 : 0) * power; power <<= 1; }
      switch (c = bits) { case 0: bits = 0; maxpower = Math.pow(2,8); power=1; while (power!=maxpower) { resb = data.val & data.position; data.position >>= 1; if (data.position == 0) { data.position = resetValue; data.val = getNextValue(data.index++); } bits |= (resb>0 ? 1 : 0) * power; power <<= 1; } dictionary[dictSize++] = String.fromCharCode(bits); c = dictSize-1; enlargeIn--; break; case 1: bits = 0; maxpower = Math.pow(2,16); power=1; while (power!=maxpower) { resb = data.val & data.position; data.position >>= 1; if (data.position == 0) { data.position = resetValue; data.val = getNextValue(data.index++); } bits |= (resb>0 ? 1 : 0) * power; power <<= 1; } dictionary[dictSize++] = String.fromCharCode(bits); c = dictSize-1; enlargeIn--; break; case 2: return result.join(''); }
      if (enlargeIn == 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
      if (dictionary[c]) entry = dictionary[c]; else { if (c === dictSize) entry = w + w.charAt(0); else return null; }
      result.push(entry);
      dictionary[dictSize++] = w + entry.charAt(0);
      enlargeIn--;
      w = entry;
      if (enlargeIn == 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
    }
  }
};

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
  let plantIdCounter = 0; // 每缸独立，在 renderFishesAndPlants 时从当前 plants 计算恢复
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

  // ==================== 多鱼缸系统 ====================
  let currentTankId = 'default'; // 当前鱼缸ID
  let currentTankName = '我的鱼缸'; // 当前鱼缸名称
  let currentTankCreatedAt = Date.now(); // 当前鱼缸创建时间
  let tanks = []; // 所有鱼缸列表

  // 初始化 IndexedDB 数据库

  let bgAudio = null;
  let bgMusicEnabled = false;

  // 重力感应状态
  let gravityEnabled = false;
  let gravityX = 0; // X轴倾斜值 (-90 ~ 90)
  let gravityY = 0; // Y轴倾斜值 (-90 ~ 90)
  let gravitySensitivity = 0.3; // 重力感应灵敏度 (0.1~1.0)

  let stats = {
    addFishClicks: 0,      // 点击添加鱼按钮次数
    feedFishClicks: 0,     // 点击喂鱼按钮次数
    successfulFeeds: 0,     // 成功喂鱼次数(鱼实际变大)
    plantsCollected: 0,     // 收集水草次数
    cleanCount: 0,          // 清理次数
    petFishClicks: 0,      // 点击鱼的次数(摸鱼)
    giftsSent: 0,           // 送礼次数
    giftsReceived: 0,       // 收礼次数
    legendBaitUsed: 0,      // 传说鱼饵使用次数
    magicBaitUsed: 0,       // 神奇鱼饵使用次数
    shrinkBaitUsed: 0,      // 缩小鱼饵使用次数
    restoreBaitUsed: 0      // 还原鱼饵使用次数
  };

  // 礼物系统全局变量
  const INITIAL_GIFT_COUNT = 1; // 初始礼物数
  let giftCount = INITIAL_GIFT_COUNT; // 当前剩余礼物数
  let totalGiftsSent = 0; // 历史送礼总数
  let usedCodes = []; // 已使用的礼物码列表
  let userId = ''; // 用户唯一ID(设备指纹)

  // 开发者模式
  const DEV_MODE_PASSWORD = 'fish666'; // 测试口令
  const DEV_DAILY_LIMIT = 3; // 每日测试口令使用次数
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
  const LAST_VISIT_KEY = 'fishTankLastVisitTime';
  let lastVisitTime = null; // 上次访问时间戳

  // 特殊鱼饵状态
  let nextFeedMagicBait = false; // 下次喂鱼触发神奇鱼饵（2倍）
  let nextFeedLegendBait = false; // 下次喂鱼触发传说鱼饵（10倍）
  let nextFeedShrinkBait = false; // 下次喂鱼触发缩小鱼饵（1/2倍）
  let nextFeedRestoreBait = false; // 下次喂鱼触发还原鱼饵（1倍）

  // 生成用户唯一ID

  const itemToEmojiMap = {
    '金鱼': '🐠', '小鱼': '🐟', '鲨鱼': '🦈', '章鱼': '🐙', '乌贼': '🦑',
    '螃蟹': '🦀', '虾': '🦐', '贝壳': '🐚', '海马': '🐴', '海豚': '🐬',
    '鲸鱼': '🐳', '水母': '🪼', '乌龟': '🐢', '珊瑚': '🪸', '海星': '⭐',
    '海胆': '🦔', '龙虾': '🦞', '河豚': '🐡', '飞鱼': '🐠', '热带鱼': '🐠',
    '神仙鱼': '🐠', '斗鱼': '🐟', '锦鲤': '🐟', '魟鱼': '🦈', '鲨鱼': '🦈',
    '青蛙': '🐸', '鸭子': '🦆', '天鹅': '🦢', '鲸鲨': '🦈', '海豹': '🦭',
    '海狮': '🦭', '海象': '🦣', '三文鱼': '🐟', '金枪鱼': '🐟', '鳗鱼': '🐟',
    '海龟': '🐢', '蜥蜴': '🦎', '蛇': '🐍', '恐龙': '🦕', '龙': '🐉',
    '独角兽': '🦄', '凤凰': '🦅', '鹰': '🦅', '鹦鹉': '🦜', '猫': '🐱',
    '狗': '🐶', '兔子': '🐰', '熊猫': '🐼', '狐狸': '🦊', '熊': '🐻',
    '老虎': '🐯', '狮子': '🦁', '豹': '🐆', '马': '🐴', '鹿': '🦌',
    '牛': '🐮', '猪': '🐷', '羊': '🐑', '鸡': '🐔', '鹰': '🦅',
    '孔雀': '🦚', '火烈鸟': '🦩', '鸽子': '🐦', '猫头鹰': '🦉', '蝴蝶': '🦋',
    '蜜蜂': '🐝', '瓢虫': '🐞', '蚂蚁': '🐜', '蜗牛': '🐌', '毛毛虫': '🐛'
  };

  // 检测是否在iframe中
  const isInIframe = window.self !== window.top;


  // 初始化 IndexedDB 数据库 (优化版本)
  function initDB() {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const SHORT_TIMEOUT = 3000; // 优化: 减少到3秒超时
      const timeout = setTimeout(() => {
        console.error('[initDB] 超时 (3秒)');
        reject(new Error('IndexedDB init timeout'));
      }, SHORT_TIMEOUT);

      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        
        request.onerror = () => {
          clearTimeout(timeout);
          console.error('IndexedDB 打开失败:', request.error);
          reject(request.error);
        };
        
        request.onsuccess = () => {
          clearTimeout(timeout);
          db = request.result;
          console.log(`IndexedDB 数据库连接成功 (${Date.now() - startTime}ms)`);
          resolve(db);
        };
        
        request.onupgradeneeded = (event) => {
          const database = event.target.result;
          const oldVersion = event.oldVersion;
          console.log(`[initDB] 数据库升级: v${oldVersion} -> v${DB_VERSION}`);
          try {
            // 优化: 简化对象存储创建逻辑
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

  // 安全初始化 - 带fallback版本
  async function safeInitDB() {
    try {
      return await initDB();
    } catch (error) {
      console.warn('[safeInitDB] IndexedDB初始化失败，使用内存存储:', error);
      db = null; // 设置为null，让后续函数使用本地存储fallback
      return null;
    }
  }

  // 保存当前鱼缸数据到 IndexedDB (带fallback)
  function saveGameDataToDB() {
    if (!db) { 
      // Fallback到localStorage
      try {
        const fallbackData = {
          fishes, plants, lastAddFishTime, lastFeedFishTime, achievements, 
          nextPlantGenerateTime, stats, giftData: { giftCount, totalGiftsSent, usedCodes, userId, devDailyUsage, devLastUsageDate },
          offlineEventLog, offlineStats, dailyData: { dailyOnlineEventCount, dailyOfflineEventCount, dailyEventDate },
          currentTankId, preferences: { bgMusicEnabled, gravityEnabled, gravitySensitivity }
        };
        localStorage.setItem('fishTankFallback', JSON.stringify(fallbackData));
        console.log('[saveGameDataToDB] 数据已保存到 localStorage fallback');
        return Promise.resolve();
      } catch (e) {
        console.warn('[saveGameDataToDB] localStorage fallback也失败:', e);
        return Promise.reject(new Error('存储不可用'));
      }
    }
    
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const timeout = setTimeout(() => {
        console.warn('[saveGameDataToDB] 保存超时,使用fallback');
        // 超时后fallback到localStorage
        try {
          const fallbackData = {
            fishes, plants, lastAddFishTime, lastFeedFishTime, achievements, 
            nextPlantGenerateTime, stats, giftData: { giftCount, totalGiftsSent, usedCodes, userId, devDailyUsage, devLastUsageDate },
            offlineEventLog, offlineStats, dailyData: { dailyOnlineEventCount, dailyOfflineEventCount, dailyEventDate },
            currentTankId, preferences: { bgMusicEnabled, gravityEnabled, gravitySensitivity }
          };
          localStorage.setItem('fishTankFallback', JSON.stringify(fallbackData));
          resolve();
        } catch (e) {
          reject(new Error('存储不可用'));
        }
      }, 2000); // 2秒超时

      try {
        const fishData = fishes.map(f => ({ id: f.id, type: f.type, x: f.x, y: f.y, dx: f.dx, dy: f.dy, feedCount: f.feedCount||0, isSpecial: f.isSpecial||false, collected: f.collected||false, name: f.name||'', description: f.description||'', collectedAt: f.collectedAt||null, sender: f.sender||'', blessing: f.blessing||'' }));
        const plantData = [];
        const data = { id: 'gameData', fishes: fishData, plants: plantData, lastAddFishTime, lastFeedFishTime, achievements, nextPlantGenerateTime, stats, giftData: { giftCount, totalGiftsSent, usedCodes, userId, devDailyUsage, devLastUsageDate }, offlineEventLog, offlineStats, dailyData: { dailyOnlineEventCount, dailyOfflineEventCount, dailyEventDate }, currentTankId, preferences: { bgMusicEnabled, gravityEnabled, gravitySensitivity } };
        
        const transaction = db.transaction(['fishTankData', 'tanks'], 'readwrite');
        transaction.objectStore('fishTankData').put(data);
        
        const tankData = {
          id: currentTankId,
          name: currentTankName,
          fishes: fishData,
          plants: plantData,
          lastAddFishTime,
          lastFeedFishTime,
          nextPlantGenerateTime,
          createdAt: currentTankCreatedAt,
          lastFishId: fishIdCounter
        };
        transaction.objectStore('tanks').put(tankData);
        
        transaction.oncomplete = () => { 
          clearTimeout(timeout);
          console.log(`游戏数据已保存到 IndexedDB (${Date.now() - startTime}ms)`); 
          resolve(); 
        };
        transaction.onerror = () => { 
          clearTimeout(timeout);
          console.error('IndexedDB保存失败,尝试localStorage:', transaction.error);
          // 错误时fallback到localStorage
          try {
            const fallbackData = {
              fishes, plants, lastAddFishTime, lastFeedFishTime, achievements, 
              nextPlantGenerateTime, stats, giftData: { giftCount, totalGiftsSent, usedCodes, userId, devDailyUsage, devLastUsageDate },
              offlineEventLog, offlineStats, dailyData: { dailyOnlineEventCount, dailyOfflineEventCount, dailyEventDate },
              currentTankId, preferences: { bgMusicEnabled, gravityEnabled, gravitySensitivity }
            };
            localStorage.setItem('fishTankFallback', JSON.stringify(fallbackData));
            resolve();
          } catch (e) {
            reject(transaction.error);
          }
        };
      } catch (error) {
        clearTimeout(timeout);
        console.error('[saveGameDataToDB] 操作异常:', error);
        reject(error);
      }
    });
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

  // 保存单个鱼缸数据
  function saveTankData(tankId, tankData) {
    return new Promise((resolve, reject) => {
      if (!db) { reject(new Error('DB not initialized')); return; }
      const transaction = db.transaction(['tanks'], 'readwrite');
      const request = transaction.objectStore('tanks').put({ id: tankId, ...tankData });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  // 加载单个鱼缸数据 (带超时保护)
  function loadTankData(tankId) {
    if (!db) { return Promise.resolve(null); } // Fallback
    
    return new Promise((resolve, reject) => {
      const TIMEOUT = 1000; // 1秒超时
      const timeout = setTimeout(() => {
        console.warn('[loadTankData] 加载超时:', tankId);
        resolve(null);
      }, TIMEOUT);

      try {
        const transaction = db.transaction(['tanks'], 'readonly');
        const request = transaction.objectStore('tanks').get(tankId);
        
        request.onsuccess = () => {
          clearTimeout(timeout);
          resolve(request.result || null);
        };
        
        request.onerror = () => {
          clearTimeout(timeout);
          console.warn('[loadTankData] 加载失败:', tankId);
          resolve(null);
        };
      } catch (error) {
        clearTimeout(timeout);
        console.warn('[loadTankData] 操作异常:', error);
        resolve(null);
      }
    });
  }

  // 加载所有鱼缸列表 (带超时保护)
  function loadAllTanks() {
    if (!db) { return Promise.resolve([]); } // Fallback
    
    return new Promise((resolve, reject) => {
      const TIMEOUT = 2000; // 2秒超时
      const timeout = setTimeout(() => {
        console.warn('[loadAllTanks] 加载超时');
        resolve([]);
      }, TIMEOUT);

      try {
        const tanks = [];
        const transaction = db.transaction(['tanks'], 'readonly');
        const store = transaction.objectStore('tanks');
        
        store.openCursor().onsuccess = (event) => {
          const cursor = event.target.result;
          if (cursor) {
            tanks.push(cursor.value);
            cursor.continue();
          } else {
            clearTimeout(timeout);
            resolve(tanks);
          }
        };
        
        store.openCursor().onerror = () => {
          clearTimeout(timeout);
          console.warn('[loadAllTanks] 加载失败');
          resolve([]); // 失败时返回空数组
        };
      } catch (error) {
        clearTimeout(timeout);
        console.warn('[loadAllTanks] 操作异常:', error);
        resolve([]);
      }
    });
  }

  // 删除鱼缸
  function deleteTank(tankId) {
    return new Promise((resolve, reject) => {
      if (!db) { reject(new Error('DB not initialized')); return; }
      const transaction = db.transaction(['tanks', 'tankBackgrounds'], 'readwrite');
      transaction.objectStore('tanks').delete(tankId);
      transaction.objectStore('tankBackgrounds').delete(tankId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  // 从 IndexedDB 加载游戏数据
  function loadGameDataFromDB() {
    return new Promise((resolve, reject) => {
      if (!db) { reject(new Error('DB not initialized')); return; }
      const transaction = db.transaction(['fishTankData'], 'readonly');
      const store = transaction.objectStore('fishTankData');
      const request = store.get('gameData');
      request.onsuccess = () => { resolve(request.result || null); };
      request.onerror = () => { reject(request.error); };
    });
  }

  // 保存背景图到 IndexedDB (当前鱼缸)
  function saveBackgroundToDB(dataUrl) {
    return new Promise((resolve, reject) => {
      if (!db) { reject(new Error('DB not initialized')); return; }
      
      try {
        const base64 = dataUrl.split(',')[1];
        const binary = atob(base64);
        const array = [];
        for (let i = 0; i < binary.length; i++) {
          array.push(binary.charCodeAt(i));
        }
        const mimeType = dataUrl.split(';')[0].split(':')[1] || 'image/jpeg';
        const blob = new Blob([new Uint8Array(array)], { type: mimeType });
        
        // 只保存到新的 tankBackgrounds 存储（按鱼缸ID隔离）
        // 不再写入旧的 'background' 存储，避免 fallback 时互相覆盖
        const transaction = db.transaction(['tankBackgrounds'], 'readwrite');
        transaction.objectStore('tankBackgrounds').put({ id: currentTankId, blob, timestamp: Date.now() });
        transaction.oncomplete = () => { console.log('背景图已保存到 IndexedDB'); resolve(); };
        transaction.onerror = () => { reject(transaction.error); };
      } catch (err) {
        reject(err);
      }
    });
  }

  // 从 IndexedDB 加载背景图 (当前鱼缸)
  function loadBackgroundFromDB() {
    return new Promise((resolve, reject) => {
      if (!db) { reject(new Error('DB not initialized')); return; }
      const transaction = db.transaction(['tankBackgrounds'], 'readonly');
      const request = transaction.objectStore('tankBackgrounds').get(currentTankId);
      request.onsuccess = () => {
        if (request.result?.blob) {
          resolve(URL.createObjectURL(request.result.blob));
        } else {
          // 回退到旧的全局背景
          const oldTransaction = db.transaction(['background'], 'readonly');
          const oldRequest = oldTransaction.objectStore('background').get('tankBackground');
          oldRequest.onsuccess = () => resolve(oldRequest.result?.blob ? URL.createObjectURL(oldRequest.result.blob) : null);
        }
      };
      request.onerror = () => { reject(request.error); };
    });
  }

  // 显示存档管理面板
  function showSavePanel() {
    const overlay = document.createElement('div');
    overlay.id = 'savePanelOverlay';
    overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.7);z-index:1000;display:flex;align-items:center;justify-content:center;';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    overlay.innerHTML = '<div style="position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:linear-gradient(135deg,#1a1a2e 0%,#16213e 100%);padding:30px;border-radius:20px;color:#fff;width:280px;box-shadow:0 15px 50px rgba(0,0,0,0.5);">' +
      '<div style="text-align:center;font-size:18px;font-weight:bold;margin-bottom:20px;">📦 存档管理</div>' +
      '<div style="display:flex;flex-direction:column;gap:10px;">' +
      '<button onclick="exportSave()" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">📤 导出存档</button>' +
      '<button onclick="document.getElementById(\'saveFileInput\').click()" style="padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">📥 导入存档</button>' +
      '</div>' +
      '<button onclick="document.getElementById(\'savePanelOverlay\').remove()" style="margin-top:20px;width:100%;padding:12px;border:none;border-radius:10px;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;">关闭</button>' +
      '<input type="file" id="saveFileInput" accept=".json" style="display:none;" onchange="importSave(this.files[0])">' +
      '</div>';

    document.body.appendChild(overlay);
  }

  // 导出存档（支持多鱼缸）
  function exportSave() {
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
    URL.revokeObjectURL(url);
    alert('存档已导出！（包含 ' + tanks.length + ' 个鱼缸）');
  }

  // 导入存档（支持多鱼缸）
  function importSave(file) {
    if (!file) return;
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
        if (data.version >= 2 && data.tanks && data.currentTankId) {
          // 新格式：完整多鱼缸数据
          tanks = data.tanks;
          currentTankId = data.currentTankId;
          
          // 找到当前鱼缸的数据
          const currentTank = tanks.find(t => t.id === currentTankId);
          if (currentTank) {
            fishes = currentTank.fishes || [];
            currentTankName = currentTank.name || '我的鱼缸';
          }
        } else if (data.fishes && data.stats) {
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
        achievements = data.achievements || [];
        giftCount = data.giftCount || 1;
        usedCodes = data.usedCodes || [];
        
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
    achievements = data.achievements || [];
    nextPlantGenerateTime = data.nextPlantGenerateTime || 0;
    stats = data.stats || { addFishClicks:0, feedFishClicks:0, successfulFeeds:0, plantsCollected:0, cleanCount:0, petFishClicks:0, giftsSent:0, giftsReceived:0, legendBaitUsed:0, magicBaitUsed:0, shrinkBaitUsed:0, restoreBaitUsed:0 };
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
    if (data.currentTankId) {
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
