/**
 * JADE MAHJONG · 云玉麻将 · 粒子与短时特效
 * =====================================================================
 * 消对时的甜头全在这一层：两张牌相向飞起 → 炸成玉屑 → 一圈光纹扫过 →
 * 分数从牌位上飘起来。全部是即时粒子，不缓存、不影响判定。
 *
 * 上限保护：FX 粒子和活动特效各自有封顶（RENDER.maxSprites），
 * 连续消很多次也不会把低端机拖垮。
 * =====================================================================
 */

import { rng, hash, rgba, roundRect, petalShape } from "./utils.js";
import { FX, PALETTE, RENDER, STAGE } from "../../config/game.config.js";

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

export class Fx {
  constructor(seed = "fx") {
    this.rnd = rng(hash(seed));
    this.shards = [];
    this.rings = [];
    this.pops = [];
    this.petals = [];
    this.flash = 0;
    this.flashColor = PALETTE.accent;
    this.time = 0;
  }

  clear() {
    this.shards.length = 0;
    this.rings.length = 0;
    this.pops.length = 0;
    this.petals.length = 0;
    this.flash = 0;
  }

  get alive() {
    return (
      this.shards.length || this.rings.length || this.pops.length || this.petals.length || this.flash
    );
  }

  /* ---------------------------------------------------------------- */
  /* 发射                                                             */
  /* ---------------------------------------------------------------- */

  /** 一次配对：两块牌各自炸开 + 中间一道光纹 + 分数飘字 */
  matchPair(a, b, rectA, rectB, gained, bonus) {
    const color = bonus ? PALETTE.accent2 : PALETTE.accent;
    this.shatter(rectA, color);
    this.shatter(rectB, color);
    const mx = (rectA.x + rectA.w / 2 + rectB.x + rectB.w / 2) / 2;
    const my = (rectA.y + rectA.h / 2 + rectB.y + rectB.h / 2) / 2;
    this.ring(mx, my, color, FX.match.ringMs, Math.max(rectA.w, rectB.w) * 1.6);
    this.flash = FX.match.flashMs;
    this.flashColor = color;
    this.pop("+" + gained, mx, my - rectA.h * 0.4, color);
    return this;
  }

