/**
 * JADE MAHJONG · 云玉麻将 — 主装配层
 * =====================================================================
 * 唯一把「玩法引擎 / 美术 / 音频 / UI / SDK」接在一起的地方。
 * 判定全部在 src/game/*（board.js 的牌桌 + rules 的得分），这里只做
 * 组装、事件分发与表现层驱动 —— 想在 main 里改判定就是走错门了。
 *
 * 数据流：
 *   InputController ──tap──▶ Game ──event──▶ Renderer（动画）+ UI（HUD）
 *                              ▲                    │
 *                              └──── rAF dtMs ──────┘
 *
 * 对外测试门面：window.__JADEMAHJONG__ = { api, version }（verify.cjs 用）
 * =====================================================================
 */

import GAME_CONFIG, { STAGE, ASSETS, RULES } from '../config/game.config.js';
import { LAYOUTS, layoutSlots } from '../config/levels.js';
import LOCALES from '../config/locales.js';
import DOMAIN_CONFIG, { SHARE_BASE_URL } from '../config/domains.config.js';
import ADS_CONFIG from '../config/ads.config.js';

import { createI18n } from './core/i18n.js';
import { createSave, localDateKey } from './core/save.js';
import { createAudio } from './core/audio.js';
import { createDomainGuard } from './core/domain.js';
import { createAds } from './core/ads.js';

import { Game, STATUS } from './game/game.js';
import { InputController } from './game/input.js';
import { Autoplay } from './game/autoplay.js';

import { Renderer } from './art/renderer.js';
import { paintBackdrop } from './art/scene.js';
import { drawMenuArt } from './art/ui_art.js';

import { UI } from './ui/ui.js';
import { SharePanel } from './ui/share.js';
import { Tutorial } from './ui/tutorial.js';

/* ------------------------------------------------------------------ */
/* 启动参数                                                            */
/* ------------------------------------------------------------------ */

const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const DEBUG = params.has('debug');
const AUTOPLAY = params.get('autoplay') === '1' || params.has('autoplay');
const SKIP_TUTORIAL = params.get('tutorial') === '0' || AUTOPLAY;
const FROM_REF = params.get('from') || params.get('ref') || '';

/** 资源清单挂到 window，供构建脚本 / SDK 读取 */
window.__JADE_MAHJONG_ASSETS__ = ASSETS;

/* 帧异常哨兵：空数组 = 「真的一帧都没炸」，比「变量不存在」可信。 */
window.__FRAME_ERRORS = [];

/* ------------------------------------------------------------------ */
/* SDK                                                                 */
/* ------------------------------------------------------------------ */

const SDK_BOOT = { ads: ADS_CONFIG, protect: DOMAIN_CONFIG, save: { key: GAME_CONFIG.meta.saveKey } };
/** 线上 pipysdk.min.js 与本地 src/sdk/gamesdk.js 是同一接口的两种投递，谁先到用谁 */
const pickSdk = () => window.GameSDK || window.PipySDK || null;
function initSdk(s) {
  if (!s || typeof s.init !== 'function') return;
  try { s.init(SDK_BOOT); } catch (err) { if (DEBUG) console.warn('[sdk] init skipped', err); }
}

let sdk = pickSdk();
initSdk(sdk);
/* index.html 里的线上 SDK 标签带 async，可能在 ES Module 之后才落地 —— 再认一次。
   认不上也没关系：埋点走静默分支，玩法与存档完全不依赖 SDK。 */
window.addEventListener('load', () => {
  if (sdk) return;
  sdk = pickSdk();
  initSdk(sdk);
}, { once: true });

/** 统一埋点：SDK 在则走 SDK，否则静默（永不影响玩法） */
function track(event, payload = {}) {
  try {
    if (sdk && typeof sdk.track === 'function') sdk.track(event, payload);
    else if (sdk && sdk.tracker && typeof sdk.tracker.push === 'function') sdk.tracker.push(event, payload);
  } catch (err) { /* 埋点永不影响玩法 */ }
  if (DEBUG) console.log('[track]', event, payload);
}

