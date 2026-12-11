/**
 * JADE MAHJONG · 云玉麻将 · 界面美术件
 * =====================================================================
 * DOM 负责文字与按钮（可访问性、多语言），这一层负责「看起来值钱」的部分：
 *   drawLogoMark    —— 玉璧徽记（开屏、菜单、分享卡片共用）
 *   drawLayoutThumb —— 布局缩略剪影（选牌局卡片里的那个小牌堆）
 *   drawMenuArt     —— 菜单页的装饰牌堆 + 飘落的花
 *   drawTileBadge   —— 教程里放大的单张牌（含指向它的手势环）
 * 全部画在舞台坐标系里，尺寸变了重画即可，没有位图依赖。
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
  keyFret,
  grainStreaks,
  petalShape,
  brushStroke,
  quadPoints,
} from "./utils.js";
import { tileSprite } from "./tiles.js";
import { layoutSlots } from "../../config/levels.js";
import { PALETTE, TILE, FX } from "../../config/game.config.js";

/* ------------------------------------------------------------------ */
/* 玉璧徽记                                                            */
/* ------------------------------------------------------------------ */

/**
 * 一枚玉环 + 一张立着的牌 + 一弯月：游戏自己的标志，
 * 出现在开屏、菜单标题旁与分享卡片右下角。
 * @param {number} r 环的外半径
 */
