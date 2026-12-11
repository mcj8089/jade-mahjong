/**
 * JADE MAHJONG · 云玉麻将 · 渲染合成
 * =====================================================================
 * 一帧的顺序：月夜背景 → 牌桌台座 → 牌（按 z→gy→gx，压盖关系与命中一致）
 * → 飞行中的牌 → 粒子 → 暗角。
 *
 * 牌本体来自 tiles.js 的离屏缓存（每种面值 × 每种尺寸只画一次），
 * 这里只负责「放在哪、抬多高、亮不亮、什么时候碎」。
 * 消除后的两张牌不会立刻消失：它们被搬进 flying 列表继续画到动画结束，
 * 所以画面和判定可以各走各的，互不等待。
 * =====================================================================
 */

import {
  rgba,
  roundRect,
  keyFret,
} from "./utils.js";
import { tileSprite, tileSize } from "./tiles.js";
import { makeView, tileRect, drawOrder } from "../game/geom.js";
import { Fx } from "./fx.js";
import { paintBackdrop, drawVignette } from "./scene.js";
import { STAGE, TILE, BOARD, PALETTE, FX, RENDER } from "../../config/game.config.js";

export class Renderer {
  constructor() {
    this.fx = new Fx();
    this.flying = [];
    this.shake = new Map();
    this.lift = new Map();
    this.time = 0;
    this.region = { x: 0, y: 86, w: STAGE.w, h: STAGE.h - 86 - 34 };
    this.view = null;
    /** 设置面板的两枚开关：碎裂特效 / 误点轻晃（不影响判定，只影响表现） */
    this.options = { effects: true, shake: true };
  }

  /* ---------------------------------------------------------------- */
  /* 几何                                                             */
  /* ---------------------------------------------------------------- */

  /** 换布局时重算视图（牌堆居中并自动缩放到可用区域） */
  setLayout(slots, region) {
    if (region) this.region = region;
    this.view = makeView(slots, this.region);
    return this.view;
  }

  get stageRect() {
    return { x: 0, y: 0, w: STAGE.w, h: STAGE.h };
  }

  /* ---------------------------------------------------------------- */
  /* 事件 → 动画                                                      */
  /* ---------------------------------------------------------------- */

  onEvent(ev) {
    switch (ev.type) {
      case "match": {
        const v = this.view;
        if (!v) break;
        const ra = tileRect(v, ev.a);
        const rb = tileRect(v, ev.b);
        this.flying.push(this._fly(ev.a, ra, rb), this._fly(ev.b, rb, ra));
        if (this.options.effects !== false) {
          this.fx.matchPair(ev.a, ev.b, ra, rb, ev.gained, ev.bonus);
        }
        break;
      }
      case "undo": {
        const v = this.view;
        if (!v) break;
        for (const t of [ev.a, ev.b]) {
          this.lift.set(t.id, FX.select.ms * 1.6);
        }
        if (this.options.effects !== false) {
          this.fx.ring(
            tileRect(v, ev.a).x + tileRect(v, ev.a).w / 2,
            tileRect(v, ev.a).y + tileRect(v, ev.a).h / 2,
            PALETTE.tileRim,
            420,
            TILE.face.w * v.scale * 1.8
          );
        }
        break;
      }
      case "reject":
        if (this.options.shake !== false) this.shake.set(ev.tile.id, FX.reject.ms);
        break;
      case "hint": {
        const v = this.view;
        if (!v) break;
        for (const t of ev.pair) {
          const r = tileRect(v, t);
          this.fx.ring(r.x + r.w / 2, r.y + r.h / 2, FX.hint.tint, FX.hint.ms * 0.6, r.w * 1.5);
        }
        break;
      }
      case "win": {
        if (this.options.effects === false) break;
        const v = this.view;
        this.fx.win(v ? v.originX + v.size.w / 2 : STAGE.w / 2, v ? v.originY + v.size.h / 2 : STAGE.h / 2);
        break;
      }
      case "start":
      case "menu":
        this.flying.length = 0;
        this.shake.clear();
        this.lift.clear();
        this.fx.clear();
        break;
    }
  }

