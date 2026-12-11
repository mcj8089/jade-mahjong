/**
 * JADE MAHJONG · 云玉麻将 · DOM 表现层
 * =====================================================================
 * 只管「HTML 上的东西」：舞台缩放、屏幕切换、弹窗开关、HUD 读数、
 * 选桌卡片、开屏牌墙、设置开关、Toast、结算面板。
 * 牌桌画布（canvas）由 main.js 直接喂给 src/art/renderer.js，不经过这里。
 *
 * 为什么 HUD 用 DOM 而不是画在 canvas 上：
 *   · 文字要能被读屏器念出来、要能跟随语言包切换（i18n.apply）；
 *   · 圆钮要原生 focus 环与 :hover，键盘玩家也能用；
 *   · 整个 HUD 在 #app 里，跟着舞台一起缩放，所以布局仍按 1280×720 写死。
 *
 * 对外约定（main.js）：
 *   const ui = new UI({ i18n, save, meta, layouts, daily });
 *   ui.bind({ play, daily, resume, howto, settings, share, reset,
 *             home, pause, hint, undo, peek, restart, again, retry,
 *             redeal, resultHome, shareResult, layoutPick, onSetting, domainGo });
 *   ui.showScreen("menu"); ui.updateHud(game.readout());
 * =====================================================================
 */

import { STAGE } from "../../config/game.config.js";
import { drawLayoutThumb, drawTileBadge, drawTimerRing, drawLogoMark } from "../art/ui_art.js";

/** 布局名按当前语言取（名字与 levels.js 放在一起，避免两处文案打架） */
function layoutName(layout, i18n) {
  if (!layout) return "";
  return i18n && i18n.isZh ? layout.nameZh : layout.nameEn;
}

export const SCREENS = ["boot", "menu", "layouts", "game"];
export const OVERLAYS = ["tutorial", "settings", "pause", "result", "share", "domain"];

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

export class UI {
  /**
   * @param {object} opt { i18n, save, meta, layouts, daily:{minutes,attempts}, audio? }
   */
  constructor(opt = {}) {
    this.i18n = opt.i18n;
    this.save = opt.save;
    this.meta = opt.meta || {};
    this.layouts = opt.layouts || [];
    this.dailyCfg = opt.daily || { minutes: 10, attempts: 3 };
    this.audio = opt.audio || null;

    this.app = $("#app");
    this.screen = "boot";
    this.overlay = null;
    this.overlayStack = [];
    this.scale = 1;

    /** 布局卡片里的 canvas，一次性生成后复用（切回选桌页不用重画） */
    this.layoutCards = new Map();

    /** 上一次写进 HUD 的数值，用来判断要不要播「跳动」动画 */
    this._hudCache = { open: -1, score: -1, tiles: -1, streak: -1 };

    this.refs = {
      gameCanvas: $("#game-canvas"),
      menuBg: $("#menu-bg"),
      menuHero: $("#menu-hero"),
      layoutsBg: $("#layouts-bg"),
      brandGem: $("#brand-gem"),
      heroGemL: $("#hero-gem-l"),
      tutCanvas: $("#tut-canvas"),
      shareCanvas: $("#share-canvas"),
      timerRing: $("#timer-ring"),
    };

    this._onResize = () => this.setScale();
  }

  /* ---------------------------------------------------------------- */
  /* 舞台缩放（--k 决定整个 1280×720 舞台在窗口里的比例）              */
  /* ---------------------------------------------------------------- */

  setScale() {
    const vw = window.innerWidth || STAGE.w;
    const vh = window.innerHeight || STAGE.h;
    // 允许放大到满屏；下限压到 0.4 以免小窗时 HUD 字糊成一团
    const k = Math.max(0.34, Math.min(vw / STAGE.w, vh / STAGE.h));
    this.scale = k;
    if (this.app) this.app.style.setProperty("--k", String(k));
    return k;
  }

  attach() {
    this.setScale();
    window.addEventListener("resize", this._onResize);
    window.addEventListener("orientationchange", this._onResize);
  }

