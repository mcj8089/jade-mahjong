/**
 * JADE MAHJONG · 本地存档（最高分 / 累计配对牌数 / 清桌数 / 每日挑战进度 / 设置）
 * =====================================================================
 * 设计口径：
 *   · 存储形态 `{v:1, data:{...}, sum}`：sum 是对 data 序列化后的廉价校验和
 *     （djb2 + 盐），用来挡「手改 JSON」这种最朴素的作弊；
 *   · 任何异常（JSON 损坏 / sum 不符 / localStorage 被禁用）一律退回默认值，
 *     永不抛异常、永不白屏；
 *   · 隐私模式 / file:// 下 localStorage 会抛，自动降级为内存对象（本局有效）；
 *   · 所有数值双向夹取：读出来夹一次、写进去再夹一次，上限来自
 *     src/sdk/sdk.config.js 的 save.guard（score 1e8 / level 12 / lines 1e6），
 *     没有 SDK 时用同名兜底常量，两边数字必须一致。
 *
 * 设置项（全布尔）：sound / music / effects / shake / guide
 *   · sound 是总闸，默认取 config AUDIO.defaultEnabled（关音，需用户主动开）；
 *   · guide 控制自由牌微光（牌桌辅助，不影响判定）。
 *
 * 每日挑战状态 daily = { date, attempts, cleared, best }：
 *   机会数是「当天」级别的，跨天后 date 变化即视为新的一天，重置为 config 里的
 *   RULES.daily.attempts（读取时判定，避免存档里永远存着昨天的 0 次机会）。
 * =====================================================================
 */

import { GAME_CONFIG, AUDIO, RULES } from "../../config/game.config.js";

/* 信封版本与校验和盐（改盐会让老存档判定为被篡改 → 归零，属于预期行为） */
const SAVE_VERSION = 1;
const SALT = "jademahjong.save.v1";

/* 与 sdk.config.js save.guard 一致的兜底上限 */
const FALLBACK_GUARD = { score: 1e8, level: 12, lines: 1e6, count: 1e6 };