export function drawLogoMark(ctx, cx, cy, r, opt = {}) {
  const t = opt.time || 0;
  ctx.save();
  ctx.translate(cx, cy);
  // 背后的月盘
  const halo = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.9);
  halo.addColorStop(0, rgba(PALETTE.accent, 0.22));
  halo.addColorStop(1, rgba(PALETTE.accent, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
  ctx.fill();
  // 玉环：断开的两截，缺口朝右下（不是完整的圆环，避免像靶心）
  const ring = ctx.createLinearGradient(-r, -r, r, r);
  ring.addColorStop(0, lighten(PALETTE.tileSide, 0.35));
  ring.addColorStop(0.45, PALETTE.tileSide);
  ring.addColorStop(1, PALETTE.tileSideDeep);
  ctx.lineCap = "round";
  ctx.lineWidth = r * 0.2;
  ctx.strokeStyle = ring;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, -0.35, Math.PI * 1.42);
  ctx.stroke();
  ctx.lineWidth = r * 0.06;
  ctx.strokeStyle = rgba(PALETTE.tileRim, 0.75);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.79, -0.3, Math.PI * 1.4);
  ctx.stroke();
  // 中央一张立牌
  const tw = r * 0.78;
  const th = tw * (TILE.face.h / TILE.face.w);
  const spr = tileSprite({ kind: "dot", rank: 1 }, { w: tw, h: th, depth: tw * 0.16, state: "normal", ss: 2 });
  ctx.save();
  ctx.rotate(Math.sin(t / 1600) * 0.05);
  ctx.drawImage(spr, 0, 0, spr.width, spr.height, -tw * 0.58, -th * 0.62, tw * 1.16, th * 1.16);
  ctx.restore();
  // 三瓣绕环的花
  for (let i = 0; i < 3; i++) {
    const a = t / 2600 + (i / 3) * Math.PI * 2;
    const x = Math.cos(a) * r * 1.12;
    const y = Math.sin(a) * r * 1.12;
    petalShape(ctx, x, y, r * 0.24, r * 0.1, a + Math.PI / 2, { fill: i % 2 ? "#f7c2d6" : "#ffe3ee" });
  }
  // 底部一道铜牌托
  if (opt.plate !== false) {
    const pw = r * 1.7;
    roundRect(ctx, -pw / 2, r * 1.16, pw, r * 0.3, r * 0.12);
    const pg = ctx.createLinearGradient(0, r * 1.16, 0, r * 1.46);
    pg.addColorStop(0, lighten(PALETTE.bronze, 0.25));
    pg.addColorStop(1, darken(PALETTE.bronze, 0.4));
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = rgba(PALETTE.panelEdge, 0.8);
    ctx.lineWidth = Math.max(1, r * 0.03);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 布局缩略剪影                                                        */
/* ------------------------------------------------------------------ */

/**
 * 把一套布局画成「一叠牌的侧视剪影」，用在选牌局的卡片里。
 * 用半格坐标直接算等距投影，层越高越亮，一眼看得出难度形状。
 */
export function drawLayoutThumb(ctx, layout, box, opt = {}) {
  const slots = layoutSlots(layout);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let layers = 0;
  for (const s of slots) {
    minX = Math.min(minX, s.gx);
    minY = Math.min(minY, s.gy);
    maxX = Math.max(maxX, s.gx + 2);
    maxY = Math.max(maxY, s.gy + 2);
    layers = Math.max(layers, s.z + 1);
  }
  const uw = (box.w * 0.86) / (maxX - minX + layers * 0.5);
  const uh = (box.h * 0.8) / (maxY - minY + layers * 0.7);
  const u = Math.min(uw, uh);
  const ox = box.x + box.w / 2 - ((maxX - minX) * u) / 2;
  const oy = box.y + box.h / 2 - ((maxY - minY) * u) / 2 + u * layers * 0.18;
  const order = slots.slice().sort((a, b) => a.z - b.z || a.gy - b.gy || a.gx - b.gx);
  ctx.save();
  if (opt.shadow !== false) {
    ctx.fillStyle = "rgba(3,12,16,0.45)";
    ctx.beginPath();
    ctx.ellipse(box.x + box.w / 2, oy + (maxY - minY) * u + u * 1.2, (maxX - minX) * u * 0.62, u * 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of order) {
    const x = ox + (s.gx - minX) * u - s.z * u * 0.4;
    const y = oy + (s.gy - minY) * u * 1.05 - s.z * u * 0.78;
    const lift = s.z / Math.max(1, layers - 1);
    // 侧面（厚度）：越低的层越沉，整叠牌才有体积
    ctx.fillStyle = darken(PALETTE.tileSideDeep, 0.45 - lift * 0.2);
    roundRect(ctx, x, y + u * 0.62, u * 1.84, u * 1.5, u * 0.28);
    ctx.fill();
    // 牌面：从底层的墨玉渐变到顶层的瓷白
    const face = mix(darken(PALETTE.tileSide, 0.55), PALETTE.tileFace[0], 0.18 + lift * 0.82);
    const g = ctx.createLinearGradient(x, y, x, y + u * 1.6);
    g.addColorStop(0, lighten(face, 0.14));
    g.addColorStop(1, darken(face, 0.22));
    roundRect(ctx, x, y, u * 1.84, u * 1.5, u * 0.28);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(PALETTE.tileRim, 0.2 + lift * 0.4);
    ctx.lineWidth = Math.max(0.5, u * 0.09);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 菜单装饰：一叠斜放的牌 + 飘落的花                                     */
/* ------------------------------------------------------------------ */

/**
 * 菜单页右侧的装饰牌堆（不参与判定，只是把「麻将」这件事讲清楚）。
 * 三张牌错落成一小叠，最上面那张亮着选中边。
 */
export function drawMenuArt(ctx, cx, cy, scale, timeMs) {
  const faces = [
    { kind: "flower", rank: 1 },
    { kind: "bam", rank: 3 },
    { kind: "dot", rank: 5 },
  ];
  const w = TILE.face.w * scale;
  const h = TILE.face.h * scale;
  const depth = Math.max(3, TILE.depth * scale);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.12);
  faces.forEach((face, i) => {
    const off = (i - 1) * h * 0.22;
    const bob = Math.sin(timeMs / 900 + i * 1.1) * 4 * scale;
    const spr = tileSprite(face, { w, h, depth, state: i === 2 ? "select" : "normal", ss: 2 });
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.translate(i * w * 0.16, off + bob);
    ctx.drawImage(spr, 0, 0, spr.width, spr.height, -w / 2, -h / 2, w + depth, h + depth);
    ctx.restore();
  });
  ctx.restore();
  // 绕着牌堆飘的花
  const rnd = rng(hash("menu-petals"));
  for (let i = 0; i < 9; i++) {
    const a = (timeMs / (2600 + i * 320)) + i;
    const r = (0.5 + rnd() * 0.5) * w * 2.2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a * 0.8) * r * 0.6;
    ctx.save();
    ctx.globalAlpha = 0.5 + rnd() * 0.4;
    petalShape(ctx, x, y, 9 + rnd() * 8, 4 + rnd() * 4, a, { fill: i % 3 ? "#f7c2d6" : PALETTE.accent2 });
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* 教程用的单张牌 + 手势环                                              */
/* ------------------------------------------------------------------ */

/**
 * 教程卡片里的放大牌（带一圈呼吸的引导环与一只点按的手），
 * 引导动画是「允许优化」的部分，这里画得比原作更明白。
 */
export function drawTileBadge(ctx, face, cx, cy, w, timeMs, opt = {}) {
  const h = w * (TILE.face.h / TILE.face.w);
  const depth = Math.max(3, w * 0.16);
  const spr = tileSprite(face, { w, h, depth, state: opt.state || "select", ss: 2 });
  ctx.drawImage(spr, 0, 0, spr.width, spr.height, cx - w / 2, cy - h / 2, w + depth, h + depth);
  const t = ((timeMs % 1800) / 1800 + (opt.phase || 0)) % 1;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = rgba(opt.color || PALETTE.accent2, 0.75 * (1 - t));
  ctx.lineWidth = 3 * (1 - t) + 1;
  ctx.beginPath();
  ctx.arc(cx + w * 0.28, cy + h * 0.3, w * (0.2 + t * 0.55), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (opt.hand !== false) drawTapHand(ctx, cx + w * 0.3, cy + h * 0.34, w * 0.42, timeMs);
}

/** 一只点按的手势（原创造型：袖口 + 手指，不是火柴人线条） */
function drawTapHand(ctx, x, y, s, timeMs) {
  const t = (timeMs % 1800) / 1800;
  const press = Math.sin(Math.min(1, t * 2) * Math.PI) * s * 0.18;
  ctx.save();
  ctx.translate(x, y + press);
  ctx.rotate(-0.35);
  // 袖口
  roundRect(ctx, -s * 0.5, s * 0.42, s * 1.05, s * 0.62, s * 0.18);
  const sg = ctx.createLinearGradient(0, s * 0.42, 0, s * 1.04);
  sg.addColorStop(0, PALETTE.accent);
  sg.addColorStop(1, darken(PALETTE.tileSideDeep, 0.2));
  ctx.fillStyle = sg;
  ctx.fill();
  // 手背
  ctx.beginPath();
  ctx.moveTo(-s * 0.42, s * 0.5);
  ctx.bezierCurveTo(-s * 0.5, s * 0.02, -s * 0.1, -s * 0.18, s * 0.16, -s * 0.02);
  ctx.bezierCurveTo(s * 0.4, s * 0.12, s * 0.42, s * 0.5, s * 0.3, s * 0.62);
  ctx.closePath();
  const hg = ctx.createLinearGradient(0, -s * 0.2, 0, s * 0.6);
  hg.addColorStop(0, "#ffe6c8");
  hg.addColorStop(1, "#d9a379");
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.strokeStyle = rgba("#6a3f28", 0.5);
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.stroke();
  // 食指
  brushStroke(ctx, quadPoints(s * 0.12, s * 0.02, s * 0.2, -s * 0.42, s * 0.1, -s * 0.72, 12), {
    width: s * 0.3,
    color: "#ffdcb6",
    w0: 1.05,
    w1: 0.72,
    bulge: 0.06,
  });
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 面板与按钮（画在 canvas 上的那部分：结果面板的边框、进度环）          */
/* ------------------------------------------------------------------ */

/** 大漆面板：铜边 + 贝母内框 + 四角回纹，DOM 面板用 CSS，这块给 canvas 用 */
export function drawPanel(ctx, x, y, w, h, r, alpha = 0.9) {
  ctx.save();
  ctx.fillStyle = "rgba(3,12,16,0.5)";
  roundRect(ctx, x + 6, y + 10, w, h, r);
  ctx.fill();
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(x, y, x + w * 0.2, y + h);
  g.addColorStop(0, rgba(PALETTE.panel[0], alpha));
  g.addColorStop(0.55, rgba(mix(PALETTE.panel[0], PALETTE.panel[1], 0.6), alpha));
  g.addColorStop(1, rgba(PALETTE.panel[1], alpha));
  ctx.fillStyle = g;
  ctx.fill();
  /* 大漆绸纹：面板底不是纯色，斜向细密一层，边缘再压一道内影。
     没有它，一屏遮罩看上去就是「灰块上摆字」。 */
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  grainStreaks(ctx, x, y, w, h, {
    count: Math.max(22, Math.round((w * h) / 1500)),
    len: 0.3,
    width: 1.1,
    color: "#7fe9c8",
    alpha: 0.055,
    seed: "lacquer-weave",
  });
  grainStreaks(ctx, x, y, w, h, {
    count: Math.max(18, Math.round((w * h) / 2100)),
    len: 0.26,
    width: 1.4,
    color: "#02090d",
    alpha: 0.16,
    seed: "lacquer-shadow",
  });
  const sheen = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
  sheen.addColorStop(0, "rgba(255,255,255,0.07)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.12)");
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.strokeStyle = rgba(PALETTE.panelEdge, 0.8);
  ctx.lineWidth = 2.4;
  ctx.stroke();
  roundRect(ctx, x + 7, y + 7, w - 14, h - 14, Math.max(2, r * 0.8));
  ctx.strokeStyle = rgba(PALETTE.inlay, 0.24);
  ctx.lineWidth = 1;
  ctx.stroke();
  const cs = [
    [x + 12, y + 12, 1, 1],
    [x + w - 12, y + 12, -1, 1],
    [x + 12, y + h - 12, 1, -1],
    [x + w - 12, y + h - 12, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of cs) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    keyFret(ctx, 0, 0, 14, 14, rgba(PALETTE.panelEdge, 0.55), 1.5);
    ctx.restore();
  }
  ctx.restore();
}

/** 每日挑战的倒计时环（画在 HUD 里的一枚小圆环） */
export function drawTimerRing(ctx, cx, cy, r, ratio, warn) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = rgba("#0b1e26", 0.85);
  ctx.lineWidth = r * 0.34;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  const col = warn ? PALETTE.danger : PALETTE.accent;
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, lighten(col, 0.3));
  g.addColorStop(1, col);
  ctx.strokeStyle = g;
  ctx.lineWidth = r * 0.26;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, ratio)));
  ctx.stroke();
  ctx.restore();
}

/** 消对时飘到 HUD 上的花瓣计数（连击视觉反馈的一部分） */
export function drawStreakPips(ctx, x, y, count, max) {
  for (let i = 0; i < max; i++) {
    const on = i < count;
    const px = x + i * 14;
    ctx.save();
    ctx.globalAlpha = on ? 1 : 0.28;
    petalShape(ctx, px, y, FX.pop.risePx * 0.28, 5, -0.6, { fill: on ? PALETTE.accent2 : PALETTE.textDim });
    ctx.restore();
  }
}

export default { drawLogoMark, drawLayoutThumb, drawMenuArt, drawTileBadge, drawPanel, drawTimerRing, drawStreakPips };
