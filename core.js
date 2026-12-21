/* =============================================================
 * Corsi 记忆跨度 —— 纯逻辑层
 * 不依赖 DOM / 引擎，可直接搬进 Cocos Creator。
 * 全局挂载：window.Corsi
 * ============================================================= */
(function (global) {
  'use strict';

  /* ---------- 随机数（可播种，将来做"每日同一序列"用） ---------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 棋盘布局 ----------
   * 9 个方块的不规则散布，归一化到 [0,1]×[0,1]。
   * 不规则是刻意的：位置越随机，玩家越难用"第几个"这种言语策略编码。
   */
  const BOARD = [
    [0.18, 0.20], [0.50, 0.13], [0.83, 0.23],
    [0.14, 0.52], [0.45, 0.48], [0.79, 0.55],
    [0.26, 0.83], [0.56, 0.75], [0.85, 0.84]
  ];

  /* ---------- 关卡曲线 ----------
   * 结构：每 4 关为一轮，轮内跨度依次 3→4→5→6 位。
   * 每过完一轮加一个新机制，跨度重置回 3 位。
   *
   *   第 1 轮（关 1-4）   经典
   *   第 2 轮（关 5-8）   + 方块移动
   *   第 3 轮（关 9-12）  + 干扰闪（记忆阶段闪烁）
   *   第 4 轮（关 13-16） + 倒背
   *   第 5 轮（关 17-20） 记忆方块数量增加：7 位两关 → 8 位两关
   * 通关第 20 关后进入庆祝页，推荐挑战经典模式（无尽模式，见 endlessConfig）。
   * 延迟回忆机制已删除 —— 只是干等，不增加认知难度，只拖节奏。
   */
  const ROUND_SIZE = 4;
  const SPAN_MIN = 3;
  const SPAN_MAX = 6;
  const CAMPAIGN_LAST_LEVEL = 20;

  function levelConfig(level) {
    const L = Math.max(1, level | 0);
    const round = Math.floor((L - 1) / ROUND_SIZE);   // 第几轮（从 0 开始）
    const step = (L - 1) % ROUND_SIZE;                // 轮内第几关（0..3）

    let length;
    if (round >= 4) {
      // 记忆方块数量增加：7 位两关 → 8 位两关
      length = step < 2 ? 7 : 8;
    } else {
      length = SPAN_MIN + Math.min(step, SPAN_MAX - SPAN_MIN);
    }

    let speed = 1;
    let moveAmp = 0;
    let distract = false;
    let variant = 'normal';

    if (round >= 1) moveAmp = 0.030;        // 第 2 轮：方块开始移动
    if (round >= 2) distract = true;        // 第 3 轮：干扰闪（记忆阶段闪烁）
    if (round >= 3) variant = 'reverse';    // 第 4 轮：倒背
    if (round >= 4) { moveAmp = 0.045; speed = 1.15; }  // 第 5 轮：记忆方块数量增加

    return {
      level: L,
      round: round,
      step: step,
      length: length,
      speed: speed,
      variant: variant,
      moveAmp: moveAmp,
      distract: distract,
      // 实际时序（毫秒）
      onMs: Math.round(560 / speed),
      gapMs: Math.round(260 / speed),
      delayMs: 0
    };
  }

  /** 经典模式（无尽）：纯经典规则，跨度每关 +1（3、4、5、6…），直到失败 */
  function endlessConfig(level) {
    const L = Math.max(1, level | 0);
    return {
      level: L,
      round: 0,
      step: L - 1,
      length: 2 + L,        // 第 1 关 3 位，之后每关 +1
      speed: 1,
      variant: 'normal',
      moveAmp: 0,
      distract: false,
      onMs: 560,
      gapMs: 260,
      delayMs: 0
    };
  }

  /** 这一轮新增了什么（用于开局横幅提示） */
  function roundTitle(round) {
    if (round <= 0) return '经典模式';
    if (round === 1) return '方块开始移动';
    if (round === 2) return '干扰闪出现';
    if (round === 3) return '倒背';
    return '记忆方块数量增加';
  }

  /* ---------- 序列生成 ---------- */
  function generateSequence(blockCount, length, rng) {
    const rnd = rng || Math.random;
    const seq = [];
    let prev = -1;
    for (let i = 0; i < length; i++) {
      let b;
      do { b = Math.floor(rnd() * blockCount); } while (b === prev);
      seq.push(b);
      prev = b;
    }
    return seq;
  }

  /* ---------- 数值 ---------- */
  function scoreFor(len, combo) {
    return len * len * 10 + Math.max(0, combo) * 15;
  }

  function xpFor(len) {
    return 3 + len * 2;
  }

  /** 升到下一级所需经验 */
  function xpForNextLevel(lv) {
    return 60 + (lv - 1) * 40;
  }

  function levelFromXp(totalXp) {
    let lv = 1, rest = totalXp;
    while (rest >= xpForNextLevel(lv)) {
      rest -= xpForNextLevel(lv);
      lv++;
      if (lv > 9999) break;
    }
    return { level: lv, into: rest, need: xpForNextLevel(lv) };
  }

  /* ---------- 段位（由历史最高关卡决定） ---------- */
  const RANKS = [
    { min: 0,  name: '新手', color: '#8b96a5' },
    { min: 3,  name: '青铜', color: '#c07a45' },
    { min: 6,  name: '白银', color: '#b3c2d1' },
    { min: 9,  name: '黄金', color: '#e0b32a' },
    { min: 12, name: '铂金', color: '#4fd1b5' },
    { min: 15, name: '钻石', color: '#5aa9ff' },
    { min: 18, name: '王者', color: '#ff6b8a' }
  ];

  function rankFor(bestLevel) {
    let r = RANKS[0], next = null;
    for (let i = 0; i < RANKS.length; i++) {
      if (bestLevel >= RANKS[i].min) r = RANKS[i];
      else { next = RANKS[i]; break; }
    }
    return { name: r.name, color: r.color, next: next };
  }

  /* ---------- 存档 ---------- */
  const SAVE_KEY = 'corsi.save.v1';

  function loadSave(storage) {
    const st = storage || global.localStorage;
    let d = null;
    try { d = JSON.parse(st.getItem(SAVE_KEY) || 'null'); } catch (e) { d = null; }
    return {
      bestLevel: (d && d.bestLevel) || 0,
      bestSpan: (d && d.bestSpan) || 0,
      endlessLevel: (d && d.endlessLevel) || 0,
      endlessSpan: (d && d.endlessSpan) || 0,
      xp: (d && d.xp) || 0,
      runs: (d && d.runs) || 0,
      achievements: (d && d.achievements && typeof d.achievements === 'object') ? d.achievements : {}
    };
  }

  function writeSave(data, storage) {
    const st = storage || global.localStorage;
    try { st.setItem(SAVE_KEY, JSON.stringify(data)); } catch (e) { /* 忽略 */ }
  }

  global.Corsi = {
    BOARD: BOARD,
    mulberry32: mulberry32,
    levelConfig: levelConfig,
    endlessConfig: endlessConfig,
    ROUND_SIZE: ROUND_SIZE,
    SPAN_MIN: SPAN_MIN,
    SPAN_MAX: SPAN_MAX,
    CAMPAIGN_LAST_LEVEL: CAMPAIGN_LAST_LEVEL,
    roundTitle: roundTitle,
    generateSequence: generateSequence,
    scoreFor: scoreFor,
    xpFor: xpFor,
    xpForNextLevel: xpForNextLevel,
    levelFromXp: levelFromXp,
    rankFor: rankFor,
    loadSave: loadSave,
    writeSave: writeSave,
    SAVE_KEY: SAVE_KEY
  };
})(typeof window !== 'undefined' ? window
  : (typeof globalThis !== 'undefined' ? globalThis
    : (typeof GameGlobal !== 'undefined' ? GameGlobal : this)));
