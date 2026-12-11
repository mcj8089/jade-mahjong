/**
 * JADE MAHJONG · 云玉麻将 · 牌桌状态机
 * =====================================================================
 * 只管「桌上现在有什么牌、点了会怎样」，不算分、不出声、不画东西。
 * 每次点击返回一个事件数组，交给 game.js 去计分 / 播音 / 放特效。
 *
 * 交互与原作一致：
 *   - 点一张自由牌 → 选中（再点同一张 = 取消）
 *   - 点第二张自由牌：能配 → 双双消除；不能配 → 换成新点的这张
 *   - 点非自由牌 → 拒绝反馈（轻晃），不改变选中
 *   - 撤销：把最后消除的一对放回原位，可连按到底
 * =====================================================================
 */

import { layoutSlots } from "../../config/levels.js";
import { dealSolvable, makeRng, hashSeed } from "./deck.js";
import { freeTiles, isFree, matches, openPairs, openPairCount, aliveCount, findHint } from "./rules.js";

export class Board {
  constructor(layout, seedText = "zen") {
    this.layout = layout;
    this.slots = layoutSlots(layout);
    this.reset(seedText);
  }

  /** 重新发牌；同一 seedText 必然同一副牌（每日挑战靠这个保证全球同局） */
  reset(seedText) {
    this.seedText = String(seedText);
    this.history = [];
    this.selected = null;
    let attempt = 0;
    let dealt = null;
    while (!dealt && attempt++ < 12) {
      const rng = makeRng(hashSeed(this.seedText + "#" + attempt));
      dealt = dealSolvable(this.slots, rng, freeTiles);
    }
    if (!dealt) throw new Error("发牌失败：" + this.layout.id);
    this.tiles = dealt.tiles;
    this.byId = new Map(this.tiles.map((t) => [t.id, t]));
    this.solution = dealt.solution;
    this.moves = 0;
    return this;
  }

  free() {
    return freeTiles(this.tiles);
  }

  isFree(tile) {
    return isFree(tile, this.tiles);
  }

  openPairs() {
    return openPairs(this.tiles);
  }

  get openCount() {
    return openPairCount(this.tiles);
  }

  get remaining() {
    return aliveCount(this.tiles);
  }

  get isWin() {
    return this.remaining === 0;
  }

  /** 死局：桌上还有牌，但一对都配不出来 */
  get isStuck() {
    return this.remaining > 0 && this.openCount === 0;
  }

  hint(rng) {
    return findHint(this.tiles, rng);
  }

  /**
   * 当前选中的牌对象（可能为 null）。
   * 注意 selected 是牌 id，而 id 可以是 0 —— 只能用 == null 判空，
   * 写成三元取真假会把 0 号牌当成「没选中」，第一张牌就配不动了。
   */
  get selection() {
    return this.selected == null ? null : this.byId.get(this.selected) || null;
  }

  /**
   * 点击一张牌。返回事件数组，game.js 按顺序消费。
   * @param {object|null} tile 命中的牌（null = 点空）
   */
  tap(tile) {
    if (!tile) {
      if (this.selected == null) return [];
      const prev = this.selection;
      this.selected = null;
      return [{ type: "deselect", tile: prev }];
    }
    if (!this.isFree(tile)) {
      return [{ type: "reject", tile }];
    }
    if (this.selected === tile.id) {
      this.selected = null;
      return [{ type: "deselect", tile }];
    }
    const prev = this.selection;
    if (prev && matches(prev, tile)) {
      const evs = this.removePair(prev, tile);
      return evs;
    }
    this.selected = tile.id;
    const evs = [];
    if (prev) evs.push({ type: "deselect", tile: prev });
    evs.push({ type: "select", tile });
    return evs;
  }

  /** 真正消除一对：改状态 + 记历史 + 出事件 */
  removePair(a, b) {
    a.alive = false;
    b.alive = false;
    this.selected = null;
    this.moves++;
    this.history.push({ a: a.id, b: b.id, at: Date.now() });
    const bonus = a.face.kind === "flower" || a.face.kind === "season";
    return [
      {
        type: "match",
        a,
        b,
        bonus,
        group: a.face.group,
        remaining: this.remaining,
        open: this.openCount,
      },
    ];
  }

  /** 撤销一步；没有可撤销时返回 false */
  undo() {
    const last = this.history.pop();
    if (!last) return null;
    const a = this.byId.get(last.a);
    const b = this.byId.get(last.b);
    a.alive = true;
    b.alive = true;
    this.selected = null;
    this.moves = Math.max(0, this.moves - 1);
    return { type: "undo", a, b };
  }

  /** 直接按解法顺序走一步（自动演示 / GIF 录制用，不参与正常对局） */
  playSolutionStep() {
    if (this.isWin) return null;
    const next = [];
    for (let i = 0; i + 1 < this.solution.length; i += 2) {
      const a = this.byId.get(this.solution[i]);
      const b = this.byId.get(this.solution[i + 1]);
      if (a.alive && b.alive && this.isFree(a) && this.isFree(b) && matches(a, b)) {
        next.push(a, b);
        break;
      }
    }
    if (!next.length) return null;
    return this.removePair(next[0], next[1]);
  }

  /** 存档快照（单局续玩） */
  snapshot() {
    return {
      layout: this.layout.id,
      seed: this.seedText,
      removed: this.tiles.filter((t) => !t.alive).map((t) => t.id),
      moves: this.moves,
    };
  }

  /** 从存档恢复：重发同一副牌，再把存档里已消除的牌拿掉 */
  restore(snap) {
    this.reset(snap.seed);
    for (const id of snap.removed || []) {
      const t = this.byId.get(id);
      if (t) t.alive = false;
    }
    this.moves = snap.moves || 0;
    this.history = [];
    return this;
  }
}

export default Board;
