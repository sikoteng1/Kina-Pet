// ------------------------------------------------------------
//  GenieAnimator (56-Slice Homography Funnel — 1:1 dengan GenieAnimator.swift)
// ------------------------------------------------------------
class GenieAnimator {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rafId = null;
  }

  static clamp(x) {
    return Math.min(Math.max(x, 0), 1);
  }

  static ease(t) {
    return t * t * (3 - 2 * t);
  }

  static smooth(a, b, s) {
    if (b - a < 0.001) return s >= a ? 1 : 0;
    const t = GenieAnimator.clamp((s - a) / (b - a));
    return t * t * (3 - 2 * t);
  }

  /**
   * Menghitung irisan vertikal corong Genie untuk progress p (0 = panel utuh, 1 = masuk ke target robot).
   * Koordinat layar top-left (y ke bawah).
   */
  static computeSlices(rect, target, panelOnRight, p, columns = 56) {
    const tx = target.x;
    const tMid = target.y;
    const tTop = tMid - (target.height || 28) / 2;
    const tBot = tMid + (target.height || 28) / 2;
    const W = rect.width;

    const curve = GenieAnimator.ease(GenieAnimator.clamp(p / 0.5));
    const slide = GenieAnimator.ease(GenieAnimator.clamp((p - 0.22) / 0.78));
    const sNear = Math.max(0, panelOnRight ? (rect.x - tx) : (tx - (rect.x + W)));
    const a = sNear * (1 - curve);
    const b = sNear + (W * 0.7) * curve;
    const slideDist = (sNear + W) * slide;

    function edge(s) {
      const sc = Math.max(0, s - slideDist);
      const f = GenieAnimator.smooth(a, b, sc);
      const top = tTop + (rect.y - tTop) * f;
      const bot = tBot + ((rect.y + rect.height) - tBot) * f;
      const x = panelOnRight ? (tx + sc) : (tx - sc);
      return { x, top, bot };
    }

    const slices = [];
    const colW = W / columns;
    for (let i = 0; i < columns; i++) {
      const x0 = rect.x + colW * i;
      const x1 = x0 + colW + 0.75;
      if (panelOnRight) {
        const A = edge(x0 - tx);
        const B = edge(x1 - tx);
        const xB = Math.max(B.x, A.x + 0.15);
        slices.push({
          i,
          xLeft: A.x,
          xRight: xB,
          topLeft: A.top,
          botLeft: Math.max(A.bot, A.top + 0.5),
          topRight: B.top,
          botRight: Math.max(B.bot, B.top + 0.5)
        });
      } else {
        const A = edge(tx - x1);
        const B = edge(tx - x0);
        const xB = Math.min(B.x, A.x - 0.15);
        slices.push({
          i,
          xLeft: xB,
          xRight: A.x,
          topLeft: B.top,
          botLeft: Math.max(B.bot, B.top + 0.5),
          topRight: A.top,
          botRight: Math.max(A.bot, A.top + 0.5)
        });
      }
    }
    return slices;
  }

  cancel() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.canvas.style.display = 'none';
  }

  /**
   * Menjalankan animasi Genie 56-irisan.
   * @param {HTMLImageElement|HTMLCanvasElement} imageSource
   * @param {{x:number, y:number, width:number, height:number}} rect
   * @param {{x:number, y:number, height:number}} target
   * @param {boolean} panelOnRight
   * @param {'open'|'close'} direction
   * @param {number} durationMs
   * @param {Function} onDone
   */
  run(imageSource, rect, target, panelOnRight, direction, durationMs = 430, onDone) {
    this.cancel();
    const dpr = window.devicePixelRatio || 1;
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    this.canvas.width = cw * dpr;
    this.canvas.height = ch * dpr;
    this.canvas.style.width = cw + 'px';
    this.canvas.style.height = ch + 'px';
    this.canvas.style.display = 'block';

    const columns = 56;
    const srcW = imageSource.width;
    const srcH = imageSource.height;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const rawT = GenieAnimator.clamp(elapsed / durationMs);
      const p = direction === 'close' ? rawT : (1 - rawT);

      let alpha = 1;
      if (direction === 'close') {
        alpha = rawT < 0.82 ? 1 : (1 - (rawT - 0.82) / 0.18);
      } else {
        alpha = rawT < 0.16 ? (rawT / 0.16) : 1;
      }

      const ctx = this.ctx;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cw, ch);
      ctx.globalAlpha = GenieAnimator.clamp(alpha);

      const slices = GenieAnimator.computeSlices(rect, target, panelOnRight, p, columns);
      for (let i = 0; i < columns; i++) {
        const s = slices[i];
        const dw = s.xRight - s.xLeft;
        if (dw <= 0.05) continue;

        const sx = (i / columns) * srcW;
        const sw = Math.min(srcW - sx, (1.15 / columns) * srcW);
        const midTop = (s.topLeft + s.topRight) * 0.5;
        const midBot = (s.botLeft + s.botRight) * 0.5;
        const dh = Math.max(0.5, midBot - midTop);

        // Shear vertikal per-irisan agar sisi atas & bawah membentuk kurva trapesium mulus
        const slopeTop = (s.topRight - s.topLeft) / Math.max(dw, 0.5);
        ctx.save();
        ctx.translate(s.xLeft, s.topLeft);
        ctx.transform(1, slopeTop * 0.5, 0, 1, 0, 0);
        ctx.drawImage(imageSource, sx, 0, sw, srcH, 0, 0, dw + 0.5, dh);
        ctx.restore();
      }
      ctx.restore();

      if (rawT < 1) {
        this.rafId = requestAnimationFrame(step);
      } else {
        this.rafId = null;
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.canvas.style.display = 'none';
        if (onDone) onDone();
      }
    };

    this.rafId = requestAnimationFrame(step);
  }
}

window.GenieAnimator = GenieAnimator;
