// Mode pelangi: hue dihitung dari jam sistem agar Hub dan maskot selalu seirama
window.KinaRGB = {
  settings(p) {
    return {
      on: Boolean(p && p['rgb.on']),
      period: Math.max(2, Math.min(30, Number(p && p['rgb.period']) || 12)),
      targets: (p && p['rgb.targets']) || ['widget', 'robot']
    };
  },
  color(period, light) {
    const h = (((Date.now() / 1000) % period) / period) * 360;
    const l = light / 100;
    const a = 0.9 * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return (f(0) << 16) | (f(8) << 8) | f(4);
  }
};
