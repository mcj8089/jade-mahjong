/**
 * JADE MAHJONG · 云玉麻将 · 月夜庭院背景
 * =====================================================================
 * 五层景深，全部程序化绘制（没有一张位图依赖）：
 *   远：夜空渐变 + 星点 + 月亮（含环形山与外圈月华）
 *   高：流动的云带（受光边缘描一条亮边）
 *   中：远山剪影两层 + 一座临水楼阁（窗里透出灯色）
 *   近：院墙月门、瓦当、檐下灯笼（随呼吸变亮）
 *   前：梅枝落英 + 水面倒影与粼光 + 漂浮晶尘
 * 静态层离屏缓存，每帧只重画会动的三样：云、灯笼光、水面。
 * =====================================================================
 */

import {
  rng,
  hash,
  rgba,
  mix,
  lighten,
  darken,
  roundRect,
  brushStroke,
  quadPoints,
  petalShape,
  valueNoise,
  fbm,
  makeCanvas,
  ctx2d,
} from "./utils.js";
import { PALETTE, STAGE, FX, RENDER } from "../../config/game.config.js";

/** 静态层缓存：同一尺寸只画一次 */
const staticCache = new Map();

export function sceneLayer(w, h, seedText = "moonlit") {
  const key = `${Math.round(w)}x${Math.round(h)}|${seedText}`;
  if (staticCache.has(key)) return staticCache.get(key);
  const canvas = makeCanvas(Math.round(w), Math.round(h));
  const ctx = ctx2d(canvas);
  const rnd = rng(hash(key));
  const S = { w, h };
  paintSky(ctx, S, rnd);
  paintStars(ctx, S, rnd);
  paintMoon(ctx, S, rnd);
  paintRidge(ctx, S, 0.46, 0.9, "#0f2732", 2.2, rnd);
  paintRidge(ctx, S, 0.58, 1.15, "#0a1c26", 3.1, rnd);
  paintPavilion(ctx, S, rnd);
  paintCourtyard(ctx, S, rnd);
  paintPlumBranch(ctx, S, rnd);
  paintPond(ctx, S, rnd);
  staticCache.set(key, canvas);
  return canvas;
}

/* ------------------------------------------------------------------ */
/* 各层                                                               */
/* ------------------------------------------------------------------ */

