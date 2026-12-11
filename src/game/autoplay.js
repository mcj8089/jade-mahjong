/**
 * JADE MAHJONG · 云玉麻将 · 自动演示
 * =====================================================================
 * 两个用途，都不影响真人对局：
 *   1. 菜单背景：牌桌自己慢慢消，看起来像有人在玩；
 *   2. GIF / 截图录制：喂固定步长就能得到确定的一段对局。
 *
 * 走的是真实点击路径（先点第一张 = 选中，再点第二张 = 配对），
 * 所以录出来的画面和手点完全一致，不会出现「演示专属」的画法。
 * 顺序取自 board.solution（保证可解的发牌顺序），因此永远能消到空桌，
 * 空桌后自动换一副新牌继续循环。
 * =====================================================================
 */

import { makeRng, hashSeed } from "./deck.js";

export class Autoplay {
  /**
   * @param {object} deps { game, stepMs?, paceJitter?, seed? }
   */
  constructor(deps = {}) {
    this.game = deps.game;
    this.stepMs = deps.stepMs || 820;
    this.jitter = deps.paceJitter == null ? 0.22 : deps.paceJitter;
    this.rng = makeRng(hashSeed(deps.seed || "autoplay"));
    this.running = false;
    this.timer = 0;
    this.interval = this.stepMs;
    this.phase = 0;
    this.solutionIndex = 0;
  }

  /**
   * 开始演示。
   * @param {object} opts { layoutId?, seed?, mode? }
   */
  start(opts = {}) {
    if (!this.game) return this;
    this.game.start({ mode: opts.mode || "zen", layoutId: opts.layoutId, seed: opts.seed });
    this.solutionIndex = 0;
    this.phase = 0;
    this.timer = 0;
    this.running = true;
    return this;
  }

  stop() {
    this.running = false;
    return this;
  }

  /** 下一步要点的牌（按解法顺序取还没消的那张） */
  nextTile() {
    const board = this.game.board;
    if (!board) return null;
    const sol = board.solution;
    while (this.solutionIndex < sol.length) {
      const t = board.byId.get(sol[this.solutionIndex]);
      this.solutionIndex++;
      if (t && t.alive) return t;
    }
    return null;
  }

  /**
   * 推进演示时钟。dtMs 用逻辑毫秒（无头录像自己喂，帧间隔固定）。
   * 一个 interval 走一次点击：奇偶交替 = 先选中、再配对。
   */
  update(dtMs) {
    if (!this.running || !this.game || this.game.status !== "playing") return false;
    this.timer += dtMs;
    if (this.timer < this.interval) return false;
    this.timer = 0;
    const next = this.nextTile();
    if (!next) {
      this.respawn();
      return true;
    }
    this.game.tap(next);
    this.phase ^= 1;
    // 配成一对后稍停久一点，让碎裂特效看得见
    this.interval = Math.round(this.stepMs * (this.phase ? 1.35 + this.rng() * this.jitter : 0.72));
    return true;
  }

  /** 消完（或极小概率卡住）就换一副新牌，菜单永远有东西在动 */
  respawn() {
    const layout = this.game.layout;
    const seed = `demo:${layout.id}:${Math.floor(this.rng() * 1e9)}`;
    const mode = this.game.mode;
    this.game.start({ mode, layoutId: layout.id, seed });
    this.solutionIndex = 0;
    this.phase = 0;
    this.interval = this.stepMs;
  }
}

export default Autoplay;
