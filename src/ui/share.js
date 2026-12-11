/**
 * 社媒分享 —— 移动端原生分享 / 桌面端平台 URL / 图片卡片
 * =====================================================================
 * 平台：Facebook、X、Reddit、WhatsApp、Telegram、LinkedIn、YouTube、
 *       TikTok、Instagram（共 9 个，需求锁定）。
 * TikTok / Instagram / YouTube 没有可用的「带图分享」Web 端点
 *   → 生成 1080×1080 分享卡片 + 复制链接，玩家自己上传图片。
 * 移动端优先 navigator.share（Web Share API），拿不到才退回平台 URL。
 * 分享前可填昵称，产生裂变文案「@{昵称} 邀请你来玩 …」。
 *
 * 卡片内容全部程序化绘制（玉牌用 src/art/tiles.js 的真实牌面，
 * 不是截图上的贴片，也不是几何占位），所以 file:// 下也不会被跨源污染。
 */

import { $, $$ } from "./ui.js";
import { PALETTE } from "../../config/game.config.js";
import { rng, hash, rgba, roundRect, sparkle, glowBlob } from "../art/utils.js";
import { tileSprite } from "../art/tiles.js";
import { drawLogoMark } from "../art/ui_art.js";

const FONT_STACK = '"Trebuchet MS","Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif';

