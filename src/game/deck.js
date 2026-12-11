/**
 * JADE MAHJONG · 云玉麻将 · 牌堆与发牌
 * =====================================================================
 * 一副牌固定 144 张：
 *   筒 1-9 / 条 1-9 / 万 1-9 各 4 张 = 108
 *   风（東南西北）×4 = 16，三元（中發白）×4 = 12   → 136
 *   花牌 4 张（梅兰菊竹，互配）+ 季牌 4 张（春夏秋冬，互配） → 144
 *
 * 发牌用「反向消除」：从满桌开始，每次在**当前自由**的牌位里取两张，
 * 塞进同一对牌值，然后把它们从桌上拿走。这样倒过来就是「按同一顺序配对着
 * 拿掉」的一条完整解法，所以每一局必然可解 —— 不会出现发完就死的牌桌。
 * =====================================================================
 */

import { SUITS } from "../../config/game.config.js";

/** 32 位整数散列，用来把「日期 / 关卡 id」变成稳定种子 */
export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32：够快、够均匀、可复现（每日挑战要求同一天同牌桌） */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates（用注入的 rng，保证同种子同结果） */
export function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 造出 72 对牌值（144 张）。
 * 常规牌每种 4 张 → 两对；花牌四张 / 季牌四张各自同组，两两成对。
 * 配对只看 group，所以花牌的四张可以任意互配。
 */
export function buildPairs() {
  const pairs = [];
  const bonus = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= suit.ranks; rank++) {
      const face = { kind: suit.kind, rank, group: suit.group(rank) };
      if (suit.copies > 1) {
        for (let k = 0; k < suit.copies / 2; k++) pairs.push([face, face]);
      } else {
        bonus.push(face);
      }
    }
  }
  const byGroup = new Map();
  for (const f of bonus) {
    const list = byGroup.get(f.group) || [];
    list.push(f);
    byGroup.set(f.group, list);
  }
  for (const list of byGroup.values()) {
    for (let i = 0; i + 1 < list.length; i += 2) pairs.push([list[i], list[i + 1]]);
  }
  return pairs;
}

/** 完整 144 张的牌值池（按对取用） */
export function deckPairPool(rng) {
  return shuffle(buildPairs(), rng);
}

/**
 * 把 72 对牌塞进牌位。
 * @param {Array<{gx:number,gy:number,z:number}>} slots  必须正好 144 个
 * @param {()=>number} rng
 * @param {(tiles:Array)=>Array<number>} freePicker  由 rules.js 提供：返回当前自由牌
 * @returns {{tiles:Array, solution:number[]}|null}  solution 是一条完整解法的取牌顺序
 */
export function dealSolvable(slots, rng, freePicker) {
  const pairs = deckPairPool(rng);
  const tiles = slots.map((s, i) => ({ ...s, id: i, alive: true, face: null }));
  const solution = [];
  let guard = 0;
  while (solution.length < tiles.length && guard++ < 4000) {
    const free = freePicker(tiles).filter((t) => t.face === null);
    if (free.length < 2) break;
    const a = Math.floor(rng() * free.length);
    let b = Math.floor(rng() * (free.length - 1));
    if (b >= a) b += 1;
    const ta = free[a];
    const tb = free[b];
    const pair = pairs.pop();
    ta.face = pair[0];
    tb.face = pair[1] || pair[0];
    ta.alive = false;
    tb.alive = false;
    solution.push(ta.id, tb.id);
  }
  if (solution.length !== tiles.length) return null; // 理论上不会发生，交给上层重试
  for (const t of tiles) t.alive = true;
  return { tiles, solution };
}

export default { buildPairs, dealSolvable, makeRng, hashSeed, shuffle };
