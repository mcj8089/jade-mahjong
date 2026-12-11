/**
 * JADE MAHJONG · 云玉麻将 · 牌体贴图工厂
 * =====================================================================
 * 一张牌 = 三层真实材质，而不是一张贴图加描边：
 *   1) 牌身：深翠玉的挤出侧面（右下两个面 + 背板），带来厚度；
 *   2) 瓷面：象牙白瓷板，顶亮底沉、边缘倒角、内壁一层青影；
 *   3) 图案：faces.js 的程序化牌面，压在瓷面的内框里。
 *
 * 全部离屏缓存：同一种面值 × 同一种尺寸只画一次，
 * 之后每帧只是 drawImage —— 144 张牌也能满帧。
 * =====================================================================
 */

import { roundRect, rgba, mix, lighten, darken, grainStreaks } from "./utils.js";
import { drawFaceArt } from "./faces.js";
import { PALETTE, TILE, RENDER } from "../../config/game.config.js";

/** state → 瓷面与边光的微调（表现层，不影响判定） */
const STATES = {
  normal: { tint: null, rim: 0.0, glow: 0.0, lift: 0 },
  free: { tint: null, rim: 0.18, glow: 0.06, lift: 0 },
  dim: { tint: "#5b6b74", rim: 0.0, glow: 0.0, lift: 0 },
  select: { tint: "#ffe7b0", rim: 0.9, glow: 0.5, lift: 1 },
  hint: { tint: "#b7f3dd", rim: 0.8, glow: 0.42, lift: 1 },
  peek: { tint: null, rim: 0.5, glow: 0.22, lift: 0 },
};

const cache = new Map();
const CACHE_LIMIT = 260;

/** 牌面图案的可画区域（内缩，留出瓷面边与倒角） */
export function faceBox(w, h) {
  const padX = w * 0.13;
  const padT = h * 0.1;
  const padB = h * 0.08;
  return { x: padX, y: padT, w: w - padX * 2, h: h - padT - padB };
}

/**
 * 生成（或取缓存）一张牌体 sprite。
 * @param {object} face   {kind, rank}
 * @param {object} opt    {w, h, depth, state, radius}
 * @returns {HTMLCanvasElement|OffscreenCanvas}
 */