/** 九个平台：id 用于逻辑分支，labelKey 用于 i18n，icon 是手绘 path（非字体图标） */
export const PLATFORMS = [
  {
    id: "facebook", labelKey: "share_platform_facebook", color: "#1877F2",
    icon: '<path d="M13.5 21v-7.3h2.6l.4-3h-3V8.9c0-.9.2-1.5 1.5-1.5h1.6V4.7c-.3 0-1.3-.1-2.4-.1-2.4 0-4.1 1.5-4.1 4.2v2.1H8v3h2.6V21z"/>',
  },
  {
    id: "twitter", labelKey: "share_platform_x", color: "#e7e9ea",
    icon: '<path d="M17.3 3h3.3l-7.2 8.2L21 21h-5.6l-4-5.4L6.3 21H3l7.5-8.6L2.6 3h5.7l3.8 5.1zM16.2 19.2h1.8L7.9 4.7H6z"/>',
  },
  {
    id: "reddit", labelKey: "share_platform_reddit", color: "#FF4500",
    icon: '<path d="M12 3.5c4.4 0 8 1.4 8 3.2 0 .8-.7 1.6-1.9 2.2.1.5.2 1 .2 1.6 0 3-2.8 5.5-6.3 5.5s-6.3-2.5-6.3-5.5c0-.6.1-1.1.2-1.6C3.7 8.3 3 7.5 3 6.7c0-1.8 3.6-3.2 8-3.2zM9 11.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zm6 0a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zm-5.9 4.4c.8.7 1.9 1.1 2.9 1.1s2.1-.4 2.9-1.1a.7.7 0 0 0-.9-1c-.6.5-1.3.7-2 .7s-1.4-.2-2-.7a.7.7 0 0 0-.9 1z"/>',
  },
  {
    id: "whatsapp", labelKey: "share_platform_whatsapp", color: "#25D366",
    icon: '<path d="M12 3a8.7 8.7 0 0 0-7.4 13.3L3.4 21l4.8-1.2A8.7 8.7 0 1 0 12 3zm4.5 11.6c-.2.6-1.2 1.2-1.7 1.2-.5.1-1 .1-1.7-.1-1.4-.4-3-1.5-3.9-2.8-.6-.9-1-1.9-.9-2.6 0-.6.5-1.4 1-1.7.3-.2.7-.1.9.3l.7 1.3c.1.3.1.4 0 .6l-.4.5c-.1.2-.2.3 0 .5.5.8 1.2 1.4 2 1.7.2.1.4.1.5-.1l.5-.6c.2-.2.3-.2.6-.1l1.3.6c.3.2.4.4.3.7z"/>',
  },
  {
    id: "telegram", labelKey: "share_platform_telegram", color: "#26A5E4",
    icon: '<path d="M21.3 4.3 2.9 11.5c-.9.3-.9.9-.2 1.1l4.6 1.4 1.8 5.4c.2.6.4.7 1 .3l2.6-1.9 4.5 3.3c.8.5 1.3.2 1.5-.7l2.8-13.2c.2-1-.4-1.5-1.2-1.1zM8.9 13.8l8.9-5.6c.4-.3.8-.1.5.2l-7.6 6.9-.3 3.2z"/>',
  },
  {
    id: "linkedin", labelKey: "share_platform_linkedin", color: "#0A66C2",
    icon: '<path d="M6.9 8.6H4V20h2.9zM5.4 4a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM20 13.6c0-3-1.6-4.4-3.8-4.4-1.7 0-2.5.9-3 1.6V8.6H10.4V20h2.9v-6.2c0-1.3.7-2.1 1.8-2.1s1.7.7 1.7 2.1V20H20z"/>',
  },
  {
    id: "youtube", labelKey: "share_platform_youtube", color: "#FF0033", card: true,
    icon: '<path d="M21 8.2c-.2-1.3-.8-2-2.1-2.2C16.9 5.7 12 5.7 12 5.7s-4.9 0-6.9.3C3.8 6.2 3.2 6.9 3 8.2c-.2 1.3-.3 2.6-.3 3.8s.1 2.5.3 3.8c.2 1.3.8 2 2.1 2.2 2 .3 6.9.3 6.9.3s4.9 0 6.9-.3c1.3-.2 1.9-.9 2.1-2.2.2-1.3.3-2.6.3-3.8s-.1-2.5-.3-3.8zM10.2 15.4V8.6l5.9 3.4z"/>',
  },
  {
    id: "tiktok", labelKey: "share_platform_tiktok", color: "#FE2C55", card: true,
    icon: '<path d="M16.2 3h-2.8v11.5a2.4 2.4 0 1 1-1.8-2.3V9.3a5.3 5.3 0 1 0 4.6 5.2V8.9a6 6 0 0 0 3.4 1.1V7.2a3.4 3.4 0 0 1-3.4-3.4z"/>',
  },
  {
    id: "instagram", labelKey: "share_platform_instagram", color: "#E1306C", card: true,
    icon: '<path d="M12 7.6A4.4 4.4 0 1 0 12 16.4 4.4 4.4 0 0 0 12 7.6zm0 7.2a2.8 2.8 0 1 1 0-5.6 2.8 2.8 0 0 1 0 5.6zM17.9 7.4a1 1 0 1 1-2 0 1 1 0 0 1 2 0zM20 8.8c-.1-1.4-.4-2.6-1.4-3.6S16.4 4 15 3.8c-1.4-.1-5.6-.1-7 0-1.4.1-2.6.4-3.6 1.4S3.1 7.4 3 8.8c-.1 1.4-.1 5.6 0 7 .1 1.4.4 2.6 1.4 3.6s2.2 1.3 3.6 1.4c1.4.1 5.6.1 7 0 1.4-.1 2.6-.4 3.6-1.4s1.3-2.2 1.4-3.6c.1-1.4.1-5.6 0-7z"/>',
  },
];

export class SharePanel {
  /**
   * @param {object} opt
   * @param {import('./ui.js').UI} opt.ui
   * @param {import('../core/i18n.js').I18n} opt.i18n
   * @param {string} opt.baseUrl
   * @param {()=>object} opt.getState 返回 {score, best, remaining, mode}
   * @param {(event:string,payload:object)=>void} [opt.track]
   * @param {()=>HTMLCanvasElement|null} [opt.gameCanvas]
   * @param {object} [opt.meta] GAME_CONFIG.meta（标题、分享文案兜底）
   */
  constructor(opt) {
    this.ui = opt.ui;
    this.i18n = opt.i18n;
    this.meta = opt.meta || {};
    this.baseUrl = opt.baseUrl;
    this.getState = opt.getState || (() => ({ score: 0, best: 0 }));
    this.track = opt.track || (() => {});
    this.gameCanvas = opt.gameCanvas || (() => null);
    this.el = {
      grid: $("#share-grid"),
      name: $("#share-name"),
      preview: $("#share-preview"),
      native: $("#btn-share-native"),
      copy: $("#btn-share-copy"),
      card: $("#btn-share-card"),
      cardbox: $("#share-cardbox"),
      canvas: $("#share-canvas"),
      download: $("#share-card-download"),
    };
    this._buildTiles();
    this._bind();
  }

