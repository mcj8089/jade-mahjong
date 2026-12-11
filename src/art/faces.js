/**
 * JADE MAHJONG · 云玉麻将 · 牌面图案
 * =====================================================================
 * 42 种牌面（筒 9 / 条 9 / 万 9 / 风 4 / 三元 3 / 花 4 / 季 4）全部由
 * 代码画出来：一颗颗手画的玉珠、带节箍的原竹、书法笔触的数字、
 * 祥云卷、花瓣与水纹。没有字体依赖、没有临摹原作贴图。
 *
 * 为什么不用图片：牌面是「判定可读性」的核心 —— 玩家必须在 43×58 像素里
 * 一眼认出这是同一对牌。生成图做不到 42 张都对，画错一个字就毁了可读性，
 * 所以这一层坚持程序化绘制，并用超采样离屏缓存保证清晰度。
 *
 * 每个绘制函数都只吃 (ctx, box, ink) —— box 是已经算好的牌面内框，
 * 于是同一套图案既能用在牌上，也能用在分享卡片与布局预览里。
 * =====================================================================
 */

import {
  rng,
  hash,
  rgba,
  mix,
  lighten,
  darken,
  brushStroke,
  quadPoints,
  jadeSphere,
  bambooStalk,
  leafBlade,
  petalShape,
  cloudScroll,
  glowBlob,
  sparkle,
  roundRect,
  keyFret,
} from "./utils.js";
import { PALETTE } from "../../config/game.config.js";

const INK = {
  red: PALETTE.inkRed,
  green: PALETTE.inkGreen,
  blue: PALETTE.inkBlue,
  gold: PALETTE.inkGold,
  ink: "#1c2b3a",
};

/* ------------------------------------------------------------------ */
/* 排布（点数 / 竹数的位置表，1 为牌面内框的归一化坐标）                 */
/* ------------------------------------------------------------------ */

/**
 * 筒子与条子的传统排布：
 *   1 单点居中、2 竖二、3 斜三、4 四方、5 四方加心、6 两列三、
 *   7 上斜三 + 下四方、8 两列四、9 三行三。
 * 判定只认面值，排布纯粹为了「一眼数得清」。
 */
const ARR = {
  1: [[0.5, 0.5]],
  2: [[0.5, 0.3], [0.5, 0.7]],
  3: [[0.26, 0.24], [0.5, 0.5], [0.74, 0.76]],
  4: [[0.3, 0.28], [0.7, 0.28], [0.3, 0.72], [0.7, 0.72]],
  5: [[0.27, 0.25], [0.73, 0.25], [0.5, 0.5], [0.27, 0.75], [0.73, 0.75]],
  6: [[0.32, 0.22], [0.68, 0.22], [0.32, 0.5], [0.68, 0.5], [0.32, 0.78], [0.68, 0.78]],
  7: [
    [0.22, 0.16], [0.5, 0.25], [0.78, 0.34],
    [0.32, 0.6], [0.68, 0.6], [0.32, 0.84], [0.68, 0.84],
  ],
  8: [
    [0.32, 0.16], [0.68, 0.16], [0.32, 0.39], [0.68, 0.39],
    [0.32, 0.62], [0.68, 0.62], [0.32, 0.85], [0.68, 0.85],
  ],
  9: [
    [0.24, 0.2], [0.5, 0.2], [0.76, 0.2],
    [0.24, 0.5], [0.5, 0.5], [0.76, 0.5],
    [0.24, 0.8], [0.5, 0.8], [0.76, 0.8],
  ],
};

/** 玉珠半径随点数缩小（9 点最小，保证不粘连） */
const DOT_R = { 1: 0.185, 2: 0.13, 3: 0.12, 4: 0.115, 5: 0.105, 6: 0.1, 7: 0.088, 8: 0.085, 9: 0.082 };

/**
 * 条子自己的排布：传统牌里五条本来就不是「四角加心」，这里顺着拉开。
 * 同一套位置表套在筒子和条子上，两张牌缩成剪影就只剩「圆 vs 长条」，
 * 自检 8.2 会判为雷同（实测 5 筒 / 5 条只差 0.106）。
 */
const BAM_ARR = {
  5: [[0.5, 0.14], [0.24, 0.42], [0.76, 0.42], [0.24, 0.8], [0.76, 0.8]],
};

/** 每档点数的珠色组合，取自传统筒子的红/绿/青交替，让 3 筒和 3 条一眼分开 */
const DOT_INK = {
  1: [INK.red],
  2: [INK.blue, INK.blue],
  3: [INK.green, INK.red, INK.blue],
  4: [INK.blue, INK.green, INK.green, INK.blue],
  5: [INK.blue, INK.green, INK.red, INK.green, INK.blue],
  6: [INK.green, INK.green, INK.red, INK.red, INK.green, INK.green],
  7: [INK.red, INK.red, INK.red, INK.green, INK.green, INK.blue, INK.blue],
  8: [INK.blue, INK.green, INK.blue, INK.green, INK.green, INK.blue, INK.green, INK.blue],
  9: [INK.green, INK.red, INK.green, INK.blue, INK.red, INK.blue, INK.green, INK.red, INK.green],
};

