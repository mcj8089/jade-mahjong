/**
 * JADE MAHJONG · 云玉麻将 · 牌桌几何
 * =====================================================================
 * 把「半格坐标 + 层号」换算成舞台上的牌面矩形，渲染与命中测试共用一份，
 * 保证「看到的牌」和「点得中的牌」永远同一块 —— 原作手感的关键。
 *
 * 立体感来自三件事：
 *   1. 每升高一层，牌往左上偏移 (layerDX, layerDY)；
 *   2. 牌有厚度，右下方挤出侧面；
 *   3. 整桌按包围盒等比缩放，窄窗口也不会切边。
 * =====================================================================
 */

import { TILE, BOARD, STAGE } from "../../config/game.config.js";

/** 布局的包围盒（半格单位） */
export function layoutBounds(slots) {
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
  return { minX, minY, maxX, maxY, layers };
}

/**
 * 计算一张牌桌的「视图」：缩放与平移。
 * @param {Array} slots
 * @param {{w:number,h:number}} stage  可用舞台区域（已经扣掉 HUD / 按钮列）
 */
export function makeView(slots, stage = STAGE) {
  const b = layoutBounds(slots);
  const unitX = TILE.face.w / 2;
  const unitY = TILE.face.h / 2;
  // 未缩放时整桌占多大（含层偏移与牌厚）
  const rawW = (b.maxX - b.minX) * unitX + Math.abs(TILE.layerDX) * (b.layers - 1) + TILE.depth;
  const rawH = (b.maxY - b.minY) * unitY + Math.abs(TILE.layerDY) * (b.layers - 1) + TILE.depth;
  const scale = Math.max(
    BOARD.scaleMin,
    Math.min(
      BOARD.scaleMax,
      Math.min((stage.w - 40) / rawW, (stage.h - 40) / rawH)
    )
  );
  const w = rawW * scale;
  const h = rawH * scale;
  return {
    scale,
    unitX: unitX * scale,
    unitY: unitY * scale,
    faceW: TILE.face.w * scale,
    faceH: TILE.face.h * scale,
    depth: TILE.depth * scale,
    layerDX: TILE.layerDX * scale,
    layerDY: TILE.layerDY * scale,
    /** 包围盒左上角在舞台上的位置（在可用区域内居中，再加棋盘偏移） */
    originX: (stage.x || 0) + (stage.w - w) / 2 + BOARD.offsetX,
    originY: (stage.y || 0) + (stage.h - h) / 2 + BOARD.offsetY,
    bounds: b,
    size: { w, h },
  };
}

/** 牌面矩形（舞台坐标，不含厚度） */
export function tileRect(view, tile) {
  const x =
    view.originX + (tile.gx - view.bounds.minX) * view.unitX + tile.z * view.layerDX;
  const y =
    view.originY + (tile.gy - view.bounds.minY) * view.unitY + tile.z * view.layerDY;
  return { x: Math.round(x), y: Math.round(y), w: view.faceW, h: view.faceH };
}

/** 含厚度的整张牌外接框（命中测试用） */
export function tileHitRect(view, tile) {
  const r = tileRect(view, tile);
  return { x: r.x, y: r.y, w: r.w + view.depth, h: r.h + view.depth };
}

/** 绘制顺序：先下后上、先远后近，同层按 y→x */
export function drawOrder(tiles) {
  return tiles
    .filter((t) => t.alive)
    .sort((a, b) => a.z - b.z || a.gy - b.gy || a.gx - b.gx);
}

/**
 * 命中测试：从最上面一张开始找，第一个框住点的就是该点的牌。
 * 绘制顺序反过来就是压盖顺序。
 */
export function pickTile(view, tiles, px, py) {
  const order = drawOrder(tiles).reverse();
  for (const t of order) {
    const r = tileHitRect(view, t);
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return t;
  }
  return null;
}

export default { makeView, tileRect, tileHitRect, drawOrder, pickTile, layoutBounds };
