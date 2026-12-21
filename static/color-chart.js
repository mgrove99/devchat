/* Shared full-range color chart: saturation/brightness square plus hue
   slider. Used by settings sheets that need any-color picking on a phone. */
(function () {
  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbToHex(r, g, b) {
    const p = (v) => Math.round(v).toString(16).padStart(2, "0");
    return "#" + p(r) + p(g) + p(b);
  }
  function rgbToHsv({ r, g, b }) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) {
      if (mx === r) h = 60 * (((g - b) / d) % 6);
      else if (mx === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    return { h, s: mx ? d / mx : 0, v: mx };
  }
  function hsvToRgb(h, s, v) {
    const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
  }
  function drag(el, fn) {
    let down = false;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      down = true;
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      fn(e);
    });
    el.addEventListener("pointermove", (e) => { if (down) fn(e); });
    const end = () => { down = false; };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }
  function attach(opts) {
    let hsv = rgbToHsv(hexToRgb(opts.color));
    function paint() {
      opts.sv.style.setProperty("--chart-hue", Math.round(hsv.h));
      opts.svCursor.style.left = (hsv.s * 100) + "%";
      opts.svCursor.style.top = ((1 - hsv.v) * 100) + "%";
      opts.hueCursor.style.left = (hsv.h / 360 * 100) + "%";
    }
    function commit() {
      const c = hsvToRgb(hsv.h, hsv.s, hsv.v);
      opts.onChange(rgbToHex(c.r, c.g, c.b));
    }
    drag(opts.sv, (e) => {
      const r = opts.sv.getBoundingClientRect();
      hsv.s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      hsv.v = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height));
      commit();
    });
    drag(opts.hue, (e) => {
      const r = opts.hue.getBoundingClientRect();
      hsv.h = Math.min(360, Math.max(0, ((e.clientX - r.left) / r.width) * 360));
      commit();
    });
    paint();
    return {
      paint,
      setColor(hex) {
        hsv = rgbToHsv(hexToRgb(hex));
        paint();
      },
    };
  }
  window.DVBColorChart = { attach, hexToRgb, rgbToHex, rgbToHsv, hsvToRgb };
})();