const JADE = {
  red: { body: "#c8455c", deep: "#4a0f1c", rim: "#ffd3dc" },
  green: { body: "#2f9c6d", deep: "#0d3f2c", rim: "#c6f5dd" },
  blue: { body: "#3a72b8", deep: "#0e2c52", rim: "#cfe4ff" },
  gold: { body: "#d8a233", deep: "#4d2f06", rim: "#ffeec2" },
};

/** 归一化位置 → 像素位置 */
function place(box, p) {
  return [box.x + p[0] * box.w, box.y + p[1] * box.h];
}

/* ------------------------------------------------------------------ */
/* 筒子：玉珠                                                           */
/* ------------------------------------------------------------------ */

function drawDots(ctx, rank, box) {
  const pts = ARR[rank];
  const inks = DOT_INK[rank];
  const r = DOT_R[rank] * Math.min(box.w, box.h) * 1.18;
  pts.forEach((p, i) => {
    const [x, y] = place(box, p);
    const pal = JADE[inks[i]] || JADE.green;
    // 珠外一圈「钱廓」：细金环 + 内阴影，让它像镶嵌的宝珠而不是色块
    ctx.save();
    ctx.strokeStyle = rgba(INK.gold, 0.55);
    ctx.lineWidth = Math.max(0.8, r * 0.14);
    ctx.beginPath();
    ctx.arc(x, y, r * 1.12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    jadeSphere(ctx, x, y, r, {
      body: pal.body,
      deep: pal.deep,
      rim: pal.rim,
      spec: "rgba(255,255,255,0.92)",
    });
    if (rank === 1) {
      // 一筒：外圈一道实线环 + 一道虚线云纹，让它像镶嵌的宝珠而不是色块。
      // 实线环同时把它和「居中一团」的风牌、火珠拉开剪影距离（自检 8.2）。
      ctx.save();
      ctx.strokeStyle = rgba(INK.blue, 0.5);
      ctx.lineWidth = Math.max(1, r * 0.1);
      ctx.beginPath();
      ctx.arc(x, y, r * 1.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(INK.red, 0.48);
      ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.setLineDash([r * 0.46, r * 0.38]);
      ctx.beginPath();
      ctx.arc(x, y, r * 1.86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  });
}

/* ------------------------------------------------------------------ */
/* 条子：原竹；一条 = 栖枝雀                                             */
/* ------------------------------------------------------------------ */

function drawBamboos(ctx, rank, box) {
  if (rank === 1) {
    drawSparrow(ctx, box);
    return;
  }
  const pts = BAM_ARR[rank] || ARR[rank];
  /* 少牌的条数（2、3）把竹竿放大：不然整张牌只剩几根牙签，
     既看不清也压不住瓷面。 */
  const h = box.h * (rank === 2 ? 0.38 : rank <= 4 ? 0.3 : rank === 5 ? 0.22 : rank <= 6 ? 0.25 : 0.21);
  const w = Math.min(box.w * (rank <= 3 ? 0.2 : 0.15), h * (rank <= 3 ? 0.36 : 0.3));
  pts.forEach((p, i) => {
    const [x, y] = place(box, p);
    const green = i % 3 === 1 ? "#2f9c6d" : i % 3 === 2 ? "#1d7d55" : "#3f9c78";
    bambooStalk(ctx, x, y - h / 2, h, w, { body: green, deep: "#0e3a2a", nodes: rank <= 4 ? 2 : 1 });
    // 每根竹梢挑两片叶，避免「一排等距圆柱」的廉价感
    leafBlade(ctx, x + w * 0.2, y - h / 2 + w * 0.1, h * (rank <= 3 ? 0.3 : 0.34), w * 0.34, -0.62, { fill: green });
    leafBlade(ctx, x - w * 0.2, y - h / 2 + w * 0.16, h * (rank <= 3 ? 0.26 : 0.3), w * 0.3, Math.PI + 0.7, { fill: darken(green, 0.12) });
  });
}

/** 一条：原创的栖枝雀（不再画竹子，保证与八根竹条截然不同的剪影） */
function drawSparrow(ctx, box) {
  const cx = box.x + box.w * 0.52;
  const cy = box.y + box.h * 0.44;
  const s = Math.min(box.w, box.h);
  const rnd = rng(hash("sparrow"));
  ctx.save();
  // 枝
  brushStroke(ctx, quadPoints(box.x + s * 0.02, cy + s * 0.44, cx - s * 0.1, cy + s * 0.52, box.x + box.w * 0.98, cy + s * 0.36, 12), {
    width: s * 0.1,
    color: "#6b4a2a",
    w0: 0.9,
    w1: 0.3,
  });
  for (let i = 0; i < 3; i++) {
    leafBlade(ctx, box.x + s * (0.12 + i * 0.3), cy + s * (0.42 - i * 0.02), s * 0.18, s * 0.06, -0.9 + rnd() * 0.4, { fill: "#2f8f6d" });
  }
  // 尾羽：三根渐收的尖羽
  for (let i = 0; i < 3; i++) {
    brushStroke(
      ctx,
      quadPoints(cx - s * 0.16, cy + s * 0.02, cx - s * 0.4, cy - s * (0.02 + i * 0.07), cx - s * (0.52 + i * 0.02), cy - s * (0.16 + i * 0.1), 10),
      { width: s * 0.09, color: i === 1 ? "#3a2b1f" : "#5a4030", w0: 0.8, w1: 0.08 }
    );
  }
  // 身体（一颗前倾的卵形）
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.2, cy + s * 0.02);
  ctx.bezierCurveTo(cx - s * 0.16, cy - s * 0.24, cx + s * 0.2, cy - s * 0.3, cx + s * 0.24, cy - s * 0.08);
  ctx.bezierCurveTo(cx + s * 0.26, cy + s * 0.18, cx - s * 0.02, cy + s * 0.26, cx - s * 0.2, cy + s * 0.02);
  ctx.closePath();
  const g = ctx.createLinearGradient(cx, cy - s * 0.3, cx, cy + s * 0.26);
  g.addColorStop(0, "#c8d8e8");
  g.addColorStop(0.45, "#7f9fc0");
  g.addColorStop(1, "#2f4a68");
  ctx.fillStyle = g;
  ctx.fill();
  // 翅
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.04, cy - s * 0.06);
  ctx.bezierCurveTo(cx - s * 0.1, cy + s * 0.02, cx - s * 0.06, cy + s * 0.2, cx + s * 0.16, cy + s * 0.12);
  ctx.bezierCurveTo(cx + s * 0.12, cy + s * 0.02, cx + s * 0.1, cy - s * 0.02, cx + s * 0.04, cy - s * 0.06);
  ctx.closePath();
  ctx.fillStyle = "#1f3552";
  ctx.fill();
  ctx.strokeStyle = rgba("#dfeaff", 0.5);
  ctx.lineWidth = Math.max(0.6, s * 0.02);
  ctx.stroke();
  // 头 + 冠羽 + 喙
  ctx.beginPath();
  ctx.arc(cx + s * 0.2, cy - s * 0.22, s * 0.13, 0, Math.PI * 2);
  const hg = ctx.createRadialGradient(cx + s * 0.16, cy - s * 0.27, 0, cx + s * 0.2, cy - s * 0.22, s * 0.15);
  hg.addColorStop(0, "#dfe9f4");
  hg.addColorStop(1, "#4d6f96");
  ctx.fillStyle = hg;
  ctx.fill();
  brushStroke(ctx, quadPoints(cx + s * 0.16, cy - s * 0.33, cx + s * 0.14, cy - s * 0.42, cx + s * 0.24, cy - s * 0.44, 8), {
    width: s * 0.05,
    color: INK.red,
    w0: 0.9,
    w1: 0.1,
  });
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.31, cy - s * 0.24);
  ctx.lineTo(cx + s * 0.42, cy - s * 0.2);
  ctx.lineTo(cx + s * 0.31, cy - s * 0.15);
  ctx.closePath();
  ctx.fillStyle = INK.gold;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + s * 0.24, cy - s * 0.24, s * 0.026, 0, Math.PI * 2);
  ctx.fillStyle = "#101a26";
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 万子：书法数字 + 朱印                                                 */
/* ------------------------------------------------------------------ */

/**
 * 数字笔顺（归一化 0..1，y 向下）。每条 = 一组路径点，交给 brushStroke
 * 生成有粗细呼吸的笔画 —— 所以是「写出来的字」，不是线段描边。
 */
const NUMERAL_STROKES = {
  /* 「一」写成一道左低右高的挑锋。横在正中会正好压在「五」的中横上，
     缩成剪影两张牌只剩同一团（自检 8.2）；斜过来后它穿的是五的空档。 */
  1: [ [[0.1, 0.62], [0.44, 0.46], [0.88, 0.33]] ],
  2: [ [[0.2,0.28],[0.8,0.28]], [[0.12,0.74],[0.88,0.74]] ],
  3: [ [[0.22,0.16],[0.78,0.16]], [[0.28,0.48],[0.72,0.48]], [[0.1,0.82],[0.9,0.82]] ],
  4: [
    [[0.2,0.12],[0.2,0.84]],
    [[0.2,0.12],[0.8,0.12],[0.8,0.6],[0.68,0.78]],
    [[0.42,0.26],[0.42,0.5],[0.3,0.66]],
    [[0.6,0.26],[0.6,0.5],[0.72,0.66]],
    [[0.2,0.84],[0.8,0.84]],
  ],
  5: [
    [[0.2,0.14],[0.8,0.14]],
    [[0.42,0.14],[0.36,0.48]],
    [[0.24,0.46],[0.74,0.46],[0.76,0.72]],
    [[0.54,0.28],[0.5,0.6],[0.4,0.74]],
    [[0.12,0.82],[0.88,0.82]],
  ],
  6: [
    [[0.12,0.2],[0.88,0.2]],
    [[0.52,0.28],[0.4,0.54],[0.22,0.76],[0.14,0.84]],
    [[0.56,0.42],[0.7,0.6],[0.84,0.8]],
  ],
  7: [
    [[0.14,0.34],[0.86,0.34]],
    [[0.5,0.12],[0.48,0.56],[0.5,0.74],[0.74,0.78]],
  ],
  8: [
    [[0.5,0.18],[0.42,0.42],[0.28,0.64],[0.12,0.82]],
    [[0.48,0.26],[0.62,0.5],[0.78,0.7],[0.9,0.82]],
  ],
  9: [
    [[0.42,0.14],[0.36,0.44],[0.22,0.7],[0.1,0.84]],
    [[0.3,0.36],[0.66,0.3],[0.68,0.56],[0.72,0.74],[0.92,0.78]],
  ],
};

/** 万子右下的一方朱印：圆角印面 + 回纹角，替代原作的「萬」字 */
function drawSeal(ctx, box, scale = 1, anchorX = 0.5, anchorY = 0.76) {
  const s = Math.min(box.w, box.h) * 0.34 * scale;
  const x = box.x + box.w * anchorX - s / 2;
  const y = box.y + box.h * anchorY - s / 2;
  ctx.save();
  // 印身（略带斑驳的红，边缘压深，像按压出来的）
  const g = ctx.createLinearGradient(x, y, x, y + s);
  g.addColorStop(0, "#c8455c");
  g.addColorStop(1, "#8d1b32");
  roundRect(ctx, x, y, s, s, s * 0.22);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = rgba("#4b0d1c", 0.7);
  ctx.lineWidth = Math.max(0.8, s * 0.05);
  ctx.stroke();
  // 印内的贝母回纹
  ctx.strokeStyle = rgba(PALETTE.inlay, 0.85);
  ctx.lineWidth = Math.max(1, s * 0.08);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + s * 0.26, y + s * 0.66);
  ctx.lineTo(x + s * 0.26, y + s * 0.3);
  ctx.lineTo(x + s * 0.72, y + s * 0.3);
  ctx.lineTo(x + s * 0.72, y + s * 0.52);
  ctx.lineTo(x + s * 0.46, y + s * 0.52);
  ctx.lineTo(x + s * 0.46, y + s * 0.74);
  ctx.stroke();
  ctx.restore();
}