/* ------------------------------------------------------------------ */
/* 平台服务                                                            */
/* ------------------------------------------------------------------ */

const i18n = createI18n(LOCALES);
i18n.detect();                    // ?lang=zh → 'zh'，否则默认 en（界面里没有语言按钮）

const save = createSave({ config: GAME_CONFIG, sdk });
const audio = createAudio({ config: GAME_CONFIG, save, debug: DEBUG });
const domain = createDomainGuard(DOMAIN_CONFIG);
const ads = createAds({ config: ADS_CONFIG, audio, sdk });

/* ------------------------------------------------------------------ */
/* 引擎与表现实例                                                      */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('game-canvas');
canvas.width = STAGE.w;
canvas.height = STAGE.h;
const ctx = canvas.getContext('2d');

const game = new Game({ save, i18n, audio });
const renderer = new Renderer();

const ui = new UI({
  i18n,
  save,
  meta: GAME_CONFIG.meta,
  layouts: LAYOUTS,
  daily: RULES.daily,
  audio,
});
ui.attach();
ui.buildLayoutCards((layoutId) => startZenAt(layoutId));

const tutorial = new Tutorial({ ui, i18n, audio });
tutorial.onFinish = () => {
  save.markSeenHowto();
  showScreen('layouts');
};

// SharePanel 的构造过程会回调 getState()，此时 const share 还在 TDZ 里，
// 所以用这个稍后赋值的引用读昵称。
let shareRef = null;
const share = new SharePanel({
  ui,
  i18n,
  meta: GAME_CONFIG.meta,
  baseUrl: SHARE_BASE_URL,
  gameCanvas: () => canvas,
  getState: () => ({
    score: game.score,
    best: save.best,
    remaining: game.remaining,
    mode: game.mode,
    name: shareRef ? shareRef.name : '',
  }),
  track: (event, payload) => track(event, payload),
});
shareRef = share;

/** 画布按 CSS 变量 --k 整体缩放，背衬分辨率固定 1280×720，所以变换是恒等的 */
function stageTransform() {
  return { k: 1, ox: 0, oy: 0 };
}

const input = new InputController({
  canvas,
  game,
  getView: () => renderer.view,
  getTransform: stageTransform,
  /** 遮罩（设置/暂停/结算/引导）打开时牌桌一律不吃点击 —— 不能只靠 CSS 的
   *  visibility 过渡，它有 260ms 的空窗，期间点下去照样会选中牌。 */
  isBlocked: () => ui.modalOpen,
  hotkeys: { hint: doHint, undo: doUndo, peek: doPeek, back: onBack, start: maybeTutorialStart },
});

/* ------------------------------------------------------------------ */
/* 视觉状态（纯表现，不参与判定）                                       */
/* ------------------------------------------------------------------ */

const vis = {
  timeMs: 0,
  guide: save.settings.guide !== false,
  menuPainted: false,
};

let running = false;
let lastFrame = 0;
let paused = false;
let driver = null;
let lastResult = null;
let resumeTimer = 0;

function st() { return save.settings; }

/* ------------------------------------------------------------------ */
/* 音频                                                                */
/* ------------------------------------------------------------------ */

/** 当前该放哪段 BGM：牌桌上看模式，其余页面走菜单曲 */
function bgmNow() {
  const list = ASSETS.audio.bgm;
  if (ui.screen === 'game' && game.status === STATUS.playing) {
    return game.mode === 'daily' ? 'moonlit_daily' : 'moonlit_theme';
  }
  return list.indexOf('moonlit_menu') >= 0 ? 'moonlit_menu' : list[0];
}

function applyAudioSettings() {
  const s = st();
  audio.setEnabled(!!s.sound);
  audio.setSubGates({ music: s.music !== false, effects: s.effects !== false });
  if (!audioUnlocked || !s.sound || s.music === false) audio.stopBgm(320);
  else audio.setBgm(bgmNow(), { fadeMs: 600 });
}

