/**
 * JADE MAHJONG · 云玉麻将 · 玩法引导（5 步动画）
 * =====================================================================
 * 需求红线：引导必须是动画，而且必须用「真实游戏里的牌」来演示，
 * 禁止用直线/圆/方块拼的示意图。所以这一层直接调用 src/art/tiles.js
 * 的牌面缓存 —— 玩家在教程里看到的筒子、花牌，和牌桌上完全同一套画法。
 *
 * 5 步（对应原作的新手指引，并做了「优化引导」这一项允许的加工）：
 *   1 自由牌判定     —— 压住的牌暗下去，露出的一侧亮起来
 *   2 点对牌         —— 手势点第一张，第二张飞过来配对
 *   3 花牌 / 季牌    —— 四张花任意互配，带加分
 *   4 连击           —— 分数飘字逐级变高，连击灯一盏盏亮
 *   5 右侧三件工具   —— 眼睛亮牌 + 灯笼提示的呼吸环
 *
 * 时间只从 update(dtMs) 累积，不读 Date.now()，无头录像可以手动推帧。
 * =====================================================================
 */

import { $ } from "./ui.js";
import { PALETTE, TILE } from "../../config/game.config.js";
import { tileSprite } from "../art/tiles.js";
import { rgba, roundRect, glowBlob, sparkle, mix, darken } from "../art/utils.js";
import { drawTileBadge } from "../art/ui_art.js";
import { Fx } from "../art/fx.js";

const STEP_COUNT = 5;
const W = 460;
const H = 300;

/** 每步的文案 key（title/body 分开，方便 i18n 与排版） */
const STEPS = [
  { title: "tutorial_step_1_title", body: "tutorial_step_1_body" },
  { title: "tutorial_step_2_title", body: "tutorial_step_2_body" },
  { title: "tutorial_step_3_title", body: "tutorial_step_3_body" },
  { title: "tutorial_step_4_title", body: "tutorial_step_4_body" },
  { title: "tutorial_step_5_title", body: "tutorial_step_5_body" },
];

export class Tutorial {
  /**
   * @param {object} opt { ui, i18n, audio? }
   */
  constructor(opt = {}) {
    this.ui = opt.ui;
    this.i18n = opt.i18n;
    this.audio = opt.audio || null;
    this.canvas = $("#tut-canvas");
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    if (this.canvas) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    this.step = 0;
    this.time = 0;
    this.fx = new Fx();
    this._bind();
    this._buildDots();
  }

  _bind() {
    const prev = $("#tut-prev");
    const next = $("#tut-next");
    const skip = $("#tut-skip");
    const close = $("#tut-close");
    if (prev) prev.addEventListener("click", () => this._step(-1));
    if (next) next.addEventListener("click", () => this._step(1));
    if (skip) skip.addEventListener("click", () => this.finish());
    if (close) close.addEventListener("click", () => this.close());
  }

  _buildDots() {
    const box = $("#tut-dots");
    if (!box) return;
    box.innerHTML = "";
    this.dots = [];
    for (let i = 0; i < STEP_COUNT; i++) {
      const d = document.createElement("i");
      box.appendChild(d);
      this.dots.push(d);
    }
  }

  get active() {
    return this.ui && this.ui.isOpen("tutorial");
  }

  open(startAt = 0) {
    this.step = Math.max(0, Math.min(STEP_COUNT - 1, startAt));
    this.time = 0;
    this.fx.clear();
    this._sync();
    this.ui.open("tutorial");
  }

  close() {
    this.ui.close("tutorial");
  }

  /** 「开始游戏」：关掉弹窗并通知宿主（main.js 会记 seenHowto 并开局） */
  finish() {
    this.close();
    if (this.onFinish) this.onFinish();
  }

  _step(dir) {
    if (this.audio) this.audio.playSfx("ui_click", { volume: 0.6 });
    const next = this.step + dir;
    if (next >= STEP_COUNT) {
      this.finish();
      return;
    }
    this.step = Math.max(0, Math.min(STEP_COUNT - 1, next));
    this.time = 0;
    this.fx.clear();
    this._sync();
  }

