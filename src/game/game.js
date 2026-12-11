/**
 * JADE MAHJONG · 云玉麻将 · 对局控制器
 * =====================================================================
 * 夹在 board（牌桌状态）与 ui/render（表现）之间：
 *   - 把 board.tap() 返回的事件翻成「得分 / 音效 / 特效」需要的那份数据；
 *   - 管两种模式：Zen 不限时、Daily 日期种子 + 10 分钟 + 3 次机会；
 *   - 时钟只走 update(dtMs)，不读 Date.now()，无头录像可以手动推帧。
 *
 * 判定（自由牌、配对、可配对数、死局）全部在 rules.js/board.js，
 * 这里只负责「怎么算分、什么时候结束」，两层不要混。
 * =====================================================================
 */

import { RULES, FX, LAYOUTS, layoutById, dailyLayoutForDate } from "../../config/game.config.js";
import { Board } from "./board.js";

const S = RULES.score;
const D = RULES.daily;

/** YYYY-MM-DD（本地日期，不用 toISOString 以免跨时区偏移一天） */
function isoDate(date) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** 对局状态机取值 */
export const STATUS = {
  idle: "idle",
  playing: "playing",
  won: "won",
  stuck: "stuck",
  timeout: "timeout",
  lost: "lost",
};

export class Game {
  /**
   * @param {object} deps { save?, i18n?, audio?, rng? }
   */
  constructor(deps = {}) {
    this.save = deps.save || null;
    this.i18n = deps.i18n || null;
    this.audio = deps.audio || null;
    this.listeners = [];
    this.board = null;
    this.status = STATUS.idle;
    this.mode = "zen";
    this.layout = LAYOUTS[0];
    this.undoStack = [];
    /** 桌面悬停命中的牌 id（只有表现层读它，判定与点击路径都不看它） */
    this.hover = null;
    this.resetCounters();
  }

  /* ---------------------------------------------------------------- */
  /* 事件                                                             */
  /* ---------------------------------------------------------------- */