/** 首次用户手势解锁 AudioContext，之后预载全部音频 */
let audioUnlocked = false;
function unlockAudioOnce() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  Promise.resolve(audio.unlock())
    .then(() => audio.loadAll())
    .then(() => applyAudioSettings())
    .catch(() => { if (DEBUG) console.warn('[audio] unlock failed'); });
}

/* ------------------------------------------------------------------ */
/* 事件 → 表现层                                                       */
/* ------------------------------------------------------------------ */

game.on(onGameEvent);

function onGameEvent(ev) {
  // 抖动关掉时不把 reject 喂给渲染层，牌就不会晃
  const shakeOff = ev.type === 'reject' && st().shake === false;
  if (!shakeOff) renderer.onEvent(ev);

  switch (ev.type) {
    case 'start':
      onRoundStart(ev);
      break;

    case 'match':
      saveResumeSoon();
      ui.updateHud(game.readout());
      break;

    case 'undo':
      saveResumeSoon();
      ui.updateHud(game.readout());
      break;

    case 'select':
    case 'deselect':
    case 'reject':
      break;

    case 'peek':
      ui.toast(ev.on ? 'toast_peek_on' : 'toast_peek_off');
      ui.updateHud(game.readout());
      break;

    case 'hint':
      ui.updateHud(game.readout());
      break;

    case 'no_hint':
      ui.toast('toast_no_hint', null, 'bad');
      break;

    case 'streak_reset':
    case 'tick':
    case 'hint_end':
    case 'readout':
      ui.updateHud(game.readout());
      break;

    case 'menu':
      lastResult = null;
      paused = false;
      break;

    case 'attempt_lost':
      onAttemptLost(ev);
      break;

    case 'stuck':
    case 'timeout':
    case 'win':
      onGameOver(ev);
      break;

    default:
      break;
  }
}

/** 开一局后的表现层准备：换视图、进牌桌、刷 HUD */
function onRoundStart() {
  renderer.setLayout(layoutSlots(game.layout));
  renderer.options = { shake: st().shake !== false, effects: st().effects !== false };
  paused = false;
  lastResult = null;
  showScreen('game');
  ui.updateHud(game.readout());
  ads.resetRun();
  track('run_start', { mode: game.mode, layout: game.layout.id, seed: game.seedText });
}

function onAttemptLost(ev) {
  lastResult = buildResult('attempt', ev);
  // 结算弹出后主循环不再刷 HUD，机会灯要在这里自己更新一次
  ui.updateHud(game.readout());
  ui.showResult(lastResult);
  ui.refreshMenu();
  track('attempt_lost', { score: ev.score, left: ev.attemptsLeft });
}

function onGameOver(ev) {
  const kind = ev.type === 'win' ? 'win' : ev.type === 'stuck' ? 'stuck' : 'timeout';
  lastResult = buildResult(kind, ev);
  ui.showResult(lastResult);
  ui.refreshMenu();
  save.setResume(null);
  ads.onRunFinished();
  requestAd('afterRun', null);
  if (kind === 'win') track('run_win', { score: ev.score, timeMs: ev.elapsedMs });
  else if (kind === 'stuck') { ui.toast('toast_stuck', null, 'bad'); track('run_stuck', { left: ev.remaining }); }
  else track('run_timeout', { score: ev.score });
}

/** 结算面板的数据（ui.showResult 的入参约定） */
function buildResult(kind, ev) {
  const won = kind === 'win';
  const record = won && ev.record ? ev.record : { isRecord: false };
  return {
    kind,
    score: won ? ev.score : game.score,
    best: save.best,
    remaining: won ? 0 : game.remaining,
    matchCount: game.matchCount,
    elapsedMs: won ? ev.elapsedMs : game.elapsedMs,
    timeLeftMs: won ? ev.timeLeftMs : game.timeLeftMs,
    bestStreak: game.bestStreak,
    timed: game.timed,
    attemptsLeft: game.attemptsLeft,
    record: !!record.isRecord,
    rankScore: won ? ev.score : game.score,
  };
}

