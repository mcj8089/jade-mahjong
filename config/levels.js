/**
 * JADE MAHJONG · 云玉麻将 · 布局表
 * =====================================================================
 * 六套牌桌。每套必须正好 144 张牌（牌堆是固定的 144 张）。
 *
 * 布局用「高度图」描述：网格 (i,j) 上叠几层牌，再允许整列做半格错位
 * （xShift / yShift 以半格为单位，这就是经典麻将布局里那些错开半张的边）。
 * extras 用来摆不属于主网格的「伸出的耳朵」（最左/最右单张）。
 *
 * 为什么用高度图而不是逐张写坐标：高度图天然保证「上层牌一定踩在下层牌上」，
 * 不会出现悬空牌；判定层因此只需要处理遮挡与左右相邻两件事。
 *
 * 造型全部原创：与参考原作的六张剪影（同心方框 / 城垛 / 双丘 / 浪行 / 阶梯 /
 * 塔阶）保持同样的功能定位与难度量级，但格数、错位、堆叠方式重新设计。
 * =====================================================================
 */

/** 生成 rows×cols 的高度图，逐格调用 fn(i,j) 取高度 */
function grid(cols, rows, fn) {
  const h = [];
  for (let j = 0; j < rows; j++) {
    const row = [];
    for (let i = 0; i < cols; i++) row.push(fn(i, j) | 0);
    h.push(row);
  }
  return h;
}

/** 到最近边框的「环序号」：0 = 最外圈，1 = 第二圈 …… */
function ringIndex(i, j, cols, rows) {
  return Math.min(i, j, cols - 1 - i, rows - 1 - j);
}

/* ------------------------------------------------------------------ */
/* 1 · Standard 庭院方台                                               */
/* ------------------------------------------------------------------ */

/**
 * 12×8 底盘，四圈同心环分别高 1/1/2/3，左右各伸两张单牌当「耳朵」。
 * 36 + 28 + 40 + 36 + 4 = 144
 */
const standard = {
  id: 'standard',
  nameEn: 'Courtyard',
  nameZh: '庭院方台',
  tier: 0,
  cols: 12,
  rows: 8,
  heights: grid(12, 8, (i, j) => [1, 1, 2, 3][ringIndex(i, j, 12, 8)] || 0),
  extras: [
    { gx: -2, gy: 7, z: 0 },
    { gx: -2, gy: 9, z: 0 },
    { gx: 26, gy: 7, z: 0 },
    { gx: 26, gy: 9, z: 0 },
  ],
};

/* ------------------------------------------------------------------ */
/* 2 · Fortress 城垛                                                   */
/* ------------------------------------------------------------------ */

/**
 * 11×7 的城墙围出一座空院：外墙高 2，四角各立一座 2×2、高 4 的角楼，
 * 正中再放一座 2×2、高 4 的主楼；院子是空的（高度 0），牌只在实体上。
 * 32(墙)×2 + 16(角楼)×4 + 4(主楼)×4 = 64 + 64 + 16 = 144
 *
 * 空心是这套牌桌的身份：它的轮廓中间有洞，跟「一整块方阵」的庭院完全不同。
 */
const fortress = {
  id: 'fortress',
  nameEn: 'Bastion',
  nameZh: '四角城垛',
  tier: 1,
  cols: 11,
  rows: 7,
  heights: grid(11, 7, (i, j) => {
    if (i === 0 || j === 0 || i === 10 || j === 6) return 2;
    if ((i <= 2 || i >= 8) && (j <= 2 || j >= 4)) return 4;
    return (i === 5 || i === 6) && (j === 2 || j === 3) ? 4 : 0;
  }),
};

/* ------------------------------------------------------------------ */
/* 3 · Two Hills 双丘                                                  */
/* ------------------------------------------------------------------ */

/**
 * 两座 6×6 的圆丘，中间空一列当山谷，右丘整体往下错两行 ——
 * 于是轮廓是「一高一低两颗圆顶」，不是一块方阵。
 * 每丘按环高 1/3/4：20×1 + 12×3 + 4×4 = 72，双丘 144。
 * 丘顶是 2×2 的平台而不是尖顶，开局能一次开出好几个可配对位。
 */
const twoHills = {
  id: 'twohills',
  nameEn: 'Twin Hills',
  nameZh: '双丘叠翠',
  tier: 0,
  cols: 13,
  rows: 6,
  heights: grid(13, 6, (i, j) => {
    const localI = i < 6 ? i : i - 7;
    if (localI < 0 || localI > 5) return 0;
    return [1, 3, 4][ringIndex(localI, j, 6, 6)] || 0;
  }),
  /** 右丘下沉两行（半格单位 = 4），让双丘错开成对角 */
  yShift: Array.from({ length: 13 }, (_, i) => (i >= 7 ? 4 : 0)),
};

/* ------------------------------------------------------------------ */
/* 4 · Waves 浪行                                                      */
/* ------------------------------------------------------------------ */