function drawChars(ctx, rank, box) {
  /* 数字本身占满牌面，朱印缩到右下角。印要是居中铺在每张万子底下，
     九张牌剪影就都被同一块红压成同一个形状（自检 8.2 判雷同）。 */
  const gw = box.w * 0.84;
  const gh = box.h * 0.62;
  const gx = box.x + (box.w - gw) / 2;
  const gy = box.y + box.h * 0.04;
  const strokes = NUMERAL_STROKES[rank] || NUMERAL_STROKES[1];
  ctx.save();
  strokes.forEach((pts, i) => {
    const scaled = pts.map((p) => [gx + p[0] * gw, gy + p[1] * gh]);
    brushStroke(ctx, scaled, {
      /* 写粗：brushStroke 的 w0/w1 是首尾收笔系数，原来的 0.55/0.2 等于把
         设定宽度砍掉一半以上，九张万子于是都是一堆细线 —— 墨迹不够，
         剪影也分不开（自检 8.1/8.2 一起踩红）。 */
      width: Math.max(3, gw * 0.2),
      color: INK.ink,
      w0: 0.82,
      w1: 0.4,
      bulge: 0.3,
      shadow: rgba("#0b1c2c", 0.35),
      shadowBlur: 1.5,
    });
    // 第二遍叠一层冷青高光，模拟墨色吃进瓷面的反光
    brushStroke(ctx, scaled.map((p) => [p[0], p[1] - gh * 0.012]), {
      width: Math.max(1, gw * 0.06),
      color: rgba(PALETTE.inlay, 0.22),
      w0: 0.5,
      w1: 0.2,
      bulge: 0.25,
    });
    void i;
  });
  ctx.restore();
  drawSeal(ctx, box, 0.9, 0.76, 0.82);
}

