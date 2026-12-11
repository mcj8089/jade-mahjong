/**
 * JADE MAHJONG · 云玉麻将 · 输入层
 * =====================================================================
 * 原作只有鼠标点牌 + 几个圆钮，没有键盘操作，所以这里也只把「点」做实：
 *   屏幕坐标 → 舞台坐标 → 命中最上面那张牌 → 交给 game.tap()。
 * 命中框用 geom.tileHitRect（含牌厚），保证点到的就是画出来的那块。
 *
 * 移动端：Pointer Events 统一处理，命中框额外撑大 INPUT.touchPadPx，
 * 手指比鼠标粗，但判定仍然是同一张牌 —— 不改玩法，只改容差。
 *
 * 桌面悬停：pointermove 只做一次拾取，把「这点下去拿到的是哪张」交给
 * 渲染器圈出来并切换光标样式。它不产生事件、不计入撤销、不动判定，
 * 所以原作的手感一点没变，只是不再让人点错层。
 *
 * 键盘只是快捷键（提示/撤销/眼睛/返回），不提供用键盘选牌的路径，
 * 以免出现原作没有的操作方式。
 *
 * 遮罩（设置/暂停/结算/引导）打开时 isBlocked() 为真，牌桌一律不接点：
 * CSS 的 visibility 过渡有 260ms 空窗，只靠它挡不住这期间的点击。
 * =====================================================================
 */

import { INPUT, STAGE } from "../../config/game.config.js";
import { pickTile, tileHitRect } from "./geom.js";
import { STATUS } from "./game.js";

export class InputController {
  /**
   * @param {object} deps
   *   canvas    HTMLCanvasElement
   *   game      Game 实例
   *   getView   () => view | null   当前牌桌几何
   *   getTransform () => {k, ox, oy} 舞台→画布的等比映射
   *   isBlocked () => boolean       遮罩开着时牌桌一律不接点
   *   hotkeys   { hint?, undo?, peek?, back?, start? } 回调表（可选）
   */
  constructor(deps) {
    this.canvas = deps.canvas;
    this.game = deps.game;
    this.getView = deps.getView || (() => null);
    this.getTransform = deps.getTransform || (() => ({ k: 1, ox: 0, oy: 0 }));
    this.isBlocked = deps.isBlocked || (() => false);
    this.hotkeys = deps.hotkeys || {};
    this.enabled = true;
    /** 触屏时把按钮列/圆钮放大用的标记，UI 可以读它 */
    this.touch = false;
    /** 当前悬停命中的牌 id（渲染器读它画命中圈；null = 指针不在牌上） */
    this.hoverId = null;
    this._bound = {};
  }

  attach() {
    const c = this.canvas;
    if (!c) return this;
    this._bound.pointerdown = (e) => this.onPointerDown(e);
    this._bound.pointerup = (e) => this.onPointerUp(e);
    this._bound.pointermove = (e) => this.onPointerMove(e);
    this._bound.pointerleave = () => this.setHover(null);
    this._bound.keydown = (e) => this.onKeyDown(e);
    this._bound.contextmenu = (e) => e.preventDefault();
    c.addEventListener("pointerdown", this._bound.pointerdown);
    // 用 pointerup 而不是 click：手指抬起才算点中，滑走可以取消，手感更接近原作
    c.addEventListener("pointerup", this._bound.pointerup);
    // 悬停只是「把点到的是哪一张先圈出来」，不产生任何对局行为
    c.addEventListener("pointermove", this._bound.pointermove);
    c.addEventListener("pointerleave", this._bound.pointerleave);
    c.addEventListener("contextmenu", this._bound.contextmenu);
    window.addEventListener("keydown", this._bound.keydown);
    return this;
  }

  detach() {
    const c = this.canvas;
    if (c) {
      c.removeEventListener("pointerdown", this._bound.pointerdown);
      c.removeEventListener("pointerup", this._bound.pointerup);
      c.removeEventListener("pointermove", this._bound.pointermove);
      c.removeEventListener("pointerleave", this._bound.pointerleave);
      c.removeEventListener("contextmenu", this._bound.contextmenu);
      c.style.cursor = "";
    }
    window.removeEventListener("keydown", this._bound.keydown);
    this._bound = {};
    return this;
  }