/* 字符串字段长度护栏（本存档目前只有数值/布尔，保留给以后加昵称用） */
const TEXT_MAX = 24;
const CONTROL_RE = new RegExp("[\\u0000-\\u001f\\u007f]", "g");
/** 昵称是玩家手写、会被别的玩家看到的字符串：标签和尖括号一律剥掉 */
const TAG_RE = /<[^>]*>/g;
const ANGLE_RE = /[<>"'`&]/g;

/** 上限来源：优先 window.SDK_CONFIG.save.guard（src/sdk/sdk.config.js） */
function readGuard() {
  const sdkCfg = typeof globalThis !== "undefined" ? globalThis.SDK_CONFIG : null;
  const g = (sdkCfg && sdkCfg.save && sdkCfg.save.guard) || {};
  return {
    score: Number.isFinite(g.score) ? g.score : FALLBACK_GUARD.score,
    level: Number.isFinite(g.level) ? g.level : FALLBACK_GUARD.level,
    lines: Number.isFinite(g.lines) ? g.lines : FALLBACK_GUARD.lines,
    count: Number.isFinite(g.count) ? g.count : FALLBACK_GUARD.count,
  };
}

/** 存储键：config/GAME_CONFIG.meta.saveKey 权威，SDK 配置只作兜底 */
function readKey(config) {
  const fromCfg = config && config.meta && config.meta.saveKey;
  if (fromCfg) return String(fromCfg);
  const sdkCfg = typeof globalThis !== "undefined" ? globalThis.SDK_CONFIG : null;
  const fromSdk = sdkCfg && sdkCfg.save && sdkCfg.save.key;
  return fromSdk ? String(fromSdk) : "jademahjong.save.v1";
}

function clampNum(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}

function clampInt(v, min, max, def) {
  return Math.round(clampNum(v, min, max, def));
}

function toBool(v, def) {
  if (v === true || v === false) return v;
  if (v == null || v === "") return def;
  return !!v;
}

function cleanText(v) {
  return String(v == null ? "" : v)
    .replace(CONTROL_RE, " ")
    .replace(TAG_RE, " ")
    .replace(ANGLE_RE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TEXT_MAX);
}

/** djb2：够用的非加密校验和，只用于发现「肉眼可见的手改」 */
function djb2(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h >>> 0;
}

function checksum(serializedData) {
  return djb2(String(serializedData) + SALT);
}

/** 由 config 推出默认设置（不硬编码数字/开关状态） */
export function defaultSettings(config) {
  const audio = (config && config.audio) || AUDIO;
  return {
    sound: toBool(audio.defaultEnabled, false),
    music: true,
    effects: true,
    shake: true,
    guide: true,
  };
}

/** 本地日期 YYYY-MM-DD（与 game.js 同算法，跨时区不会差一天） */
export function localDateKey(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** 每日挑战的默认状态（当天第一次读档时也会重置成这个） */
export function defaultDaily(config) {
  const rules = (config && config.rules) || RULES;
  const d = (rules && rules.daily) || { attempts: 3 };
  return { date: "", attempts: d.attempts, cleared: false, best: 0 };
}

/** 默认存档体（每次调用返回新对象，避免引用串味） */
export function defaultData(config) {
  return {
    best: 0,
    tilesCleared: 0,
    runs: 0,
    wins: 0,
    bestStreak: 0,
    lastScore: 0,
    lastTiles: 0,
    lastRunAt: 0,
    nickname: "",
    seenHowto: false,
    daily: defaultDaily(config),
    layoutWins: {},
    settings: defaultSettings(config),
  };
}

export class SaveStore {
  /**
   * @param {object} [opts]
   * @param {object} [opts.config] GAME_CONFIG（读 meta.saveKey / audio / fx）
   * @param {object} [opts.guard]  覆盖上限（自动化验收用）
   * @param {object} [opts.sdk]    window.GameSDK，可选：只做埋点/校验镜像
   */
  constructor(opts) {
    const o = opts || {};
    this.config = o.config || GAME_CONFIG;
    this.key = readKey(this.config);
    this.guard = Object.assign(readGuard(), o.guard || {});
    this.sdk = o.sdk || null;
    /** 一副牌的张数上限（来自 config，用于夹 lastTiles） */
    const rules = (this.config && this.config.rules) || RULES;
    this.deckSize = clampInt(rules.deckSize, 1, 1000, 144);
    /** localStorage 是否可用（隐私模式为 false → 走内存） */
    this.persistent = this._detectStorage();
    this._mem = new Map();
    /** 归一化后的当前存档数据 */
    this.data = defaultData(this.config);
    /** 上一次 load() 的判定结果，供 UI 提示「存档已重置」 */
    this.lastLoad = { ok: true, reason: "fresh", sum: 0 };
  }

  /* ------------------------------ 存储后端 ------------------------------ */

  _detectStorage() {
    try {
      const ls = this._ls();
      if (!ls) return false;
      const probe = this.key + ".probe";
      ls.setItem(probe, "1");
      ls.removeItem(probe);
      return true;
    } catch (e) {
      return false;
    }
  }

  _ls() {
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch (e) {
      /* 某些隐私模式访问 localStorage 本身就会抛 */
      return null;
    }
  }

  _getItem(k) {
    if (this.persistent) {
      try {
        return this._ls().getItem(k);
      } catch (e) {
        this.persistent = false;
      }
    }
    const v = this._mem.get(k);
    return v == null ? null : v;
  }

  _setItem(k, v) {
    if (this.persistent) {
      try {
        this._ls().setItem(k, v);
        return true;
      } catch (e) {
        /* 配额满 / 隐私模式：下面转内存 */
        this.persistent = false;
      }
    }
    this._mem.set(k, v);
    return false;
  }

  _removeItem(k) {
    if (this.persistent) {
      try {
        this._ls().removeItem(k);
      } catch (e) {
        this.persistent = false;
      }
    }
    this._mem.delete(k);
  }

  /* ------------------------------ 归一化 ------------------------------ */

  /** 把任意来源的 data 夹成合法结构（读盘与写盘都走这里） */
  _normalize(raw) {
    const d = raw && typeof raw === "object" ? raw : {};
    const g = this.guard;
    const base = defaultData(this.config);
    const out = {
      best: clampInt(d.best, 0, g.score, 0),
      tilesCleared: clampInt(d.tilesCleared, 0, g.lines, 0),
      runs: clampInt(d.runs, 0, g.count, 0),
      wins: clampInt(d.wins, 0, g.count, 0),
      bestStreak: clampInt(d.bestStreak, 0, g.level, 0),
      lastScore: clampInt(d.lastScore, 0, g.score, 0),
      lastTiles: clampInt(d.lastTiles, 0, this.deckSize, 0),
      lastRunAt: clampInt(d.lastRunAt, 0, 86400000 * 3650, 0),
      nickname: cleanText(d.nickname),
      seenHowto: toBool(d.seenHowto, false),
      daily: this._normalizeDaily(d.daily),
      layoutWins: this._normalizeLayoutWins(d.layoutWins),
      resume: this._normalizeResume(d.resume),
      settings: Object.assign(base.settings, d.settings && typeof d.settings === "object" ? d.settings : {}),
    };
    /* 设置项逐条布尔化：脏值一律回到 config 推出的默认值 */
    const s = out.settings;
    for (const k of Object.keys(base.settings)) s[k] = toBool(s[k], base.settings[k]);
    /* 生涯一致性：最高分不该低于任何一局的分数，清桌数不该超过局数 */
    out.best = Math.max(out.best, out.lastScore);
    out.wins = Math.min(out.wins, out.runs);
    return out;
  }

  /** 每日挑战：跨天即重置机会数（存档里存的永远是「那一天」的进度） */
  _normalizeDaily(raw) {
    const base = defaultDaily(this.config);
    const d = raw && typeof raw === "object" ? raw : {};
    const today = localDateKey();
    const stored = cleanText(d.date);
    if (stored !== today || typeof d.date !== "string") {
      /* 不是今天（或从没玩过）→ 新的一天，机会数回满 */
      return { date: stored === today ? today : "", attempts: base.attempts, cleared: false, best: 0 };
    }
    return {
      date: today,
      attempts: clampInt(d.attempts, 0, base.attempts, base.attempts),
      cleared: toBool(d.cleared, false),
      best: clampInt(d.best, 0, this.guard.score, 0),
    };
  }

  /** 每套牌桌的清桌次数（键必须在 config 里存在，脏键丢弃） */
  _normalizeLayoutWins(raw) {
    const ids = ((this.config && this.config.layouts) || []).map((l) => l.id);
    const src = raw && typeof raw === "object" ? raw : {};
    const out = {};
    for (const id of ids) {
      const v = src[id];
      if (v === undefined || v === null) continue;
      const n = clampInt(v, 0, this.guard.count, 0);
      if (n > 0) out[id] = n;
    }
    return out;
  }

  /** 续玩快照：只保证是对象，字段由 board.js 自己校验 */
  _normalizeResume(raw) {
    if (!raw || typeof raw !== "object" || !raw.board || typeof raw.board !== "object") return null;
    if (!Number.isFinite(raw.score) || !Number.isFinite(raw.timeLeftMs)) return null;
    return raw;
  }

  /** 序列化 + 校验和 → 信封字符串 */
  _envelope(data) {
    const body = JSON.stringify(data);
    return JSON.stringify({ v: SAVE_VERSION, data, sum: checksum(body) });
  }

  /* ------------------------------ 读 / 写 ------------------------------ */

  /**
   * 读档：任何不合法（无数据 / JSON 坏 / sum 不符）都退回默认值，不抛异常。
   * @returns {object} 存档数据副本
   */
  load() {
    const rawText = this._getItem(this.key);
    if (!rawText) {
      this.data = defaultData(this.config);
      this.lastLoad = { ok: true, reason: "empty", sum: 0 };
      this.persist();
      return this.snapshot();
    }

    let env = null;
    try {
      env = JSON.parse(rawText);
    } catch (e) {
      env = null;
    }
    if (!env || typeof env !== "object") {
      this.data = defaultData(this.config);
      this.lastLoad = { ok: false, reason: "corrupt", sum: 0 };
      this.persist();
      return this.snapshot();
    }

    const data = env.data && typeof env.data === "object" ? env.data : {};
    const body = JSON.stringify(data);
    const expected = checksum(body);
    const stored = Number(env.sum);
    const sumOk = Number.isFinite(stored) && stored === expected;
    if (!sumOk) this._reportTamper("checksum");
    /* 校验和不符 = 有人手改过 JSON：整份作废退回默认值（宁可少留数据，
       也不让「1e12 分」进排行榜），写回一份干净存档 */
    if (!sumOk) {
      this.data = defaultData(this.config);
      this.lastLoad = { ok: false, reason: "checksum-mismatch", sum: expected };
      this.persist();
      return this.snapshot();
    }

    this.data = this._normalize(data);
    this.lastLoad = { ok: true, reason: "ok", sum: expected };
    /* 字段被夹取过 → 立刻回写一份干净的，避免下次再判一遍 */
    this.persist();
    return this.snapshot();
  }

  /**
   * 局部写档。
   * @param {object} [patch] 顶层字段（settings 请走 setSettings）
   * @returns {object} 落盘后的数据副本
   */
  save(patch) {
    if (patch && typeof patch === "object") {
      const next = Object.assign({}, this.data, patch);
      if (patch.settings && typeof patch.settings === "object") {
        next.settings = Object.assign({}, this.data.settings, patch.settings);
      }
      this.data = this._normalize(next);
    } else {
      this.data = this._normalize(this.data);
    }
    this.persist();
    return this.snapshot();
  }

  /** 把当前 data 写盘（内存降级时同样成功，只是不持久） */
  persist() {
    const ok = this._setItem(this.key, this._envelope(this.data));
    if (this.sdk && this.sdk.shield) {
      try {
        this.sdk.shield.save(this.data, this.key);
      } catch (e) {
        /* SDK 缺失/异常不影响存档 */
      }
    }
    return { written: ok !== false, persistent: this.persistent };
  }

  /** 清档并落盘 */
  reset() {
    this._removeItem(this.key);
    this.data = defaultData(this.config);
    this.lastLoad = { ok: true, reason: "reset", sum: 0 };
    this.persist();
    return this.snapshot();
  }

  /* ------------------------------ 一局结算 ------------------------------ */

  /**
   * 记录一局结果（game.js 给只读摘要，全部数值夹取 + 只升不降）。
   * @param {{mode?:string, layout?:string, score?:number, won?:boolean,
   *          tiles?:number, timeMs?:number, pairs?:number, streak?:number,
   *          seed?:string}} run
   * @returns {{ok:boolean, isNewBest:boolean, best:number, prevBest:number,
   *            tilesCleared:number, runs:number, wins:number}}
   */
  recordRun(run) {
    const r = run || {};
    const g = this.guard;
    const score = clampInt(r.score, 0, g.score, 0);
    const won = toBool(r.won, false);
    const left = clampInt(r.tiles, 0, this.deckSize, this.deckSize);
    const cleared = Math.max(0, this.deckSize - left);
    const streak = clampInt(r.streak, 0, g.level, 0);

    const prevBest = this.data.best;
    const isNewBest = score > prevBest;

    this.data.best = Math.max(prevBest, score);
    this.data.tilesCleared = Math.min(g.lines, this.data.tilesCleared + cleared);
    this.data.runs = Math.min(g.count, this.data.runs + 1);
    if (won) {
      this.data.wins = Math.min(g.count, this.data.wins + 1);
      const id = cleanText(r.layout);
      if (id && this._isLayout(id)) {
        this.data.layoutWins[id] = clampInt((this.data.layoutWins[id] || 0) + 1, 0, g.count, 0);
      }
    }
    this.data.bestStreak = Math.max(this.data.bestStreak, streak);
    this.data.lastScore = score;
    this.data.lastTiles = left;
    this.data.lastRunAt = Date.now();

    /* 每日挑战：只登记当天的成绩；通关后当天不再扣机会 */
    if (r.mode === "daily") {
      const today = localDateKey();
      if (this.data.daily.date !== today) {
        this.data.daily = { date: today, attempts: defaultDaily(this.config).attempts, cleared: false, best: 0 };
      }
      this.data.daily.best = Math.max(this.data.daily.best, score);
      if (won) this.data.daily.cleared = true;
    }

    /* 打完（无论胜负）就不该留续玩快照 */
    this.data.resume = null;

    this.persist();
    return {
      ok: true,
      isNewBest,
      best: this.data.best,
      prevBest,
      tilesCleared: this.data.tilesCleared,
      runs: this.data.runs,
      wins: this.data.wins,
      cleared,
    };
  }

  /** 布局 id 是否存在于 config（防止脏键写进 layoutWins） */
  _isLayout(id) {
    const list = (this.config && this.config.layouts) || [];
    return list.some((l) => l && l.id === id);
  }

  /** 该分数能否刷新纪录（0 分不算） */
  isRecord(score) {
    const s = clampInt(score, 0, this.guard.score, 0);
    return s > 0 && s > this.data.best;
  }

  /* ------------------------- 每日挑战 / 续玩 ------------------------- */

  /** 今天的每日挑战进度（跨天自动回满机会） */
  get daily() {
    const base = defaultDaily(this.config);
    const d = this.data.daily || base;
    if (d.date !== localDateKey()) {
      return { date: "", attempts: base.attempts, cleared: false, best: 0, attemptsMax: base.attempts };
    }
    return Object.assign({}, d, { attemptsMax: base.attempts });
  }

  /**
   * 写入每日进度。attempts 为 null 时只更新成绩，不动机会数。
   * @param {{attempts?:number|null, cleared?:boolean, best?:number}} patch
   */
  setDaily(patch) {
    const p = patch || {};
    const today = localDateKey();
    const cur = this.daily;
    const next = {
      date: today,
      attempts: p.attempts == null ? cur.attempts : clampInt(p.attempts, 0, cur.attemptsMax, cur.attempts),
      cleared: p.cleared == null ? cur.cleared : toBool(p.cleared, cur.cleared),
      best: p.best == null ? cur.best : clampInt(p.best, 0, this.guard.score, cur.best),
    };
    this.data.daily = next;
    this.persist();
    return this.daily;
  }

  /** 保存「打到一半」的牌桌快照（关页面能续玩）；传 null 清空 */
  setResume(snapshot) {
    this.data.resume = snapshot && typeof snapshot === "object" ? snapshot : null;
    /* resume 是嵌套对象，_normalize 只在做 save(patch) 时跑；这里直接落盘 */
    this.persist();
    return !!this.data.resume;
  }

  /** 续玩快照（没有 / 不是进行中 → null） */
  get resume() {
    return this.data.resume || null;
  }

  /** 分享用的昵称 */
  get nickname() {
    return this.data.nickname;
  }

  setNickname(name) {
    this.data.nickname = cleanText(name);
    this.persist();
    return this.data.nickname;
  }

  /* ------------------------------ 设置项 ------------------------------ */

  /** 当前设置副本 */
  get settings() {
    return Object.assign({}, this.data.settings);
  }

  /** 批量改设置：只认已知布尔键，未知键忽略 */
  setSettings(patch) {
    const p = patch && typeof patch === "object" ? patch : {};
    const next = Object.assign({}, this.data.settings);
    for (const k of Object.keys(next)) if (k in p) next[k] = toBool(p[k], next[k]);
    this.data.settings = this._normalize(Object.assign({}, this.data, { settings: next })).settings;
    this.persist();
    return this.settings;
  }

  /** 单项改设置 */
  setSetting(name, value) {
    return this.setSettings({ [name]: value });
  }

  /** 首次进入教学后标记（菜单「玩法说明」用过就不再弹） */
  markSeenHowto() {
    if (!this.data.seenHowto) {
      this.data.seenHowto = true;
      this.persist();
    }
    return this.data.seenHowto;
  }

  /* ------------------------------ 便捷读 ------------------------------ */

  get best() {
    return this.data.best;
  }

  get tilesCleared() {
    return this.data.tilesCleared;
  }

  get runs() {
    return this.data.runs;
  }

  /** 清空过的牌桌总数（菜单 / 结算页展示） */
  get wins() {
    return this.data.wins;
  }

  /** 只读快照（UI 用，改它不影响存档） */
  snapshot() {
    return {
      best: this.data.best,
      tilesCleared: this.data.tilesCleared,
      runs: this.data.runs,
      wins: this.data.wins,
      bestStreak: this.data.bestStreak,
      lastScore: this.data.lastScore,
      lastTiles: this.data.lastTiles,
      nickname: this.data.nickname,
      seenHowto: this.data.seenHowto,
      layoutWins: Object.assign({}, this.data.layoutWins),
      daily: this.daily,
      hasResume: !!this.data.resume,
      settings: this.settings,
      persistent: this.persistent,
    };
  }

  /* ------------------------------ 自检 ------------------------------ */

  /**
   * 校验盘上存档是否可信（设置面板 / 验收脚本用）。
   * @returns {{ok:boolean, reason:string, sum:number, persistent:boolean}}
   */
  verify() {
    const rawText = this._getItem(this.key);
    if (!rawText) return { ok: true, reason: "empty", sum: 0, persistent: this.persistent };
    let env = null;
    try {
      env = JSON.parse(rawText);
    } catch (e) {
      return { ok: false, reason: "corrupt", sum: 0, persistent: this.persistent };
    }
    if (!env || typeof env !== "object" || !env.data) return { ok: false, reason: "corrupt", sum: 0, persistent: this.persistent };
    const sum = checksum(JSON.stringify(env.data));
    const ok = Number(env.sum) === sum;
    return { ok, reason: ok ? "ok" : "checksum-mismatch", sum, persistent: this.persistent };
  }

  /** 疑似篡改：交给 SDK 的上报通道（没有就静默） */
  _reportTamper(type) {
    if (!this.sdk) return;
    try {
      if (this.sdk.protect && this.sdk.protect.fireTamper) this.sdk.protect.fireTamper({ type, key: this.key });
      else if (this.sdk.track) this.sdk.track("tamper", { type, key: this.key });
    } catch (e) {
      /* 上报失败不影响游戏 */
    }
  }
}

export { SAVE_VERSION, FALLBACK_GUARD as GUARD_CAPS, checksum };

/**
 * 工厂：`const save = createSave({ config: GAME_CONFIG, sdk: window.GameSDK })`
 * 构造完即已读盘（含校验），main.js 直接读 save.best 即可。
 */
export function createSave(opts) {
  const store = new SaveStore(opts);
  store.load();
  return store;
}

export default SaveStore;