  /** 一块牌炸成玉屑 */
  shatter(rect, color) {
    const n = FX.match.shards;
    if (this.shards.length > RENDER.maxSprites) return this;
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * Math.PI * 2;
      const sp = 90 + this.rnd() * 260;
      this.shards.push({
        x: rect.x + this.rnd() * rect.w,
        y: rect.y + this.rnd() * rect.h,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 90 - this.rnd() * 90,
        rot: this.rnd() * Math.PI * 2,
        spin: (this.rnd() - 0.5) * 12,
        size: Math.max(1.6, rect.w * (0.06 + this.rnd() * 0.13)),
        life: FX.match.shardLifeMs * (0.7 + this.rnd() * 0.6),
        age: 0,
        color: i % 3 === 0 ? color : i % 3 === 1 ? PALETTE.tileFace[0] : PALETTE.tileSide,
      });
    }
    return this;
  }

  ring(x, y, color, lifeMs, radius) {
    this.rings.push({ x, y, r0: radius * 0.18, r1: radius, age: 0, life: lifeMs, color });
    return this;
  }

  pop(text, x, y, color, size) {
    this.pops.push({
      text,
      x,
      y,
      color: color || PALETTE.accent2,
      size: size || 26,
      age: 0,
      life: FX.pop.ms,
    });
    return this;
  }

  /** 胜利演出：满屏花瓣 + 三道光环 */
  win(centerX, centerY) {
    const cx = centerX || STAGE.w / 2;
    const cy = centerY || STAGE.h / 2;
    for (let i = 0; i < FX.win.petals; i++) {
      const a = this.rnd() * Math.PI * 2;
      this.petals.push({
        x: this.rnd() * STAGE.w,
        y: -this.rnd() * STAGE.h * 0.6,
        vx: Math.cos(a) * 26,
        vy: 70 + this.rnd() * 150,
        rot: this.rnd() * 6.28,
        spin: (this.rnd() - 0.5) * 4,
        size: 6 + this.rnd() * 9,
        age: 0,
        life: FX.win.ms + this.rnd() * 1600,
        color: i % 4 === 0 ? "#ffe3ee" : i % 3 === 0 ? PALETTE.accent2 : "#f7c2d6",
      });
    }
    for (let i = 0; i < 3; i++) {
      this.ring(cx, cy, i % 2 ? PALETTE.accent : PALETTE.accent2, 1400 + i * 260, 320 + i * 140);
    }
    this.flash = 320;
    this.flashColor = PALETTE.moon;
    return this;
  }

  /* ---------------------------------------------------------------- */
  /* 推进                                                             */
  /* ---------------------------------------------------------------- */

  update(dtMs) {
    const dt = dtMs / 1000;
    this.time += dtMs;
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.age += dtMs;
      s.vy += 1600 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.spin * dt;
      if (s.age >= s.life) this.shards.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dtMs;
      if (r.age >= r.life) this.rings.splice(i, 1);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.age += dtMs;
      if (p.age >= p.life) this.pops.splice(i, 1);
    }
    for (let i = this.petals.length - 1; i >= 0; i--) {
      const p = this.petals[i];
      p.age += dtMs;
      p.x += p.vx * dt + Math.sin((this.time + i * 90) / 420) * 22 * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      if (p.age >= p.life || p.y > STAGE.h + 40) this.petals.splice(i, 1);
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dtMs);
    return this;
  }

  /* ---------------------------------------------------------------- */
  /* 绘制                                                             */
  /* ---------------------------------------------------------------- */

  draw(ctx) {
    // 全屏柔光（配对瞬间的一下亮）
    if (this.flash > 0) {
      const a = (this.flash / FX.match.flashMs) * 0.2;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = rgba(this.flashColor, a);
      ctx.fillRect(0, 0, STAGE.w, STAGE.h);
      ctx.restore();
    }
    // 光环
    for (const r of this.rings) {
      const t = r.age / r.life;
      const rad = r.r0 + (r.r1 - r.r0) * ease(t);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = rgba(r.color, (1 - t) * 0.6);
      ctx.lineWidth = Math.max(1, 6 * (1 - t));
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // 玉屑：小四边形带高光边，转到哪都像碎瓷
    for (const s of this.shards) {
      const t = s.age / s.life;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.beginPath();
      ctx.moveTo(-s.size * 0.5, -s.size * 0.34);
      ctx.lineTo(s.size * 0.52, -s.size * 0.2);
      ctx.lineTo(s.size * 0.3, s.size * 0.46);
      ctx.lineTo(-s.size * 0.4, s.size * 0.28);
      ctx.closePath();
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.fillStyle = rgba("#ffffff", 0.45);
      ctx.fillRect(-s.size * 0.3, -s.size * 0.24, s.size * 0.4, s.size * 0.14);
      ctx.restore();
    }
    // 花瓣
    for (const p of this.petals) {
      const t = p.age / p.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      petalShape(ctx, p.x, p.y, p.size * 1.9, p.size * 0.8, p.rot, { fill: p.color });
      ctx.restore();
    }
    // 飘字
    for (const p of this.pops) {
      const t = p.age / p.life;
      const y = p.y - FX.pop.risePx * ease(t);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.font = `700 ${p.size}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = p.size * 0.18;
      ctx.strokeStyle = rgba("#06141b", 0.7);
      ctx.strokeText(p.text, p.x, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, y);
      ctx.restore();
    }
    return this;
  }
}

function ease(t) {
  return 1 - Math.pow(1 - t, 2.2);
}

/** 一次性把牌桌画完之后的收尾：面板底纹也放这里，保证 HUD 压得住 */
export function panelPlate(ctx, x, y, w, h, r, alpha = 0.72) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, rgba(PALETTE.panel[0], alpha));
  g.addColorStop(1, rgba(PALETTE.panel[1], alpha));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = rgba(PALETTE.panelEdge, 0.5);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

export default Fx;