  /** 一张牌消除时的飞行记录：飞向对方原来的位置 */
  _fly(tile, from, to) {
    return {
      tile,
      from,
      to,
      age: 0,
      life: FX.match.flyMs,
      spin: FX.match.spin * (from.x < to.x ? 1 : -1),
      w: to.w,
      h: to.h,
    };
  }

  /* ---------------------------------------------------------------- */
  /* 推进                                                             */
  /* ---------------------------------------------------------------- */

  update(dtMs) {
    this.time += dtMs;
    this.fx.update(dtMs);
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.age += dtMs;
      if (f.age >= f.life) this.flying.splice(i, 1);
    }
    tickMap(this.shake, dtMs);
    tickMap(this.lift, dtMs);
    return this;
  }

  /** 牌抬起的高度：选中/提示的静态抬升 + 撤销动画 + 提示呼吸 */
  liftOf(tile, state, view) {
    let lift = state === "select" ? FX.select.lift : state === "hint" ? FX.select.lift * 0.7 : 0;
    const extra = this.lift.get(tile.id);
    if (extra) lift += (extra / (FX.select.ms * 1.6)) * TILE.face.h * view.scale * 0.3;
    if (state === "hint") lift += Math.sin(tile.id * 0.7 + this.time / 240) * 1.6;
    return lift;
  }

  /* ---------------------------------------------------------------- */
  /* 一帧                                                             */
  /* ---------------------------------------------------------------- */

  /**
   * @param {CanvasRenderingContext2D} ctx  舞台坐标系（1280×720，已由各外部做好缩放）
   * @param {Game} game
   * @param {{guide?:boolean}} [opts] guide = 常驻高亮自由牌（设置项「自由牌微光」）
   */
  draw(ctx, game, opts = {}) {
    const v = this.view;
    paintBackdrop(ctx, STAGE, this.time);
    if (!v || !game || !game.board) return this;

    drawTable(ctx, v, this.time);

    const D = Object.assign({ toneMax: 0.2, toneInk: PALETTE.tileShadow, contact: 0.55, contactAlpha: 0.5, hover: true, hoverFree: PALETTE.tileRim, hoverLocked: PALETTE.bronze }, RENDER.depth || {});
    const selId = game.board.selected;
    const hintIds = game.hintPair ? [game.hintPair[0].id, game.hintPair[1].id] : null;
    const freeIds = freeIdSet(game.board);
    // 眼睛按下 / 已经清空 = 强高亮；平时按设置项给一层微光
    const forced = game.peek || game.status === "won";
    const dimmed = game.board.isStuck;
    const maxZ = v.bounds.layers - 1;
    const size = tileSize(v);
    /* 每张牌按层分好组：接触影只需要问「上一层有谁压着我」，不用整桌扫 */
    const byLayer = layerRects(v, game.board.tiles);

    for (const tile of drawOrder(game.board.tiles)) {
      const r = tileRect(v, tile);
      const state = pickState(tile, selId, hintIds, freeIds, forced, dimmed, opts.guide !== false);
      const liftAmt = this.liftOf(tile, state, v);
      const shakeAmt = this.shake.get(tile.id);
      const x = r.x + (shakeAmt ? Math.sin((shakeAmt / FX.reject.ms) * Math.PI * 6) * FX.reject.shakePx : 0);
      const y = r.y - liftAmt;
      drawShadow(ctx, x, y, r.w, r.h, liftAmt, v);
      const spr = tileSprite(tile.face, { w: size.w, h: size.h, depth: size.depth, state, ss: size.ss });
      ctx.drawImage(spr, 0, 0, spr.width, spr.height, x, y, size.w + size.depth, size.h + size.depth);

      /* 高度梯次：越深的层压得越暗（只在瓷面上，不溢出到邻牌） */
      const tone = maxZ > 0 ? D.toneMax * (maxZ - tile.z) / maxZ : 0;
      if (tone > 0.004) {
        facePath(ctx, x, y, size.w, size.h);
        ctx.fillStyle = rgba(D.toneInk, tone);
        ctx.fill();
      }
      /* 接触硬影：上层牌悬出来的那条边，在下层牌露出的那截面上压出一道暗带。
         这是「谁压着谁」最直接的线索，比渐变罩层干净得多。 */
      const above = tile.z < maxZ ? byLayer[tile.z + 1] : null;
      if (above) {
        const oc = occludersOf(tile, above);
        if (oc.length) {
          ctx.save();
          facePath(ctx, x, y, size.w, size.h);
          ctx.clip();
          paintContact(ctx, { x, y, w: size.w, h: size.h }, oc, v, D);
          ctx.restore();
        }
      }
      if (state === "free" || state === "peek") {
        // 眼睛按下 = 整圈高亮；平时只给顶边一道冷光 —— 满桌描边会把堆叠关系淹掉
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const rr = TILE.radius * size.w;
        ctx.strokeStyle = rgba(PALETTE.tileRim, state === "peek" ? 0.8 : 0.52);
        ctx.lineWidth = state === "peek" ? 2 : 1.7;
        ctx.beginPath();
        if (state === "peek") {
          roundRect(ctx, x + 1, y + 1, size.w - 1, size.h - 1, rr);
        } else {
          ctx.moveTo(x + 2, y + rr);
          ctx.quadraticCurveTo(x + 2, y + 2, x + rr, y + 2);
          ctx.lineTo(x + size.w - rr, y + 2);
          ctx.quadraticCurveTo(x + size.w - 2, y + 2, x + size.w - 2, y + rr);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    /* 悬停圈：桌面玩家最容易看错的是「这点下去点到的是哪一张」，
       所以命中框直接画出来 —— 青 = 拿得动，赭 = 还压着（判定不变）。 */
    if (D.hover && game.hover != null) {
      const tile = game.board.byId.get(game.hover);
      if (tile && tile.alive) {
        const r = tileRect(v, tile);
        const ok = freeIds.has(tile.id);
        ctx.save();
        ctx.strokeStyle = rgba(ok ? D.hoverFree : D.hoverLocked, ok ? 0.95 : 0.8);
        ctx.lineWidth = 2.4;
        roundRect(ctx, r.x - 2.5, r.y - 2.5, size.w + size.depth + 3, size.h + size.depth + 3, TILE.radius * size.w + 2);
        ctx.stroke();
        if (!ok) {
          ctx.strokeStyle = rgba(D.hoverLocked, 0.55);
          ctx.lineWidth = 1.4;
          roundRect(ctx, r.x - 5.5, r.y - 5.5, size.w + size.depth + 9, size.h + size.depth + 9, TILE.radius * size.w + 5);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 飞行中的牌：边飞边缩小、旋转，落到对方位置时正好被粒子接走
    for (const f of this.flying) {
      const t = f.age / f.life;
      const e = 1 - Math.pow(1 - t, 2);
      const x = f.from.x + (f.to.x - f.from.x) * e;
      const arc = Math.min(f.from.h, f.to.h) * 0.55;
      const y = f.from.y + (f.to.y - f.from.y) * e - Math.sin(Math.PI * t) * arc;
      const scale = 1 - 0.42 * t;
      const size = tileSize(v);
      const spr = tileSprite(f.tile.face, { w: size.w, h: size.h, depth: size.depth, state: "select", ss: size.ss });
      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.translate(x + size.w / 2, y + size.h / 2);
      ctx.rotate(f.spin * t * Math.PI);
      ctx.scale(scale, scale);
      ctx.drawImage(spr, 0, 0, spr.width, spr.height, -size.w / 2, -size.h / 2, size.w + size.depth, size.h + size.depth);
      ctx.restore();
    }

    this.fx.draw(ctx);
    drawVignette(ctx, STAGE);
    return this;
  }

  /** 只画牌桌区域（分享卡片与布局预览用，不带背景） */
  drawBoardOnly(ctx, game) {
    const v = this.view;
    if (!v || !game || !game.board) return this;
    const size = tileSize(v);
    const D = Object.assign({ toneMax: 0.2, toneInk: PALETTE.tileShadow, contact: 0.55, contactAlpha: 0.5 }, RENDER.depth || {});
    const maxZ = v.bounds.layers - 1;
    const byLayer = layerRects(v, game.board.tiles);
    for (const tile of drawOrder(game.board.tiles)) {
      const r = tileRect(v, tile);
      const spr = tileSprite(tile.face, { w: size.w, h: size.h, depth: size.depth, state: "free", ss: size.ss });
      ctx.drawImage(spr, 0, 0, spr.width, spr.height, r.x, r.y, size.w + size.depth, size.h + size.depth);
      // 预览缩略图同样带高度梯次与接触影，否则「看起来比实机平」
      const tone = maxZ > 0 ? D.toneMax * (maxZ - tile.z) / maxZ : 0;
      if (tone > 0.004) {
        facePath(ctx, r.x, r.y, size.w, size.h);
        ctx.fillStyle = rgba(D.toneInk, tone);
        ctx.fill();
      }
      const oc = occludersOf(tile, byLayer[tile.z + 1] || []);
      if (oc.length) {
        ctx.save();
        facePath(ctx, r.x, r.y, size.w, size.h);
        ctx.clip();
        paintContact(ctx, { x: r.x, y: r.y, w: size.w, h: size.h }, oc, v, D);
        ctx.restore();
      }
    }
    return this;
  }

  /** 单张牌的放大图（教程与分享卡片用） */
  static tileFace(face, w, h, state) {
    const ss = RENDER.faceSupersample;
    const depth = Math.max(2, w * 0.16);
    return tileSprite(face, { w, h, depth, state: state || "normal", ss });
  }
}

/* ------------------------------------------------------------------ */
/* 细节                                                              */
/* ------------------------------------------------------------------ */

function tickMap(map, dtMs) {
  for (const [k, v] of map) {
    const left = v - dtMs;
    if (left <= 0) map.delete(k);
    else map.set(k, left);
  }
}

function freeIdSet(board) {
  const s = new Set();
  for (const t of board.free()) s.add(t.id);
  return s;
}

/** 牌面轮廓路径（层压暗与接触影都只盖在瓷面内，绝不溢出到邻牌身上） */
function facePath(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, TILE.radius * Math.min(w, h));
  return ctx;
}

/** 把活牌按层分好组，接触影只需要问上一层，不用整桌两两比对 */
function layerRects(view, tiles) {
  const out = [];
  for (const t of tiles) {
    if (!t.alive) continue;
    (out[t.z] || (out[t.z] = [])).push({ tile: t, r: tileRect(view, t) });
  }
  return out;
}

/**
 * 哪些上层牌真的压着这张牌。交叠条件抄 rules.overlapsArea（半格整数比较），
 * 所以「看见的压盖」和「判定的压盖」不可能对不上。
 */
function occludersOf(tile, above) {
  const out = [];
  for (const o of above) {
    const u = o.tile;
    if (u.gx < tile.gx + 2 && tile.gx < u.gx + 2 && u.gy < tile.gy + 2 && tile.gy < u.gy + 2) out.push(o.r);
  }
  return out;
}

/** 上层轮廓往背光方向挪 contact 个层步长，与这张牌的面求交 → 一道硬边暗带 + 一圈淡外溢 */
function paintContact(ctx, rect, occluders, view, D) {
  const sx = -view.layerDX * D.contact;
  const sy = -view.layerDY * D.contact;
  for (const o of occluders) {
    clipFill(ctx, rect, o.x + sx * 2.4, o.y + sy * 2.4, o.w, o.h, D.toneInk, D.contactAlpha * 0.34);
    clipFill(ctx, rect, o.x + sx, o.y + sy, o.w, o.h, D.toneInk, D.contactAlpha);
  }
}

function clipFill(ctx, r, x, y, w, h, ink, alpha) {
  const x0 = Math.max(r.x, x);
  const y0 = Math.max(r.y, y);
  const x1 = Math.min(r.x + r.w, x + w);
  const y1 = Math.min(r.y + r.h, y + h);
  if (x1 - x0 < 0.6 || y1 - y0 < 0.6) return;
  ctx.fillStyle = rgba(ink, alpha);
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

function pickState(tile, selId, hintIds, freeIds, forced, dimmed, guide) {
  if (selId === tile.id) return "select";
  if (hintIds && hintIds.indexOf(tile.id) >= 0) return "hint";
  if (dimmed) return "dim";
  if (!freeIds.has(tile.id)) return "normal";
  if (forced) return "peek";
  return guide ? "free" : "normal";
}

/** 牌落在台面上的软阴影：抬得越高越淡越大（渐变实现，不用 ctx.filter） */
function drawShadow(ctx, x, y, w, h, lift, view) {
  const a = Math.max(0.08, BOARD.shadow.alpha - lift * 0.012);
  const cx = x + w / 2 + view.depth * 0.4;
  const cy = y + h + view.depth * 0.3;
  const rw = w * 0.62;
  const rh = h * 0.2 + lift * 0.16;
  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rw);
  g.addColorStop(0, rgba(PALETTE.tileShadow, a));
  g.addColorStop(0.6, rgba(PALETTE.tileShadow, a * 0.5));
  g.addColorStop(1, rgba(PALETTE.tileShadow, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rw, Math.max(3, rh), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 牌桌台座：一方大漆台面，四角铜包角 + 回纹边 + 台面反光。
 * 牌堆不是浮在背景上，而是压在这块台面上 —— 空间感的关键。
 */
function drawTable(ctx, view, timeMs) {
  const pad = Math.max(26, 34 * view.scale);
  const x = view.originX - pad;
  const y = view.originY - pad;
  const w = view.size.w + pad * 2;
  const h = view.size.h + pad * 2;
  const r = Math.min(w, h) * 0.09;
  ctx.save();
  // 落地影（一圈向外淡出的软影，比 blur filter 便宜得多）
  const sg0 = ctx.createRadialGradient(x + w / 2, y + h * 0.56, Math.min(w, h) * 0.24, x + w / 2, y + h * 0.56, Math.max(w, h) * 0.72);
  sg0.addColorStop(0, "rgba(2,8,12,0.62)");
  sg0.addColorStop(0.72, "rgba(2,8,12,0.34)");
  sg0.addColorStop(1, "rgba(2,8,12,0)");
  ctx.fillStyle = sg0;
  roundRect(ctx, x - 12, y + 6, w + 24, h + 22, r * 1.1);
  ctx.fill();
  // 台面
  const g = ctx.createLinearGradient(x, y, x + w * 0.2, y + h);
  g.addColorStop(0, "#194050");
  g.addColorStop(0.42, PALETTE.panel[0]);
  g.addColorStop(1, PALETTE.panel[1]);
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = g;
  ctx.fill();
  // 台面木纹（大漆下的暗纹：一层 fbm 感的弧线）
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.strokeStyle = rgba(PALETTE.mist, 0.05);
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const yy = y + (h * i) / 26;
    ctx.beginPath();
    ctx.moveTo(x, yy);
    ctx.bezierCurveTo(x + w * 0.3, yy - 9 + (i % 3) * 7, x + w * 0.7, yy + 9 - (i % 4) * 5, x + w, yy);
    ctx.stroke();
  }
  // 一道扫过的月反光
  const sweep = ((timeMs / 9000) % 1) * (w + h) - h;
  const sg = ctx.createLinearGradient(x + sweep - w * 0.25, y, x + sweep + w * 0.25, y + h);
  sg.addColorStop(0, rgba(PALETTE.moon, 0));
  sg.addColorStop(0.5, rgba(PALETTE.moon, 0.07));
  sg.addColorStop(1, rgba(PALETTE.moon, 0));
  ctx.fillStyle = sg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  // 铜边 + 四角回纹
  roundRect(ctx, x + 1.5, y + 1.5, w - 3, h - 3, r * 0.94);
  ctx.strokeStyle = rgba(PALETTE.panelEdge, 0.75);
  ctx.lineWidth = 2.2;
  ctx.stroke();
  roundRect(ctx, x + 7, y + 7, w - 14, h - 14, r * 0.86);
  ctx.strokeStyle = rgba(PALETTE.bronze, 0.35);
  ctx.lineWidth = 1;
  ctx.stroke();
  const corners = [
    [x + 12, y + 12, 1, 1],
    [x + w - 12, y + 12, -1, 1],
    [x + 12, y + h - 12, 1, -1],
    [x + w - 12, y + h - 12, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    keyFret(ctx, 0, 0, 16, 16, rgba(PALETTE.panelEdge, 0.6), 1.6);
    ctx.restore();
  }
  ctx.restore();
}

/** 牌面图案预览（给教程卡片与布局卡用：只画瓷面 + 图案，不画牌身） */
export function drawFacePlate(ctx, face, x, y, w, h) {
  const spr = tileSprite(face, { w, h, depth: Math.max(2, w * 0.12), state: "normal" });
  ctx.drawImage(spr, 0, 0, spr.width, spr.height, x, y, w * 1.12, h * 1.12);
}

export default Renderer;