  /** 屏幕坐标 → 舞台逻辑坐标（画布是等比缩放的，所以减偏移再除系数） */
  toStage(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    const t = this.getTransform();
    const px = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const py = ((clientY - rect.top) / rect.height) * this.canvas.height;
    return { x: (px - t.ox) / t.k, y: (py - t.oy) / t.k };
  }

  onPointerDown(e) {
    if (this.isBlocked()) { this._downAt = null; return; }
    if (e.pointerType === "touch") this.touch = true;
    this._downAt = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }

  onPointerUp(e) {
    if (!this.enabled || this.isBlocked()) return;
    const down = this._downAt;
    this._downAt = null;
    if (!down || down.id !== e.pointerId) return;
    // 按住拖动超过一个牌宽的位移 = 想划走，不算点牌
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved > INPUT.touchPadPx * 3) return;
    if (e.pointerType === "touch") this.touch = true;
    const p = this.toStage(e.clientX, e.clientY);
    this.hit(p.x, p.y);
  }

  /**
   * 桌面悬停：把「这一点下去会拿到哪张牌」提前圈出来，专治层级看错。
   * 只读几何、只写一个 hover id，对局状态与判定一律不碰。
   */
  onPointerMove(e) {
    if (e.pointerType !== "mouse") return;
    const view = this.getView();
    const board = this.game && this.game.board;
    if (!this.enabled || this.isBlocked() || !view || !board || this.game.status !== STATUS.playing) {
      this.setHover(null);
      return;
    }
    const p = this.toStage(e.clientX, e.clientY);
    this.setHover(pickTile(view, board.tiles, p.x, p.y));
  }

  /** 记下游标所在的牌，并顺手把光标换成「拿得动 / 还压着」 */
  setHover(tile) {
    const board = this.game && this.game.board;
    const id = tile && tile.alive ? tile.id : null;
    this.hoverId = id;
    if (this.game && this.game.setHover) this.game.setHover(id);
    if (this.canvas) {
      this.canvas.style.cursor = id == null ? "" : (board && board.isFree(tile) ? "pointer" : "not-allowed");
    }
  }

  /**
   * 命中一张牌并点击。
   * 先按精确框找；触屏找不到时再用放大框找一次（手指容错）。
   * @returns {object|null} 命中的牌（null = 点空，会取消当前选中）
   */
  hit(x, y) {
    const view = this.getView();
    if (!view || !this.game || !this.game.board) return null;
    const tiles = this.game.board.tiles;
    let tile = pickTile(view, tiles, x, y);
    if (!tile && this.touch) tile = pickWithPad(view, tiles, x, y, INPUT.touchPadPx);
    this.game.tap(tile);
    return tile;
  }

  onKeyDown(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const map = {
      h: "hint",
      u: "undo",
      p: "peek",
      escape: "back",
      enter: "start",
    };
    const key = map[String(e.key).toLowerCase()];
    if (!key) return;
    const fn = this.hotkeys[key];
    if (!fn) return;
    e.preventDefault();
    fn(e);
  }

  /** 舞台坐标是否落在牌堆之外（点空白 = 取消选中，已由 game.tap(null) 处理） */
  isOnStage(x, y) {
    return x >= 0 && y >= 0 && x <= STAGE.w && y <= STAGE.h;
  }
}

/** 放大命中框的兜底拾取：只用于触屏容错，判定结果仍是同一张牌 */
function pickWithPad(view, tiles, x, y, pad) {
  const order = [];
  for (const t of tiles) if (t.alive) order.push(t);
  order.sort((a, b) => b.z - a.z || b.gy - a.gy || b.gx - a.gx);
  for (const t of order) {
    const r = tileHitRect(view, t);
    if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) {
      return t;
    }
  }
  return null;
}

export default InputController;