  /* ---------------------------------------------------------------- */
  /* 构建                                                              */
  /* ---------------------------------------------------------------- */

  _buildTiles() {
    const grid = this.el.grid;
    if (!grid) return;
    grid.innerHTML = "";
    this.tiles = PLATFORMS.map((p, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "share-tile";
      btn.dataset.platform = p.id;
      btn.style.animationDelay = `${i * 45}ms`;
      // 注意：data-i18n 只能挂在内部的 span 上。挂在按钮本身会让 i18n.apply
      // 用 textContent 覆写整个按钮，把 SVG 图标抹掉。
      btn.title = p.id;
      btn.innerHTML =
        `<svg viewBox="0 0 24 24" fill="${p.color}" aria-hidden="true">${p.icon}</svg>` +
        `<span data-i18n="${p.labelKey}"></span>`;
      btn.querySelector("span").textContent = this.i18n.t(p.labelKey);
      grid.appendChild(btn);
      return btn;
    });
    this._refreshPreview();
  }

  _bind() {
    if (this.el.grid) {
      this.el.grid.addEventListener("click", (ev) => {
        const tile = ev.target.closest(".share-tile");
        if (!tile) return;
        if (this.ui.audio) this.ui.blip("ui_click");
        this.share(tile.dataset.platform);
      });
    }
    if (this.el.name) {
      const remember = () => {
        this._refreshPreview();
        if (this.ui.save && this.ui.save.setNickname) this.ui.save.setNickname(this.name);
      };
      this.el.name.addEventListener("input", remember);
      this.el.name.addEventListener("change", remember);
    }
    if (this.el.native) this.el.native.addEventListener("click", () => this.shareNative());
    if (this.el.copy) this.el.copy.addEventListener("click", () => this.copyLink());
    if (this.el.card) this.el.card.addEventListener("click", () => this.showCard());
  }

  /** 语言切换（启动期）后重绘平台名 */
  refreshLabels() {
    if (!this.el.grid) return;
    $$(".share-tile", this.el.grid).forEach((tile) => {
      const p = PLATFORMS.find((x) => x.id === tile.dataset.platform);
      if (!p) return;
      const span = tile.querySelector("span");
      if (span) span.textContent = this.i18n.t(p.labelKey);
    });
    this._refreshPreview();
  }

  /* ---------------------------------------------------------------- */
  /* 文案与链接                                                        */
  /* ---------------------------------------------------------------- */

  get name() {
    return (this.el.name && this.el.name.value.trim().slice(0, 18)) || "";
  }

  get shareUrl() {
    const s = this.getState();
    const params = new URLSearchParams();
    params.set("ref", "share");
    if (this.name) params.set("from", this.name);
    const shown = (s.score | 0) || (s.best | 0);
    if (shown) params.set("score", String(shown));
    if (this.i18n.locale === "zh") params.set("lang", "zh");
    const base = this.baseUrl.endsWith("/") ? this.baseUrl : this.baseUrl + "/";
    return `${base}?${params.toString()}`;
  }

  /**
   * 裂变文案。从菜单点进来时本局分数是 0，直接套模板会变成「with 0 points」，
   * 所以优先用本局分数，其次用历史最高，两个都没有就用不带数字的版本。
   */
  get text() {
    const s = this.getState();
    const shown = (s.score | 0) || (s.best | 0);
    const body = this.i18n.t(shown ? "share_card_sub" : "share_card_sub_zero", { score: shown });
    if (!this.name) return body;
    const title = this.i18n.isZh ? this.meta.titleZh || "云玉麻将" : this.meta.title || "JADE MAHJONG";
    return this.i18n.t("invite_prefix", { name: this.name, title }) + " — " + body;
  }

  _refreshPreview() {
    if (this.el.preview) this.el.preview.textContent = this.text;
  }