export function tileSprite(face, opt = {}) {
  const w = Math.max(8, Math.round(opt.w || TILE.face.w));
  const h = Math.max(8, Math.round(opt.h || TILE.face.h));
  const depth = Math.max(1, Math.round(opt.depth == null ? TILE.depth : opt.depth));
  const state = STATES[opt.state] ? opt.state : "normal";
  const ss = Math.max(1, Math.round(opt.ss || RENDER.faceSupersample || 1));
  const key = `${face ? face.kind + face.rank : "blank"}|${w}x${h}|${depth}|${state}|${ss}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = makeSprite(Math.round((w + depth) * ss), Math.round((h + depth) * ss));
  const ctx = canvas.getContext("2d");
  ctx.scale(ss, ss);
  paintTile(ctx, face, { w, h, depth, state, radius: opt.radius });
  cache.set(key, canvas);
  if (cache.size > CACHE_LIMIT) {
    // 只保留最近一半，缩放切换时不会把内存吃穿
    const drop = Math.ceil(CACHE_LIMIT / 2);
    let i = 0;
    for (const k of cache.keys()) {
      cache.delete(k);
      if (++i >= drop) break;
    }
  }
  return canvas;
}

/** 单张牌的全部绘制步骤 */
export function paintTile(ctx, face, o) {
  const { w, h, depth } = o;
  const r = (o.radius == null ? TILE.radius : o.radius) * Math.min(w, h);
  const st = STATES[o.state] || STATES.normal;
  const faceTop = st.tint ? mix(PALETTE.tileFace[0], st.tint, 0.35) : PALETTE.tileFace[0];
  const faceMid = st.tint ? mix(PALETTE.tileFace[1], st.tint, 0.3) : PALETTE.tileFace[1];
  const faceLow = st.tint ? mix(PALETTE.tileFace[2], st.tint, 0.3) : PALETTE.tileFace[2];

  /* --- 1. 牌身：背板 + 右侧与底侧的挤出面 ------------------------- */
  ctx.save();
  // 背板（比正面更深，负责整张牌的剪影）
  roundRect(ctx, depth * 0.34, depth * 0.62, w, h, r);
  ctx.fillStyle = PALETTE.tileSideDeep;
  ctx.fill();
  // 侧面轮廓线：一摞牌叠在一起时「牌壁贴牌壁」会糊成一整块绿，
  // 给右侧面和底面各描一道暗边，每一层的台阶才有边界。
  const wallLine = rgba(PALETTE.tileShadow, 0.62);
  const wallW = Math.max(1, depth * 0.14);
  // 右侧面：从上到下由亮到暗，玉料受光
  const sideR = ctx.createLinearGradient(w, 0, w + depth, h);
  sideR.addColorStop(0, lighten(PALETTE.tileSide, 0.1));
  sideR.addColorStop(0.55, PALETTE.tileSide);
  sideR.addColorStop(1, darken(PALETTE.tileSide, 0.3));
  ctx.fillStyle = sideR;
  ctx.beginPath();
  ctx.moveTo(w - r * 0.2, h - r);
  ctx.quadraticCurveTo(w - r * 0.2, h, w + depth * 0.5, h + depth);
  ctx.lineTo(w + depth, h + depth);
  ctx.lineTo(w + depth, depth + r * 0.4);
  ctx.quadraticCurveTo(w + depth * 0.6, depth * 0.2, w, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = wallLine;
  ctx.lineWidth = wallW;
  ctx.stroke();
  // 底面
  const sideB = ctx.createLinearGradient(0, h, 0, h + depth);
  sideB.addColorStop(0, PALETTE.tileSide);
  sideB.addColorStop(1, darken(PALETTE.tileSideDeep, 0.2));
  ctx.fillStyle = sideB;
  ctx.beginPath();
  ctx.moveTo(r, h - r * 0.2);
  ctx.quadraticCurveTo(r * 0.4, h + depth * 0.2, depth * 0.5, h + depth);
  ctx.lineTo(w + depth * 0.5, h + depth);
  ctx.quadraticCurveTo(w - r * 0.2, h + depth * 0.1, w - r * 0.2, h - r);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = wallLine;
  ctx.lineWidth = wallW;
  ctx.stroke();
  // 玉料里的絮状纹理（几条浅线，避免侧面像纯色塑料）
  ctx.strokeStyle = rgba("#bfe9d6", 0.16);
  ctx.lineWidth = Math.max(0.6, depth * 0.1);
  for (let i = 0; i < 3; i++) {
    const t = 0.25 + i * 0.26;
    ctx.beginPath();
    ctx.moveTo(w + depth * 0.12, h * 0.1 + t * h * 0.9);
    ctx.quadraticCurveTo(w + depth * 0.7, h * (0.06 + t), w + depth * 0.2, h * (0.2 + t * 0.9));
    ctx.stroke();
  }
  ctx.restore();

  /* --- 2. 瓷面 --------------------------------------------------- */
  roundRect(ctx, 0, 0, w, h, r);
  const g = ctx.createLinearGradient(0, 0, w * 0.25, h);
  g.addColorStop(0, lighten(faceTop, 0.14));
  g.addColorStop(0.32, faceTop);
  g.addColorStop(0.72, faceMid);
  g.addColorStop(1, faceLow);
  ctx.fillStyle = g;
  ctx.fill();

  // 瓷面内壁的青影（牌面是个浅凹槽，不是平贴的纸）
  ctx.save();
  roundRect(ctx, 0, 0, w, h, r);
  ctx.clip();
  const inner = ctx.createRadialGradient(w * 0.5, h * 0.44, Math.min(w, h) * 0.1, w * 0.5, h * 0.5, Math.max(w, h) * 0.82);
  inner.addColorStop(0, "rgba(0,0,0,0)");
  inner.addColorStop(0.66, "rgba(0,0,0,0)");
  inner.addColorStop(1, rgba(PALETTE.tileSideDeep, 0.3));
  ctx.fillStyle = inner;
  ctx.fillRect(0, 0, w, h);
  // 冰裂纹：一暗一亮两遍交叉细纹，瓷面才不是「一块白」
  const grain = RENDER.faceGrain;
  grainStreaks(ctx, 0, 0, w, h, {
    count: grain.count,
    len: grain.len,
    width: Math.max(0.7, w * 0.02),
    color: PALETTE.tileSideDeep,
    alpha: grain.darkAlpha,
    seed: "crackle-dark",
  });
  grainStreaks(ctx, 0, 0, w, h, {
    count: grain.count,
    len: grain.len,
    width: Math.max(0.6, w * 0.016),
    color: "#ffffff",
    alpha: grain.lightAlpha,
    seed: "crackle-light",
  });
  // 左上角一道釉面反光
  ctx.strokeStyle = rgba("#ffffff", 0.5);
  ctx.lineWidth = Math.max(1, w * 0.035);
  ctx.beginPath();
  ctx.moveTo(r * 0.7, h * 0.26);
  ctx.quadraticCurveTo(r * 0.6, r * 0.6, h * 0.06 + w * 0.24, r * 0.5);
  ctx.stroke();
  ctx.restore();

  // 倒角：内一层亮边 + 外一层深边
  roundRect(ctx, 1.1, 1.1, w - 2.2, h - 2.2, r * 0.86);
  ctx.strokeStyle = rgba("#ffffff", 0.42);
  ctx.lineWidth = Math.max(0.8, w * 0.02);
  ctx.stroke();
  roundRect(ctx, 0.45, 0.45, w - 0.9, h - 0.9, r);
  ctx.strokeStyle = rgba(PALETTE.tileShadow, 0.5);
  ctx.lineWidth = Math.max(0.8, w * 0.022);
  ctx.stroke();

  /* --- 3. 图案 --------------------------------------------------- */
  if (face && face.kind) {
    ctx.save();
    roundRect(ctx, 0, 0, w, h, r);
    ctx.clip();
    drawFaceArt(ctx, face, faceBox(w, h));
    ctx.restore();
  }

  /* --- 4. 状态光（选中 / 提示 / 自由高亮）                          */
  if (st.rim > 0) {
    const color = o.state === "select" ? PALETTE.accent2 : o.state === "hint" ? PALETTE.accent : PALETTE.tileRim;
    roundRect(ctx, 1.4, 1.4, w - 2.8, h - 2.8, r * 0.8);
    ctx.strokeStyle = rgba(color, 0.28 + st.rim * 0.6);
    ctx.lineWidth = Math.max(1.2, w * 0.05);
    ctx.stroke();
  }
  if (st.glow > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(w / 2, h * 0.44, 0, w / 2, h * 0.44, Math.max(w, h) * 0.78);
    const color = o.state === "select" ? PALETTE.accent2 : PALETTE.accent;
    glow.addColorStop(0, rgba(color, st.glow * 0.5));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    roundRect(ctx, 0, 0, w, h, r);
    ctx.fill();
    ctx.restore();
  }
  if (o.state === "dim") {
    roundRect(ctx, 0, 0, w, h, r);
    ctx.fillStyle = rgba("#0d222b", 0.42);
    ctx.fill();
  }
}

/** 空牌位（牌被消掉后留在桌面上的凹槽，只在顶层露出来） */
const socketCache = new Map();
export function socketSprite(w, h, depth) {
  const key = `socket|${Math.round(w)}x${Math.round(h)}|${Math.round(depth)}`;
  if (socketCache.has(key)) return socketCache.get(key);
  const canvas = makeSprite(Math.round(w), Math.round(h));
  const ctx = canvas.getContext("2d");
  const r = TILE.radius * Math.min(w, h);
  roundRect(ctx, 0, 0, w, h, r);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, darken(PALETTE.panel[1], 0.15));
  g.addColorStop(1, lighten(PALETTE.panel[0], 0.04));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = rgba(PALETTE.panelEdge, 0.22);
  ctx.lineWidth = 1;
  ctx.stroke();
  socketCache.set(key, canvas);
  return canvas;
}

function makeSprite(w, h) {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** 供渲染器换算「当前缩放下牌该多大」 */
export function tileSize(view) {
  return {
    w: Math.round(TILE.face.w * view.scale),
    h: Math.round(TILE.face.h * view.scale),
    depth: Math.max(1, Math.round(TILE.depth * view.scale)),
    ss: RENDER.faceSupersample,
  };
}

export default tileSprite;