/* ------------------------------------------------------------------ */
/* 风牌：四方云卷（用朝向与色相区分，不用汉字）                          */
/* ------------------------------------------------------------------ */

const WINDS = [
  { name: "east", scroll: "#2f9c6d", accent: INK.gold, sign: 1, start: Math.PI, pip: 1 },
  { name: "south", scroll: "#c8455c", accent: INK.gold, sign: 1, start: -Math.PI / 2, pip: 2 },
  { name: "west", scroll: "#3a72b8", accent: "#9ecbff", sign: -1, start: 0, pip: 3 },
  { name: "north", scroll: "#6f5bd0", accent: "#dfe9ff", sign: -1, start: Math.PI / 2, pip: 4 },
];

/* 云卷的朵数与摆位：一~四朵，位置各不相同。
   只把同一个图形转个角度，缩成剪影后四张风牌就是一张牌（自检 8.2 会判雷同），
   所以「几朵、摆在哪」才是风牌之间的第一区别，颜色和朝向只是第二层。 */
const WIND_ARMS = [
  [[0.44, 0.35, 1.02]],
  [[0.34, 0.28, 0.68], [0.66, 0.6, 0.68]],
  [[0.5, 0.25, 0.58], [0.28, 0.62, 0.58], [0.72, 0.62, 0.58]],
  [[0.32, 0.26, 0.52], [0.68, 0.26, 0.52], [0.32, 0.6, 0.52], [0.68, 0.6, 0.52]],
];