  _sync() {
    const t = (k, v) => (this.i18n ? this.i18n.t(k, v) : k);
    const badge = $("#tut-badge");
    if (badge) badge.textContent = String(this.step + 1);
    const title = $("#tut-title");
    if (title) title.textContent = t(STEPS[this.step].title);
    const body = $("#tut-body");
    if (body) body.textContent = t(STEPS[this.step].body);
    const prev = $("#tut-prev");
    if (prev) prev.disabled = this.step === 0;
    const next = $("#tut-next");
    if (next) {
      const cap = next.querySelector("span") || next;
      cap.textContent = this.step === STEP_COUNT - 1 ? t("tutorial_done") : t("tutorial_next");
    }
    const skip = $("#tut-skip");
    if (skip) skip.textContent = t("tutorial_skip");
    if (this.dots) this.dots.forEach((d, i) => d.classList.toggle("on", i === this.step));
  }

  /** 语言在启动期变化后重刷文案（没打开也要刷：遮罩一直在 DOM 里，留着旧语言就是混排） */
  refresh() {
    this._sync();
  }

  /* ---------------------------------------------------------------- */
  /* 动画                                                             */
  /* ---------------------------------------------------------------- */

  update(dtMs) {
    if (!this.active) return;
    this.time += dtMs;
    this.fx.update(dtMs);
    // 第 2、4 步有周期性特效，按循环长度重放
    if (this.step === 1 && this.time % 2400 < dtMs + 1) this._step2Burst();
    if (this.step === 3 && this.time % 1200 < dtMs + 1) this._step4Pop();
  }

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    paintStage(ctx, this.time);
    switch (this.step) {
      case 0: this._drawFree(ctx); break;
      case 1: this._drawMatch(ctx); break;
      case 2: this._drawFlowers(ctx); break;
      case 3: this._drawStreak(ctx); break;
      default: this._drawTools(ctx); break;
    }
    this.fx.draw(ctx);
  }

  /* ---- 1 · 什么叫自由牌 ---- */
  _drawFree(ctx) {
    const t = this.time / 1000;
    const s = 60;
    const x0 = W / 2 - s * 1.6;
    const y0 = H / 2 - s * 1.05;
    // 底排三张：左右两张露边（自由），中间那张被压住
    for (let i = 0; i < 3; i++) {
      const free = i !== 1;
      const lift = free ? Math.max(0, Math.sin(t * 2 - i * 0.5)) * 5 : 0;
      drawTile(ctx, { kind: "dot", rank: 3 + i }, x0 + i * (s + 6), y0 - lift, s, free ? "free" : "dim");
    }
    // 压在中间那张上面的第二层牌
    drawTile(ctx, { kind: "bam", rank: 4 }, x0 + (s + 6), y0 - s * 0.62, s, "normal");
    // 说明：暗牌上方一道「禁止」斜光，亮牌旁边一个箭头状流光
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = rgba(PALETTE.danger, 0.35 + pulse * 0.35);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0 + s + 10, y0 - s * 0.1);
    ctx.lineTo(x0 + s * 1.9, y0 + s * 0.55);
    ctx.stroke();
    ctx.restore();
    glowBlob(ctx, x0 + s * 2.9, y0 + s * 0.3, s * 0.9, PALETTE.accent, 0.16 + pulse * 0.16);
    label(ctx, this.i18n ? this.i18n.t("tutorial_step_1_title") : "", W / 2, H - 26, 13, rgba(PALETTE.inlay, 0.7));
  }

  /* ---- 2 · 点对牌 ---- */
  _drawMatch(ctx) {
    const cycle = 2400;
    const t = (this.time % cycle) / cycle;
    const s = 58;
    const y = H / 2 - s * 0.55;
    const ax = W * 0.24;
    const bx = W * 0.68;
    const face = { kind: "char", rank: 6 };
    // 后景两张杂牌（暗），强调「同面值才算对」
    drawTile(ctx, { kind: "dot", rank: 2 }, W * 0.06, y + 44, s * 0.8, "dim");
    drawTile(ctx, { kind: "bam", rank: 9 }, W * 0.84, y + 44, s * 0.8, "dim");

    const bLift = t > 0.45 ? Math.min(1, (t - 0.45) / 0.35) : 0;
    drawTile(ctx, face, ax, y - (t < 0.45 ? Math.sin(t * 6) * 3 : 0), s, t < 0.45 ? "select" : "normal");
    drawTile(ctx, face, bx - (bx - ax) * 0.92 * ease(bLift), y - bLift * 40, s * (1 - bLift * 0.35), "select", 1 - bLift * 0.9);
    drawTileBadge(ctx, { kind: "char", rank: 6 }, ax + s * 0.35, y + s * 0.7, s * 0.5, this.time, { hand: t < 0.45 });
    if (t > 0.5) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = rgba(PALETTE.accent, (1 - bLift) * 0.8);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax + s, y + s * 0.4);
      ctx.quadraticCurveTo((ax + bx) / 2, y - 40, bx, y + s * 0.4);
      ctx.stroke();
      ctx.restore();
    }
    sparkle(ctx, W * 0.5, y - 10, 20 + Math.sin(this.time / 180) * 6, "#ffffff", 0.45, this.time / 900);
  }

  _step2Burst() {
    if (!this.fx) return;
    const s = 58;
    const y = H / 2 - s * 0.55;
    const face = { kind: "char", rank: 6 };
    this.fx.matchPair(
      { id: 1, face }, { id: 2, face },
      { x: W * 0.24, y, w: s, h: s * 1.34 },
      { x: W * 0.68, y, w: s, h: s * 1.34 },
      160, false
    );
  }

  /* ---- 3 · 花牌季牌互配 ---- */
  _drawFlowers(ctx) {
    const s = 54;
    const y = H * 0.36;
    const faces = [
      { kind: "flower", rank: 1 },
      { kind: "flower", rank: 2 },
      { kind: "flower", rank: 3 },
      { kind: "flower", rank: 4 },
    ];
    const gap = s + 12;
    const x0 = W / 2 - (gap * 3 + s) / 2;
    faces.forEach((f, i) => {
      const ph = Math.sin(this.time / 420 + i * 0.9);
      drawTile(ctx, f, x0 + i * gap, y - Math.max(0, ph) * 6, s, "free");
    });
    // 两两连线：第一对连上、第二对接替闪
    const link = Math.floor(this.time / 900) % 2;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = rgba(PALETTE.accent2, 0.75);
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -this.time / 26;
    const a = link ? 0 : 1;
    const b = link ? 1 : 3;
    ctx.beginPath();
    ctx.moveTo(x0 + a * gap + s * 0.5, y + s * 0.2);
    ctx.quadraticCurveTo(x0 + (a + b) * gap * 0.5 + s * 0.5, y - 46, x0 + b * gap + s * 0.5, y + s * 0.2);
    ctx.stroke();
    ctx.restore();
    label(ctx, "+60", W / 2, y + s * 1.6, 20, PALETTE.accent2);
  }

  /* ---- 4 · 连击 ---- */
  _drawStreak(ctx) {
    const t = this.time / 1000;
    const s = 46;
    const y = H * 0.62;
    for (let i = 0; i < 4; i++) {
      const age = (t * 0.9 + i * 0.25) % 2;
      const alpha = age < 1 ? 1 : Math.max(0, 2 - age);
      drawTile(ctx, { kind: "bam", rank: 2 + i }, W * 0.2 + i * (s * 0.7), y - (age < 1 ? age * 8 : 0), s, i === 3 ? "select" : "normal", alpha);
    }
    // 连击灯
    const lit = 1 + (Math.floor(t * 1.6) % 5);
    for (let i = 0; i < 5; i++) {
      const cx = W / 2 - 56 + i * 28;
      const on = i < lit;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, H * 0.24, on ? 10 : 7, 0, Math.PI * 2);
      ctx.fillStyle = on ? PALETTE.accent2 : rgba(PALETTE.textDim, 0.28);
      if (on) {
        ctx.shadowColor = rgba(PALETTE.accent2, 0.85);
        ctx.shadowBlur = 20;
      }
      ctx.fill();
      ctx.restore();
    }
    label(ctx, "×" + lit, W / 2, H * 0.37, 30, PALETTE.accent2);
  }

  _step4Pop() {
    const lit = 1 + (Math.floor((this.time / 1000) * 1.6) % 5);
    this.fx.pop(W / 2 + (lit - 3) * 12, H * 0.5, "+" + (100 + (lit - 1) * 25), PALETTE.accent2);
  }

  /* ---- 5 · 三件工具 ---- */
  _drawTools(ctx) {
    const s = 52;
    const y = H * 0.52;
    // 一小片牌墙：眼睛按下时全部自由牌一起亮
    const positions = [
      [W * 0.1, 0], [W * 0.1 + s + 8, 1], [W * 0.1 + (s + 8) * 2, 0],
    ];
    const glowPhase = Math.floor(this.time / 1100) % 2 === 0;
    positions.forEach(([x, up]) => {
      drawTile(ctx, { kind: "dot", rank: 5 + up }, x, y - up * s * 0.5, s, glowPhase ? "peek" : "normal");
    });
    // 提示：一对牌上的呼吸环
    const t = (this.time % 1800) / 1800;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const cx of [W * 0.66, W * 0.86]) {
      ctx.strokeStyle = rgba(FX_HINT_TINT, 0.8 * (1 - t));
      ctx.lineWidth = 3.4 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(cx + s * 0.5, y + s * 0.66, s * (0.35 + t * 0.6), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    drawTile(ctx, { kind: "season", rank: 2 }, W * 0.66, y, s, "hint");
    drawTile(ctx, { kind: "season", rank: 4 }, W * 0.86, y, s, "hint");
    label(ctx, glowPhase ? "◉" : "◎", W * 0.1 + s * 3.4, y - s * 0.9, 22, PALETTE.accent);
  }
}