  open() {
    // 回填上次的昵称：玩家不用每次重打一遍
    if (this.el.name && !this.el.name.value && this.ui.save && this.ui.save.nickname) {
      this.el.name.value = this.ui.save.nickname;
    }
    this._refreshPreview();
    if (this.el.cardbox) this.el.cardbox.hidden = true;
    this.ui.open("share");
    this.track("share_open", { score: this.getState().score | 0 });
  }

  /* ---------------------------------------------------------------- */
  /* 分享动作                                                          */
  /* ---------------------------------------------------------------- */

  /** 移动端优先原生分享 */
  async shareNative() {
    const payload = {
      title: this.i18n.isZh ? this.meta.titleZh || "云玉麻将" : this.meta.title || "JADE MAHJONG",
      text: this.text,
      url: this.shareUrl,
    };
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(payload);
        this.track("share", { platform: "native", name: this.name, ok: true });
        return true;
      } catch (err) {
        // 用户取消不算失败，也不弹「已复制」误导
        this.track("share", { platform: "native", name: this.name, ok: false, reason: String(err && err.name) });
        return false;
      }
    }
    this.ui.toast("share_native_unavailable", null, "bad");
    return this.copyLink();
  }

  /** 桌面端：打开官方分享 URL；TikTok/Instagram/YouTube 走卡片方案 */
  share(platform) {
    const url = encodeURIComponent(this.shareUrl);
    const text = encodeURIComponent(this.text);
    const links = {
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}&quote=${text}`,
      twitter: `https://twitter.com/intent/tweet?text=${text}&url=${url}`,
      reddit: `https://www.reddit.com/submit?url=${url}&title=${text}`,
      whatsapp: `https://api.whatsapp.com/send?text=${text}%20${url}`,
      telegram: `https://t.me/share/url?url=${url}&text=${text}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${url}`,
      // 这三个平台没有可用的「带图分享」Web 端点 → 卡片 + 复制链接
      youtube: "https://www.youtube.com/upload",
      tiktok: "https://www.tiktok.com/upload?lang=en",
      instagram: "https://www.instagram.com/",
    };
    this.track("share", { platform, name: this.name, score: this.getState().score | 0 });
    const target = links[platform];
    if (!target) return false;
    // 移动端点任意平台都先试原生分享，成功率远高于弹窗
    if (this.isMobile()) {
      this.shareNative().then((ok) => {
        if (!ok) this.copyLink();
      });
      return true;
    }
    if (platform === "youtube" || platform === "tiktok" || platform === "instagram") {
      this.showCard();
      this.copyLink();
      window.open(target, "_blank", "noopener,noreferrer");
      return true;
    }
    window.open(target, "_blank", "noopener,noreferrer,width=760,height=640");
    return true;
  }

  /** 触屏 / 小屏 → 优先 Web Share API（需求：移动端优先调用） */
  isMobile() {
    if (typeof navigator === "undefined") return false;
    const coarse = window.matchMedia && window.matchMedia("(pointer:coarse)").matches;
    return coarse || /Android|iPhone|iPad|Mobile|Silk/i.test(navigator.userAgent || "");
  }

  async copyLink() {
    const link = this.shareUrl;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(link);
      } else {
        const ta = document.createElement("textarea");
        ta.value = link;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      this.ui.toast("share_copied", null, "good");
      this.track("share", { platform: "copy", name: this.name, ok: true });
      return true;
    } catch (e) {
      this.ui.toast("share_failed", null, "bad");
      return false;
    }
  }

  /* ---------------------------------------------------------------- */
  /* 分享卡片（1080×1080，程序化绘制：牌 + 昵称 + 品牌 + 网址）         */
  /* ---------------------------------------------------------------- */

  showCard() {
    const cv = this.el.canvas;
    if (!cv) return null;
    try {
      this.renderCard(cv);
      if (this.el.cardbox) {
        this.el.cardbox.hidden = false;
        if (this.el.download) {
          this.el.download.href = cv.toDataURL("image/png");
          this.el.download.download = "jade-mahjong-share-card.png";
        }
      }
      this.ui.toast("share_saved", null, "good");
      this.track("share", { platform: "card", name: this.name, score: this.getState().score | 0 });
      return cv;
    } catch (err) {
      this.ui.toast("share_failed", null, "bad");
      return null;
    }
  }

  /** 把卡片画进任意 canvas（verify 也用它做像素断言） */
  renderCard(canvas, size = 1080) {
    const W = size;
    const H = size;
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext("2d");
    const s = this.getState();
    const r = rng(hash("card" + (s.score | 0) + (s.best | 0)));

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    /* ---- 夜色底：月华青 → 暮紫，多层光晕，不是纯色 ---- */
    const bg = ctx.createLinearGradient(0, 0, W * 0.35, H);
    bg.addColorStop(0, PALETTE.sky[1]);
    bg.addColorStop(0.52, "#0b2331");
    bg.addColorStop(1, PALETTE.sky[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    glowBlob(ctx, W * 0.78, H * 0.16, W * 0.42, PALETTE.moon, 0.2);
    glowBlob(ctx, W * 0.16, H * 0.86, W * 0.46, PALETTE.accent, 0.14);
    for (let i = 0; i < 90; i++) {
      const x = r() * W;
      const y = r() * H * 0.52;
      const rad = 0.8 + r() * 2.4;
      ctx.globalAlpha = 0.15 + r() * 0.55;
      ctx.fillStyle = "#eaf7ff";
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 月亮
    ctx.save();
    const mg = ctx.createRadialGradient(W * 0.79, H * 0.15, 6, W * 0.79, H * 0.15, W * 0.11);
    mg.addColorStop(0, "#fffdf2");
    mg.addColorStop(0.72, PALETTE.moon);
    mg.addColorStop(1, "rgba(246,240,216,0)");
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(W * 0.79, H * 0.15, W * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* ---- 三张扇形玉牌（真实牌面，非截图贴片） ---- */
    const faces = pickCardFaces(s, r);
    const tw = W * 0.24;
    const th = tw * 1.34;
    faces.forEach((face, i) => {
      const cx = W * 0.5 + (i - 1) * tw * 0.92;
      const cy = H * 0.47 + Math.abs(i - 1) * H * 0.035;
      const spr = tileSprite(face, { w: tw, h: th, depth: tw * 0.17, state: i === 1 ? "select" : "normal", ss: 2 });
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i - 1) * -0.16);
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 22;
      ctx.drawImage(spr, 0, 0, spr.width, spr.height, -tw / 2, -th / 2, tw * 1.17, th * 1.17);
      ctx.restore();
    });
    sparkle(ctx, W * 0.24, H * 0.3, 34, "#ffffff", 0.55, 0.4);
    sparkle(ctx, W * 0.79, H * 0.56, 26, "#ffffff", 0.45, 1.1);

    /* ---- 顶部品牌 ---- */
    centeredText(ctx, "JADE MAHJONG", W / 2, H * 0.115, {
      size: W * 0.082, weight: 800, letterSpacing: W * 0.01,
      gradient: ["#ffffff", PALETTE.tileRim, PALETTE.panelEdge],
      stroke: "rgba(4,14,18,0.9)", strokeWidth: W * 0.012,
      shadowColor: rgba(PALETTE.accent, 0.55), shadowBlur: W * 0.05,
    });
    centeredText(ctx, this.i18n.t("menu_subtitle"), W / 2, H * 0.175, {
      size: W * 0.032, color: "#cfeee6", letterSpacing: W * 0.006,
    });

    /* ---- 成绩带 ---- */
    const shown = (s.score | 0) || (s.best | 0);
    const bandY = H * 0.685;
    const bandH = H * 0.14;
    ctx.save();
    roundRect(ctx, W * 0.07, bandY, W * 0.86, bandH, W * 0.03);
    const band = ctx.createLinearGradient(0, bandY, 0, bandY + bandH);
    band.addColorStop(0, "rgba(22,62,72,0.94)");
    band.addColorStop(1, "rgba(6,20,26,0.94)");
    ctx.fillStyle = band;
    ctx.fill();
    ctx.strokeStyle = rgba(PALETTE.panelEdge, 0.8);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
    centeredText(ctx, this.i18n.t("res_score"), W / 2, bandY + bandH * 0.3, {
      size: W * 0.028, color: PALETTE.textDim, letterSpacing: W * 0.008,
    });
    centeredText(ctx, String(shown), W / 2, bandY + bandH * 0.72, {
      size: W * 0.062, weight: 800, color: PALETTE.accent2 || "#ffd479",
      stroke: "rgba(4,14,18,0.7)", strokeWidth: W * 0.008,
    });

    /* ---- 邀请语（卡片下半：一句话文案，随语言单语呈现） ---- */
    wrapText(ctx, this.text, W / 2, H * 0.865, W * 0.84, W * 0.03, 2);

    /* ---- 品牌角标 + 网址 ---- */
    drawLogoMark(ctx, W * 0.115, H * 0.95, W * 0.042, { time: 600, plate: true });
    centeredText(ctx, this.i18n.t("share_card_cta"), W * 0.56, H * 0.955, {
      size: W * 0.03, color: "#e8d9a8", letterSpacing: W * 0.004,
    });
    ctx.restore();
    return canvas;
  }

  /** 供 OG/预览：把卡片导出为 dataURL */
  cardDataUrl() {
    const cv = this.el.canvas;
    if (!cv) return "";
    try {
      this.renderCard(cv);
      return cv.toDataURL("image/png");
    } catch (e) {
      return "";
    }
  }
}

/* ------------------------------------------------------------------ */
/* 画法小工具（卡片专用，不进通用 utils，避免污染画布层）              */
/* ------------------------------------------------------------------ */

/** 中间那张跟着本局成绩换牌面：赢了就摆花牌，卡住摆三元牌，其余随机 */
function pickCardFaces(s, r) {
  const kind = s.remaining === 0
    ? [{ kind: "flower", rank: 1 }, { kind: "season", rank: 1 }, { kind: "flower", rank: 3 }]
    : s.remaining > 100
      ? [{ kind: "dot", rank: 6 }, { kind: "char", rank: 8 }, { kind: "bam", rank: 4 }]
      : [{ kind: "dragon", rank: 1 }, { kind: "wind", rank: 1 + Math.floor(r() * 4) }, { kind: "bam", rank: 1 }];
  return kind;
}

function centeredText(ctx, str, x, y, o = {}) {
  const size = o.size || 40;
  ctx.save();
  ctx.font = `${o.weight || 700} ${size}px ${o.font || FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.letterSpacing = o.letterSpacing ? `${o.letterSpacing}px` : "0px";
  if (o.shadowColor) {
    ctx.shadowColor = o.shadowColor;
    ctx.shadowBlur = o.shadowBlur || 20;
  }
  if (o.stroke) {
    ctx.lineWidth = o.strokeWidth || 8;
    ctx.strokeStyle = o.stroke;
    ctx.lineJoin = "round";
    ctx.strokeText(str, x, y);
  }
  if (o.gradient) {
    const m = ctx.measureText(str);
    const g = ctx.createLinearGradient(x - m.width / 2, y - size / 2, x + m.width / 2, y + size / 2);
    const stops = o.gradient;
    stops.forEach((c, i) => g.addColorStop(stops.length > 1 ? i / (stops.length - 1) : 0, c));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = o.color || "#ffffff";
  }
  ctx.fillText(str, x, y);
  ctx.restore();
}

/** 居中折行（最多 maxLines 行，超出加省略号），中文按字断、英文按词断 */
function wrapText(ctx, str, x, y, maxW, size, maxLines = 2) {
  ctx.save();
  ctx.font = `600 ${size}px ${FONT_STACK}`;
  const hasSpace = /[\u4e00-\u9fff]/.test(str) ? false : true;
  const units = hasSpace ? str.split(/(\s+)/) : Array.from(str);
  const lines = [];
  let line = "";
  for (const u of units) {
    const test = line + u;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line.trimEnd());
      line = u;
    } else {
      line = test;
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    let last = shown[maxLines - 1];
    while (ctx.measureText(last + "…").width > maxW && last.length > 1) last = last.slice(0, -1);
    shown[maxLines - 1] = last + "…";
  }
  const lh = size * 1.34;
  const y0 = y - ((shown.length - 1) * lh) / 2;
  shown.forEach((t, i) => {
    ctx.fillStyle = i === 0 ? "#eef7f2" : "#bfd8d2";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(t, x, y0 + i * lh);
  });
  ctx.restore();
}

export default SharePanel;