function paintSky(ctx, S, rnd) {
  const g = ctx.createLinearGradient(0, 0, S.w * 0.2, S.h);
  g.addColorStop(0, PALETTE.sky[0]);
  g.addColorStop(0.42, PALETTE.sky[1]);
  g.addColorStop(0.78, PALETTE.sky[2]);
  g.addColorStop(1, darken(PALETTE.sky[2], 0.35));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S.w, S.h);
  // 极处的一层银河雾：用 6 团软光叠出来，不是纯色
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 7; i++) {
    const x = S.w * (0.08 + i * 0.13) + rnd() * 40;
    const y = S.h * (0.1 + 0.06 * Math.sin(i));
    const r = S.h * (0.16 + rnd() * 0.12);
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, rgba(PALETTE.mist, 0.06));
    gg.addColorStop(1, rgba(PALETTE.mist, 0));
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function paintStars(ctx, S, rnd) {
  for (let i = 0; i < 150; i++) {
    const x = rnd() * S.w;
    const y = rnd() * S.h * 0.62;
    const r = 0.4 + rnd() * 1.5;
    const a = 0.2 + rnd() * 0.7;
    ctx.fillStyle = rgba(i % 9 === 0 ? PALETTE.accent2 : "#e8f6ff", a);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (r > 1.3) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = rgba("#dff0ff", a * 0.35);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(x - r * 3, y);
      ctx.lineTo(x + r * 3, y);
      ctx.moveTo(x, y - r * 3);
      ctx.lineTo(x, y + r * 3);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function paintMoon(ctx, S, rnd) {
  const cx = S.w * 0.83;
  const cy = S.h * 0.17;
  const r = S.h * 0.115;
  // 三层月华
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 3; i >= 1; i--) {
    const rr = r * (1 + i * 1.5);
    const g = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, rr);
    g.addColorStop(0, rgba(PALETTE.moon, 0.14 / i));
    g.addColorStop(1, rgba(PALETTE.moon, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // 月盘：偏心的柔光渐变，左下暗下去
  const body = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.3, r * 0.1, cx, cy, r);
  body.addColorStop(0, "#fffdf2");
  body.addColorStop(0.55, PALETTE.moon);
  body.addColorStop(1, mix(PALETTE.moon, PALETTE.sky[1], 0.45));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // 环形山：柔边的浅斑
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * r * 0.66;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const rr = r * (0.07 + rnd() * 0.14);
    const g = ctx.createRadialGradient(x, y - rr * 0.3, 0, x, y, rr);
    g.addColorStop(0, rgba("#d9d2b6", 0.42));
    g.addColorStop(1, rgba("#d9d2b6", 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  // 边缘一圈冷光，把月亮从夜空里切出来
  ctx.strokeStyle = rgba("#ffffff", 0.5);
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.985, Math.PI * 1.05, Math.PI * 1.85);
  ctx.stroke();
}

/** 远山剪影：fbm 噪声的起伏轮廓 + 一道受光棱线 */
function paintRidge(ctx, S, baseY, amp, color, seedShift, rnd) {
  const noise = valueNoise(hash("ridge" + seedShift + rnd()));
  const y0 = S.h * baseY;
  ctx.beginPath();
  ctx.moveTo(0, S.h);
  const step = 6;
  for (let x = 0; x <= S.w + step; x += step) {
    const n = fbm(noise, x / S.w * 3.2 + seedShift, seedShift, 4);
    const n2 = fbm(noise, x / S.w * 9 + seedShift * 2, seedShift + 3, 2);
    const y = y0 - (n * 0.75 + n2 * 0.25) * S.h * 0.2 * amp;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(S.w, S.h);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, y0 - S.h * 0.2, 0, y0 + S.h * 0.3);
  g.addColorStop(0, lighten(color, 0.16));
  g.addColorStop(0.35, color);
  g.addColorStop(1, darken(color, 0.45));
  ctx.fillStyle = g;
  ctx.fill();
  // 山棱上的月反光
  ctx.save();
  ctx.strokeStyle = rgba(PALETTE.mist, 0.28);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let x = 0; x <= S.w + step; x += step) {
    const n = fbm(noise, x / S.w * 3.2 + seedShift, seedShift, 4);
    const n2 = fbm(noise, x / S.w * 9 + seedShift * 2, seedShift + 3, 2);
    const y = y0 - (n * 0.75 + n2 * 0.25) * S.h * 0.2 * amp;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** 临水楼阁：三层飞檐 + 亮着的窗 */
function paintPavilion(ctx, S, rnd) {
  const bx = S.w * 0.14;
  const by = S.h * 0.5;
  const w = S.w * 0.2;
  const roof = "#16323d";
  ctx.save();
  // 楼后一团月雾，把剪影从远山里分出来
  const haze = ctx.createRadialGradient(bx + w / 2, by - S.h * 0.08, 10, bx + w / 2, by - S.h * 0.08, w * 1.1);
  haze.addColorStop(0, rgba(PALETTE.mist, 0.1));
  haze.addColorStop(1, rgba(PALETTE.mist, 0));
  ctx.fillStyle = haze;
  ctx.fillRect(bx - w, by - S.h * 0.3, w * 3, S.h * 0.5);
  for (let i = 0; i < 3; i++) {
    const scale = 1 - i * 0.22;
    const cxp = bx + w / 2;
    const cyp = by - i * S.h * 0.075;
    const rw = w * scale * 1.15;
    // 庑殿顶：两条外撇的弧线，檐角翘起来
    ctx.beginPath();
    ctx.moveTo(cxp - rw / 2, cyp);
    ctx.quadraticCurveTo(cxp - rw * 0.3, cyp - S.h * 0.03 * scale, cxp, cyp - S.h * 0.042 * scale);
    ctx.quadraticCurveTo(cxp + rw * 0.3, cyp - S.h * 0.03 * scale, cxp + rw / 2, cyp);
    ctx.quadraticCurveTo(cxp, cyp + S.h * 0.014 * scale, cxp - rw / 2, cyp);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, cyp - S.h * 0.05, 0, cyp + S.h * 0.02);
    g.addColorStop(0, lighten(roof, 0.3));
    g.addColorStop(1, darken(roof, 0.3));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(PALETTE.mist, 0.22);
    ctx.lineWidth = 1;
    ctx.stroke();
    // 檐下灯
    ctx.fillStyle = rgba(PALETTE.accent2, 0.5);
    ctx.beginPath();
    ctx.arc(cxp - rw * 0.42, cyp + S.h * 0.006, 2.2, 0, Math.PI * 2);
    ctx.arc(cxp + rw * 0.42, cyp + S.h * 0.006, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // 墙体与窗
    const wallW = w * scale * 0.72;
    ctx.fillStyle = darken(roof, 0.1);
    ctx.fillRect(cxp - wallW / 2, cyp, wallW, S.h * 0.072 * scale);
    for (let k = 0; k < 3; k++) {
      const wx = cxp - wallW / 2 + wallW * (0.2 + k * 0.3);
      const wy = cyp + S.h * 0.02 * scale;
      const lit = rnd() > 0.25;
      roundRect(ctx, wx, wy, wallW * 0.14, S.h * 0.032 * scale, 2);
      ctx.fillStyle = lit ? rgba(PALETTE.accent2, 0.55) : rgba("#1c3b46", 0.9);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** 院墙 + 月门 + 瓦当：牌桌就摆在这道墙前的台上 */
function paintCourtyard(ctx, S, rnd) {
  const wallTop = S.h * 0.6;
  const g = ctx.createLinearGradient(0, wallTop, 0, S.h);
  g.addColorStop(0, "#123039");
  g.addColorStop(0.4, "#0c222b");
  g.addColorStop(1, "#071720");
  ctx.fillStyle = g;
  ctx.fillRect(0, wallTop, S.w, S.h - wallTop);
  // 墙头瓦：一排带高光的弧形瓦当
  const tileW = S.w / 34;
  ctx.save();
  for (let i = 0; i < 35; i++) {
    const x = i * tileW;
    ctx.beginPath();
    ctx.moveTo(x, wallTop);
    ctx.quadraticCurveTo(x + tileW / 2, wallTop - tileW * 0.85, x + tileW, wallTop);
    ctx.closePath();
    const tg = ctx.createLinearGradient(x, wallTop - tileW, x, wallTop);
    tg.addColorStop(0, "#2a4d59");
    tg.addColorStop(1, "#10242c");
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + tileW / 2, wallTop - tileW * 0.18, tileW * 0.22, Math.PI, Math.PI * 2);
    ctx.strokeStyle = rgba(PALETTE.mist, 0.2);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
  // 月门（墙上的圆洞，透出后面的竹影）
  const gx = S.w * 0.86;
  const gy = wallTop + (S.h - wallTop) * 0.58;
  const gr = (S.h - wallTop) * 0.42;
  ctx.save();
  ctx.beginPath();
  ctx.arc(gx, gy, gr, 0, Math.PI * 2);
  const hole = ctx.createRadialGradient(gx, gy - gr * 0.3, gr * 0.1, gx, gy, gr);
  hole.addColorStop(0, "#0d2b34");
  hole.addColorStop(1, "#05141b");
  ctx.fillStyle = hole;
  ctx.fill();
  ctx.clip();
  // 门后的竹：三杆细竹与横叶，压得很暗，只当景深
  for (let i = 0; i < 3; i++) {
    const x = gx - gr * 0.6 + rnd() * gr * 1.2;
    ctx.globalAlpha = 0.55;
    brushStroke(ctx, quadPoints(x, gy + gr, x + (rnd() - 0.5) * gr * 0.4, gy, x + (rnd() - 0.5) * gr * 0.3, gy - gr), {
      width: gr * 0.07,
      color: "#16453a",
      w0: 0.9,
      w1: 0.5,
    });
    for (let k = 0; k < 3; k++) {
      brushStroke(
        ctx,
        quadPoints(x, gy - gr * 0.3 + k * gr * 0.42, x + gr * 0.26, gy - gr * 0.36 + k * gr * 0.42, x + gr * 0.44, gy - gr * 0.22 + k * gr * 0.42, 8),
        { width: gr * 0.045, color: "#1d5c46", w0: 0.2, w1: 0.8 }
      );
    }
  }
  ctx.restore();
  // 门洞石框：外圈厚石 + 内圈一道月光高光 + 门枕石
  ctx.save();
  ctx.strokeStyle = "#2b4d57";
  ctx.lineWidth = Math.max(4, gr * 0.16);
  ctx.beginPath();
  ctx.arc(gx, gy, gr * 1.08, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = rgba(PALETTE.mist, 0.34);
  ctx.lineWidth = Math.max(1.4, gr * 0.05);
  ctx.beginPath();
  ctx.arc(gx, gy, gr * 1.02, Math.PI * 1.1, Math.PI * 1.95);
  ctx.stroke();
  ctx.strokeStyle = rgba("#04121a", 0.7);
  ctx.lineWidth = Math.max(1.4, gr * 0.05);
  ctx.beginPath();
  ctx.arc(gx, gy, gr * 1.15, Math.PI * 0.06, Math.PI * 0.94);
  ctx.stroke();
  // 门枕石（圆洞落到墙脚的两块小石墩，把门「接」在地上）
  ctx.fillStyle = "#26434c";
  roundRect(ctx, gx - gr * 1.1, gy + gr * 0.94, gr * 0.5, gr * 0.22, 3);
  ctx.fill();
  roundRect(ctx, gx + gr * 0.6, gy + gr * 0.94, gr * 0.5, gr * 0.22, 3);
  ctx.fill();
  ctx.restore();
  // 砖缝：错落的浅色横线
  ctx.save();
  ctx.strokeStyle = rgba("#3b6270", 0.22);
  ctx.lineWidth = 1;
  const rowH = (S.h - wallTop) / 7;
  for (let i = 1; i < 7; i++) {
    const y = wallTop + i * rowH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S.w, y);
    ctx.stroke();
    for (let x = (i % 2) * tileW; x < S.w; x += tileW * 2.4) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + rowH);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 左上角斜探出一枝老梅：主枝由粗收细，三根小枝上下交错，末端簇花 */
function paintPlumBranch(ctx, S, rnd) {
  const bark = "#241a1e";
  const hi = "#3c2a2e";
  // 主枝：从左上画外斜插进来，一路变细
  brushStroke(
    ctx,
    quadPoints(-24, S.h * 0.005, S.w * 0.13, S.h * 0.08, S.w * 0.3, S.h * 0.19, 22),
    { width: S.h * 0.036, color: bark, w0: 1.35, w1: 0.22 }
  );
  // 主枝上的受光棱，让木头不是死黑一块
  brushStroke(
    ctx,
    quadPoints(-10, S.h * 0.012, S.w * 0.13, S.h * 0.072, S.w * 0.29, S.h * 0.178, 18),
    { width: S.h * 0.008, color: hi, w0: 1.1, w1: 0.2 }
  );
  const twigs = [
    { t: 0.26, dir: -1, len: 0.9 },
    { t: 0.52, dir: 1, len: 1.15 },
    { t: 0.78, dir: -1, len: 0.8 },
  ];
  for (const g of twigs) {
    const bx = -24 + S.w * 0.3 * g.t;
    const by = S.h * (0.005 + 0.185 * g.t * g.t + 0.05 * g.t);
    const ex = bx + S.w * 0.055 * g.len * (g.dir > 0 ? 1 : 0.7);
    const ey = by + S.h * 0.115 * g.len * g.dir;
    brushStroke(ctx, quadPoints(bx, by, bx + S.w * 0.02, by + S.h * 0.05 * g.dir, ex, ey, 12), {
      width: S.h * 0.016,
      color: bark,
      w0: 0.95,
      w1: 0.14,
    });
    // 花簇：枝端 3-4 朵，带两枚骨朵
    const n = 3 + (rnd() > 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const fx = ex + (rnd() - 0.5) * S.w * 0.05;
      const fy = ey + (rnd() - 0.5) * S.h * 0.055;
      blossom(ctx, fx, fy, S.h * (0.013 + rnd() * 0.008), k % 2 ? "#f7c2d6" : "#ffe3ee", rnd);
    }
    for (let k = 0; k < 2; k++) {
      const fx = bx + (ex - bx) * (0.3 + k * 0.28);
      const fy = by + (ey - by) * (0.3 + k * 0.28);
      ctx.fillStyle = "#c9557a";
      ctx.beginPath();
      ctx.ellipse(fx, fy, S.h * 0.007, S.h * 0.009, rnd(), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function blossom(ctx, x, y, r, color, rnd) {
  for (let i = 0; i < 5; i++) {
    petalShape(ctx, x, y, r * 1.6, r * 0.72, (i / 5) * Math.PI * 2 + (rnd ? rnd() * 0.4 : 0), { fill: color });
  }
  ctx.fillStyle = rgba(PALETTE.inkGold, 0.9);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
}

/** 底部水面：横向粼光 + 月亮的碎倒影 */
function paintPond(ctx, S, rnd) {
  const top = S.h * 0.88;
  const g = ctx.createLinearGradient(0, top, 0, S.h);
  g.addColorStop(0, "#0a2630");
  g.addColorStop(1, "#04121a");
  ctx.fillStyle = g;
  ctx.fillRect(0, top, S.w, S.h - top);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 46; i++) {
    const y = top + rnd() * (S.h - top);
    const x = rnd() * S.w;
    const w = 12 + rnd() * 90;
    ctx.strokeStyle = rgba(PALETTE.mist, 0.05 + rnd() * 0.09);
    ctx.lineWidth = 1 + rnd() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w / 2, y - 1.5, x + w, y);
    ctx.stroke();
  }
  // 月影：一竖条被水波切断的光
  for (let i = 0; i < 7; i++) {
    const y = top + 4 + i * (S.h - top) * 0.13;
    const w = S.w * (0.05 - i * 0.005);
    ctx.fillStyle = rgba(PALETTE.moon, 0.14 - i * 0.014);
    roundRect(ctx, S.w * 0.83 - w / 2 + (rnd() - 0.5) * 14, y, Math.max(6, w), 3.2, 1.6);
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 每帧的动态部分                                                      */
/* ------------------------------------------------------------------ */

/** 云带：随时间横移，边缘描月反光 */
export function drawClouds(ctx, S, timeMs) {
  const rnd = rng(hash("clouds"));
  const drift = (timeMs / 1000) * 0.006;
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const baseY = S.h * (0.06 + rnd() * 0.4);
    const speed = 0.4 + rnd() * 0.9;
    const w = S.w * (0.16 + rnd() * 0.2);
    const h = S.h * (0.022 + rnd() * 0.03);
    let x = ((rnd() * 1.4 + drift * speed) % 1.5) * S.w - w * 0.5;
    if (x > S.w + w) x -= S.w * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.bezierCurveTo(x + w * 0.22, baseY - h * 1.5, x + w * 0.55, baseY - h * 0.6, x + w * 0.78, baseY - h * 1.2);
    ctx.bezierCurveTo(x + w * 0.95, baseY - h * 0.4, x + w, baseY + h * 0.2, x + w * 0.86, baseY + h * 0.5);
    ctx.quadraticCurveTo(x + w * 0.4, baseY + h * 0.9, x, baseY);
    ctx.closePath();
    const g = ctx.createLinearGradient(x, baseY - h, x, baseY + h);
    g.addColorStop(0, rgba("#2a4f5e", 0.5));
    g.addColorStop(1, rgba("#0b2028", 0.62));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(PALETTE.moon, 0.16);
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

/** 檐下灯笼：一排暖光球，随呼吸变亮，并向下洒光锥 */
export function drawLanterns(ctx, S, timeMs, count = 5) {
  const rnd = rng(hash("lanterns"));
  const pulse = FX.ambient.lanternPulseMs;
  for (let i = 0; i < count; i++) {
    const x = S.w * (0.06 + (i + 0.5) * (0.88 / count)) + (rnd() - 0.5) * 24;
    const y = S.h * (0.62 + rnd() * 0.04);
    const r = S.h * (0.026 + rnd() * 0.012);
    const lit = 0.62 + 0.38 * Math.sin((timeMs / pulse) * Math.PI * 2 + i * 1.3);
    ctx.save();
    // 吊绳
    ctx.strokeStyle = rgba("#1a2c33", 0.9);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 3.4);
    ctx.lineTo(x, y - r * 1.1);
    ctx.stroke();
    // 光晕
    ctx.globalCompositeOperation = "lighter";
    const halo = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 5);
    halo.addColorStop(0, rgba(PALETTE.accent2, 0.3 * lit));
    halo.addColorStop(1, rgba(PALETTE.accent2, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // 灯身：上下两道箍的椭圆灯笼
    const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r * 1.3);
    body.addColorStop(0, lighten("#ff9d5c", 0.35 * lit));
    body.addColorStop(0.6, "#e2603f");
    body.addColorStop(1, "#7d2418");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 1.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba("#2b1108", 0.8);
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 1.18, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(x - r, y + k * r * 0.5);
      ctx.quadraticCurveTo(x, y + k * r * 0.5 + r * 0.16, x + r, y + k * r * 0.5);
      ctx.strokeStyle = rgba("#ffe6b0", 0.3 + 0.3 * lit);
      ctx.lineWidth = Math.max(0.7, r * 0.09);
      ctx.stroke();
    }
    // 穗
    ctx.strokeStyle = rgba(PALETTE.inkGold, 0.75);
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(x, y + r * 1.18);
    ctx.lineTo(x, y + r * 1.9);
    ctx.stroke();
  }
}

/** 氛围粒子：飘落的花瓣 + 上浮的光尘 */
export function drawAmbient(ctx, S, timeMs, rndSeed = 0) {
  const n = FX.ambient.petals;
  const m = FX.ambient.motes;
  const rnd = rng(hash("ambient" + rndSeed));
  ctx.save();
  for (let i = 0; i < n; i++) {
    const seedX = rnd();
    const speed = 0.014 + rnd() * 0.02;
    const sway = 0.04 + rnd() * 0.05;
    const t = (timeMs / 1000) * speed + i * 0.37;
    const y = ((t % 1) * (S.h + 60)) - 30;
    const x = ((seedX + Math.sin(t * 6.2 + i) * sway) % 1) * S.w;
    const rot = t * 3.4 + i;
    const size = S.h * (0.008 + rnd() * 0.008);
    ctx.globalAlpha = 0.5 + rnd() * 0.4;
    petalShape(ctx, x, y, size * 2.1, size, rot, { fill: i % 3 ? "#f7c2d6" : "#ffe3ee" });
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < m; i++) {
    const t = (timeMs / 1000) * (0.02 + rnd() * 0.03) + i * 0.11;
    const y = S.h - ((t % 1) * S.h);
    const x = rnd() * S.w + Math.sin(t * 5 + i) * 22;
    const r = 1 + rnd() * 2.6;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
    g.addColorStop(0, rgba(i % 4 ? PALETTE.mist : PALETTE.accent2, 0.5));
    g.addColorStop(1, rgba(PALETTE.mist, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 暗角（把注意力收到牌桌上） */
export function drawVignette(ctx, S) {
  if (!RENDER.vignette) return;
  const g = ctx.createRadialGradient(S.w * 0.48, S.h * 0.5, S.h * 0.28, S.w * 0.5, S.h * 0.52, S.w * 0.78);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(3,10,14,${RENDER.vignette})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S.w, S.h);
}

/** 一次性把背景画到目标 ctx（含静态层 + 暗角） */
export function paintBackdrop(ctx, S, timeMs = 0) {
  const layer = sceneLayer(S.w || STAGE.w, S.h || STAGE.h);
  ctx.drawImage(layer, 0, 0);
  drawClouds(ctx, S, timeMs);
  drawLanterns(ctx, S, timeMs);
  drawAmbient(ctx, S, timeMs);
  drawVignette(ctx, S);
}

export default paintBackdrop;