/** 续玩快照 900ms 内只写一次：连点撤销/配对时不必每步都落盘 */
function saveResumeSoon() {
  resumeTimer = 900;
}

/* ------------------------------------------------------------------ */
/* 屏幕流程                                                            */
/* ------------------------------------------------------------------ */

function showScreen(name) {
  ui.showScreen(name);
  if (name === 'menu' || name === 'layouts') paintMenuArt();
  applyAudioSettings();
}

/** 菜单/选桌页的底图：程序化月夜庭院 + 一张装饰牌叠（画一次就够，静态层已缓存） */
function paintMenuArt() {
  try {
    const bg = ui.refs.menuBg;
    const hero = ui.refs.menuHero;
    const layouts = ui.refs.layoutsBg;
    if (bg) paintBackdrop(bg.getContext('2d'), { w: bg.width, h: bg.height }, vis.timeMs);
    if (layouts) paintBackdrop(layouts.getContext('2d'), { w: layouts.width, h: layouts.height }, vis.timeMs);
    if (hero) {
      const hctx = hero.getContext('2d');
      paintBackdrop(hctx, { w: hero.width, h: hero.height }, vis.timeMs);
      drawMenuArt(hctx, hero.width * 0.72, hero.height * 0.62, Math.min(hero.width / 420, hero.height / 240), vis.timeMs);
    }
    ui.paintBrandMark(vis.timeMs);
  } catch (err) {
    if (DEBUG) console.error('[menu-art] paint failed', err);
  }
}

/** Play：第一次先走引导，之后直接进选桌页 */
function maybeTutorialStart() {
  if (ui.screen !== 'menu' && ui.screen !== 'layouts') return;
  if (!SKIP_TUTORIAL && !save.data.seenHowto) {
    tutorial.open(0);
    return;
  }
  showScreen('layouts');
}

function startZenAt(layoutId) {
  if (!SKIP_TUTORIAL && !save.data.seenHowto) {
    tutorial.open(0);
    return;
  }
  game.start({ mode: 'zen', layoutId });
}

function startDaily() {
  const today = localDateKey();
  const d = save.daily;
  if (d.date === today && d.attempts <= 0 && !d.cleared) {
    ui.toast('daily_spent', null, 'bad');
    return;
  }
  game.start({ mode: 'daily', date: today, attemptsLeft: d.attempts });
}

/** 关页面前的半局：按存档的 seed 重发同一副牌，再把已消除的拿掉 */
function resumeLastGame() {
  const snap = save.resume;
  if (!snap || !snap.board) { showScreen('layouts'); return; }
  const b = snap.board;
  const daily = snap.mode === 'daily';
  const dateKey = daily ? String(b.seed || '').replace(/^daily:/, '') : null;
  game.start({
    mode: snap.mode,
    layoutId: b.layout,
    seed: b.seed,
    date: dateKey,
    attemptsLeft: snap.attemptsLeft,
    restore: b,
  });
  game.score = snap.score || 0;
  game.elapsedMs = snap.elapsedMs || 0;
  game.timeLeftMs = snap.timeLeftMs != null ? snap.timeLeftMs : game.timeLeftMs;
  game.matchCount = snap.matchCount || 0;
  ui.updateHud(game.readout());
  track('run_resume', { layout: b.layout, tiles: game.remaining });
}

function doRestart() {
  ui.close('pause');
  game.restart({});
}

/** 再来一局：Zen 换一副新牌，Daily 仍打今天这副（只要还有机会） */
function doAgain() {
  ui.close('result');
  if (game.mode === 'daily') {
    const d = save.daily;
    if (d.attempts <= 0) { game.menu(); showScreen('menu'); return; }
    game.start({ mode: 'daily', date: localDateKey(), attemptsLeft: d.attempts });
  } else {
    game.start({ mode: 'zen', layoutId: game.layout.id });
  }
}

/** 机会还没用尽：同一副牌再来一次（原作 Daily 的 retry 语义） */
function doRetryAttempt() {
  ui.close('result');
  game.restart({});
}