/**
 * 三条浪带：16 列 × 3 行，每列的**层数**跟着正弦起伏（2/3/4 层），
 * 整列再按同一个相位上下错位半格 —— 浪不只是「抬起来的墙」，
 * 而是有脊有谷：脊上的牌四面露着，开局就有得挑，谷里的牌慢慢开。
 * Σ 层数 = 48，× 3 行 = 144。
 */
const waves = {
  id: 'waves',
  nameEn: 'Lantern Waves',
  nameZh: '灯影三浪',
  tier: 2,
  cols: 16,
  rows: 3,
  heights: grid(16, 3, (i) => 3 + Math.round(Math.sin((i / 16) * Math.PI * 2))),
  /** 每列的垂直错位（半格单位），三条浪带共用同一个相位 */
  yShift: Array.from({ length: 16 }, (_, i) => Math.round(2 * Math.sin((i / 16) * Math.PI * 2))),
};

/* ------------------------------------------------------------------ */
/* 5 · Stairs 阶梯                                                     */
/* ------------------------------------------------------------------ */

/**
 * 12 列 × 4 行的斜台：列高分三档 2/3/4，每档整列再抬高 1 个半格，
 * 于是从左到右是「拾级而上」而不是齐平的一堵墙。
 * (2+3+4) × 4 行 = 144。
 */
const stairs = {
  id: 'stairs',
  nameEn: 'Terrace',
  nameZh: '叠阶月台',
  tier: 1,
  cols: 12,
  rows: 4,
  heights: grid(12, 4, (i) => 2 + Math.floor(i / 4)),
  yShift: Array.from({ length: 12 }, (_, i) => -Math.floor(i / 4)),
};

/* ------------------------------------------------------------------ */
/* 6 · Ziggurat 塔阶                                                   */
/* ------------------------------------------------------------------ */

/**
 * 13×9 的菱形塔：到中心的曼哈顿距离 d 决定层数 (6-d)，
 * 中心柱单独高 6 层当塔尖，总数正好 144。
 */
const ziggurat = {
  id: 'ziggurat',
  nameEn: 'Ziggurat',
  nameZh: '浮屠斜塔',
  tier: 2,
  cols: 13,
  rows: 9,
  heights: grid(13, 9, (i, j) => {
    const d = Math.abs(i - 6) + Math.abs(j - 4);
    if (d > 5) return 0;
    return d === 0 ? 6 : 6 - d;
  }),
};

/* ------------------------------------------------------------------ */
/* 展开成牌位                                                           */
/* ------------------------------------------------------------------ */

/**
 * 把高度图展开成牌位数组 {gx, gy, z}（gx/gy 以半格为单位，牌占 2×2）。
 * @param {object} layout
 * @returns {Array<{gx:number,gy:number,z:number}>}
 */
export function layoutSlots(layout) {
  const slots = [];
  for (let j = 0; j < layout.rows; j++) {
    for (let i = 0; i < layout.cols; i++) {
      const h = layout.heights[j][i];
      const xs = layout.xShift ? layout.xShift[i] : 0;
      const ys = layout.yShift ? layout.yShift[i] : 0;
      for (let z = 0; z < h; z++) slots.push({ gx: i * 2 + xs, gy: j * 2 + ys, z });
    }
  }
  for (const e of layout.extras || []) slots.push({ gx: e.gx, gy: e.gy, z: e.z });
  return slots;
}

/** 牌位自检：总数、重叠、悬空 —— verify.cjs 会逐条断言 */
export function validateSlots(slots) {
  const problems = [];
  const seen = new Map();
  for (const s of slots) {
    for (let dx = 0; dx < 2; dx++) {
      for (let dy = 0; dy < 2; dy++) {
        const k = `${s.gx + dx},${s.gy + dy},${s.z}`;
        if (seen.has(k)) problems.push(`重叠 @${k}`);
        seen.set(k, s);
      }
    }
  }
  const at = (gx, gy, z) => seen.has(`${gx},${gy},${z}`);
  for (const s of slots) {
    if (s.z === 0) continue;
    let supported = false;
    for (let dx = 0; dx < 2 && !supported; dx++) {
      for (let dy = 0; dy < 2 && !supported; dy++) {
        if (at(s.gx + dx, s.gy + dy, s.z - 1)) supported = true;
      }
    }
    if (!supported) problems.push(`悬空 @${s.gx},${s.gy},${s.z}`);
  }
  return problems;
}

export const LAYOUTS = [standard, fortress, twoHills, waves, stairs, ziggurat];

export const LAYOUT_COUNT = LAYOUTS.length;

export function layoutById(id) {
  return LAYOUTS.find((l) => l.id === id) || LAYOUTS[0];
}

/**
 * 每日挑战：用日期当种子挑一套布局。
 * 同一天所有人拿到同一副牌，这是原作 Daily Challenge 的核心体验。
 */
export function dailyLayoutForDate(date = new Date()) {
  const key = date.getFullYear() * 372 + (date.getMonth() + 1) * 31 + date.getDate();
  return LAYOUTS[key % LAYOUTS.length];
}

export default LAYOUTS;