function drawWind(ctx, rank, box) {
  const idx = Math.min(4, Math.max(1, rank || 1)) - 1;
  const w = WINDS[idx];
  const arms = WIND_ARMS[idx];
  const base = Math.min(box.w, box.h) * 0.3;
  ctx.save();
  arms.forEach((arm, i) => {
    const ax = box.x + box.w * arm[0];
    const ay = box.y + box.h * arm[1];
    const r = base * arm[2];
    /* 月晕跟着云走，且半径贴住云朵：一整张底光会把四张牌糊成同一个圆斑，
       也会把单朵的东风压成和火珠一样的居中团（自检 8.2）。 */
    glowBlob(ctx, ax, ay, r * 1.08, w.accent, 0.2);
    cloudScroll(ctx, ax, ay, r, {
      color: i % 2 ? mix(w.scroll, "#ffffff", 0.3) : w.scroll,
      sign: i % 2 ? -w.sign : w.sign,
      start: w.start + i * 0.9,
      width: r * 0.5,
      tail: i === 0,
    });
  });
  // 风向标：一根出锋的笔触指出方位
  const cx = box.x + box.w * 0.5;
  const cy = box.y + box.h * 0.44;
  const ang = w.start + (w.sign > 0 ? -0.5 : 0.5);
  const len = base * 1.55;
  brushStroke(
    ctx,
    quadPoints(cx - Math.cos(ang) * len, cy - Math.sin(ang) * len, cx + Math.cos(ang) * len * 0.35, cy + Math.sin(ang) * len * 0.35, cx + Math.cos(ang) * len * 1.35, cy + Math.sin(ang) * len * 1.35, 14),
    { width: base * 0.3, color: w.accent, w0: 0.5, w1: 0.14, bulge: 0.5 }
  );
  // 底部方位点（1-4 颗小金珠）：颜色之外的第二道区分
  for (let i = 0; i < w.pip; i++) {
    const px = box.x + box.w / 2 + (i - (w.pip - 1) / 2) * box.w * 0.13;
    jadeSphere(ctx, px, box.y + box.h * 0.86, Math.min(box.w, box.h) * 0.05, {
      body: JADE.gold.body,
      deep: JADE.gold.deep,
      rim: JADE.gold.rim,
    });
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 三元牌：日轮 / 结发 / 素环                                            */
/* ------------------------------------------------------------------ */

function drawDragon(ctx, rank, box) {
  const cx = box.x + box.w * 0.5;
  const cy = box.y + box.h * 0.44;
  const r = Math.min(box.w, box.h) * 0.26;
  ctx.save();
  if (rank === 1) {
    /* 赤焰：朱砂珠沉在下半，火苗向上窜成一道火炬。
       居中一团会被缩成和东风的云、一筒的珠同一轮廓（自检 8.2），
       竖起来才有「上宽下圆」的独立剪影。 */
    const px = cx - r * 0.12;
    const py = box.y + box.h * 0.64;
    const fan = [-2.55, -2.05, -1.57, -1.08, -0.58];
    for (let i = 0; i < fan.length; i++) {
      const a = fan[i];
      const out = r * (1.15 + Math.cos(a + Math.PI / 2) * 1.15 + (i % 2) * 0.22);
      brushStroke(
        ctx,
        quadPoints(px + Math.cos(a) * r * 0.85, py + Math.sin(a) * r * 0.85, px + Math.cos(a - 0.26) * r * out * 0.72, py + Math.sin(a - 0.26) * r * out * 0.72, px + Math.cos(a + 0.1) * r * out, py + Math.sin(a + 0.1) * r * out, 8),
        { width: r * (0.44 - Math.abs(a + Math.PI / 2) * 0.09), color: i % 2 ? "#e0642f" : INK.red, w0: 0.85, w1: 0.06 }
      );
    }
    // 两枚飘出去的火星，让火焰柱顶端不是齐平的圆
    for (let i = 0; i < 2; i++) {
      sparkle(ctx, px + (i ? r * 0.9 : -r * 0.78), py - r * (1.55 - i * 0.5), r * 0.28, "#f0a05a", 0.75, 0.6 + i);
    }
    jadeSphere(ctx, px, py, r * 0.86, { body: "#c8455c", deep: "#4b0d1c", rim: "#ffd3dc" });
  } else if (rank === 2) {
    // 翠叶结：三片互挽的竹叶盘成结，绿色系的「發」
    ctx.strokeStyle = rgba("#0e3a2a", 0.5);
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.25, 0.4, Math.PI * 2 - 0.4);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      leafBlade(ctx, cx, cy, r * 2.05, r * 0.5, a, { fill: i === 1 ? "#2f9c6d" : "#1d7d55" });
      leafBlade(ctx, cx, cy, r * 1.5, r * 0.36, a + 0.42, { fill: lighten("#2f9c6d", 0.18) });
    }
    jadeSphere(ctx, cx, cy, r * 0.42, { body: "#2f9c6d", deep: "#0d3f2c", rim: "#c6f5dd" });
  } else {
    // 素环：留白的双圈贝母环，对应原作的白板
    ctx.lineWidth = r * 0.3;
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, "#f6f2e6");
    g.addColorStop(0.5, "#cfd9d6");
    g.addColorStop(1, "#eef4f0");
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = r * 0.1;
    ctx.strokeStyle = rgba(INK.blue, 0.45);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      keyFret(ctx, cx + Math.cos((i / 4) * Math.PI * 2) * r * 1.6 - r * 0.16, cy + Math.sin((i / 4) * Math.PI * 2) * r * 1.6 - r * 0.16, r * 0.34, r * 0.34, rgba(INK.blue, 0.4), Math.max(0.7, r * 0.06));
    }
  }
  // 底部统一的一枚牌符，把三张归成「一族」
  const s = Math.min(box.w, box.h) * 0.1;
  ctx.globalAlpha = 0.85;
  keyFret(ctx, box.x + box.w / 2 - s, box.y + box.h * 0.86, s * 2, s * 1.4, rgba(INK.gold, 0.65), Math.max(0.8, s * 0.16));
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 花牌：梅 兰 菊 竹                                                     */
/* ------------------------------------------------------------------ */