/** 死局洗牌：走激励广告位（广告关闭时免费放行），换一副同样保证有解的新牌 */
async function doRedeal() {
  const res = await requestAd('reviveRun', { score: game.score });
  if (res && res.blocked) return;
  ui.close('result');
  game.start({ mode: 'zen', layoutId: game.layout.id, seed: 'reroll:' + Date.now() });
  ui.toast('res_deal_note', null, 'good');
}

/**
 * 广告位统一入口。
 * ADS_CONFIG.enabled 为 false 时不发请求、不闪遮罩，直接当作「奖励已发放」，
 * 与 locales 的 ad_failed 文案一致；开通账号后这里原样换成真实流程。
 */
async function requestAd(key, ctxData) {
  const p = (ADS_CONFIG.placements || {})[key];
  if (!ADS_CONFIG.enabled || !p || !p.enabled) return { ok: true, free: true };
  const res = await ads.show(key, ctxData);
  if (res && res.mocked) ui.toast('ad_failed', null, 'warn');
  return res || { ok: false };
}

function goMenu() {
  if (game.status === STATUS.playing) saveResumeSoon();
  resumeTimer = 0;
  flushResume();
  game.menu();
  paused = false;
  if (driver) driver.stop();
  showScreen('menu');
  ui.refreshMenu();
  ui.close('result');
  track('menu', {});
}

/* ------------------------------------------------------------------ */
/* 工具圆钮（与原作同款：眼睛 / 撤销 / 提示）                           */
/* ------------------------------------------------------------------ */

function doHint() {
  if (!canPlay()) return;
  game.hint();
}

function doPeek() {
  if (game.status !== STATUS.playing) return;
  game.togglePeek();
}

function doUndo() {
  if (!canPlay()) return;
  if (!game.board.history.length) { ui.toast('hud_no_undo', null, 'warn'); return; }
  const ev = game.board.undo();
  if (ev) game.handle(ev);
}

function canPlay() {
  if (ui.modalOpen || ui.screen !== 'game') return false;
  return game.status === STATUS.playing && !paused;
}

function doPause() {
  if (ui.screen !== 'game') return;
  paused = true;
  ui.open('pause');
  ui.toast('toast_paused');
}

function doResume() {
  paused = false;
  ui.close('pause');
  ui.toast('toast_resumed');
}

/** Esc：弹窗 → 暂停 → 选桌 → 菜单，逐级后退 */
function onBack() {
  if (ui.modalOpen) {
    if (ui.isOpen('tutorial')) tutorial.close();
    else if (ui.isOpen('pause')) doResume();
    else if (ui.isOpen('result')) ui.close('result');
    else ui.close(ui.overlay);
    return;
  }
  if (ui.screen === 'game') { doPause(); return; }
  if (ui.screen === 'layouts') { showScreen('menu'); return; }
  if (ui.screen === 'menu') goMenu();
}

/* ------------------------------------------------------------------ */
/* 主循环                                                              */
/* ------------------------------------------------------------------ */

function loop(now) {
  if (!running) return;
  try {
    const dt = Math.min(120, now - (lastFrame || now));
    lastFrame = now;
    simulate(dt);
    paint();
  } catch (err) {
    // 一帧的绘制异常不该让整个循环熄火（RAF 不再续帧 = 画面永久冻结）
    if (DEBUG) console.error('[loop] frame error', err);
    if (window.__FRAME_ERRORS && window.__FRAME_ERRORS.length < 12) {
      window.__FRAME_ERRORS.push(String((err && (err.stack || err.message)) || err));
    }
  }
  requestAnimationFrame(loop);
}

/** 推进模拟（api.step 直接调用，保证无头环境确定性） */
function simulate(dt) {
  vis.timeMs += dt;
  if (ui.screen === 'game') {
    // driver 停过还在，也必须把正常推进交还给 game.update（否则倒计时/连击窗口冻结）
    if (driver && driver.running) driver.update(dt);
    else if (game.status === STATUS.playing && !paused && !ui.modalOpen) game.update(dt);
    renderer.update(dt);
  } else if (driver && driver.running) {
    driver.update(dt);
    renderer.update(dt);
  }
  if (resumeTimer > 0) {
    resumeTimer -= dt;
    if (resumeTimer <= 0) flushResume();
  }
  if (tutorial.active) tutorial.update(dt);
}