  /** 订阅对局事件（UI 出特效 / 音效 / 刷新读数都走这里） */
  on(fn) {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  emit(ev) {
    for (const fn of this.listeners) {
      try {
        fn(ev);
      } catch (err) {
        // 一个订阅者抛错不该带走整局
        console.error("[jade-mahjong] listener", err);
      }
    }
    return ev;
  }

  /* ---------------------------------------------------------------- */
  /* 生命周期                                                          */
  /* ---------------------------------------------------------------- */

  resetCounters() {
    this.score = 0;
    this.elapsedMs = 0;
    this.timeLeftMs = D.minutes * 60000;
    this.streak = 0;
    this.lastMatchAt = null;
    this.msSinceLastMatch = Infinity;
    this.matchCount = 0;
    this.hintsUsed = 0;
    this.peek = false;
    this.hintPair = null;
    this.hintMs = 0;
    this.attemptsLeft = D.attempts;
    this.bestStreak = 0;
  }

  /**
   * 开一局。
   * @param {object} opts { mode:'zen'|'daily', layoutId?, seed?, restore? }
   */
  start(opts = {}) {
    this.mode = opts.mode === "daily" ? "daily" : "zen";
    if (this.mode === "daily") {
      // 允许直接喂 "YYYY-MM-DD"：跳过 Date 解析，避免时区把日子挪偏一天
      const key =
        typeof opts.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(opts.date)
          ? opts.date
          : isoDate(opts.date ? new Date(opts.date) : new Date());
      const [y, mo, dd] = key.split("-").map(Number);
      this.dateKey = key;
      this.layout = dailyLayoutForDate(new Date(y, mo - 1, dd));
      // 同一天 = 同一个 seed = 全球同一副牌（原作每日挑战的核心体验）
      this.seedText = `daily:${this.dateKey}`;
    } else {
      this.layout = layoutById(opts.layoutId) || LAYOUTS[0];
      this.seedText = opts.seed || `zen:${this.layout.id}:${Math.floor(Math.random() * 1e9)}`;
    }
    this.board = new Board(this.layout, this.seedText);
    if (opts.restore && opts.restore.seed === this.seedText && opts.restore.layout === this.layout.id) {
      this.board.restore(opts.restore);
    }
    this.resetCounters();
    // 机会数是「当天」级别的：重开同一副牌要接着上一次剩下的次数，
    // 只有当天第一次开局才回到 3。
    if (opts.attemptsLeft != null) this.attemptsLeft = opts.attemptsLeft;
    this.status = STATUS.playing;
    this.playedStart = false;
    this.emit({ type: "start", mode: this.mode, layout: this.layout, seed: this.seedText, attemptsLeft: this.attemptsLeft });
    return this;
  }

  /** 换一副同样的牌（Zen 重开 / Daily 用掉一次机会后重开同一副） */
  restart(opts = {}) {
    return this.start({
      mode: this.mode,
      layoutId: this.layout.id,
      seed: opts.seed,
      date: opts.date || this.dateKey,
      attemptsLeft: opts.attemptsLeft != null ? opts.attemptsLeft : this.attemptsLeft,
    });
  }

  menu() {
    this.status = STATUS.idle;
    this.peek = false;
    this.hintPair = null;
    this.emit({ type: "menu" });
    return this;
  }

  /* ---------------------------------------------------------------- */
  /* 读数（HUD 三枚 + 面板）                                           */
  /* ---------------------------------------------------------------- */

  get remaining() {
    return this.board ? this.board.remaining : RULES.deckSize;
  }

  get openCount() {
    return this.board ? this.board.openCount : 0;
  }

  get timed() {
    return this.mode === "daily";
  }

  /** 把当前状态打包给 UI 渲染（避免 UI 直接翻内部字段） */
  readout() {
    return {
      mode: this.mode,
      status: this.status,
      layout: this.layout,
      score: this.score,
      remaining: this.remaining,
      open: this.openCount,
      streak: this.streak,
      matchCount: this.matchCount,
      elapsedMs: this.elapsedMs,
      timeLeftMs: this.timeLeftMs,
      attemptsLeft: this.attemptsLeft,
      peek: this.peek,
      hover: this.hover,
      canUndo: !!this.board && this.board.history.length > 0,
      timed: this.timed,
    };
  }

  /* ---------------------------------------------------------------- */
  /* 交互                                                             */
  /* ---------------------------------------------------------------- */

  /**
   * 点击一张牌。返回是否真的动到了牌桌（点空/非对局中 = false）。
   * UI 只需要在返回 true 时刷新一次命中高亮。
   */
  tap(tile) {
    if (this.status !== STATUS.playing || !this.board) return false;
    const events = this.board.tap(tile);
    for (const ev of events) this.handle(ev);
    return events.length > 0;
  }

  /**
   * 记录鼠标悬停命中的牌 id。只给渲染器画命中圈用：
   * 不发事件、不出声、不碰判定，点击路径一个字节都没改。
   */
  setHover(tileId) {
    if (this.hover === tileId) return false;
    this.hover = tileId;
    return true;
  }

  /** 消费 board 事件 → 计分 → 广播 → 结算判定 */
  handle(ev) {
    switch (ev.type) {
      case "select":
        this.sound("tile_pick", { volume: 0.8 });
        this.emit({ type: "select", tile: ev.tile });
        break;

      case "deselect":
        this.sound("ui_back", { volume: 0.45 });
        this.emit({ type: "deselect", tile: ev.tile });
        break;

      case "reject":
        this.sound("ui_error", { volume: 0.6 });
        this.emit({ type: "reject", tile: ev.tile });
        break;

      case "match":
        this.onMatch(ev);
        break;

      case "undo":
        this.onUndo(ev);
        break;
    }
  }

  onMatch(ev) {
    const now = this.elapsedMs;
    const gap = now - this.lastMatchAt;
    const inWindow = this.lastMatchAt != null && gap <= S.streakWindowMs;
    this.streak = inWindow ? Math.min(this.streak + 1, S.streakMax) : 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.lastMatchAt = now;
    this.msSinceLastMatch = 0;

    const base = S.pair;
    const bonus = ev.bonus ? S.flowerBonus : 0;
    const chain = this.streak > 1 ? S.streakStep * (this.streak - 1) : 0;
    const gained = base + bonus + chain;
    this.score += gained;
    this.matchCount++;
    this.undoStack.push({ gained, streak: this.streak });
    if (this.streak > 1) this.sound("streak", { volume: 0.7 });
    this.sound(ev.bonus ? "match_flower" : "match_pair");
    this.hintPair = null;
    this.emit({
      type: "match",
      a: ev.a,
      b: ev.b,
      bonus: ev.bonus,
      group: ev.group,
      gained,
      streak: this.streak,
      score: this.score,
      remaining: ev.remaining,
      open: ev.open,
    });
    this.checkEnd();
  }

  onUndo(ev) {
    const entry = this.undoStack.pop();
    const back = entry ? entry.gained : 0;
    this.score = Math.max(0, this.score - back);
    // 撤销会断掉连击，否则可以反复消/撤刷连击分
    this.streak = 0;
    this.lastMatchAt = null;
    this.sound("undo");
    this.emit({ type: "undo", a: ev.a, b: ev.b, lost: back, score: this.score });
    // 撤销可能让死局重新变成有解，这里只做正向刷新
    this.emit({ type: "readout", readout: this.readout() });
  }

  /** 提示：高亮一对可配的牌（Zen 不限次，Daily 也只计次数不罚时） */
  hint() {
    if (this.status !== STATUS.playing || !this.board) return null;
    const pair = this.board.hint();
    if (!pair) {
      this.sound("ui_error");
      this.emit({ type: "no_hint" });
      return null;
    }
    this.hintsUsed++;
    this.hintPair = pair;
    this.hintMs = 0;
    this.sound("hint");
    this.emit({ type: "hint", pair });
    return pair;
  }

  /** 眼睛：显示当前所有自由牌 */
  togglePeek() {
    this.peek = !this.peek;
    this.sound(this.peek ? "peek_on" : "peek_off");
    this.emit({ type: "peek", on: this.peek });
    return this.peek;
  }

  /** 自动走一步解法（演示与 GIF 录制用，不参与正常对局） */
  demoStep() {
    if (!this.board) return false;
    const evs = this.board.playSolutionStep();
    if (!evs) return false;
    for (const ev of evs) this.handle(ev);
    return true;
  }

  /* ---------------------------------------------------------------- */
  /* 结算                                                             */
  /* ---------------------------------------------------------------- */

  checkEnd() {
    if (this.board.isWin) {
      this.win();
      return true;
    }
    if (RULES.detectStuck && this.board.isStuck) {
      this.fail("stuck");
      return true;
    }
    return false;
  }

  win() {
    const timeBonus = this.timed ? Math.floor(this.timeLeftMs / 1000) * S.timeBonusPerSec : 0;
    this.score += S.clearBonus + timeBonus;
    this.status = STATUS.won;
    this.sound("win");
    const record = this.finishRun(true);
    this.emit({
      type: "win",
      score: this.score,
      clearBonus: S.clearBonus,
      timeBonus,
      elapsedMs: this.elapsedMs,
      timeLeftMs: this.timeLeftMs,
      matchCount: this.matchCount,
      bestStreak: this.bestStreak,
      record,
    });
  }

  /** 失败：Daily 消耗一次机会（还有就允许重开同一副牌），Zen 直接结束 */
  fail(reason) {
    const wasStuck = reason === "stuck";
    if (this.timed && this.attemptsLeft > 0) this.attemptsLeft--;
    const canRetry = this.timed && this.attemptsLeft > 0;
    this.status = canRetry ? STATUS.lost : wasStuck ? STATUS.stuck : STATUS.timeout;
    if (!canRetry) this.finishRun(false);
    else this.spentAttempt();
    this.sound(wasStuck ? "stuck" : "lose");
    this.emit({
      type: canRetry ? "attempt_lost" : wasStuck ? "stuck" : "timeout",
      reason,
      score: this.score,
      remaining: this.remaining,
      attemptsLeft: this.attemptsLeft,
      canRetry,
    });
  }

  /** 还能再战的机会也要写进存档，否则刷新页面就「白送」一次 */
  spentAttempt() {
    if (this.save && typeof this.save.setDaily === "function") {
      try {
        this.save.setDaily({ attempts: this.attemptsLeft });
      } catch (err) {
        console.warn("[jade-mahjong] save failed", err);
      }
    }
  }

  /** 写存档（最高分 / 每日成绩 / 单局快照） */
  finishRun(won) {
    const run = {
      mode: this.mode,
      layout: this.layout.id,
      score: this.score,
      won,
      tiles: this.remaining,
      pairs: this.matchCount,
      streak: this.bestStreak,
      timeMs: this.elapsedMs,
      seed: this.seedText,
    };
    let record = null;
    if (this.save && typeof this.save.recordRun === "function") {
      try {
        record = this.save.recordRun(run);
        /* 每日机会数是「当天」级别的状态，单独落一次盘 */
        if (this.timed && typeof this.save.setDaily === "function") {
          this.save.setDaily({ attempts: this.attemptsLeft, cleared: won, best: this.score });
        }
      } catch (err) {
        console.warn("[jade-mahjong] save failed", err);
      }
    }
    /* 对局已结束，清掉续玩快照 */
    if (this.save && typeof this.save.setResume === "function") {
      try {
        this.save.setResume(null);
      } catch (err) {
        /* 存档不可用不影响结算 */
      }
    }
    /* isNewBest 必须由 recordRun 给：写档后 best 已被抬高，
       此时再问 isRecord(score) 永远是 false */
    return { isRecord: record ? !!record.isNewBest : false };
  }

  /** 单局快照（关页面能续玩；Zen 与 Daily 共用一份字段） */
  snapshot() {
    if (!this.board) return null;
    return {
      mode: this.mode,
      board: this.board.snapshot(),
      score: this.score,
      elapsedMs: this.elapsedMs,
      timeLeftMs: this.timeLeftMs,
      attemptsLeft: this.attemptsLeft,
      matchCount: this.matchCount,
    };
  }

  /* ---------------------------------------------------------------- */
  /* 时钟                                                             */
  /* ---------------------------------------------------------------- */

  /**
   * 推进对局。dtMs 为逻辑毫秒（无头模式自己喂）。
   * 负责：每日倒计时、连击窗口衰减、提示高亮到期、死局后的自动结算。
   */
  update(dtMs) {
    if (this.status !== STATUS.playing) return;
    this.elapsedMs += dtMs;
    this.msSinceLastMatch = this.lastMatchAt == null ? Infinity : this.elapsedMs - this.lastMatchAt;
    if (this.msSinceLastMatch > S.streakWindowMs && this.streak > 0) {
      this.streak = 0;
      this.emit({ type: "streak_reset" });
    }

    if (this.timed) {
      const before = this.timeLeftMs;
      this.timeLeftMs = Math.max(0, this.timeLeftMs - dtMs);
      const wholeBefore = Math.ceil(before / 1000);
      const wholeNow = Math.ceil(this.timeLeftMs / 1000);
      if (wholeNow !== wholeBefore) {
        // 每秒都要刷计时环；最后 10 秒才加提示音
        const urgent = wholeNow <= 10 && wholeNow > 0;
        this.emit({ type: "tick", seconds: wholeNow, urgent });
        if (urgent) this.sound("countdown", { volume: 0.5 });
      }
      if (this.timeLeftMs <= 0) {
        this.fail("timeout");
        return;
      }
    }

    if (this.hintPair) {
      this.hintMs += dtMs;
      if (this.hintMs >= FX.hint.ms) {
        this.hintPair = null;
        this.emit({ type: "hint_end" });
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* 内部                                                             */
  /* ---------------------------------------------------------------- */

  sound(name, opts) {
    if (this.audio && typeof this.audio.playSfx === "function") {
      this.audio.playSfx(name, opts);
    }
  }
}

export default Game;