const FX_HINT_TINT = "#7ff0d0";

/* ------------------------------------------------------------------ */
/* 画法细节                                                           */
/* ------------------------------------------------------------------ */

/** 教程小舞台：夜青渐变 + 一方牌桌面，避免白底卡片感 */
function paintStage(ctx, timeMs) {
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, "#14414d");
  g.addColorStop(0.55, "#0b2733");
  g.addColorStop(1, "#170f24");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  glowBlob(ctx, W * 0.8, H * 0.12, 150, PALETTE.moon, 0.16);
  // 桌面：一条椭圆台光 + 铜边
  ctx.save();
  ctx.translate(W / 2, H * 0.78);
  ctx.beginPath();
  ctx.ellipse(0, 0, W * 0.42, H * 0.16, 0, 0, Math.PI * 2);
  const tg = ctx.createRadialGradient(0, 0, 6, 0, 0, W * 0.42);
  tg.addColorStop(0, rgba(PALETTE.accent, 0.18));
  tg.addColorStop(1, "rgba(6,20,26,0.9)");
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.strokeStyle = rgba(PALETTE.panelEdge, 0.4);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  // 缓慢扫过的一道月反光
  const sweep = ((timeMs / 6000) % 1) * (W + 200) - 100;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const sg = ctx.createLinearGradient(sweep - 70, 0, sweep + 70, H);
  sg.addColorStop(0, "rgba(246,240,216,0)");
  sg.addColorStop(0.5, "rgba(246,240,216,0.06)");
  sg.addColorStop(1, "rgba(246,240,216,0)");
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** 直接画一张真实牌面的牌（走 tiles.js 的离屏缓存） */
function drawTile(ctx, face, x, y, w, state, alpha = 1) {
  const h = w * (TILE.face.h / TILE.face.w);
  const depth = Math.max(3, w * 0.16);
  const spr = tileSprite(face, { w, h, depth, state: state || "normal", ss: 2 });
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(spr, 0, 0, spr.width, spr.height, x, y, w + depth, h + depth);
  ctx.restore();
}

function label(ctx, str, x, y, size, color) {
  if (!str) return;
  ctx.save();
  ctx.font = `700 ${size || 14}px "Trebuchet MS","Segoe UI",system-ui,sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(4,14,18,0.72)";
  ctx.lineJoin = "round";
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color || PALETTE.text;
  ctx.fillText(str, x, y);
  ctx.restore();
}

function ease(t) {
  return 1 - Math.pow(1 - t, 2.2);
}

void mix;
void darken;
void roundRect;

export default Tutorial;