function flushResume() {
  resumeTimer = 0;
  if (game.status === STATUS.playing && game.board) save.setResume(game.snapshot());
}

function paint() {
  if (ui.screen === 'game') renderer.draw(ctx, game, { guide: vis.guide });
  if (tutorial.active) tutorial.draw();
  if (ui.screen === 'menu' || ui.screen === 'boot') ui.paintBrandMark(vis.timeMs);
}

/* ------------------------------------------------------------------ */
/* UI 绑定                                                             */
/* ------------------------------------------------------------------ */

ui.bind({
  play: maybeTutorialStart,
  daily: startDaily,
  resume: resumeLastGame,
  resumePlay: doResume,
  howto: () => { tutorial.open(0); },
  settings: () => track('settings_open', {}),
  share: () => share.open(),
  reset: () => {
    if (!window.confirm(i18n.t('menu_reset_confirm'))) return;
    save.reset();
    ui.setSettings(save.settings);
    ui.refreshMenu();
    ui.toast('menu_reset_done', null, 'good');
    applyAudioSettings();
    track('save_reset', {});
  },
  back: () => { if (ui.screen === 'menu') applyAudioSettings(); },
  home: goMenu,
  pause: doPause,
  restart: doRestart,
  again: doAgain,
  retry: doRetryAttempt,
  redeal: doRedeal,
  hint: doHint,
  undo: doUndo,
  peek: doPeek,
  domainGo: () => domain.goNow(),
  onSetting: (name, value) => {
    save.setSetting(name, value);
    if (name === 'guide') vis.guide = !!value;
    if (name === 'effects' || name === 'shake') {
      renderer.options = { shake: st().shake !== false, effects: st().effects !== false };
    }
    applyAudioSettings();
    ui.toast('settings_saved', null, 'good');
    track('setting', { [name]: !!value });
  },
});

/* ------------------------------------------------------------------ */
/* 音频解锁（浏览器自动播放策略）                                       */
/* ------------------------------------------------------------------ */

window.addEventListener('keydown', () => unlockAudioOnce());
window.addEventListener('pointerdown', unlockAudioOnce, { once: false });
window.addEventListener('touchstart', unlockAudioOnce, { passive: true });

/* ------------------------------------------------------------------ */
/* 开屏加载动画                                                        */
/* ------------------------------------------------------------------ */

const BOOT_STAGES = ['boot_stage_tiles', 'boot_stage_board', 'boot_stage_scene', 'boot_stage_audio', 'boot_stage_ready'];

async function bootSequence() {
  ui.translate();
  ui.setBootTip(Math.random());
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps;
    ui.setProgress(ratio);
    ui.setBootStage(BOOT_STAGES[Math.min(BOOT_STAGES.length - 1, Math.floor(ratio * BOOT_STAGES.length))]);
    await nextFrame();
    if (i % 6 === 0) await sleep(40);
  }
  ui.setProgress(1);
  paintMenuArt();
  await sleep(220);
  showScreen('menu');
  ui.refreshMenu();
  track('load_complete', { locale: i18n.locale });
  if (AUTOPLAY) startAutoRun();
}

/**
 * 「等下一帧」要和 60ms 定时器赛跑。
 * 后台标签页 / 无头环境会把 requestAnimationFrame 节流到 1fps 甚至完全停摆，
 * 开屏动画若纯逐帧推进，玩家可能盯两三秒没变化的量条 —— 前台观感不变，
 * 被节流时自动退化成按时间推进，加载流程因此永远能在几秒内走完。
 */