  detach() {
    window.removeEventListener("resize", this._onResize);
    window.removeEventListener("orientationchange", this._onResize);
  }

  /* ---------------------------------------------------------------- */
  /* 绑定                                                             */
  /* ---------------------------------------------------------------- */

  bind(handlers = {}) {
    const click = (sel, fn) => {
      const el = $(sel);
      if (!el || !fn) return;
      el.addEventListener("click", (e) => {
        this.blip("ui_click");
        fn(e);
      });
    };

    click("#btn-play", handlers.play);
    click("#btn-daily", handlers.daily);
    click("#btn-resume", handlers.resume);
    click("#btn-howto", handlers.howto);
    click("#btn-settings", () => { handlers.settings && handlers.settings(); this.open("settings"); });
    click("#btn-share", handlers.share);
    click("#btn-reset", handlers.reset);
    click("#btn-layouts-back", () => { this.showScreen("menu"); handlers.back && handlers.back(); });
    click("#btn-home", handlers.home);
    click("#btn-pause", handlers.pause);
    click("#btn-settings-ingame", () => this.open("settings"));
    click("#btn-howto-ingame", handlers.howto);
    click("#btn-peek", handlers.peek);
    click("#btn-undo", handlers.undo);
    click("#btn-hint", handlers.hint);
    click("#set-close", () => this.close("settings"));
    click("#set-ok", () => this.close("settings"));
    click("#tut-close", () => this.close("tutorial"));
    click("#share-close", () => this.close("share"));
    click("#btn-resume-play", handlers.resumePlay);
    click("#btn-pause-restart", handlers.restart);
    click("#btn-pause-home", () => { this.close("pause"); handlers.home && handlers.home(); });
    click("#btn-again", handlers.again);
    click("#btn-retry", handlers.retry);
    click("#btn-redeal", handlers.redeal);
    click("#btn-result-home", () => { this.close("result"); handlers.home && handlers.home(); });
    click("#btn-share-result", handlers.share);
    click("#btn-domain-go", () => { (handlers.domainGo || (() => {}))(); });

    const toggles = { "#ck-sound": "sound", "#ck-music": "music", "#ck-effects": "effects", "#ck-shake": "shake", "#ck-guide": "guide" };
    Object.keys(toggles).forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      const name = toggles[sel];
      el.addEventListener("change", () => {
        this.blip("ui_click");
        if (handlers.onSetting) handlers.onSetting(name, el.checked);
      });
    });

    this.bound = true;
    return this;
  }

  /** UI 音：只在总闸打开时响，且不打断对局音效 */
  blip(name) {
    if (this.audio && this.audio.playSfx) this.audio.playSfx(name, { volume: 0.5 });
  }

  /* ---------------------------------------------------------------- */
  /* 屏幕 / 弹窗                                                      */
  /* ---------------------------------------------------------------- */

  showScreen(name) {
    if (!SCREENS.includes(name)) return this;
    this.screen = name;
    SCREENS.forEach((s) => {
      const el = $("#screen-" + s);
      if (el) el.classList.toggle("is-active", s === name);
    });
    document.body.setAttribute("data-screen", name);
    return this;
  }

  /**
   * 打开弹窗。同一时刻只允许一层（麻将没有「弹窗上叠弹窗」的场景），
   * 后开的会先关掉前一个，避免背景出现双重遮罩。
   */
  open(key) {
    const el = $("#overlay-" + key);
    if (!el) return this;
    if (this.overlay && this.overlay !== key) this.close(this.overlay);
    this.overlay = key;
    el.classList.add("is-open");
    el.removeAttribute("hidden");
    const first = $("button, input, a[href]", el);
    if (first && window.matchMedia && window.matchMedia("(pointer:fine)").matches) {
      try { first.focus({ preventScroll: true }); } catch (e) { /* 老浏览器忽略 */ }
    }
    return this;
  }

  close(key) {
    const k = key || this.overlay;
    const el = $("#overlay-" + k);
    if (!el) return this;
    el.classList.remove("is-open");
    if (this.overlay === k) this.overlay = null;
    return this;
  }

  isOpen(key) {
    return this.overlay === key;
  }

  get modalOpen() {
    return !!this.overlay;
  }

  /* ---------------------------------------------------------------- */
  /* 开屏：牌墙逐张升起                                               */
  /* ---------------------------------------------------------------- */

  setProgress(ratio) {
    const r = Math.max(0, Math.min(1, ratio));
    const rack = $("#load-rack");
    if (!rack) return this;
    const tiles = $$(".rack-tile", rack);
    const lit = Math.round(r * tiles.length);
    tiles.forEach((t, i) => t.classList.toggle("on", i < lit));
    rack.setAttribute("aria-valuenow", String(Math.round(r * 100)));
    rack.classList.toggle("done", r >= 1);
    return this;
  }

  setBootStage(key) {
    const el = $("#loading-step");
    if (el && this.i18n) el.textContent = this.i18n.t(key);
    return this;
  }

  /** 开屏小贴士：随机一条，重复打开也不会永远停在同一句 */
  setBootTip(rnd) {
    const el = $("#loading-tip");
    if (!el || !this.i18n) return this;
    const pool = ["boot_tip_1", "boot_tip_2", "boot_tip_3", "boot_tip_4"];
    const pick = pool[Math.floor((rnd == null ? Math.random() : rnd) * pool.length) % pool.length];
    el.textContent = this.i18n.t(pick);
    return this;
  }

  /* ---------------------------------------------------------------- */
  /* 主菜单                                                           */
  /* ---------------------------------------------------------------- */

  refreshMenu() {
    if (!this.save) return this;
    const snap = this.save.snapshot();
    const set = (sel, val) => {
      const el = $(sel);
      if (el) el.textContent = String(val);
    };
    set("#stat-best", snap.best);
    set("#stat-tiles", snap.tilesCleared);
    set("#stat-runs", snap.wins);

    const sub = $("#daily-sub");
    if (sub && this.i18n) {
      sub.textContent = this.i18n.t("menu_daily_sub", {
        minutes: this.dailyCfg.minutes,
        attempts: this.dailyCfg.attempts,
      });
    }

    // 版本号整行由代码拼：写死在 HTML 里的英文尾巴会在中文页上混排
    const ver = $("#menu-version");
    if (ver && this.i18n) {
      const m = this.meta || {};
      ver.textContent = this.i18n.t("menu_version") + " " + m.version + " · " + m.studio;
    }

    const resume = $("#btn-resume");
    if (resume) resume.hidden = !snap.hasResume;

    // 每日按钮上写今天还剩几次机会（没有进度就显示默认次数）
    const daily = snap.daily;
    const dailyBtn = $("#btn-daily");
    if (dailyBtn && this.i18n) {
      const cap = dailyBtn.querySelector(".btn-cap");
      if (cap && daily.cleared) cap.textContent = this.i18n.t("menu_daily") + " · " + this.i18n.t("daily_done");
    }

    if (this.layoutCards.size) this.syncLayoutCards();
    return this;
  }

  /** 把当前语言 + 存档刷进已经建好的卡片（切换弹窗、清档后调用） */
  syncLayoutCards() {
    const t = (k) => (this.i18n ? this.i18n.t(k) : k);
    this.layouts.forEach((l) => {
      const card = this.layoutCards.get(l.id);
      if (!card) return;
      const name = card.querySelector(".lc-name");
      if (name) name.textContent = layoutName(l, this.i18n);
      const tier = card.querySelector(".lc-tier");
      if (tier) tier.textContent = t(tierKeyFor(l.tier));
      const wins = card.querySelector(".lc-wins");
      const n = this.save ? (this.save.snapshot().layoutWins[l.id] || 0) : 0;
      if (wins) wins.textContent = n > 0 ? String(n) : "";
    });
  }

  /* ---------------------------------------------------------------- */
  /* 选桌页：六张真实牌堆剪影卡片                                      */
  /* ---------------------------------------------------------------- */

  buildLayoutCards(onPick) {
    const grid = $("#layout-grid");
    if (!grid) return this;
    grid.innerHTML = "";
    this.layoutCards.clear();
    this.layouts.forEach((l, idx) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "layout-card";
      card.dataset.layout = l.id;

      const cv = document.createElement("canvas");
      cv.width = 460;
      cv.height = 210;
      const ctx = cv.getContext("2d");
      drawLayoutThumb(ctx, l, { x: 8, y: 8, w: cv.width - 16, h: cv.height - 16 });

      const name = document.createElement("span");
      name.className = "lc-name";

      const meta = document.createElement("span");
      meta.className = "lc-meta";
      const tier = document.createElement("b");
      tier.className = "lc-tier";
      const dots = document.createElement("i");
      dots.className = "lc-tile-count";
      dots.textContent = String((this.layouts[idx] && countSlots(l)) || 144);
      const wins = document.createElement("b");
      wins.className = "lc-wins";
      meta.appendChild(tier);
      meta.appendChild(dots);
      meta.appendChild(wins);

      const badge = document.createElement("canvas");
      badge.className = "lc-tile-badge";
      badge.width = 92;
      badge.height = 92;
      drawTileBadge(badge.getContext("2d"), badgeFace(idx), 46, 46, 74, idx * 700);

      card.appendChild(badge);
      card.appendChild(cv);
      card.appendChild(name);
      card.appendChild(meta);
      card.addEventListener("click", () => {
        this.blip("ui_click");
        if (onPick) onPick(l.id);
      });
      grid.appendChild(card);
      this.layoutCards.set(l.id, card);
    });
    this.syncLayoutCards();
    return this;
  }

  /* ---------------------------------------------------------------- */
  /* 牌桌 HUD                                                         */
  /* ---------------------------------------------------------------- */

  /**
   * @param {object} ro game.readout()
   */
  updateHud(ro) {
    if (!ro) return this;
    const set = (sel, val) => {
      const el = $(sel);
      if (el && el.textContent !== String(val)) {
        el.textContent = String(val);
        return true;
      }
      return false;
    };

    if (set("#hud-open", ro.open) && ro.open !== this._hudCache.open) {
      this.pillFlash(".pill-open");
    }
    if (set("#hud-score", ro.score)) this.pillFlash(".pill-score");
    set("#hud-tiles", ro.remaining);
    this._hudCache.open = ro.open;
    this._hudCache.score = ro.score;
    this._hudCache.tiles = ro.remaining;

    const streakPill = $("#pill-streak");
    if (streakPill) {
      const on = ro.streak > 1;
      streakPill.hidden = !on;
      if (on) set("#hud-streak", "×" + ro.streak);
    }

    const undo = $("#btn-undo");
    if (undo) undo.disabled = !ro.canUndo;

    const peek = $("#btn-peek");
    if (peek) {
      peek.classList.toggle("is-on", !!ro.peek);
      peek.setAttribute("aria-pressed", ro.peek ? "true" : "false");
    }

    // 每日：计时环 + 机会灯；Zen：整块隐藏
    const timerBox = $("#timer-box");
    if (timerBox) timerBox.hidden = !ro.timed;
    if (ro.timed) this.drawTimer(ro.timeLeftMs, this.dailyCfg.minutes * 60000);

    const attemptBox = $("#attempt-box");
    if (attemptBox) attemptBox.hidden = !ro.timed;
    // Zen 没有机会数：灯一律回到「全亮」，否则上一局每日的熄灭会残留到这一局
    this.setAttempts(ro.timed ? ro.attemptsLeft : this.dailyCfg.attempts);
    return this;
  }

  pillFlash(sel) {
    const el = $(sel);
    if (!el) return;
    el.classList.remove("flash");
    // 强制重排，让同一秒内两次加分都能重播动画
    void el.offsetWidth;
    el.classList.add("flash");
  }

  /** 香篆计时环：走一圈 = 一局时间 */
  drawTimer(msLeft, msTotal) {
    const cv = this.refs.timerRing;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    const ratio = msTotal > 0 ? Math.max(0, Math.min(1, msLeft / msTotal)) : 0;
    const secs = Math.ceil(Math.max(0, msLeft) / 1000);
    const box = $("#timer-box");
    if (box) box.classList.toggle("warn", secs <= 30);
    const text = $("#timer-text");
    if (text) text.textContent = fmtClock(msLeft);
    ctx.clearRect(0, 0, cv.width, cv.height);
    drawTimerRing(ctx, cv.width / 2, cv.height / 2, cv.width / 2 - 7, ratio, secs <= 30);
  }

  /** 三枚机会灯（每日挑战） */
  setAttempts(left) {
    const dots = $$(".attempt-dot");
    const max = this.dailyCfg.attempts;
    dots.forEach((d, i) => d.classList.toggle("spent", i >= Math.min(left, max)));
    // 存档里的次数比布局少时，多余的灯直接熄灭
    if (dots.length > max) dots.slice(max).forEach((d) => d.classList.add("spent"));
  }

  /* ---------------------------------------------------------------- */
  /* 结算                                                             */
  /* ---------------------------------------------------------------- */
  /**
   * @param {object} data { kind:'win'|'stuck'|'timeout'|'attempt', score, best,
   *                        remaining, matchCount, elapsedMs, timeLeftMs, bestStreak,
   *                        record, timed, attemptsLeft, rankScore }
   */
  showResult(data) {
    const t = (k, v) => (this.i18n ? this.i18n.t(k, v) : k);
    const set = (sel, val) => {
      const el = $(sel);
      if (el) el.textContent = String(val);
    };
    const titleKey = data.kind === "win" ? "res_win_title" : data.kind === "stuck" ? "res_stuck_title" : data.kind === "timeout" ? "res_timeout_title" : "res_stuck_title";
    const reasonKey = data.kind === "win" ? "res_win_reason" : data.kind === "stuck" ? "res_stuck_reason" : data.kind === "timeout" ? "res_timeout_reason" : "res_stuck_reason";
    set("#res-title", t(titleKey));
    set("#res-reason", t(reasonKey));
    set("#res-score", data.score);
    set("#res-best", data.best);
    set("#res-matches", data.matchCount);
    set("#res-tiles", data.remaining);
    set("#res-time", fmtClock(data.elapsedMs));

    const rec = $("#res-record");
    if (rec) rec.hidden = !data.record;

    const rank = $("#res-rank");
    if (rank) {
      if (data.kind === "win") {
        rank.textContent = t("res_rank") + " · " + t(rankFor(data.rankScore));
        rank.hidden = false;
      } else {
        rank.hidden = true;
      }
    }

    const note = $("#res-note");
    if (note) {
      if (data.kind === "attempt") note.textContent = t("res_attempt_lost", { left: data.attemptsLeft });
      else if (data.timed && data.attemptsLeft === 0 && data.kind !== "win") note.textContent = t("res_attempts_gone");
      else note.textContent = "";
    }

    const again = $("#btn-again");
    if (again) {
      const cap = again.querySelector(".btn-cap") || again;
      cap.textContent = t("res_again");
      again.hidden = data.kind === "attempt";
    }
    const retry = $("#btn-retry");
    if (retry) {
      retry.hidden = data.kind !== "attempt";
      retry.textContent = t("res_retry");
    }
    const redeal = $("#btn-redeal");
    if (redeal) {
      // 洗牌重开只在「卡住了且还能玩」时出现（Zen 与仍有机会的 Daily）
      const show = data.kind === "stuck" || (data.kind === "win" && data.timed);
      redeal.hidden = !show;
      redeal.textContent = t("res_deal");
    }
    this.open("result");
    return this;
  }

  /* ---------------------------------------------------------------- */
  /* 设置                                                             */
  /* ---------------------------------------------------------------- */

  setSettings(values) {
    const map = { sound: "#ck-sound", music: "#ck-music", effects: "#ck-effects", shake: "#ck-shake", guide: "#ck-guide" };
    Object.keys(map).forEach((k) => {
      const el = $(map[k]);
      if (el) el.checked = !!values[k];
    });
    this.syncSettingsNote();
    return this;
  }

  /** 存档状态那行是 JS 写的，切语言时要单独重刷 */
  syncSettingsNote() {
    const note = $("#set-note");
    if (note && this.save && this.i18n) {
      note.textContent = this.save.persistent ? this.i18n.t("settings_data_ok") : this.i18n.t("settings_data_mem");
    }
    return this;
  }

  /* ---------------------------------------------------------------- */
  /* Toast                                                            */
  /* ---------------------------------------------------------------- */

  toast(key, vars, kind = "") {
    const stack = $("#toast-stack");
    if (!stack) return this;
    const el = document.createElement("div");
    el.className = "toast" + (kind ? " is-" + kind : "");
    el.textContent = this.i18n ? this.i18n.t(key, vars) : key;
    stack.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3000);
    // 最多留 3 条，避免连点把屏幕刷成灯牌
    while (stack.children.length > 3) stack.removeChild(stack.firstChild);
    return this;
  }

  /** 语言切换（只有启动时用一次）后重刷所有静态文案 */
  translate() {
    if (this.i18n) this.i18n.apply(document);
    this.syncLayoutCards();
    /* 下面三处是 JS 直接写进 DOM 的文案，data-i18n 扫不到，切语言必须自己重刷 */
    this.refreshMenu();
    this.syncSettingsNote();
    return this;
  }

  /** 供 main.js 计算 canvas 尺寸（含 DPR） */
  stageSize() {
    return { w: STAGE.w, h: STAGE.h, dpr: Math.min(window.devicePixelRatio || 1, 2) };
  }

  /** 把菜单页两块画布的品牌光标画出来（开屏与菜单共用一套画法） */
  paintBrandMark(timeMs) {
    const cv = this.refs.brandGem;
    if (cv) {
      const ctx = cv.getContext("2d");
      ctx.clearRect(0, 0, cv.width, cv.height);
      drawLogoMark(ctx, cv.width / 2, cv.height / 2, cv.width / 2 - 8, { time: timeMs, plate: false });
    }
    const hero = this.refs.heroGemL;
    if (hero) {
      const ctx = hero.getContext("2d");
      ctx.clearRect(0, 0, hero.width, hero.height);
      drawLogoMark(ctx, hero.width / 2, hero.height / 2, hero.width / 2 - 5, { time: timeMs, plate: true });
    }
  }
}