function drawFlower(ctx, rank, box) {
  const cx = box.x + box.w * 0.5;
  const cy = box.y + box.h * 0.44;
  const s = Math.min(box.w, box.h);
  ctx.save();
  if (rank === 1) {
    /* 梅：一枝斜出的老干 + 梢头一朵五瓣 + 腰上两颗花苞。
       原来那朵居中的花和 1 筒那颗大圆点是同一个剪影（自检 8.2 实测 0.108），
       把花挪到枝梢、添一条对角干，两张牌才真正分开。 */
    const fx = box.x + box.w * 0.62;
    const fy = box.y + box.h * 0.3;
    brushStroke(ctx, quadPoints(box.x + box.w * 0.08, box.y + box.h * 0.94, box.x + box.w * 0.34, box.y + box.h * 0.62, fx, fy + s * 0.1, 16),
      { width: s * 0.13, color: "#5a3b26", w0: 1, w1: 0.42 });
    brushStroke(ctx, quadPoints(box.x + box.w * 0.3, box.y + box.h * 0.64, box.x + box.w * 0.28, box.y + box.h * 0.48, box.x + box.w * 0.34, box.y + box.h * 0.34, 12),
      { width: s * 0.07, color: "#6b4a2a", w0: 0.9, w1: 0.3 });
    for (let i = 0; i < 5; i++) {
      petalShape(ctx, fx, fy, s * 0.26, s * 0.13, (i / 5) * Math.PI * 2 - Math.PI / 2, { fill: "#f3a9c4", notch: true });
    }
    ctx.strokeStyle = rgba(INK.gold, 0.9);
    ctx.lineWidth = Math.max(0.7, s * 0.018);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(a) * s * 0.13, fy + Math.sin(a) * s * 0.13);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * s * 0.14, fy + Math.sin(a) * s * 0.14, s * 0.02, 0, Math.PI * 2);
      ctx.fillStyle = INK.gold;
      ctx.fill();
    }
    for (const [bx, by] of [[0.34, 0.32], [0.28, 0.46]]) {
      jadeSphere(ctx, box.x + box.w * bx, box.y + box.h * by, s * 0.05,
        { body: "#e78fb0", deep: "#7a2b46", rim: "#ffd9e6" });
    }
  } else if (rank === 2) {
    // 兰：三株长叶 + 两朵小花
    for (let i = 0; i < 5; i++) {
      const bend = (i - 2) * 0.22;
      brushStroke(
        ctx,
        quadPoints(cx + (i - 2) * s * 0.07, box.y + box.h * 0.86, cx + (i - 2) * s * 0.16 + bend * s * 0.4, cy - s * 0.1, cx + (i - 2) * s * 0.3 + bend * s * 0.8, box.y + box.h * 0.12, 12),
        { width: s * 0.12, color: i % 2 ? "#2f8f6d" : "#1d7d55", w0: 0.75, w1: 0.05 }
      );
    }
    for (let i = 0; i < 2; i++) {
      const fx = cx + (i ? 1 : -1) * s * 0.16;
      const fy = cy - s * 0.02 + i * s * 0.06;
      for (let k = 0; k < 3; k++) {
        petalShape(ctx, fx, fy, s * 0.13, s * 0.07, (k / 3) * Math.PI * 2 + 0.5, { fill: "#cfe0f7" });
      }
      jadeSphere(ctx, fx, fy, s * 0.03, { body: INK.gold, deep: "#4d2f06", rim: "#ffeec2" });
    }
  } else if (rank === 3) {
    // 菊：两层细瓣，外浅内深
    for (let ring = 0; ring < 2; ring++) {
      const n = ring ? 14 : 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * 0.22;
        petalShape(
          ctx,
          cx + Math.cos(a) * s * 0.06 * ring,
          cy + Math.sin(a) * s * 0.06 * ring,
          s * (ring ? 0.3 : 0.24),
          s * 0.052,
          a,
          { fill: ring ? "#e9b845" : "#f2d37a" }
        );
      }
    }
    jadeSphere(ctx, cx, cy, s * 0.08, { body: "#c56a2a", deep: "#4a2306", rim: "#ffdca8" });
  } else {
    // 竹：一杆斜枝 + 五片尖叶（比条子的成排竹竿明显是「一枝」）
    brushStroke(
      ctx,
      quadPoints(box.x + box.w * 0.16, box.y + box.h * 0.9, cx, cy, box.x + box.w * 0.86, box.y + box.h * 0.1, 14),
      { width: s * 0.1, color: "#3f9c78", w0: 0.9, w1: 0.45 }
    );
    for (let i = 0; i < 4; i++) {
      const t = 0.2 + i * 0.2;
      const px = box.x + box.w * (0.16 + 0.7 * t);
      const py = box.y + box.h * (0.9 - 0.8 * t);
      leafBlade(ctx, px, py, s * 0.26, s * 0.075, -0.9 - i * 0.18, { fill: i % 2 ? "#1d7d55" : "#2f8f6d" });
      leafBlade(ctx, px, py, s * 0.2, s * 0.06, 0.7 + i * 0.14, { fill: "#3f9c78" });
    }
  }
  // 花牌族徽：底部一道金弧，告诉玩家这四张互配
  ctx.strokeStyle = rgba(INK.gold, 0.75);
  ctx.lineWidth = Math.max(1, s * 0.035);
  ctx.beginPath();
  ctx.arc(cx, box.y + box.h * 1.06, s * 0.34, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 季牌：春燕 夏莲 秋枫 冬雪                                             */
/* ------------------------------------------------------------------ */

function drawSeason(ctx, rank, box) {
  const cx = box.x + box.w * 0.5;
  const cy = box.y + box.h * 0.44;
  const s = Math.min(box.w, box.h);
  ctx.save();
  if (rank === 1) {
    // 春：新芽 + 飞燕
    brushStroke(ctx, quadPoints(cx, box.y + box.h * 0.92, cx - s * 0.02, cy + s * 0.1, cx + s * 0.04, cy - s * 0.06, 10), {
      width: s * 0.08,
      color: "#2f8f6d",
      w0: 0.9,
      w1: 0.25,
    });
    leafBlade(ctx, cx, cy, s * 0.3, s * 0.1, -0.75, { fill: "#4fb383" });
    leafBlade(ctx, cx, cy + s * 0.08, s * 0.26, s * 0.09, Math.PI + 0.85, { fill: "#2f8f6d" });
    // 燕：剪刀尾的两片弧
    brushStroke(ctx, quadPoints(cx + s * 0.02, cy - s * 0.3, cx + s * 0.22, cy - s * 0.42, cx + s * 0.3, cy - s * 0.24, 10), {
      width: s * 0.12,
      color: "#26405c",
      w0: 0.5,
      w1: 0.1,
    });
    brushStroke(ctx, quadPoints(cx + s * 0.3, cy - s * 0.24, cx + s * 0.14, cy - s * 0.3, cx + s * 0.02, cy - s * 0.3, 8), {
      width: s * 0.1,
      color: "#26405c",
      w0: 0.4,
      w1: 0.08,
    });
  } else if (rank === 2) {
    // 夏：水纹上的莲
    ctx.strokeStyle = rgba(INK.blue, 0.4);
    ctx.lineWidth = Math.max(1, s * 0.03);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(cx, box.y + box.h * 0.86 + i * s * 0.06, s * (0.34 - i * 0.06), Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      petalShape(ctx, cx, cy + s * 0.1, s * 0.3, s * 0.12, -Math.PI / 2 + (i - 2) * 0.5, { fill: i % 2 ? "#f7c2d6" : "#eaa0bf" });
    }
    jadeSphere(ctx, cx, cy + s * 0.14, s * 0.06, { body: INK.gold, deep: "#4d2f06", rim: "#ffeec2" });
    leafBlade(ctx, cx - s * 0.02, cy + s * 0.26, s * 0.34, s * 0.12, Math.PI * 0.06, { fill: "#2f8f6d" });
  } else if (rank === 3) {
    // 秋：一柄五裂枫叶 + 一轮薄月
    ctx.globalAlpha = 0.5;
    jadeSphere(ctx, cx + s * 0.28, cy - s * 0.26, s * 0.13, { body: "#f4e3b6", deep: "#6b5a2a", rim: "#fff8dd" });
    ctx.globalAlpha = 1;
    // 枫叶轮廓：|cos(2.5θ)| 给出五个尖裂，裂口处半径收到 0.36
    const R = s * 0.36;
    const lobes = 5;
    ctx.beginPath();
    for (let i = 0; i <= 150; i++) {
      const a = (i / 150) * Math.PI * 2 - Math.PI / 2;
      const k = Math.abs(Math.cos((a * lobes) / 2));
      const rad = R * (0.36 + 0.64 * Math.pow(k, 0.42));
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad * 0.96;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
    g.addColorStop(0, "#e57a34");
    g.addColorStop(0.55, "#c9402c");
    g.addColorStop(1, "#8f1f2a");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba("#5d1a14", 0.65);
    ctx.lineWidth = Math.max(0.7, s * 0.018);
    ctx.stroke();
    // 五出叶脉从叶柄汇点放射到每个裂尖
    ctx.strokeStyle = rgba("#ffe0b8", 0.4);
    ctx.lineWidth = Math.max(0.6, s * 0.014);
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 - Math.PI / 2;
      const k = Math.abs(Math.cos((a * lobes) / 2));
      const rad = R * (0.36 + 0.64 * Math.pow(k, 0.42));
      ctx.beginPath();
      ctx.moveTo(cx, cy + R * 0.18);
      ctx.lineTo(cx + Math.cos(a) * rad * 0.86, cy + Math.sin(a) * rad * 0.82);
      ctx.stroke();
    }
    brushStroke(ctx, [[cx, cy + R * 0.9], [cx + s * 0.02, cy + R * 1.35]], { width: s * 0.05, color: "#7a3418", w0: 0.9, w1: 0.25 });
  } else {
    // 冬：松针上的雪晶
    brushStroke(ctx, quadPoints(box.x + box.w * 0.12, box.y + box.h * 0.72, cx - s * 0.06, cy + s * 0.2, box.x + box.w * 0.9, box.y + box.h * 0.5, 12), {
      width: s * 0.09,
      color: "#4a3a2a",
      w0: 0.9,
      w1: 0.3,
    });
    for (let i = 0; i < 6; i++) {
      leafBlade(ctx, cx - s * 0.1 + (i % 3) * s * 0.12, cy + s * 0.16 - Math.floor(i / 3) * s * 0.1, s * 0.2, s * 0.03, -1.2 + i * 0.12, { fill: "#2b6a4e", vein: false });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      brushStroke(ctx, [[cx, cy - s * 0.18], [cx + Math.cos(a) * s * 0.26, cy - s * 0.18 + Math.sin(a) * s * 0.26]], {
        width: s * 0.055,
        color: "#bfe6ff",
        w0: 0.2,
        w1: 0.9,
      });
    }
    jadeSphere(ctx, cx, cy - s * 0.18, s * 0.06, { body: "#dff1ff", deep: "#4a7fa8", rim: "#ffffff" });
  }
  // 季牌族徽：底部三点水波，和花牌的金弧成对
  ctx.strokeStyle = rgba(INK.blue, 0.6);
  ctx.lineWidth = Math.max(1, s * 0.03);
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(box.x + box.w * 0.24, box.y + box.h * (0.88 + i * 0.06));
    ctx.quadraticCurveTo(cx, box.y + box.h * (0.82 + i * 0.06), box.x + box.w * 0.76, box.y + box.h * (0.88 + i * 0.06));
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 分发                                                               */
/* ------------------------------------------------------------------ */

const PAINTERS = {
  dot: drawDots,
  bam: drawBamboos,
  char: drawChars,
  wind: drawWind,
  dragon: drawDragon,
  flower: drawFlower,
  season: drawSeason,
};

/**
 * 画一张牌面（不含瓷底，只画图案）。
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} face {kind, rank}
 * @param {{x:number,y:number,w:number,h:number}} box 图案可用区
 */
export function drawFaceArt(ctx, face, box) {
  const fn = PAINTERS[face && face.kind];
  if (!fn) {
    // 兜底：至少画一枚可辨识的珠，绝不出现空白牌
    jadeSphere(ctx, box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) * 0.2, {
      body: JADE.green.body,
      deep: JADE.green.deep,
      rim: JADE.green.rim,
    });
    return;
  }
  fn(ctx, face.rank, box);
}

export default drawFaceArt;