function nextFrame() {
  return new Promise((resolve) => {
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(fin);
    setTimeout(fin, 60);
  });
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/* ------------------------------------------------------------------ */
/* 域名锁                                                              */
/* ------------------------------------------------------------------ */

function initDomain() {
  const res = domain.check();
  if (res.ok) return res;
  const body = document.getElementById('domain-body');
  const write = (seconds) => { if (body) body.textContent = i18n.t('domain_body', { seconds }); };
  domain.guard({
    onLock: (info) => {
      write(Math.max(0, Math.round((info.delayMs || 0) / 1000)));
      ui.open('domain');
    },
    onTick: write,
  });
  track('domain_lock', { host: res.host });
  return res;
}

/* ------------------------------------------------------------------ */
/* 广告遮罩钩子                                                        */
/* ------------------------------------------------------------------ */

function initAds() {
  const screen = document.getElementById('sdk-ad-screen');
  const text = document.getElementById('sdk-ad-text');
  ads.init({
    onPause: () => { paused = true; },
    onResume: () => { paused = false; },
    onOverlayShow: (key, textKey) => {
      if (!screen) return;
      if (text) text.textContent = i18n.t(textKey || 'ad_playing');
      screen.hidden = false;
      screen.classList.add('is-active');
      void key;
    },
    onOverlayHide: () => {
      if (!screen) return;
      screen.classList.remove('is-active');
      screen.hidden = true;
    },
  });
}

/* ------------------------------------------------------------------ */
/* 自动演示（?autoplay=1 / GIF 录制）                                  */
/* ------------------------------------------------------------------ */

function startAutoRun() {
  driver = new Autoplay({ game, stepMs: 520, paceJitter: 0.2, seed: 'demo' });
  driver.start({ mode: 'zen', layoutId: 'standard', seed: 'demo:standard' });
}

/* ------------------------------------------------------------------ */
/* 分享回流提示                                                        */
/* ------------------------------------------------------------------ */

function referralNotice() {
  if (!FROM_REF) return;
  ui.toast('share_intro');
  track('referral_open', { from: FROM_REF });
}

/* ------------------------------------------------------------------ */
/* 初始化                                                              */
/* ------------------------------------------------------------------ */

function init() {
  i18n.apply(document);
  ui.setSettings(save.settings);
  vis.guide = save.settings.guide !== false;
  renderer.options = { shake: st().shake !== false, effects: st().effects !== false };
  initAds();
  initDomain();
  input.attach();
  running = true;
  lastFrame = performance.now();
  requestAnimationFrame(loop);
  bootSequence().then(referralNotice);
  track('boot', { version: GAME_CONFIG.meta.version, locale: i18n.locale });
  document.dispatchEvent(new CustomEvent('jademahjong:ready'));
}

/* ------------------------------------------------------------------ */
/* 测试门面                                                            */
/* ------------------------------------------------------------------ */

const api = {
  /** 推进模拟并绘制一帧（无头环境不依赖 RAF） */
  step(ms = 16.7) {
    simulate(ms);
    paint();
    if (resumeTimer > 0) flushResume();
    return api.state();
  },
  /** 连续推进（内部按 16.7ms 切片） */
  auto(ms = 1000) {
    let left = Math.min(600000, ms);
    while (left > 0) {
      const d = Math.min(16.7, left);
      api.step(d);
      left -= d;
    }
    return api.state();
  },
  /** 按解法自动打到结束（GIF / verify 用） */
  playUntilOver(maxMs = 240000) {
    if (!driver) driver = new Autoplay({ game, stepMs: 20, seed: 'verify' });
    if (!game.board) api.start('zen');
    if (!driver.running) driver.start({ mode: game.mode, layoutId: game.layout.id, seed: game.seedText });
    let used = 0;
    while (game.status === STATUS.playing && used < maxMs) { api.step(16.7); used += 16.7; }
    driver.stop();
    return api.state();
  },
  /** 开局：api.start('zen'|'daily', layoutId?) */
  start(mode = 'zen', layoutId) {
    game.start({ mode, layoutId, date: localDateKey(), attemptsLeft: save.daily.attempts });
    return api.state();
  },
  startZen: (layoutId) => api.start('zen', layoutId),
  startDaily: () => { startDaily(); return api.state(); },
  resume: () => { resumeLastGame(); return api.state(); },
  restart: () => { doRestart(); return api.state(); },
  menu: () => { goMenu(); return ui.screen; },
  /** 点一张牌：给牌对象或牌 id（坐标点击走 api.hit） */
  tap(what) {
    const tile = typeof what === 'object' ? what : (game.board ? game.board.byId.get(what) : null);
    if (!tile) return false;
    return game.tap(tile);
  },
  hit: (x, y) => input.hit(x, y),
  hint: () => { doHint(); return game.hintPair ? game.hintPair.map((t) => t.id) : null; },
  peek: () => game.togglePeek(),
  undo: () => { doUndo(); return game.board ? game.board.history.length : 0; },
  pause: () => { doPause(); return paused; },
  showScreen: (name) => { showScreen(name); return ui.screen; },
  openOverlay: (key) => { ui.open(key); return ui.overlay; },
  closeOverlay: (key) => { ui.close(key); return ui.overlay; },
  openShare: () => { share.open(); return true; },
  closeShare: () => { ui.close('share'); return true; },
  skipTutorial: () => { tutorial.finish(); return true; },
  tutorialStep: (i) => { tutorial.open(i); return tutorial.step; },
  shareCard: (targetId = 'share-canvas') => {
    const cv = document.getElementById(targetId);
    if (!cv) return '';
    try { share.renderCard(cv, cv.width || 1080); return cv.toDataURL('image/png'); } catch (e) { return ''; }
  },
  setSetting: (key, value) => {
    save.setSetting(key, value);
    ui.setSettings(save.settings);
    if (key === 'guide') vis.guide = !!value;
    renderer.options = { shake: st().shake !== false, effects: st().effects !== false };
    applyAudioSettings();
    return true;
  },
  lang: (code) => {
    const applied = i18n.set(code);
    ui.translate();
    tutorial.refresh();
    share.refreshLabels();
    paintMenuArt();
    return applied;
  },
  state: () => {
    const d = domain.state || domain.check();
    const board = game.board;
    return {
      screen: ui.screen,
      overlay: ui.overlay,
      modalOpen: ui.modalOpen,
      paused,
      locale: i18n.locale,
      tutorial: { active: tutorial.active, step: tutorial.step },
      game: game.readout(),
      board: board ? { alive: board.remaining, free: board.free().length, open: board.openCount, history: board.history.length } : null,
      readout: game.readout(),
      hud: {
        open: text('#hud-open'),
        score: text('#hud-score'),
        tiles: text('#hud-tiles'),
        streak: text('#hud-streak'),
        time: text('#timer-text'),
      },
      save: save.snapshot(),
      result: lastResult,
      ads: {
        enabled: !!ADS_CONFIG.enabled,
        live: ads.live,
        ready: ads.ready,
        provider: ADS_CONFIG.provider,
        plays: ads.plays,
        impressions: ads.impressions,
      },
      domain: { ok: d.ok, host: d.host, reason: d.reason },
      audio: { mode: audio.mode, ready: audio.ready, enabled: audio.enabled, bgm: audio.bgmName },
      fx: { shards: renderer.fx.shards.length, rings: renderer.fx.rings.length, pops: renderer.fx.pops.length },
      view: renderer.view,
      autoplay: AUTOPLAY,
      frameErrors: window.__FRAME_ERRORS.length,
    };
  },
  /** 原始模块句柄，verify 直接断言内部实现。
      board 每次开局都是新实例，所以只能按 getter 读，写成字面量会冻结在 null。 */
  modules: {
    game,
    get board() { return game.board; },
    renderer,
    fx: renderer.fx,
    ui, share, tutorial, input, save, audio, i18n, ads, domain,
    config: GAME_CONFIG,
  },
};

function text(sel) {
  const el = document.querySelector(sel);
  return el ? el.textContent : '';
}

window.__JADEMAHJONG__ = { api, version: GAME_CONFIG.meta.version };

init();

export { api, game, ui, renderer, share, tutorial, input, save, audio, i18n, ads, domain };