/* ------------------------------------------------------------------ */
/* 小工具                                                             */
/* ------------------------------------------------------------------ */

function fmtClock(ms) {
  const total = Math.max(0, Math.floor(Math.max(0, ms) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

/** 难度档 → locales 的 labelKey（与 config THEMES.tiers 保持一致） */
function tierKeyFor(tier) {
  return ["tier_dusk", "tier_moonrise", "tier_plum"][Math.max(0, Math.min(2, tier))] || "tier_dusk";
}

/** 卡片角标用哪张牌面：轮换花色，六张卡片各不相同 */
function badgeFace(idx) {
  const pool = [
    { kind: "dragon", rank: 1 },
    { kind: "flower", rank: 1 },
    { kind: "dot", rank: 9 },
    { kind: "season", rank: 3 },
    { kind: "bam", rank: 5 },
    { kind: "char", rank: 8 },
  ];
  return pool[idx % pool.length];
}

/** 布局牌数（写死会失真，直接从高度图算） */
function countSlots(layout) {
  let n = 0;
  for (const row of layout.heights) for (const h of row) n += h;
  return n + (layout.extras ? layout.extras.length : 0);
}

/** 结算段位：按清桌时的得分分档（纯表现层，不影响判定） */
function rankFor(score) {
  if (score >= 9000) return "rank_immortal";
  if (score >= 7000) return "rank_moon";
  if (score >= 5200) return "rank_jade";
  if (score >= 3600) return "rank_lantern";
  return "rank_bloom";
}

export { $, $$, fmtClock, rankFor, tierKeyFor };
export default UI;
