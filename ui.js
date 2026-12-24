/* =============================================================
 * Corsi 记忆跨度 —— 渲染 / 输入层（浏览器原型）
 * 依赖：core.js（window.Corsi）
 * ============================================================= */
(function () {
  'use strict';

  // 真机部分基础库没有 window 全局（开发者工具里有）；这里做一个安全别名
  const G = (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined' ? globalThis
      : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
  const C = G.Corsi;
  // 浏览器靠 document 取画布；小游戏没有 DOM，用平台层预创建的屏幕画布
  const canvas = (typeof document !== 'undefined' && document && typeof document.getElementById === 'function')
    ? document.getElementById('game')
    : (G.__screenCanvas || null);
  if (!canvas) throw new Error('找不到画布：既没有 document.getElementById，也没有 __screenCanvas');
  const ctx = canvas.getContext('2d');

  /* ---------------- 平台能力（微信小游戏 / 浏览器） ---------------- */
  const hasWx = typeof wx !== 'undefined' && wx;

  /* ---------------- 字体（均为 SIL OFL 1.1，可商用） ----------------
   * 正文/系统：PingFang SC 等系统字体
   * title  ：站酷快乐体（其它页面的中文标题/按钮）
   * display：975 圆体 Bold（封面大标题、段位名，压重心）
   * hand   ：小赖字体 Regular（封面正文/标签/提示/按钮，手写圆润）
   * num    ：Fredoka SemiBold（数字）
   * ------------------------------------------------------------------ */
  const FONT_BODY = '-apple-system, "PingFang SC", "Microsoft YaHei", "HarmonyOS Sans SC", "Noto Sans SC", "Segoe UI", sans-serif';
  let FONT_TITLE = '"CorsiTitle", ' + FONT_BODY;
  let FONT_DISPLAY = '"CorsiDisplay", ' + FONT_BODY;
  let FONT_HAND = '"CorsiHand", ' + FONT_BODY;
  let FONT_NUM = '"CorsiNum", ' + FONT_BODY;
  (function initFonts() {
    function wxFont(path) {
      try {
        if (hasWx && typeof wx.loadFont === 'function') return wx.loadFont(path);
      } catch (e) { /* 忽略，退回系统字体 */ }
      return null;
    }
    const a = wxFont('art/title.ttf');   if (a) FONT_TITLE = '"' + a + '", ' + FONT_BODY;
    const b = wxFont('art/display.ttf'); if (b) FONT_DISPLAY = '"' + b + '", ' + FONT_BODY;
    const c = wxFont('art/hand.ttf');    if (c) FONT_HAND = '"' + c + '", ' + FONT_BODY;
    const d = wxFont('art/num.ttf');     if (d) FONT_NUM = '"' + d + '", ' + FONT_BODY;
  })();

  /* ---------------- 安全区 / 胶囊按钮（由 wx-shim 提供） ---------------- */
  // 微信小游戏右上角有胶囊按钮，刘海屏顶部还有安全区；HUD 要避开它们。
  // 浏览器里 __safe 不存在，全部按 0 处理，布局与以前一致。
  let SAFE_TOP = 0, SAFE_BOTTOM = 0;
  let HUD_Y = 44;              // HUD 文字基准线（原来固定 44）

  function readSafe() {
    const sf = (G.__safe && typeof G.__safe === 'object') ? G.__safe : null;
    SAFE_TOP = sf ? Math.max(0, Number(sf.top) || 0) : 0;
    SAFE_BOTTOM = sf ? Math.max(0, Number(sf.bottom) || 0) : 0;
    const cb = sf ? Number(sf.capsuleBottom) || 0 : 0;
    // HUD 最上面的小字约在 HUD_Y - 28，放到胶囊/安全区下方
    HUD_Y = Math.max(44, SAFE_TOP + 34, cb ? cb + 34 : 0);
  }
  readSafe();

  /** 点错时的触感反馈：小游戏用 wx.vibrateShort，浏览器用 navigator.vibrate */
  function vibrateError() {
    try {
      if (hasWx && typeof wx.vibrateShort === 'function') {
        wx.vibrateShort({ type: 'medium' });
      } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(35);
      }
    } catch (e) { /* 不支持就跳过 */ }
  }

  /* ---------------- 背景音乐 / 音效（各自独立开关） ---------------- */
  let bgm = null;
  let bgmOn = true;    // 背景音乐
  let sfxOn = true;    // 音效
  try {
    // 以前的 corsi.sound 同时管两个；迁移时作为两者的默认值
    const old = G.localStorage.getItem('corsi.sound');
    const b = G.localStorage.getItem('corsi.bgm');
    const s = G.localStorage.getItem('corsi.sfx');
    bgmOn = (b !== null ? b !== '0' : old !== '0');
    sfxOn = (s !== null ? s !== '0' : old !== '0');
  } catch (e) { /* 忽略 */ }

  function ensureBgm() {
    if (!bgmOn) return;
    if (bgm) {
      try { bgm.play(); } catch (e) { /* 忽略 */ }
      return;
    }
    try {
      if (hasWx && typeof wx.createInnerAudioContext === 'function') {
        bgm = wx.createInnerAudioContext();
        bgm.src = 'audio/bgm.mp3';
        bgm.loop = true;
        bgm.volume = 0.32;
        bgm.play();
      } else if (typeof Audio !== 'undefined') {
        bgm = new Audio('audio/bgm.mp3');
        bgm.loop = true;
        bgm.volume = 0.22;
        bgm.play().catch(function () { /* 浏览器自动播放策略 */ });
      }
    } catch (e) { /* 忽略 */ }
  }

  function setBgmOn(v) {
    bgmOn = v;
    try { G.localStorage.setItem('corsi.bgm', v ? '1' : '0'); } catch (e) { /* 忽略 */ }
    try {
      if (bgm) {
        if (v) bgm.play(); else bgm.pause();
      } else if (v) {
        ensureBgm();
      }
    } catch (e) { /* 忽略 */ }
  }

  function setSfxOn(v) {
    sfxOn = v;
    try { G.localStorage.setItem('corsi.sfx', v ? '1' : '0'); } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 音效（WebAudio 合成，不需要音频文件） ---------------- */
  // 9 个方块对应 C 大调五声音阶（C D E G A），点亮 / 点对时发对应音高
  const NOTE_FREQ = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99];
  let audioCtx = null;

  function ensureAudio() {
    if (audioCtx) return audioCtx;
    try {
      if (hasWx && typeof wx.createWebAudioContext === 'function') {
        audioCtx = wx.createWebAudioContext();
      } else {
        const AC = (typeof AudioContext !== 'undefined') ? AudioContext
          : (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
        if (AC) audioCtx = new AC();
      }
    } catch (e) { audioCtx = null; }
    return audioCtx;
  }

  /** 浏览器要求用户手势后才能出声：第一次点击时 resume */
  function resumeAudio() {
    try {
      const ac = ensureAudio();
      if (ac && ac.state === 'suspended' && typeof ac.resume === 'function') ac.resume();
    } catch (e) { /* 忽略 */ }
  }

  function beep(freq, dur, gain, type, delay) {
    if (!sfxOn) return;
    const ac = ensureAudio();
    if (!ac) return;
    try {
      const t0 = (ac.currentTime || 0) + (delay || 0);
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.15), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (e) { /* 忽略 */ }
  }

  function playNote(idx, dur, gain) {
    const f = NOTE_FREQ[((idx % NOTE_FREQ.length) + NOTE_FREQ.length) % NOTE_FREQ.length];
    beep(f, dur || 0.3, gain || 0.13, 'sine');
  }

  function playWrong() {
    beep(150, 0.28, 0.16, 'square');
  }

  function playClear() {
    beep(NOTE_FREQ[3], 0.18, 0.11, 'sine', 0);
    beep(NOTE_FREQ[4], 0.18, 0.11, 'sine', 0.1);
    beep(NOTE_FREQ[5], 0.34, 0.13, 'sine', 0.2);
  }

  /* ---------------- 粒子（点对光点 / 庆祝彩带） ---------------- */
  const particles = [];

  function spawnBurst(x, y, color, n, radius) {
    const now = performance.now();
    const r0 = radius || 0;
    for (let i = 0; i < (n || 8); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.0 + Math.random() * 2.6;
      particles.push({
        x: x + Math.cos(a) * r0, y: y + Math.sin(a) * r0,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.5,
        t0: now, life: 380 + Math.random() * 220,
        size: 2.4 + Math.random() * 2.6, color: color || '#2E96F5',
        kind: 'spark'
      });
    }
  }

  function spawnConfetti(n, colors) {
    const now = performance.now();
    for (let i = 0; i < (n || 60); i++) {
      particles.push({
        x: Math.random() * W, y: -20 - Math.random() * H * 0.35,
        vx: (Math.random() - 0.5) * 1.4, vy: 1.2 + Math.random() * 1.8,
        t0: now, life: 1600 + Math.random() * 900,
        size: 4 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)] || '#E39A10',
        kind: 'confetti', rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.2
      });
    }
  }

  function updateParticles(now, dt) {
    if (!particles.length) return;
    const step = Math.min(48, dt) / 16;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      if (now - p.t0 > p.life) { particles.splice(i, 1); continue; }
      p.x += p.vx * step;
      p.y += p.vy * step;
      if (p.kind === 'confetti') { p.vy += 0.012 * step; p.rot += p.vr * step; }
      else { p.vy += 0.07 * step; }
    }
  }

  function drawParticles(now) {
    if (!particles.length) return;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const k = 1 - (now - p.t0) / p.life;
      if (k <= 0) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, k * 1.6));
      ctx.fillStyle = p.color;
      if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + k * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- 好友排行（开放数据域） ---------------- */
  let odc = null;
  try {
    if (hasWx && typeof wx.getOpenDataContext === 'function') {
      odc = wx.getOpenDataContext();
      // sharedCanvas 的宽高只能在主域设置（开放数据域里设置无效）。
      // 与 openDataContext/index.js 的 W×2 / H×2（320×470 @2x）保持一致
      if (odc && odc.canvas) {
        odc.canvas.width = 640;
        odc.canvas.height = 940;
      }
    }
  } catch (e) { odc = null; }

  /**
   * 好友排行 / 托管数据属于「微信朋友关系」个人信息，调用前需要先拿到用户隐私授权。
   * 这里用官方隐私授权弹窗组件：MP 后台「基本设置 → 隐私授权弹窗」开启，
   * 并在《用户隐私保护指引》里声明「微信朋友关系」。
   * 用户拒绝时不影响游戏主流程，只是不上榜 / 不上报。
   */
  function withPrivacy(fn) {
    if (!hasWx) { fn(); return; }
    try {
      if (typeof wx.requirePrivacyAuthorize === 'function') {
        wx.requirePrivacyAuthorize({
          success: function () { try { fn(); } catch (e) { /* 忽略 */ } },
          fail: function () { /* 用户拒绝：跳过 */ }
        });
        return;
      }
    } catch (e) { /* 忽略 */ }
    fn();
  }

  /** 传给开放数据域的「我自己的成绩」，用于显示我的排名 */
  function boardMe() {
    return {
      bestLevel: save.bestLevel || 0,
      bestSpan: save.bestSpan || 0,
      endlessLevel: save.endlessLevel || 0,
      endlessSpan: save.endlessSpan || 0
    };
  }

  function openBoard(mode) {
    if (!odc) return;
    boardMode = (mode === 'endless') ? 'endless' : 'classic';
    withPrivacy(function () {
      state.showBoard = true;
      try { odc.postMessage({ type: 'show', mode: boardMode, me: boardMe() }); } catch (e) { /* 忽略 */ }
    });
  }

  function switchBoardMode(mode) {
    if (!odc || boardMode === mode) return;
    boardMode = mode;
    try { odc.postMessage({ type: 'show', mode: boardMode, me: boardMe() }); } catch (e) { /* 忽略 */ }
  }

  function closeBoard() {
    state.showBoard = false;
    boardDrag = null;
    try { odc.postMessage({ type: 'hide' }); } catch (e) { /* 忽略 */ }
  }

  /** 结算时把成绩上报到微信托管数据（只有玩过且上报过的好友才会出现在排行榜里） */
  function uploadScore() {
    if (!hasWx || typeof wx.setUserCloudStorage !== 'function') return;
    withPrivacy(function () {
      try {
        wx.setUserCloudStorage({
          KVDataList: [
            { key: 'bestLevel', value: String(save.bestLevel) },
            { key: 'bestSpan', value: String(save.bestSpan) },
            { key: 'endlessLevel', value: String(save.endlessLevel || 0) },
            { key: 'endlessSpan', value: String(save.endlessSpan || 0) }
          ],
          success: function () {
            if (odc) { try { odc.postMessage({ type: 'refresh', me: boardMe() }); } catch (e) { /* 忽略 */ } }
          },
          fail: function () { /* 忽略 */ }
        });
      } catch (e) { /* 忽略 */ }
    });
  }

  let soundBtn = null;
  let bgmBtn = null;      // 首页「音乐」开关
  let sfxBtn = null;      // 首页「音效」开关
  let boardBtn = null;

  /* ---------------- 配色 ---------------- */
  const COL = {
    bgTop: '#F1F8FF',
    bgBottom: '#D7EAFF',
    tileFill: '#DCEBFF',
    tileFillHover: '#D7EAFF',
    tileStroke: '#B8D5F2',
    glow: '#2E96F5',
    glowSoft: 'rgba(46,150,245,0.45)',
    text: '#173A5C',
    dim: '#5F82A3',
    warn: '#E0564A',
    gold: '#E39A10'
  };

  /* ---------------- 美术资源（SenseNova 生成） ---------------- */
  const artCache = {};
  function loadArt(name) {
    if (artCache[name]) return artCache[name];
    let img = null;
    try {
      if (hasWx && typeof wx.createImage === 'function') img = wx.createImage();
      else if (typeof Image !== 'undefined') img = new Image();
    } catch (e) { img = null; }
    if (!img) return null;
    img.__ready = false;
    img.onload = function () { img.__ready = true; };
    try { img.src = 'art/' + name; } catch (e) { /* 忽略 */ }
    artCache[name] = img;
    return img;
  }

  function artReady(img) {
    return !!img && img.__ready;
  }

  /** 以 cover 方式把图片铺满给定矩形（居中裁切） */
  function drawCover(img, x, y, w, h) {
    const iw = img.width || img.naturalWidth || 0;
    const ih = img.height || img.naturalHeight || 0;
    if (!iw || !ih) return;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s;
    const sh = h / s;
    try {
      ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 画布尺寸 ---------------- */
  let W = 0, H = 0, DPR = 1;

  function resize() {
    readSafe();
    const vw = G.innerWidth || 430;
    const vh = G.innerHeight || 860;
    // 浏览器里是 9:19.5 的手机画框；小游戏里 canvas 就是全屏，由平台层强制覆盖
    const AR = G.__FORCE_AR || 9 / 19.5;
    const MAXW = G.__FORCE_MAXW || 520;   // 桌面上最宽这么多，避免被摊开

    let w, h;
    if (vw / vh > AR) { h = vh; w = h * AR; }   // 窗口很宽 -> 按高度定
    else { w = vw; h = w / AR; }                // 窗口很窄 -> 按宽度定
    if (w > MAXW) { w = MAXW; h = w / AR; }
    if (h > vh) { h = vh; w = h * AR; }

    canvas.style.width = Math.floor(w) + 'px';
    canvas.style.height = Math.floor(h) + 'px';

    DPR = Math.min(G.devicePixelRatio || 1, 2);
    W = Math.floor(w);
    H = Math.floor(h);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    computeLayout();
  }

  /* ---------------- 棋盘布局 ---------------- */
  const HUD_TOP = 92;
  const HUD_BOTTOM = 70;
  let board = { x: 0, y: 0, size: 0 };
  let tiles = [];
  let tileSize = 48;
  // 每个方块轻微的倾斜角度（弧度）和大小差异，看起来像手工散落摆放
  const TILE_ROT = [-0.12, 0.07, -0.05, 0.09, -0.10, 0.05, -0.09, 0.14, -0.03];
  const TILE_SIZE_K = [1.0, 1.06, 0.95, 1.03, 0.97, 1.05, 0.94, 1.02, 0.99];
  // 晴空蓝主题的方块：浅蓝扁平（对应概念稿），点亮时变亮蓝 + 光晕
  const CANDY = [
    { c1: '#C9E4FB', c2: '#C3E0FA', c3: '#B7D9F8', edge: '#93C3EC',
      lit1: '#FFC58F', lit2: '#FF8A3D', lit3: '#E06E1F', glow: '#FF8A3D', glowSoft: 'rgba(255,138,61,0.85)' }
  ];

  function computeLayout() {
    const padX = 18;
    const hudTop = HUD_TOP + (HUD_Y - 44);
    const availW = Math.max(200, W - padX * 2);
    const availH = Math.max(200, H - hudTop - HUD_BOTTOM - SAFE_BOTTOM);
    const size = Math.min(availW, availH);
    board.size = size;
    board.x = (W - size) / 2;
    board.y = hudTop + (availH - size) / 2;
    tileSize = Math.max(34, Math.min(size * 0.15, 68));
    tiles = C.BOARD.map(function (p, i) {
      const bx = board.x + p[0] * size;
      const by = board.y + p[1] * size;
      return {
        i: i,
        bx: bx,           // 基准位置
        by: by,
        x: bx,            // 当前渲染/命中位置（会随漂移变化）
        y: by,
        glow: 0,
        press: 0,
        distract: 0,
        popAt: 0,
        rot: TILE_ROT[i] || 0,
        sizeK: TILE_SIZE_K[i] || 1,
        candy: CANDY[i % CANDY.length],
        phaseX: i * 1.7 + (i % 3) * 0.9,   // 每个方块不同相位，漂移轨迹才不整齐
        phaseY: i * 2.3 + (i % 4) * 0.7
      };
    });
  }

  /* ---------------- 复活广告配置 ---------------- */
  const AD_REVIVE_MAX = 1;      // 每局看广告可复活 1 次
  const SHARE_REVIVE_MAX = 1;   // 每局分享可复活 1 次（与广告复活各自独立）
  const AD_MOCK_MS = 5000;      // 模拟广告时长（浏览器原型 / 开发者工具调试开关）

  /** 读一个配置：优先 ad-config.js 的全局变量，其次开发者工具里的本地存储覆盖 */
  function readConfigString(globalKey, storageKey) {
    let v = '';
    try { if (typeof globalThis !== 'undefined' && globalThis[globalKey]) v = globalThis[globalKey]; } catch (e) { /* 忽略 */ }
    if (!v && hasWx) {
      try { if (typeof wx.getStorageSync === 'function') v = wx.getStorageSync(storageKey) || ''; } catch (e) { /* 忽略 */ }
    }
    return String(v || '').trim();
  }

  // 激励视频广告位 ID（ad-config.js → CORSI_AD_UNIT_ID；或 wx.setStorageSync('corsi.adUnitId', 'adunit-xxx')）
  const AD_UNIT_ID = readConfigString('CORSI_AD_UNIT_ID', 'corsi.adUnitId');

  // 模拟广告调试开关（仅开发者工具用；正式提审前必须关）
  let AD_MOCK_DEBUG = false;
  try { if (typeof globalThis !== 'undefined' && globalThis.CORSI_AD_MOCK) AD_MOCK_DEBUG = true; } catch (e) { /* 忽略 */ }
  if (!AD_MOCK_DEBUG && hasWx) {
    try {
      if (typeof wx.getStorageSync === 'function' && wx.getStorageSync('corsi.adMock') === '1') AD_MOCK_DEBUG = true;
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 游戏状态 ---------------- */
  const state = {
    phase: 'ready',      // ready | showing | delay | input | feedback | adOffer | adPlaying | over | celebrate
    mode: 'campaign',    // campaign（主线 20 关） | endless（经典无尽）
    level: 1,
    score: 0,
    combo: 0,
    seq: [],
    inputIdx: 0,
    cfg: null,
    runXp: 0,
    runBestSpan: 0,
    cleared: 0,
    lastGain: 0,
    hint: '',
    hintWarn: false,
    justPassed: false,     // 刚刚通关（过关反馈阶段方块继续漂移，不归位）
    adRevivesLeft: 0,      // 本局剩余广告复活次数
    shareRevivesLeft: 0,   // 本局剩余分享复活次数
    adRevives: 0,
    shareRevives: 0,
    adEndAt: 0,
    nextDistractAt: 0,
    lastRound: -1,        // 用于判断"进入新一轮"
    bannerText: '',
    bannerSub: '',
    bannerStart: 0,
    bannerUntil: 0,
    showBoard: false,     // 好友排行榜弹层
    showAchievements: false,   // 成就弹层
    // 结算用
    overStats: null
  };

  let adBtns = { cont: null, share: null, quit: null };
  let celebrateBtns = { endless: null, home: null, share: null };
  let achBtn = null;         // 首页「成就」按钮
  let homeBtn = null;        // 结算页「返回首页」
  let endlessBtn = null;     // 开场页「无尽模式」按钮
  let startBtn = null;       // 开场页「经典模式」按钮
  let overBoardBtn = null;   // 结算页「好友排行」按钮
  let overShareBtn = null;   // 结算页「分享成绩」按钮
  let shareRevivePending = false;   // 已拉起分享、等用户返回
  let shareReviveArmedAt = 0;
  let boardMode = 'classic';        // 排行榜当前模式：classic | endless
  let boardTabs = { classic: null, endless: null };
  let boardDrag = null;             // 排行榜拖动状态 { startY, lastY, moved }

  let save = C.loadSave();
  let prevLevelInfo = C.levelFromXp(save.xp);

  /* ---------------- 新机制首次提示（每个机制只提示一次） ---------------- */
  const MECH_GUIDE = {
    1: { title: '方块开始移动', sub: '方块会边闪边移动，记住它们最后的位置' },
    2: { title: '干扰闪出现', sub: '紫色闪光是干扰，不是出题顺序，别被它骗了' },
    3: { title: '倒背', sub: '要按闪亮顺序的反方向点回去' },
    4: { title: '记忆方块数量增加', sub: '本关跨度升到 7 位，后面还有 8 位' }
  };
  let mechSeen = {};
  try {
    const rawSeen = G.localStorage.getItem('corsi.mechSeen');
    mechSeen = rawSeen ? (JSON.parse(rawSeen) || {}) : {};
  } catch (e) { mechSeen = {}; }

  /* ---------------- 成就 ---------------- */
  const ACHIEVEMENTS = [
    { id: 'first_clear', name: '初出茅庐', desc: '通过第 1 关' },
    { id: 'combo_5', name: '手感来了', desc: '连续正确 5 次' },
    { id: 'combo_20', name: '连击达人', desc: '连续正确 20 次' },
    { id: 'level_10', name: '渐入佳境', desc: '经典模式通关第 10 关' },
    { id: 'span_8', name: '记忆扩容', desc: '记住 8 个方块' },
    { id: 'endless_15', name: '无尽探索者', desc: '无尽模式闯到第 15 关' },
    { id: 'campaign_20', name: '记忆大师', desc: '首次通关全部 20 关' },
    { id: 'runs_10', name: '常驻玩家', desc: '累计游玩 10 局' },
  ];
  const ACH_MAP = {};
  ACHIEVEMENTS.forEach(function (a) { ACH_MAP[a.id] = a; });
  let achQueue = [];      // 待弹出的成就 toast
  let achToastId = '';
  let achToastUntil = 0;

  function achCount() {
    const got = save.achievements || {};
    let n = 0;
    ACHIEVEMENTS.forEach(function (a) { if (got[a.id]) n++; });
    return n;
  }

  /** 检查并解锁成就（返回本次新解锁的数量） */
  function checkAchievements() {
    if (!save.achievements || typeof save.achievements !== 'object') save.achievements = {};
    const got = save.achievements;
    const unlocked = [];
    const unlock = function (id) {
      if (got[id]) return;
      got[id] = 1;
      unlocked.push(id);
    };
    const cleared = state.cleared || 0;
    if (save.bestLevel >= 1 || cleared >= 1) unlock('first_clear');
    if (state.combo >= 5) unlock('combo_5');
    if (state.combo >= 20) unlock('combo_20');
    if (save.bestLevel >= 10 || (state.mode === 'campaign' && cleared >= 10)) unlock('level_10');
    if (save.bestLevel >= 20 || (state.mode === 'campaign' && cleared >= 20)) unlock('campaign_20');
    if (save.bestSpan >= 8 || (state.cfg && state.cfg.length >= 8)) unlock('span_8');
    if (save.endlessLevel >= 15 || (state.mode === 'endless' && cleared >= 15)) unlock('endless_15');
    if (save.runs >= 10) unlock('runs_10');

    if (unlocked.length) {
      try { C.writeSave(save); } catch (e) { /* 忽略 */ }
      unlocked.forEach(function (id) { achQueue.push(id); });
    }
    return unlocked.length;
  }

  /** 成就 toast：屏幕上方滚动提示，一条 2.2 秒 */
  function drawAchievementToast(t) {
    if (achToastId && t >= achToastUntil) achToastId = '';
    if (!achToastId) {
      if (!achQueue.length) return;
      achToastId = achQueue.shift();
      achToastUntil = t + 2200;
    }
    const info = ACH_MAP[achToastId];
    if (!info) { achToastId = ''; return; }
    const left = achToastUntil - t;
    let alpha = 1;
    if (left < 300) alpha = left / 300;
    const elapsed = 2200 - left;
    if (elapsed < 300) alpha = elapsed / 300;
    alpha = Math.max(0, Math.min(1, alpha));

    const w = Math.min(W - 80, 232);
    const h = 46;
    const x = (W - w) / 2;
    const y = HUD_Y + 46;

    ctx.save();
    ctx.globalAlpha = alpha;
    roundRect(x, y, w, h, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,106,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text('成就达成 · ' + info.name, W / 2, y + 16, 13, '#E39A10', 'center', '700');
    text(info.desc, W / 2, y + 33, 11, '#5F82A3', 'center');
    ctx.restore();
  }

  let lastPhase = '';
  let phaseAt = 0;        // 当前 phase 的开始时间（进场动画用）
  let runEnterAt = 0;     // 一局开始的淡入起点
  let levelSplashUntil = 0;   // 「第 N 关」过场提示结束时间

  /* ---------------- 计时器管理 ---------------- */
  let timers = [];
  function after(ms, fn) { timers.push(setTimeout(fn, ms)); }
  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  /* ---------------- 流程 ---------------- */
  function resetRun() {
    state.level = 1;
    state.score = 0;
    state.combo = 0;
    state.justPassed = false;
    state.runXp = 0;
    state.runBestSpan = 0;
    state.cleared = 0;
    state.adRevivesLeft = AD_REVIVE_MAX;
    state.shareRevivesLeft = SHARE_REVIVE_MAX;
    state.adRevives = 0;
    state.shareRevives = 0;
    state.lastRound = -1;
    state.bannerText = '';
    state.bannerSub = '';
    state.bannerStart = 0;
    state.bannerUntil = 0;
    state.showBoard = false;
    state.overStats = null;
    state.showAchievements = false;
    levelSplashUntil = 0;
  }

  function startRun() {
    clearTimers();
    shareCardPath = '';
    shareCardSeq++;
    ensureBgm();          // 首次触摸时启动背景音乐（浏览器要求用户手势才能播）
    state.mode = 'campaign';
    resetRun();
    prevLevelInfo = C.levelFromXp(save.xp);
    runEnterAt = performance.now();
    nextRound();
  }

  /** 经典模式（无尽）：无移动 / 干扰闪 / 倒背，跨度每关 +1，直到失败 */
  function startEndless() {
    clearTimers();
    shareCardPath = '';
    shareCardSeq++;
    ensureBgm();
    state.mode = 'endless';
    resetRun();
    prevLevelInfo = C.levelFromXp(save.xp);
    runEnterAt = performance.now();
    nextRound();
  }

  /** 回到开场页 */
  function goReady() {
    clearTimers();
    state.phase = 'ready';
    state.showBoard = false;
    state.showAchievements = false;
    state.hint = '';
    state.cfg = null;
    state.seq = [];
    state.overStats = null;
    state.bannerText = '';
    state.bannerSub = '';
    state.bannerStart = 0;
    state.bannerUntil = 0;
    levelSplashUntil = 0;
  }

  function nextRound() {
    clearTimers();
    state.justPassed = false;
    state.cfg = state.mode === 'endless' ? C.endlessConfig(state.level) : C.levelConfig(state.level);

    // 进入新一轮时弹一个横幅，明确告诉玩家"这是新东西，不是上一轮重播"。
    // 横幅期间绝对不能开始闪 —— 否则字盖在方块上，玩家看不清是谁在闪。
    // 无尽模式没有「轮」的概念，不弹横幅。
    let lead = 620;
    let hasBanner = false;
    state.bannerSub = '';
    if (state.mode === 'campaign' && state.cfg.round !== state.lastRound) {
      state.lastRound = state.cfg.round;
      const guide = MECH_GUIDE[state.cfg.round];
      const bannerStart = performance.now();
      state.bannerStart = bannerStart;
      hasBanner = true;
      if (guide && !mechSeen[state.cfg.round]) {
        // 第一次遇到这个机制：除了标题，再多说一句解释它是什么
        mechSeen[state.cfg.round] = 1;
        try { G.localStorage.setItem('corsi.mechSeen', JSON.stringify(mechSeen)); } catch (e) { /* 忽略 */ }
        state.bannerText = '第 ' + state.level + ' 关 · ' + guide.title;
        state.bannerSub = guide.sub;
        state.bannerUntil = bannerStart + 2800;
        lead = 2800 + 300;
      } else {
        state.bannerText = '第 ' + state.level + ' 关 · ' + C.roundTitle(state.cfg.round);
        state.bannerUntil = bannerStart + 2400;
        lead = 2400 + 260;   // 等横幅彻底消失后再开始闪
      }
    }

    // 普通关卡（同一轮里）没有横幅：加一个「第 N 关」过场，再开始闪，
    // 让玩家明确意识到已经进入新关卡。
    levelSplashUntil = 0;
    if (!hasBanner) {
      levelSplashUntil = performance.now() + 1000;
      if (lead < 1150) lead = 1150;
    }

    state.seq = C.generateSequence(C.BOARD.length, state.cfg.length);
    state.inputIdx = 0;
    resetGlow();
    state.phase = 'showing';
    state.hintWarn = false;
    state.hint = '看好顺序（' + state.cfg.length + ' 位）';
    // 干扰闪在记忆阶段随机闪烁：等横幅消失、序列开始后再启动
    state.nextDistractAt = performance.now() + lead + 180;
    playSequence(lead);
  }

  function playSequence(lead) {
    const cfg = state.cfg;
    lead = lead || 620;
    const step = cfg.onMs + cfg.gapMs;
    state.seq.forEach(function (blockIdx, k) {
      after(lead + k * step, function () {
        flashTile(blockIdx, 1);
        playNote(blockIdx, 0.32, 0.11);
      });
    });
    // 演示结束后尽快允许点击：最后一个方块熄灭（约 260ms）后只留一小段停顿，
    // 不再额外等一整个间隔（原来最后一个方块后还要等 onMs+gapMs+120 ≈ 940ms）。
    const total = lead + (state.seq.length - 1) * step + 360;
    after(total, function () {
      if (cfg.delayMs > 0) {
        state.phase = 'delay';
        state.hint = '记住…别急';
        after(cfg.delayMs, beginInput);
      } else {
        beginInput();
      }
    });
  }

  function beginInput() {
    state.phase = 'input';
    state.inputIdx = 0;
    state.hint = state.cfg.variant === 'reverse' ? '倒着点！' : '该你了';
  }

  function handleTap(blockIdx) {
    if (state.phase !== 'input') return;
    const len = state.seq.length;
    const expected = state.cfg.variant === 'reverse'
      ? state.seq[len - 1 - state.inputIdx]
      : state.seq[state.inputIdx];

    flashTile(blockIdx, 0.55);

    if (blockIdx !== expected) {
      playWrong();
      return onWrong(blockIdx);
    }
    playNote(blockIdx, 0.22, 0.15);
    spawnBurst(tiles[blockIdx].x, tiles[blockIdx].y,
      state.combo >= 2 ? '#E39A10' : '#FF8A3D', 7 + Math.min(10, state.combo * 2), tileSize * 0.55);
    state.inputIdx++;
    if (state.inputIdx >= len) onSuccess();
  }

  function onSuccess() {
    const cfg = state.cfg;
    const gain = C.scoreFor(cfg.length, state.combo);
    state.score += gain;
    state.lastGain = gain;
    playClear();
    state.runXp += C.xpFor(cfg.length);
    state.combo++;
    if (cfg.length > state.runBestSpan) state.runBestSpan = cfg.length;
    state.cleared = state.level;
    state.level++;
    checkAchievements();
    state.justPassed = true;
    state.phase = 'feedback';
    state.hint = '过关  +' + gain + (state.combo > 1 ? '   连击 x' + state.combo : '');
    state.hintWarn = false;
    const finishedCampaign = state.mode === 'campaign' && cfg.level >= C.CAMPAIGN_LAST_LEVEL;
    after(680, function () {
      if (state.phase !== 'feedback') return;
      if (finishedCampaign) {
        showCelebrate();
      } else {
        nextRound();
      }
    });
  }

  /** 通关主线全部 20 关：先结算存档，再进入庆祝页 */
  function showCelebrate() {
    endRun();
    state.phase = 'celebrate';
    spawnConfetti(70, ['#E39A10', '#2E96F5', '#ff8f6b', '#5aa9ff', '#ff6b8a']);
  }

  function onWrong() {
    vibrateError();
    state.combo = 0;
    state.justPassed = false;
    state.phase = 'feedback';
    state.hint = '点错了';
    state.hintWarn = true;
    after(750, function () {
      if (state.phase !== 'feedback') return;
      state.phase = 'adOffer';
      state.hint = '';
      // 失败页直接显示当前模式的好友排行（有没有复活机会都显示）
      showBoardOnFailure();
    });
  }

  /** 失败页自动触发好友排行（按当前模式） */
  function showBoardOnFailure() {
    if (!odc) return;
    const m = state.mode === 'endless' ? 'endless' : 'classic';
    try { odc.postMessage({ type: 'show', mode: m, me: boardMe() }); } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 激励视频广告复活 ---------------- */
  let rewardedAd = null;
  let adShowing = false;

  /** 微信：必须配置了广告位 ID（或打开调试模拟）才能看广告复活；浏览器原型仍用模拟倒计时 */
  function canUseAdRevive() {
    if (!hasWx) return true;
    if (AD_MOCK_DEBUG) return true;
    return !!AD_UNIT_ID && typeof wx.createRewardedVideoAd === 'function';
  }

  /** 分享复活：微信里用 wx.shareAppMessage，浏览器用 navigator.share 或兜底 */
  function canShareRevive() {
    if (!hasWx) return true;
    return typeof wx.shareAppMessage === 'function';
  }

  function grantShareRevive() {
    if (state.shareRevivesLeft <= 0) return;
    state.shareRevivesLeft--;
    state.shareRevives++;
    state.phase = 'feedback';
    state.hint = '分享成功 · 继续第 ' + state.level + ' 关';
    state.hintWarn = false;
    after(1100, function () {
      if (state.phase === 'feedback') nextRound();
    });
  }

  function shareRevive() {
    const done = function () { grantShareRevive(); };

    if (hasWx && typeof wx.shareAppMessage === 'function') {
      // 注意：wx.shareAppMessage 现在没有 success/fail 回调（传了也不会触发）。
      // 只能打一个标记，等用户从分享面板回到游戏时（wx.onShow）给复活。
      shareRevivePending = true;
      shareReviveArmedAt = Date.now();
      try {
        wx.shareAppMessage({
          title: '来挑战《记忆跨度-方块记忆》！我已经到第 ' + Math.max(1, save.bestLevel) + ' 关',
          query: 'from=share'
        });
      } catch (e) {
        shareRevivePending = false;
        done();
      }
      return;
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator.share({
        title: '记忆跨度-方块记忆',
        text: '来挑战《记忆跨度-方块记忆》！',
        url: (typeof location !== 'undefined' ? location.href : '')
      }).then(done).catch(function (err) {
        // 只有用户主动取消才不给机会；其它错误（环境不支持等）按兜底处理
        if (err && err.name === 'AbortError') return;
        done();
      });
      return;
    }

    // 浏览器兜底：没有原生分享能力时直接给机会（仅原型）
    done();
  }

  /* ---------------- 分享成绩卡片 ---------------- */
  // 微信分享图建议 5:4；卡片按 500×400 设计稿画，2 倍分辨率输出
  const CARD_W = 500;
  const CARD_H = 400;

  function cardRR(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawShareCard(c, s) {
    const CW = CARD_W, CH = CARD_H;

    // 背景
    const g = c.createLinearGradient(0, 0, 0, CH);
    g.addColorStop(0, '#F1F8FF');
    g.addColorStop(1, '#D7EAFF');
    c.fillStyle = g;
    c.fillRect(0, 0, CW, CH);

    // 边框
    c.strokeStyle = 'rgba(46,150,245,0.25)';
    c.lineWidth = 2;
    cardRR(c, 14, 14, CW - 28, CH - 28, 22);
    c.stroke();

    // 右侧装饰方块（和游戏棋盘呼应）
    const pts = [[0.76, 0.16], [0.92, 0.14], [0.82, 0.40], [0.93, 0.52], [0.74, 0.70], [0.90, 0.82]];
    for (let i = 0; i < pts.length; i++) {
      const sz = 44;
      const x = pts[i][0] * CW, y = pts[i][1] * CH + 8;
      cardRR(c, x - sz / 2, y - sz / 2, sz, sz, 12);
      if (i === 2) {
        c.save();
        c.fillStyle = '#2E96F5';
        c.shadowColor = 'rgba(46,150,245,0.75)';
        c.shadowBlur = 28;
        c.fill();
        c.restore();
      } else {
        c.fillStyle = '#DCEBFF';
        c.fill();
        c.strokeStyle = 'rgba(23,58,92,0.14)';
        c.lineWidth = 2;
        c.stroke();
      }
    }

    // 标题
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = '#2C7BCC';
    c.font = '600 24px ' + FONT_BODY;
    c.fillText('记忆跨度 · 方块记忆', 40, 56);

    c.fillStyle = '#5F82A3';
    c.font = '500 16px ' + FONT_BODY;
    c.fillText(s.endless ? '无尽模式 · 本局成绩' : '经典模式 · 本局成绩', 40, 90);

    // 主数字
    const numStr = String(s.cleared);
    c.fillStyle = '#173A5C';
    c.font = '700 84px ' + FONT_BODY;
    c.fillText(numStr, 40, 176);
    const nw = c.measureText(numStr).width;
    c.fillStyle = '#5F82A3';
    c.font = '600 24px ' + FONT_BODY;
    c.fillText('关', 40 + nw + 12, 190);

    // 明细
    c.fillStyle = '#173A5C';
    c.font = '600 18px ' + FONT_BODY;
    c.fillText('本局最高跨度 ' + s.bestSpan + ' 位', 40, 246);

    c.fillStyle = '#5F82A3';
    c.font = '500 15px ' + FONT_BODY;
    c.fillText('得分 ' + s.score + '   ·   获得经验 +' + s.xp, 40, 278);

    // 底部标语
    c.fillStyle = '#2E96F5';
    c.font = '18px ' + FONT_TITLE;
    c.fillText('来挑战我 →', 40, CH - 34);
  }

  /** 生成离屏分享卡片画布（浏览器用临时 canvas） */
  function makeShareCard() {
    const s = state.overStats;
    if (!s) return null;
    let card = null;
    try {
      if (hasWx && typeof wx.createCanvas === 'function') card = wx.createCanvas();
      else if (typeof document !== 'undefined' && document.createElement) card = document.createElement('canvas');
    } catch (e) { card = null; }
    if (!card) return null;
    try {
      card.width = CARD_W * 2;
      card.height = CARD_H * 2;
      const c = card.getContext('2d');
      c.setTransform(2, 0, 0, 2, 0, 0);
      drawShareCard(c, s);
    } catch (e) { return null; }
    return card;
  }

  /** 提前生成菜单转发用的卡片图（微信右上角转发时同步使用） */
  let shareCardPath = '';
  let shareCardPreparing = false;
  let shareCardSeq = 0;

  function prepareShareCard() {
    shareCardPath = '';
    if (!hasWx || typeof wx.createCanvas !== 'function' || typeof wx.canvasToTempFilePath !== 'function') return;
    if (shareCardPreparing) return;
    const card = makeShareCard();
    if (!card) return;
    const mySeq = ++shareCardSeq;
    shareCardPreparing = true;
    try {
      wx.canvasToTempFilePath({
        canvas: card,
        success: function (res) {
          shareCardPreparing = false;
          if (mySeq !== shareCardSeq) return;
          shareCardPath = res.tempFilePath || '';
        },
        fail: function () {
          shareCardPreparing = false;
          if (mySeq !== shareCardSeq) return;
          shareCardPath = '';
        }
      });
    } catch (e) { shareCardPreparing = false; }
  }

  /** 结算页 / 庆祝页「分享成绩」：生成卡片图并分享（带 from/mode 参数，好友点开直接开局） */
  function shareScoreCard() {
    const s = state.overStats;
    if (!s) return;
    const card = makeShareCard();
    if (!card) return;

    const mode = s.endless ? 'endless' : 'campaign';
    const title = (s.endless ? '无尽模式' : '经典模式') +
      ' · 我在《记忆跨度-方块记忆》闯到第 ' + s.cleared + ' 关，来挑战我！';

    if (hasWx && typeof wx.shareAppMessage === 'function' && typeof wx.canvasToTempFilePath === 'function') {
      try {
        wx.canvasToTempFilePath({
          canvas: card,
          success: function (res) {
            try {
              wx.shareAppMessage({
                title: title,
                imageUrl: res.tempFilePath,
                query: 'from=share&mode=' + mode
              });
            } catch (e) { /* 忽略 */ }
          },
          fail: function () {
            try { wx.shareAppMessage({ title: title, query: 'from=share&mode=' + mode }); } catch (e) { /* 忽略 */ }
          }
        });
      } catch (e) { /* 忽略 */ }
      return;
    }

    // 浏览器：优先系统分享文件，不支持就下载 PNG
    try {
      if (card.toBlob) {
        card.toBlob(function (blob) {
          if (!blob) return;
          try {
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
              const file = new File([blob], 'corsi-score.png', { type: 'image/png' });
              const can = (typeof navigator.canShare !== 'function') || navigator.canShare({ files: [file] });
              if (can) {
                navigator.share({ files: [file], title: '记忆跨度-方块记忆', text: '来挑战我！' }).catch(function () {});
                return;
              }
            }
          } catch (e) { /* 落到下载 */ }
          try {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'corsi-score.png';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
          } catch (e) { /* 忽略 */ }
        }, 'image/png');
      }
    } catch (e) { /* 忽略 */ }
  }

  function initRewardedAd() {
    if (!hasWx || AD_MOCK_DEBUG || !AD_UNIT_ID || typeof wx.createRewardedVideoAd !== 'function') return;
    if (rewardedAd) return;
    try {
      rewardedAd = wx.createRewardedVideoAd({ adUnitId: AD_UNIT_ID });
      rewardedAd.onClose(function (res) {
        adShowing = false;
        // 基础库 < 2.1.0 时 res 可能是 undefined
        if (!res || res.isEnded) {
          finishAd();
        } else {
          state.hint = '看完整广告才能复活';
        }
      });
      rewardedAd.onError(function () {
        adShowing = false;
        state.hint = '广告暂时无法播放，请稍后再试';
      });
      rewardedAd.load().catch(function () { /* 预加载失败，展示时会重试 */ });
    } catch (e) { /* 忽略 */ }
  }

  function startAd() {
    if (!hasWx || AD_MOCK_DEBUG) {
      // 浏览器原型 / 开发者工具调试：模拟广告倒计时
      state.phase = 'adPlaying';
      state.adEndAt = performance.now() + AD_MOCK_MS;
      state.hint = '';
      return;
    }
    initRewardedAd();
    if (!rewardedAd) {
      state.hint = '广告暂时无法播放，请稍后再试';
      return;
    }
    if (adShowing) return;
    adShowing = true;
    state.hint = '';
    try {
      rewardedAd.show().catch(function () {
        rewardedAd.load().then(function () { return rewardedAd.show(); }).catch(function () {
          adShowing = false;
          state.hint = '广告暂时无法播放，请稍后再试';
        });
      });
    } catch (e) {
      adShowing = false;
      state.hint = '广告暂时无法播放，请稍后再试';
    }
  }

  function finishAd() {
    if (state.adRevivesLeft <= 0) return;
    state.adRevivesLeft--;
    state.adRevives++;
    state.phase = 'feedback';
    state.hint = '复活成功 · 继续第 ' + state.level + ' 关';
    state.hintWarn = false;
    after(1100, function () {
      if (state.phase === 'feedback') nextRound();
    });
  }

  function endRun() {
    clearTimers();
    const cleared = state.level - 1;
    const endless = state.mode === 'endless';
    const isBestLevel = !endless && cleared > save.bestLevel;
    const isBestSpan = endless
      ? state.runBestSpan > (save.endlessSpan || 0)
      : state.runBestSpan > save.bestSpan;

    if (endless) {
      // 无尽模式成绩单独存，不污染经典模式的最高关卡 / 段位
      save.endlessLevel = Math.max(save.endlessLevel || 0, cleared);
      save.endlessSpan = Math.max(save.endlessSpan || 0, state.runBestSpan);
    } else {
      save.bestLevel = Math.max(save.bestLevel, cleared);
      save.bestSpan = Math.max(save.bestSpan, state.runBestSpan);
    }
    save.xp += state.runXp;
    save.runs += 1;
    C.writeSave(save);
    uploadScore();

    const nowLevel = C.levelFromXp(save.xp);
    const levelUp = nowLevel.level > prevLevelInfo.level;

    checkAchievements();

    state.overStats = {
      cleared: cleared,
      score: state.score,
      bestSpan: state.runBestSpan,
      xp: state.runXp,
      isBestLevel: isBestLevel,
      isBestSpan: isBestSpan,
      levelUp: levelUp,
      lv: nowLevel.level,
      into: nowLevel.into,
      need: nowLevel.need,
      adUsed: state.adRevives,
      shareUsed: state.shareRevives,
      endless: endless
    };
    state.phase = 'over';
    state.hint = '';
  }

  /* ---------------- 方块视觉 ---------------- */
  function flashTile(idx, strength) {
    const t = tiles[idx];
    if (!t) return;
    t.glow = Math.max(t.glow, strength);
    t.popAt = performance.now();
  }

  function resetGlow() {
    tiles.forEach(function (t) { t.glow = 0; t.press = 0; t.distract = 0; t.popAt = 0; });
  }

  /** 方块漂移：只在「呈现 / 延迟 / 输入」阶段生效，菜单里归位 */
  function applyMotion(now) {
    const cfg = state.cfg;
    // 移动关卡：过关反馈阶段也继续漂移（不回到初始位置），直接带进下一关。
    // 答错 / 失败 / 复活 / 菜单等阶段仍归位。
    const active = !!cfg && cfg.moveAmp > 0 &&
      (state.phase === 'showing' || state.phase === 'delay' || state.phase === 'input' ||
        (state.phase === 'feedback' && state.justPassed));
    const amp = active ? cfg.moveAmp * board.size : 0;
    tiles.forEach(function (t) {
      if (amp <= 0) {
        t.x = t.bx;
        t.y = t.by;
        return;
      }
      t.x = t.bx + Math.sin(now / 2200 + t.phaseX) * amp;
      t.y = t.by + Math.cos(now / 2900 + t.phaseY) * amp * 0.85;
    });
  }

  /** 记忆阶段的随机干扰闪：避开正在亮的方块，避免和真实序列混淆 */
  function updateDistract(now) {
    const cfg = state.cfg;
    if (state.phase !== 'showing' || !cfg || !cfg.distract) return;
    if (now < state.nextDistractAt) return;
    state.nextDistractAt = now + 620 + Math.random() * 300;

    let cand = -1;
    for (let k = 0; k < 24; k++) {
      const c = Math.floor(Math.random() * tiles.length);
      if (tiles[c].glow < 0.2) { cand = c; break; }
    }
    if (cand >= 0) tiles[cand].distract = 1;
  }

  /* ---------------- 输入 ---------------- */
  /** 命中检测：取最近的方块（方块会漂移，用矩形包含判定容易漏点） */
  function pointerToBlock(px, py) {
    let best = -1;
    let bestD = Infinity;
    const limit = tileSize * 0.78;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const dx = px - t.x;
      const dy = py - t.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < limit && d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function hitRect(r, x, y) {
    return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  function handlePointer(clientX, clientY) {
    resumeAudio();
    // 浏览器里画布可能不在原点；小游戏里画布铺满全屏，偏移为 0
    const rect = (typeof canvas.getBoundingClientRect === 'function')
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0 };
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    // 成就弹层：任意点击关闭
    if (state.showAchievements) { state.showAchievements = false; return; }

    // 排行榜弹层打开时：点模式标签切换；按住上下滑滚动；点其它位置松手时关闭
    if (state.showBoard) {
      if (hitRect(boardTabs.classic, px, py)) { switchBoardMode('classic'); return; }
      if (hitRect(boardTabs.endless, px, py)) { switchBoardMode('endless'); return; }
      boardDrag = { startY: py, lastY: py, moved: false };
      return;
    }

    if (state.phase === 'ready') {
      if (hitRect(bgmBtn, px, py)) { setBgmOn(!bgmOn); return; }
      if (hitRect(sfxBtn, px, py)) { setSfxOn(!sfxOn); return; }
      if (hitRect(achBtn, px, py)) { state.showAchievements = true; return; }
      if (hitRect(boardBtn, px, py)) { openBoard('classic'); return; }
      if (hitRect(startBtn, px, py)) { startRun(); return; }
      if (hitRect(endlessBtn, px, py)) { startEndless(); return; }
      return;
    }
    if (state.phase === 'over') {
      if (hitRect(homeBtn, px, py)) { goReady(); return; }
      if (hitRect(overBoardBtn, px, py)) { openBoard(state.mode === 'endless' ? 'endless' : 'classic'); return; }
      if (hitRect(overShareBtn, px, py)) { shareScoreCard(); return; }
      if (state.mode === 'endless') startEndless();
      else startRun();
      return;
    }
    if (state.phase === 'celebrate') {
      if (hitRect(celebrateBtns.endless, px, py)) startEndless();
      else if (hitRect(celebrateBtns.home, px, py)) goReady();
      else if (hitRect(celebrateBtns.share, px, py)) shareScoreCard();
      return;
    }
    if (state.phase === 'adOffer') {
      if (hitRect(adBtns.cont, px, py)) startAd();
      else if (hitRect(adBtns.share, px, py)) shareRevive();
      else if (hitRect(adBtns.quit, px, py)) endRun();
      return;
    }
    if (state.phase !== 'input') return;
    const idx = pointerToBlock(px, py);
    if (idx >= 0) {
      tiles[idx].press = 1;
      handleTap(idx);
    }
  }

  function boardPointerMove(clientX, clientY) {
    if (!state.showBoard || !boardDrag) return;
    const rect = (typeof canvas.getBoundingClientRect === 'function')
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0 };
    const py = clientY - rect.top;
    const dy = boardDrag.lastY - py;
    if (Math.abs(py - boardDrag.startY) > 5) boardDrag.moved = true;
    boardDrag.lastY = py;
    if (dy && odc) {
      try { odc.postMessage({ type: 'scroll', dy: dy }); } catch (e) { /* 忽略 */ }
    }
  }

  function boardPointerUp() {
    if (!boardDrag) return;
    const drag = boardDrag;
    boardDrag = null;
    if (!state.showBoard) return;
    if (drag.moved) return;      // 拖动结束不关闭
    closeBoard();
  }

  /* 输入绑定：小游戏用 wx.onTouchStart（canvas 是原生对象，挂不上 DOM 事件），
     浏览器用 pointer 事件。 */
  if (typeof wx !== 'undefined' && wx && typeof wx.onTouchStart === 'function') {
    wx.onTouchStart(function (e) {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      handlePointer(t.clientX, t.clientY);
    });
    if (typeof wx.onTouchMove === 'function') {
      wx.onTouchMove(function (e) {
        const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
        if (t) boardPointerMove(t.clientX, t.clientY);
      });
    }
    if (typeof wx.onTouchEnd === 'function') {
      wx.onTouchEnd(function () { boardPointerUp(); });
    }
  } else {
    canvas.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      handlePointer(ev.clientX, ev.clientY);
    }, { passive: false });
    canvas.addEventListener('pointermove', function (ev) {
      if (boardDrag) {
        ev.preventDefault();
        boardPointerMove(ev.clientX, ev.clientY);
      }
    }, { passive: false });
    if (typeof G.addEventListener === 'function') {
      G.addEventListener('pointerup', function () { boardPointerUp(); });
    }
  }

  /* ---------------- 绘制工具 ---------------- */
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function setFont(size, weight, role) {
    if (role === 'title') { ctx.font = size + 'px ' + FONT_TITLE; return; }
    if (role === 'display') { ctx.font = size + 'px ' + FONT_DISPLAY; return; }
    if (role === 'hand') { ctx.font = size + 'px ' + FONT_HAND; return; }
    if (role === 'num') { ctx.font = '600 ' + size + 'px ' + FONT_NUM; return; }
    ctx.font = (weight || '500') + ' ' + size + 'px ' + FONT_BODY;
  }

  function measure(str, size, weight, role) {
    setFont(size, weight, role);
    return ctx.measureText(str).width;
  }

  function text(str, x, y, size, color, align, weight, role) {
    setFont(size, weight, role);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  /** 带字距的居中/对齐文字（Canvas 不支持 letter-spacing，这里逐字绘制） */
  function textSpaced(str, x, y, size, color, align, weight, role, spacingEm) {
    setFont(size, weight, role);
    const chars = Array.from(String(str));
    const sp = (spacingEm || 0) * size;
    const widths = chars.map(function (ch) { return ctx.measureText(ch).width; });
    let total = sp * Math.max(0, chars.length - 1);
    for (let i = 0; i < widths.length; i++) total += widths[i];
    let cx = align === 'right' ? x - total : (align === 'center' ? x - total / 2 : x);
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx, y);
      cx += widths[i] + sp;
    }
  }

  /* ---------------- 主渲染 ---------------- */
  let lastT = 0;

  /** 黑幕淡出：startAt 起 dur 毫秒内遮罩透明度 1→0 */
  function fadeOverlay(t, startAt, dur) {
    if (!startAt) return;
    const p = Math.min(1, Math.max(0, (t - startAt) / (dur || 300)));
    if (p >= 1) return;
    const e = 1 - Math.pow(1 - p, 3);
    ctx.save();
    ctx.globalAlpha = 1 - e;
    ctx.fillStyle = '#F1F8FF';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /** 从下方滑入：dur 毫秒内 translate y 从 dy 到 0 */
  function slideIn(t, startAt, dur, dy, draw) {
    const p = Math.min(1, Math.max(0, (t - startAt) / (dur || 300)));
    if (p >= 1) { draw(); return; }
    const e = 1 - Math.pow(1 - p, 3);
    ctx.save();
    ctx.translate(0, (1 - e) * (dy || 24));
    draw();
    ctx.restore();
  }

  function frame(t) {
    const dt = lastT ? Math.min(48, t - lastT) : 16;
    lastT = t;

    // 阶段切换时记录时间（进场动画用）
    if (state.phase !== lastPhase) {
      lastPhase = state.phase;
      phaseAt = t;
      if (state.phase === 'over' || state.phase === 'celebrate') prepareShareCard();
    }

    // 背景（有美术背景图就用图，加载失败退回渐变）
    const bgArt = loadArt('bg.jpg');
    if (artReady(bgArt)) {
      drawCover(bgArt, 0, 0, W, H);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, COL.bgTop);
      g.addColorStop(1, COL.bgBottom);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // 方块衰减
    tiles.forEach(function (tl) {
      tl.glow = Math.max(0, tl.glow - dt / 260);
      tl.press = Math.max(0, tl.press - dt / 160);
      tl.distract = Math.max(0, tl.distract - dt / 320);
    });

    // 漂移与干扰
    applyMotion(t);
    updateDistract(t);
    updateParticles(t, dt);

    if (state.phase === 'adPlaying' && performance.now() >= state.adEndAt) {
      finishAd();
    }

    if (state.phase === 'ready') {
      drawReady();
      if (state.showAchievements) drawAchievementsOverlay();
      if (state.showBoard) drawBoardOverlay();
      fadeOverlay(t, phaseAt, 260);
    } else if (state.phase === 'over') {
      slideIn(t, phaseAt, 320, 26, drawOver);
      if (state.showBoard) drawBoardOverlay();
      fadeOverlay(t, phaseAt, 320);
    } else if (state.phase === 'celebrate') {
      slideIn(t, phaseAt, 360, 30, function () { drawCelebrate(); drawParticles(t); });
      fadeOverlay(t, phaseAt, 360);
    } else if (state.phase === 'adOffer') {
      drawBoard(false);
      slideIn(t, phaseAt, 280, 22, drawAdOffer);
      fadeOverlay(t, phaseAt, 280);
    } else if (state.phase === 'adPlaying') {
      drawAdPlaying();
    } else {
      drawHud();
      drawBoard(true);
      drawLevelSplash();
      drawBanner(t);
      drawHint(t);
      drawParticles(t);
      fadeOverlay(t, runEnterAt, 380);                    // 开始一局的淡入
    }

    drawAchievementToast(t);

    requestAnimationFrame(frame);
  }

  /* ---------------- HUD ---------------- */
  function drawHud() {
    const y = HUD_Y;
    // 关卡：第 N 关（同一行，数字放大）
    const lvStr = String(state.level);
    let x = 22;
    text('第', x, y, 14, COL.dim, 'left');
    x += measure('第', 14, '500') + 7;
    text(lvStr, x, y, 24, COL.text, 'left', '700');
    x += measure(lvStr, 24, '700') + 7;
    text('关', x, y, 14, COL.dim, 'left');

    // 分数
    text(String(state.score), W - 22, y + 4, 26, COL.gold, 'right', '700');
    text('得分', W - 22, y - 22, 12, COL.dim, 'right');

    // 本关跨度（居中，原来是生命的位置）
    const cfg = state.cfg;
    if (cfg) {
      text('本关跨度', W / 2, y - 22, 11, COL.dim, 'center');
      text(cfg.length + ' 位', W / 2, y + 4, 17, COL.text, 'center', '700');

      const tags = [];
      if (state.mode === 'endless') tags.push('无尽模式');
      if (cfg.moveAmp > 0) tags.push('方块移动');
      if (cfg.distract) tags.push('干扰闪');
      if (cfg.variant === 'reverse') tags.push('倒背');
      if (tags.length) {
        text(tags.join(' · '), W / 2, y + 30, 11, '#2C7BCC', 'center', '600');
      }
    }
  }

  /* ---------------- 棋盘 ---------------- */
  function drawBoard(interactive) {
    tiles.forEach(function (tl) {
      const now = performance.now();
      let scale = 1 + tl.glow * 0.15 + tl.press * 0.06;
      if (tl.popAt) {
        const p = Math.min(1, (now - tl.popAt) / 260);
        scale += (1 - p) * (1 - p) * 0.20;      // 点亮瞬间弹一下，然后收回
      }
      const s2 = tileSize * scale * (tl.sizeK || 1);
      const x = tl.x - s2 / 2;
      const y = tl.y - s2 / 2;
      const r = Math.max(6, s2 * 0.24);
      const pal = tl.candy || CANDY[0];
      const gl = Math.min(1, tl.glow);

      // 绕自身中心轻微旋转（带一点呼吸式摆动）
      ctx.save();
      ctx.translate(tl.x, tl.y);
      ctx.rotate((tl.rot || 0) + Math.sin(now / 1100 + (tl.phaseX || 0)) * 0.015);
      ctx.translate(-tl.x, -tl.y);

      // 点亮：先在后面铺一层蓝色光晕
      if (gl > 0.02) {
        const halo = ctx.createRadialGradient(tl.x, tl.y, s2 * 0.35, tl.x, tl.y, s2 * 1.35);
        halo.addColorStop(0, pal.glowSoft);
        halo.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.save();
        ctx.globalAlpha = 0.85 * gl;
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(tl.x, tl.y, s2 * 1.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 方块本体：浅蓝渐变 + 细边框（概念稿的扁平样式）
      const g = ctx.createLinearGradient(0, y, 0, y + s2);
      g.addColorStop(0, pal.c1);
      g.addColorStop(0.55, pal.c2);
      g.addColorStop(1, pal.c3);
      roundRect(x, y, s2, s2, r);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = pal.edge;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // 点亮：切亮蓝 + 光晕
      if (gl > 0.02) {
        const lg = ctx.createLinearGradient(0, y, 0, y + s2);
        lg.addColorStop(0, pal.lit1);
        lg.addColorStop(0.55, pal.lit2);
        lg.addColorStop(1, pal.lit3);
        ctx.save();
        ctx.globalAlpha = gl;
        roundRect(x, y, s2, s2, r);
        ctx.fillStyle = lg;
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.shadowColor = pal.glowSoft;
        ctx.shadowBlur = 30 * gl;
        roundRect(x, y, s2, s2, r);
        ctx.strokeStyle = pal.glow;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // 干扰闪：紫色（和正确顺序的橙色明显区分）
      if (tl.distract > 0.02) {
        ctx.save();
        ctx.shadowColor = 'rgba(167,139,250,0.55)';
        ctx.shadowBlur = 22 * tl.distract;
        roundRect(x, y, s2, s2, r);
        ctx.fillStyle = 'rgba(167,139,250,' + (0.30 * tl.distract).toFixed(3) + ')';
        ctx.fill();
        ctx.restore();

        roundRect(x, y, s2, s2, r);
        ctx.strokeStyle = 'rgba(167,139,250,' + (0.68 * tl.distract).toFixed(3) + ')';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      ctx.restore();
    });
  }

  /** 同一轮里的关卡过场：大号「第 N 关 · 记住顺序 N 位」，然后才开始闪 */
  function drawLevelSplash() {
    const now = performance.now();
    if (!levelSplashUntil || now >= levelSplashUntil) return;
    const left = levelSplashUntil - now;
    const elapsed = 1000 - left;
    let a = 1;
    if (elapsed < 180) a = elapsed / 180;
    if (left < 220) a = Math.min(a, left / 220);
    a = Math.max(0, Math.min(1, a));

    const w = Math.min(W - 90, 250);
    const h = 112;
    const cx = W / 2;
    const cy = board.y + board.size * 0.5;

    ctx.save();
    ctx.globalAlpha = a;
    roundRect(cx - w / 2, cy - h / 2, w, h, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.fill();
    ctx.strokeStyle = '#A9CCF0';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text('第 ' + state.level + ' 关', cx, cy - 18, 34, COL.text, 'center', '700');
    text('记住顺序 · ' + (state.cfg ? state.cfg.length : '') + ' 位', cx, cy + 26, 13, COL.dim, 'center', '600');
    ctx.restore();
  }

  function drawHint(t) {
    let color = COL.dim;
    if (state.hintWarn) color = COL.warn;
    else if (state.phase === 'input') color = COL.glow;

    // 呼吸感
    let alpha = 1;
    if (state.phase === 'input' || state.phase === 'showing') {
      alpha = 0.72 + 0.28 * Math.sin(t / 320);
    }
    ctx.globalAlpha = alpha;
    text(state.hint, W / 2, H - 40 - SAFE_BOTTOM, 17, color, 'center', '600');
    ctx.globalAlpha = 1;
  }

  /** 新一轮横幅：明确告诉玩家「这是新机制」 */
  function drawBanner(now) {
    if (!state.bannerText || now > state.bannerUntil) return;

    const left = state.bannerUntil - now;
    const elapsed = now - (state.bannerStart || 0);
    let a = 1;
    if (left < 500) a = left / 500;              // 淡出
    else if (elapsed < 500) a = elapsed / 500;   // 淡入
    a = Math.max(0, Math.min(1, a));

    const hasSub = !!state.bannerSub;
    const bw = Math.min(W - 48, 310);
    const bh = hasSub ? 82 : 58;
    const bx = (W - bw) / 2;
    // 放在棋盘上方的空白区，绝不压住方块
    const by = Math.max(HUD_TOP + (HUD_Y - 44), board.y - bh - 18);

    ctx.globalAlpha = a;
    roundRect(bx, by, bw, bh, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,90,50,0.6)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    if (hasSub) {
      text(state.bannerText, W / 2, by + 27, 15, '#2C7BCC', 'center', '700');
      text(state.bannerSub, W / 2, by + 54, 12, '#5F82A3', 'center', '500');
    } else {
      text(state.bannerText, W / 2, by + bh / 2, 15, '#2C7BCC', 'center', '700');
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- 复活面板 ---------------- */
  function drawAdOffer() {
    ctx.fillStyle = 'rgba(241,248,255,0.95)';
    ctx.fillRect(0, 0, W, H);

    const adOk = canUseAdRevive();
    const shareOk = canShareRevive();
    const adLeft = adOk ? state.adRevivesLeft : 0;
    const shareLeft = shareOk ? state.shareRevivesLeft : 0;

    // 标题（避开微信胶囊 / 安全区）
    const topShift = HUD_Y - 44;
    text('这一关没记住', W / 2, 44 + topShift, 13, COL.warn, 'center', '600');
    text('第 ' + state.level + ' 关', W / 2, 74 + topShift, 24, COL.text, 'center', '700');

    // 按钮（贴底排列）
    const buttons = [];
    if (adLeft > 0) {
      buttons.push({ id: 'ad', label: '▶  看广告继续', primary: true });
    }
    if (shareLeft > 0) {
      buttons.push({ id: 'share', label: '分享给好友  获得一次机会', primary: false });
    }
    buttons.push({ id: 'quit', label: '结束本局', primary: false });

    const btnH = 46;
    const btnGap = 10;
    const totalBtnH = buttons.length * btnH + (buttons.length - 1) * btnGap;
    const buttonsY = H - 18 - SAFE_BOTTOM - totalBtnH;

    // 按钮上方一行：错误提示 / 剩余复活机会
    const infoY = buttonsY - 26;
    if (state.hint) {
      text(state.hint, W / 2, infoY, 12, COL.warn, 'center', '600');
    } else if (adLeft > 0 || shareLeft > 0) {
      const parts = [];
      if (adLeft > 0) parts.push('看广告 1 次');
      if (shareLeft > 0) parts.push('分享 1 次');
      text('本局还可复活：' + parts.join(' · '), W / 2, infoY, 12, COL.glow, 'center', '600');
    } else {
      text('复活机会已用完', W / 2, infoY, 12, COL.dim, 'center', '600');
    }

    // 好友排行（当前模式）：在标题与按钮之间自适应大小
    const topY = 96 + topShift;
    const availH = Math.max(80, buttonsY - 40 - topY);
    let rankW = Math.min(W - 64, 280);
    if (rankW * 470 / 320 > availH) rankW = availH * 320 / 470;
    const rankH = rankW * 470 / 320;
    const rankX = (W - rankW) / 2;
    const rankY = topY + Math.max(0, (availH - rankH) / 2);

    if (odc && odc.canvas) {
      try { ctx.drawImage(odc.canvas, rankX, rankY, rankW, rankH); } catch (e) { /* 忽略 */ }
    } else {
      // 浏览器环境没有开放数据域
      roundRect(rankX, rankY, rankW, rankH, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(23,58,92,0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
      text('好友排行需在微信小游戏中查看', W / 2, rankY + rankH / 2, 12, COL.dim, 'center');
    }

    // 按钮
    const bw = Math.min(W - 64, 300);
    const bx = (W - bw) / 2;
    let y = buttonsY;

    adBtns.cont = null;
    adBtns.share = null;
    adBtns.quit = null;

    buttons.forEach(function (b) {
      roundRect(bx, y, bw, btnH, btnH / 2);
      if (b.primary) {
        ctx.fillStyle = 'rgba(46,150,245,0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(46,150,245,0.55)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        text(b.label, W / 2, y + btnH / 2, 15, COL.glow, 'center', '700', 'title');
      } else {
        ctx.strokeStyle = 'rgba(23,58,92,0.18)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        text(b.label, W / 2, y + btnH / 2, 15, b.id === 'share' ? '#2C7BCC' : COL.dim, 'center', '600');
      }
      const rect = { x: bx, y: y, w: bw, h: btnH };
      if (b.id === 'ad') adBtns.cont = rect;
      if (b.id === 'share') adBtns.share = rect;
      if (b.id === 'quit') adBtns.quit = rect;
      y += btnH + btnGap;
    });
  }

  /* ---------------- 模拟广告播放 ---------------- */
  function drawAdPlaying() {
    const leftMs = Math.max(0, state.adEndAt - performance.now());
    const sec = Math.ceil(leftMs / 1000);

    ctx.fillStyle = '#F1F8FF';
    ctx.fillRect(0, 0, W, H);

    text('广告播放中', W / 2, H * 0.40, 13, COL.dim, 'center', '600');
    text(String(sec), W / 2, H * 0.49, 60, COL.text, 'center', '700');
    text('秒后可继续', W / 2, H * 0.55, 13, COL.dim, 'center');
    text('原型为模拟广告 · 真机接入微信激励视频', W / 2, H * 0.66, 11, 'rgba(95,130,163,0.65)', 'center');

    const bw = W - 120;
    const bx = 60;
    const by = H * 0.60;
    const p = 1 - leftMs / AD_MOCK_MS;
    roundRect(bx, by, bw, 4, 2);
    ctx.fillStyle = 'rgba(23,58,92,0.14)';
    ctx.fill();
    roundRect(bx, by, Math.max(2, bw * p), 4, 2);
    ctx.fillStyle = COL.glow;
    ctx.fill();
  }

  /* ---------------- 开场页 ---------------- */
  function drawReady() {
    const lvInfo = C.levelFromXp(save.xp);
    const rank = C.rankFor(save.bestLevel);

    // 开场页标题 = 微信小游戏注册名（备案要求截图中的游戏名与当前名称一致）
    const titleStr = '记忆跨度-方块记忆';
    const titleSize = Math.min(27, Math.floor((W - 56) / titleStr.length));
    textSpaced(titleStr, W / 2, H * 0.24, titleSize, COL.text, 'center', '700', 'display', 0.01);
    text('看方块闪亮的顺序，然后照着点回去', W / 2, H * 0.30, 14, COL.dim, 'center', '400', 'hand');

    // 数据卡
    const cardW = Math.min(W - 56, 344);
    const cardH = 178;
    const cx = (W - cardW) / 2;
    const cy = H * 0.34;
    roundRect(cx, cy, cardW, cardH, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.80)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(23,58,92,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const labelY1 = cy + 30, valueY1 = cy + 58;
    const labelY2 = cy + 100, valueY2 = cy + 128;
    const colA = cx + 26;
    const colB = cx + cardW / 2 + 8;

    text('最高关卡', colA, labelY1, 12, COL.dim, 'left', '400', 'hand');
    text(String(save.bestLevel), colA, valueY1, 26, COL.text, 'left', '600', 'num');

    text('段位', colB, labelY1, 12, COL.dim, 'left', '400', 'hand');
    text(rank.name, colB, valueY1, 26, rank.color, 'left', '700', 'display');

    text('等级', colA, labelY2, 12, COL.dim, 'left', '400', 'hand');
    text('Lv.' + lvInfo.level, colA, valueY2, 22, COL.text, 'left', '600', 'num');

    text('经验', colB, labelY2, 12, COL.dim, 'left', '400', 'hand');
    text(lvInfo.into + ' / ' + lvInfo.need, colB, valueY2, 22, COL.text, 'left', '600', 'num');

    // 下一段位提示
    if (rank.next) {
      text('距离「' + rank.next.name + '」还需 ' + Math.max(0, rank.next.min - save.bestLevel) + ' 关',
        W / 2, cy + cardH + 30, 13, COL.dim, 'center', '400', 'hand');
    } else {
      text('已达最高段位', W / 2, cy + cardH + 30, 13, COL.gold, 'center', '400', 'hand');
    }

    // 进度条
    const barY = cy + cardH - 16;
    const barW = cardW - 52;
    const p = Math.max(0, Math.min(1, lvInfo.into / lvInfo.need));
    roundRect(cx + 26, barY, barW, 5, 3);
    ctx.fillStyle = 'rgba(23,58,92,0.12)';
    ctx.fill();
    roundRect(cx + 26, barY, Math.max(4, barW * p), 5, 3);
    ctx.fillStyle = COL.glow;
    ctx.fill();

    // 音乐 / 音效 开关（左上角，避开刘海/状态栏）
    const topY = Math.max(14, SAFE_TOP + 4);
    const sW = 82, sGap = 8, sH = 32;
    bgmBtn = { x: 14, y: topY, w: sW, h: sH };
    sfxBtn = { x: 14 + sW + sGap, y: topY, w: sW, h: sH };
    soundBtn = bgmBtn;    // 兼容旧的调试字段
    [[bgmBtn, '音乐', bgmOn], [sfxBtn, '音效', sfxOn]].forEach(function (it) {
      const r = it[0];
      roundRect(r.x, r.y, r.w, r.h, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fill();
      ctx.strokeStyle = it[2] ? 'rgba(46,150,245,0.35)' : 'rgba(23,58,92,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      text(it[1] + ' ' + (it[2] ? '开' : '关'), r.x + r.w / 2, r.y + r.h / 2,
        13, it[2] ? COL.glow : COL.dim, 'center', '400', 'hand');
    });

    // 两个入口：经典模式（主线 20 关）/ 无尽模式 —— 放在数据卡正下方，放大、提亮
    const gap = 14;
    const bw = Math.min((W - 48 - gap) / 2, 165);
    const bh = 60;
    const bx = (W - (bw * 2 + gap)) / 2;
    const by = cy + cardH + 64;

    // 经典模式（主按钮：实心蓝）
    ctx.save();
    ctx.shadowColor = 'rgba(46,150,245,0.35)';
    ctx.shadowBlur = 18;
    roundRect(bx, by, bw, bh, 30);
    ctx.fillStyle = '#2E96F5';
    ctx.fill();
    ctx.restore();
    textSpaced('经典模式', bx + bw / 2, by + bh / 2, 17, '#FFFFFF', 'center', '700', 'display', 0.03);
    startBtn = { x: bx, y: by, w: bw, h: bh };

    // 无尽模式（描边）
    const ex = bx + bw + gap;
    roundRect(ex, by, bw, bh, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fill();
    ctx.strokeStyle = '#A9CCF0';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    textSpaced('无尽模式', ex + bw / 2, by + bh / 2, 17, '#2C7BCC', 'center', '700', 'display', 0.03);
    endlessBtn = { x: ex, y: by, w: bw, h: bh };

    // 第二排：成就（所有平台）+ 好友排行（仅微信小游戏有开放数据域）
    const rowY = by + bh + 20;
    const rowH2 = 40;
    const totalW = Math.min(W - 80, 280);
    const rx = (W - totalW) / 2;
    const drawMini = function (r, label, color) {
      roundRect(r.x, r.y, r.w, r.h, r.h / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(23,58,92,0.18)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text(label, r.x + r.w / 2, r.y + r.h / 2, 14, color || COL.dim, 'center', '400', 'hand');
    };
    const achLabel = '成就 ' + achCount() + '/' + ACHIEVEMENTS.length;
    if (odc) {
      const half = (totalW - 10) / 2;
      achBtn = { x: rx, y: rowY, w: half, h: rowH2 };
      drawMini(achBtn, achLabel, '#E39A10');
      boardBtn = { x: rx + half + 10, y: rowY, w: half, h: rowH2 };
      drawMini(boardBtn, '好友排行', COL.dim);
    } else {
      boardBtn = null;
      const aw = Math.min(W - 120, 200);
      achBtn = { x: (W - aw) / 2, y: rowY, w: aw, h: rowH2 };
      drawMini(achBtn, achLabel, '#E39A10');
    }

    // 吉祥物：放在底部空白处（空间不够就不画）
    const mas = loadArt('mascot.png');
    if (artReady(mas)) {
      const availBottom = H - SAFE_BOTTOM - 12 - (rowY + rowH2);
      if (availBottom > 70) {
        const mh = Math.min(96, availBottom - 18);
        const mw = mh * ((mas.width || 300) / (mas.height || 287));
        const bob = Math.sin(performance.now() / 900) * 2.5;
        const mx = (W - mw) / 2;
        const my = rowY + rowH2 + (availBottom - mh) / 2 + bob;
        try { ctx.drawImage(mas, mx, my, mw, mh); } catch (e) { /* 忽略 */ }
      }
    }
  }

  /** 成就弹层：列出 8 个成就，已达成高亮 */
  function drawAchievementsOverlay() {
    ctx.fillStyle = 'rgba(241,248,255,0.93)';
    ctx.fillRect(0, 0, W, H);

    const pw = Math.min(W - 40, 340);
    const px = (W - pw) / 2;
    const rowH = 46;
    const headH = 76;
    const ph = headH + ACHIEVEMENTS.length * rowH + 14;
    let py = (H - ph) / 2;
    if (py < HUD_Y - 26) py = HUD_Y - 26;

    roundRect(px, py, pw, ph, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46,150,245,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    text('成就', W / 2, py + 28, 19, '#2C7BCC', 'center', '700', 'title');
    text('已达成 ' + achCount() + ' / ' + ACHIEVEMENTS.length, W / 2, py + 52, 11, COL.dim, 'center');

    ACHIEVEMENTS.forEach(function (a, i) {
      const y = py + headH + i * rowH;
      const got = !!(save.achievements && save.achievements[a.id]);
      ctx.fillStyle = got ? 'rgba(255,215,106,0.10)' : 'rgba(255,255,255,0.65)';
      roundRect(px + 14, y, pw - 28, rowH - 8, 10);
      ctx.fill();

      ctx.fillStyle = got ? '#E39A10' : 'rgba(95,130,163,0.55)';
      ctx.font = '700 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(got ? '✓' : '·', px + 34, y + (rowH - 8) / 2);

      text(a.name, px + 54, y + 14, 13, got ? '#2C7BCC' : COL.dim, 'left', '600');
      text(a.desc, px + 54, y + 30, 11, got ? '#5F82A3' : 'rgba(95,130,163,0.6)', 'left');
    });

    text('轻触任意位置关闭', W / 2, Math.min(H - 40 - SAFE_BOTTOM, py + ph + 24), 12, COL.dim, 'center');
  }

  /** 好友排行榜弹层：经典 / 无尽两个模式各自一份排行，顶部可切换 */
  function drawBoardOverlay() {
    ctx.fillStyle = 'rgba(241,248,255,0.92)';
    ctx.fillRect(0, 0, W, H);

    const bw = Math.min(W - 48, 320);
    const bh = bw * (470 / 320);
    const bx = (W - bw) / 2;
    const by = (H - bh) / 2;

    // 模式标签
    const tabH = 36;
    const tabW = Math.min((bw - 10) / 2, 150);
    const tabY = Math.max(HUD_Y - 30, by - tabH - 12);
    const classicTab = { x: bx, y: tabY, w: tabW, h: tabH };
    const endlessTab = { x: bx + bw - tabW, y: tabY, w: tabW, h: tabH };
    boardTabs = { classic: classicTab, endless: endlessTab };

    [[classicTab, 'classic', '经典模式'], [endlessTab, 'endless', '无尽模式']].forEach(function (it) {
      const r = it[0];
      const active = boardMode === it[1];
      roundRect(r.x, r.y, r.w, r.h, tabH / 2);
      ctx.fillStyle = active ? 'rgba(46,150,245,0.18)' : 'rgba(255,255,255,0.82)';
      ctx.fill();
      ctx.strokeStyle = active ? 'rgba(46,150,245,0.6)' : 'rgba(23,58,92,0.18)';
      ctx.lineWidth = active ? 1.4 : 1;
      ctx.stroke();
      text(it[2], r.x + r.w / 2, r.y + r.h / 2, 14, active ? COL.glow : COL.dim, 'center', '600');
    });

    if (odc && odc.canvas) {
      try { ctx.drawImage(odc.canvas, bx, by, bw, bh); } catch (e) { /* 忽略 */ }
    }

    text('点模式切换 · 点其它位置关闭', W / 2, Math.min(H - 40 - SAFE_BOTTOM, by + bh + 34), 12, COL.dim, 'center');
  }

  /* ---------------- 结算页 ---------------- */
  function drawOver() {
    const s = state.overStats;
    if (!s) { overBoardBtn = null; overShareBtn = null; return; }

    // 数字滚动：进入结算页后 700ms 从 0 涨到实际值
    const rollP = Math.min(1, Math.max(0, (performance.now() - phaseAt) / 700));
    const rollE = 1 - Math.pow(1 - rollP, 3);
    const num = function (v) { return Math.round(v * rollE); };

    const rank = C.rankFor(save.bestLevel);
    text(s.endless ? '无尽模式 · 本局结束' : '本局结束',
      W / 2, H * 0.15, 16, COL.dim, 'center', '600', 'title');

    // 主成绩：闯到第 N 关（数字和单位同行居中）
    const numStr = String(num(s.cleared));
    const numW = measure(numStr, 64, '700');
    const unitW = measure('关', 16, '500');
    const gap = 8;
    const startX = (W - (numW + gap + unitW)) / 2;
    const mainY = H * 0.25;
    text(numStr, startX, mainY, 64, COL.text, 'left', '700');
    text('关', startX + numW + gap, mainY + 16, 16, COL.dim, 'left');

    if ((s.isBestLevel || s.isBestSpan) && s.cleared > 0) {
      text('★ 新纪录', W / 2, H * 0.315, 14, COL.gold, 'center', '700');
    }

    // 明细
    const rows = [
      ['得分', String(num(s.score))],
      ['本局最高跨度', num(s.bestSpan) + ' 位'],
      ['获得经验', '+' + num(s.xp)],
      ['当前段位', rank.name]
    ];
    const startY = H * 0.42;
    rows.forEach(function (r, i) {
      const y = startY + i * 32;
      text(r[0], W / 2 - 112, y, 14, COL.dim, 'left');
      text(r[1], W / 2 + 112, y, 15, i === 3 ? rank.color : COL.text, 'right', '600');
    });

    if (s.levelUp) {
      text('等级提升  Lv.' + s.lv, W / 2, H * 0.60, 15, COL.glow, 'center', '700');
    }

    // 历史
    text(s.endless
      ? '无尽最高 ' + (save.endlessLevel || 0) + ' 关   ·   最高跨度 ' + (save.endlessSpan || 0) + ' 位'
      : '历史最高 ' + save.bestLevel + ' 关   ·   最高跨度 ' + save.bestSpan + ' 位',
      W / 2, H * 0.665, 13, COL.dim, 'center');

    if (s.adUsed > 0 || s.shareUsed > 0) {
      const parts = [];
      if (s.adUsed > 0) parts.push('广告 ' + s.adUsed + ' 次');
      if (s.shareUsed > 0) parts.push('分享 ' + s.shareUsed + ' 次');
      text('本局复活：' + parts.join(' · '), W / 2, H * 0.705, 12, 'rgba(95,130,163,0.7)', 'center');
    }

    // 结算页按钮：好友排行（仅微信有开放数据域）+ 分享成绩
    const rowW = Math.min(W - 64, 280);
    const rowH = 42;
    const rowY = H * 0.74;
    const rowX = (W - rowW) / 2;

    if (odc) {
      const half = (rowW - 10) / 2;

      // 好友排行
      roundRect(rowX, rowY, half, rowH, rowH / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(46,150,245,0.4)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text('好友排行', rowX + half / 2, rowY + rowH / 2, 14, '#2C7BCC', 'center', '700', 'title');
      overBoardBtn = { x: rowX, y: rowY, w: half, h: rowH };

      // 分享成绩
      const sx = rowX + half + 10;
      roundRect(sx, rowY, half, rowH, rowH / 2);
      ctx.fillStyle = 'rgba(46,150,245,0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(46,150,245,0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text('分享成绩', sx + half / 2, rowY + rowH / 2, 14, COL.glow, 'center', '700', 'title');
      overShareBtn = { x: sx, y: rowY, w: half, h: rowH };
    } else {
      overBoardBtn = null;
      const sw = Math.min(W - 120, 210);
      const sx = (W - sw) / 2;
      roundRect(sx, rowY, sw, rowH, rowH / 2);
      ctx.fillStyle = 'rgba(46,150,245,0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(46,150,245,0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text('分享成绩', W / 2, rowY + rowH / 2, 14, COL.glow, 'center', '700', 'title');
      overShareBtn = { x: sx, y: rowY, w: sw, h: rowH };
    }

    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 340);
    ctx.globalAlpha = pulse;
    roundRect(W / 2 - 92, H - 116 - SAFE_BOTTOM, 184, 46, 23);
    ctx.fillStyle = 'rgba(46,150,245,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46,150,245,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text('再来一局', W / 2, H - 93 - SAFE_BOTTOM, 16, COL.glow, 'center', '700', 'title');
    ctx.globalAlpha = 1;

    homeBtn = { x: W / 2 - 70, y: H - 62 - SAFE_BOTTOM, w: 140, h: 34 };
    text('返回首页', W / 2, H - 45 - SAFE_BOTTOM, 13, COL.dim, 'center', '600');
  }

  /* ---------------- 通关庆祝页 ---------------- */
  function drawCelebrate() {
    const s = state.overStats || {};

    const rollP = Math.min(1, Math.max(0, (performance.now() - phaseAt) / 700));
    const rollE = 1 - Math.pow(1 - rollP, 3);
    const num = function (v) { return Math.round(v * rollE); };

    text('记忆跨度-方块记忆', W / 2, H * 0.14, 12, COL.dim, 'center');
    text('记忆长度远超常人', W / 2, H * 0.24, 30, COL.text, 'center', '700', 'title');
    text('建议挑战无尽模式', W / 2, H * 0.30, 14, COL.dim, 'center');

    const rows = [
      ['本局得分', String(num(s.score || 0))],
      ['本局最高跨度', num(s.bestSpan || 8) + ' 位'],
      ['获得经验', '+' + num(s.xp || 0)]
    ];
    const startY = H * 0.37;
    rows.forEach(function (r, i) {
      const y = startY + i * 32;
      text(r[0], W / 2 - 112, y, 14, COL.dim, 'left');
      text(r[1], W / 2 + 112, y, 15, COL.text, 'right', '600');
    });

    const bw = Math.min(W - 64, 300);
    const bh = 52;
    const bx = (W - bw) / 2;
    const by = H * 0.56;

    roundRect(bx, by, bw, bh, 26);
    ctx.fillStyle = 'rgba(46,150,245,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46,150,245,0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text('开始挑战', W / 2, by + bh / 2, 16, COL.glow, 'center', '700', 'title');
    celebrateBtns.endless = { x: bx, y: by, w: bw, h: bh };

    const hy = by + bh + 18;
    const hw = bw * 0.7;
    const hx = (W - hw) / 2;
    roundRect(hx, hy, hw, 40, 20);
    ctx.strokeStyle = 'rgba(23,58,92,0.18)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text('返回首页', W / 2, hy + 20, 14, COL.dim, 'center', '600');
    celebrateBtns.home = { x: hx, y: hy, w: hw, h: 40 };

    // 分享成绩（庆祝页也加）
    const sy = hy + 40 + 14;
    roundRect(hx, sy, hw, 40, 20);
    ctx.fillStyle = 'rgba(46,150,245,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46,150,245,0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text('分享成绩', W / 2, sy + 20, 14, COL.glow, 'center', '600', 'title');
    celebrateBtns.share = { x: hx, y: sy, w: hw, h: 40 };
  }

  /* ---------------- 调试钩子（自动化试玩用，不影响游戏） ---------------- */
  G.__corsi = {
    state: state,
    save: save,
    /** 测试用：生成当前结算成绩的分享卡片画布 */
    shareCard: makeShareCard,
    /** 测试用：直接跳到某一关 */
    jump: function (level) {
      clearTimers();
      state.level = Math.max(1, level | 0);
      nextRound();
    },
    layout: function () {
      const cr = canvas.getBoundingClientRect();
      return {
        phase: state.phase,
        mode: state.mode,
        boardMode: boardMode,
        safe: { top: SAFE_TOP, bottom: SAFE_BOTTOM, hudY: HUD_Y },
        phaseAge: Math.max(0, Math.round(performance.now() - phaseAt)),
        buttons: {
          classic: startBtn,
          endless: endlessBtn,
          board: boardBtn,
          overBoard: overBoardBtn,
          overShare: overShareBtn,
          sound: soundBtn,
          bgm: bgmBtn,
          sfx: sfxBtn,
          achievements: achBtn,
          home: homeBtn,
          celebrateEndless: celebrateBtns.endless,
          celebrateHome: celebrateBtns.home,
          celebrateShare: celebrateBtns.share,
          boardClassicTab: boardTabs.classic,
          boardEndlessTab: boardTabs.endless
        },
        seq: state.seq,
        inputIdx: state.inputIdx,
        variant: state.cfg ? state.cfg.variant : 'normal',
        moveAmp: state.cfg ? state.cfg.moveAmp : 0,
        distract: state.cfg ? state.cfg.distract : false,
        level: state.level,
        score: state.score,
        cleared: state.cleared,
        hint: state.hint,
        over: state.overStats,
        adLeft: state.adRevivesLeft,
        shareLeft: state.shareRevivesLeft,
        adRevives: state.adRevives,
        shareRevives: state.shareRevives,
        ad: {
          cont: adBtns.cont,
          share: adBtns.share,
          quit: adBtns.quit,
          endAt: state.adEndAt,
          leftMs: Math.max(0, state.adEndAt - performance.now())
        },
        rect: { x: cr.left, y: cr.top, w: cr.width, h: cr.height },
        tileSize: tileSize,
        tiles: tiles.map(function (t) {
          return { x: t.x, y: t.y, bx: t.bx, by: t.by, distract: t.distract, glow: t.glow, rot: t.rot, sizeK: t.sizeK };
        })
      };
    }
  };

  /* ---------------- 分享深链：从分享卡片进入直接开局 ---------------- */
  let shareLaunchConsumed = false;

  function applyLaunchQuery(q) {
    if (shareLaunchConsumed || !q || q.from !== 'share') return;
    if (state.phase !== 'ready') return;
    shareLaunchConsumed = true;
    if (q.mode === 'endless') startEndless();
    else startRun();
  }

  /* ---------------- 启动 ---------------- */
  // 微信右上角「转发」菜单 + 分享内容
  try {
    if (hasWx && typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({ withShareTicket: true });
    }
    if (hasWx && typeof wx.onShareAppMessage === 'function') {
      wx.onShareAppMessage(function () {
        const out = {
          title: '来挑战《记忆跨度-方块记忆》！我已经到第 ' + Math.max(1, save.bestLevel) + ' 关',
          query: 'from=share'
        };
        if (shareCardPath) out.imageUrl = shareCardPath;
        return out;
      });
    }
  } catch (e) { /* 忽略 */ }

  // 分享没有回调：用「回到前台」判断用户已从分享面板返回
  try {
    if (hasWx && typeof wx.onShow === 'function') {
      wx.onShow(function (res) {
        // 从分享卡片回到前台（热启动）：还没自动开过局的话直接开局
        if (res && res.query) applyLaunchQuery(res.query);
        if (!shareRevivePending) return;
        shareRevivePending = false;
        // 刚点就触发的 onShow 不算（防止误发奖励）
        if (Date.now() - shareReviveArmedAt < 300) return;
        if (state.phase === 'adOffer' && state.shareRevivesLeft > 0) grantShareRevive();
      });
    }
  } catch (e) { /* 忽略 */ }

  // 预加载激励视频广告（微信 + 已配置广告位时）
  initRewardedAd();

  if (typeof G.addEventListener === 'function') {
    G.addEventListener('resize', resize);
  } else if (typeof wx !== 'undefined' && typeof wx.onWindowResize === 'function') {
    wx.onWindowResize(function () { resize(); });
  }
  resize();
  checkAchievements();    // 老存档的持久化成就在进入时补发

  // 从分享卡片进入：直接开局（微信 getLaunchOptionsSync / 浏览器 ?from=share）
  try {
    if (hasWx && typeof wx.getLaunchOptionsSync === 'function') {
      const lo = wx.getLaunchOptionsSync();
      if (lo && lo.query) applyLaunchQuery(lo.query);
    } else if (typeof location !== 'undefined' && location && location.search && typeof URLSearchParams !== 'undefined') {
      const params = new URLSearchParams(location.search);
      if (params.get('from') === 'share') {
        applyLaunchQuery({ from: 'share', mode: params.get('mode') || '' });
      }
    }
  } catch (e) { /* 忽略 */ }

  requestAnimationFrame(frame);
})();
