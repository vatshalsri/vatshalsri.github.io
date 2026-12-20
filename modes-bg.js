// Page background: a dense tiled field of structured-light modes, fixed behind
// the whole page and drawn as complex fields: hue = phase, opacity = amplitude.
//   Laguerre–Gauss (LG): a vortex whose phase winds l times around a dark core,
//                        with p extra rings.
//   Bessel–Gauss (BG):   J_l(kr) rings under a Gaussian envelope; l = 0 has a
//                        bright core, l > 0 a dark vortex core.
// The cursor brightens, enlarges and speeds up the tiles near it. A click sends
// a ripple out from the click point; tiles swell as the wavefront passes, fade
// from colour to black and white in its wake, and switch to their next mode.
// The field is hidden at rest: only the tiles near the cursor, and the tiles a
// ripple is passing through, show. After a ripple the field fades back to blank.
// Decorative only (aria-hidden). With reduced motion nothing turns by itself and
// a click switches the modes at once, without the ripple.
(function () {
  const canvas = document.getElementById("modes-bg");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => reduceMotion.matches;

  // Pure modes (one sign of l), so the phase winding shows in the colour
  const MODES = [
    { kind: "lg", p: 0, l: 1 }, { kind: "bessel", l: 0 }, { kind: "lg", p: 1, l: 2 },
    { kind: "bessel", l: 2 }, { kind: "lg", p: 0, l: -3 }, { kind: "bessel", l: 1 },
    { kind: "lg", p: 2, l: 1 }, { kind: "bessel", l: -3 }, { kind: "lg", p: 1, l: 4 },
    { kind: "lg", p: 0, l: 2 },
  ];
  const SPRITE = 96;             // sprite resolution in pixels
  const SPIN = 0.00035;          // phase rate in rad/ms (petals turn at SPIN / l)
  const SWITCH_MS = 480;         // cross-fade between two modes
  const WAVE_SPEED = 0.9;        // ripple speed in px/ms
  const WAVE_WIDTH = 46;         // width of the wavefront's effect on tiles, px
  const WAKE = 3.5;              // the wave lingers this many widths behind its front
  const COLOUR_TRAIL = 2.2;      // colour fades to black and white over this many widths
  const TILE_FILL = 0.3;         // mode diameter as a share of the tile spacing
  const REACH = 95;              // radius of the cursor spotlight, px
  const ALPHA = { light: 0, dark: 0 };       // resting opacity: hidden
  const ALPHA_HOVER = 0.6;       // opacity right under the cursor
  const ALPHA_WAVE = 0.55;       // opacity on the ripple's wavefront

  let sprites = [];
  let monoSprites = [];
  let tiles = [];
  let ripples = [];              // {x, y, start}
  let W = 0, H = 0, cell = 72;
  let pointer = null;            // {x, y} in canvas pixels, or null
  let now = 0;

  // ---- mode fields ----------------------------------------------------------
  // Each mode is a complex field u = A(r) e^{i l phi}; A may change sign between
  // rings, which shows as a jump of half a turn in hue.
  function laguerre(p, a, x) {
    if (p === 0) return 1;
    let prev = 1, cur = 1 + a - x;
    for (let k = 1; k < p; k++) {
      const next = ((2 * k + 1 + a - x) * cur - (k + a) * prev) / (k + 1);
      prev = cur;
      cur = next;
    }
    return cur;
  }

  // J_n(x) from Bessel's integral, (1/pi) * int_0^pi cos(n t - x sin t) dt
  function besselJ(n, x) {
    const steps = 48;
    let sum = 0;
    for (let i = 0; i < steps; i++) {
      const t = ((i + 0.5) / steps) * Math.PI;
      sum += Math.cos(n * t - x * Math.sin(t));
    }
    return sum / steps;
  }

  // Signed radial amplitude A(r), r in units of the sprite's half-width
  function radial(mode) {
    const a = Math.abs(mode.l);
    if (mode.kind === "bessel") {
      const k = 13;      // radial frequency: about four rings inside the tile
      const w = 0.72;    // Gaussian envelope
      return (r) => besselJ(a, k * r) * Math.exp(-(r * r) / (w * w));
    }
    const w = 1 / (Math.sqrt((2 * mode.p + a + 1) / 2) + 1.35);
    return (r) => {
      const s = r / w;
      return Math.pow(Math.SQRT2 * s, a) * laguerre(mode.p, a, 2 * s * s) * Math.exp(-s * s);
    };
  }

  // Phase colour map: isoluminant, after Kovesi, "Good Colour Maps: How to
  // Design Them" (arXiv:1509.03700), Fig. 5: equally spaced points on a curve
  // through CIELAB at lightness 70. For phase the curve is closed into a full
  // hue circle, so the map is cyclic. Chroma 35 keeps every hue inside sRGB.
  // All phases have the same lightness, so brightness shows only the amplitude.
  const PHASE_L = 70;
  const PHASE_C = 35;
  const PHASE_LUT_SIZE = 360;

  function labToRgb(L, a, b) {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    const inv = (t) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
    const X = 0.95047 * inv(fx), Y = inv(fy), Z = 1.08883 * inv(fz);  // D65
    const lin = [
      3.2406 * X - 1.5372 * Y - 0.4986 * Z,
      -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
      0.0557 * X - 0.204 * Y + 1.057 * Z,
    ];
    const gamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
    return lin.map((c) => Math.round(Math.min(1, Math.max(0, gamma(c))) * 255));
  }

  const PHASE_LUT = Array.from({ length: PHASE_LUT_SIZE }, (_, i) => {
    const h = (i / PHASE_LUT_SIZE) * 2 * Math.PI;
    return labToRgb(PHASE_L, PHASE_C * Math.cos(h), PHASE_C * Math.sin(h));
  });

  // phase as a fraction of a turn, in [0, 1)
  function hueRgb(turn) {
    return PHASE_LUT[Math.floor(turn * PHASE_LUT_SIZE) % PHASE_LUT_SIZE];
  }

  // ---- sprites: hue = phase, opacity = amplitude ---------------------------
  // With `mono`, every pixel takes that one colour: amplitude only, no phase.
  function makeSprite(mode, mono) {
    const off = document.createElement("canvas");
    off.width = off.height = SPRITE;
    const octx = off.getContext("2d");
    const img = octx.createImageData(SPRITE, SPRITE);
    const A = radial(mode);
    const half = SPRITE / 2;
    const amp = new Float32Array(SPRITE * SPRITE);
    const hue = new Float32Array(SPRITE * SPRITE);
    let max = 0;
    for (let y = 0; y < SPRITE; y++) {
      for (let x = 0; x < SPRITE; x++) {
        const dx = (x - half + 0.5) / half, dy = (y - half + 0.5) / half;
        const a = A(Math.hypot(dx, dy));
        let phase = mode.l * Math.atan2(dy, dx) + (a < 0 ? Math.PI : 0);
        phase = ((phase % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const i = y * SPRITE + x;
        amp[i] = Math.abs(a);
        hue[i] = phase / (2 * Math.PI);
        if (amp[i] > max) max = amp[i];
      }
    }
    // Bessel rings fall off fast; a softer curve keeps the outer rings visible
    const gamma = mode.kind === "bessel" ? 0.6 : 0.85;
    for (let i = 0; i < amp.length; i++) {
      const [r, g, b] = mono || hueRgb(hue[i]);
      const o = i * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b;
      img.data[o + 3] = Math.round(Math.pow(amp[i] / max, gamma) * 255);
    }
    octx.putImageData(img, 0, 0);
    return off;
  }

  function cssRgb(name) {
    let h = getComputedStyle(root).getPropertyValue(name).trim().replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // Colour sprites for the phase, and black-and-white ones (in the text colour,
  // so white on dark and black on light) that a ripple's wake fades into
  function buildSprites() {
    const ink = cssRgb("--ink");
    sprites = MODES.map((m) => makeSprite(m));
    monoSprites = MODES.map((m) => makeSprite(m, ink));
  }

  // ---- tiles: a dense offset grid covering the viewport ---------------------
  // The canvas is fixed behind the whole page, so the field stays put while the
  // page scrolls over it and works in every section.
  function layout() {
    W = window.innerWidth;
    H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cell = Math.max(56, Math.min(88, W / 20));
    const rowStep = cell * 0.87;
    const rows = Math.ceil(H / rowStep) + 1;
    const cols = Math.ceil(W / cell) + 1;
    const old = tiles;
    tiles = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const prev = old[tiles.length];
        const mode = prev ? prev.mode : (i + 3 * j) % MODES.length;
        tiles.push({
          x: i * cell + (j % 2 ? cell / 2 : 0),
          y: j * rowStep + cell * 0.4,
          mode,
          from: mode,
          switchStart: -Infinity,
          pending: null,
          angle: prev ? prev.angle : i * 0.7 + j * 1.3,
          glow: 0,
          wave: 0,
        });
      }
    }
    draw();
    kick();
  }

  // ---- interaction ----------------------------------------------------------
  function advance(cx, cy) {
    now = performance.now();
    const instant = calm();
    if (!instant) ripples.push({ x: cx, y: cy, start: now });
    for (const t of tiles) {
      const d = Math.hypot(t.x - cx, t.y - cy);
      t.pending = { at: now + (instant ? 0 : d / WAVE_SPEED), mode: (t.mode + 1) % MODES.length };
    }
    kick();
  }

  // Clicks on anything interactive keep their own meaning
  const INTERACTIVE = "a, button, input, textarea, select, label, summary, form, .scene-figure, .site-header";

  document.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    pointer = { x: e.clientX, y: e.clientY };
    kick();
  });
  document.documentElement.addEventListener("pointerleave", () => { pointer = null; kick(); });
  document.addEventListener("click", (e) => {
    if (e.target.closest(INTERACTIVE)) return;
    const sel = window.getSelection && window.getSelection();
    if (sel && String(sel).length) return;  // don't fire while selecting text
    advance(e.clientX, e.clientY);
  });

  // ---- animation ------------------------------------------------------------
  const maxRadius = () => Math.hypot(W, H) + WAVE_WIDTH * 2;

  // Returns the wave's strength at a tile, and how colourful it is there:
  // full colour on the front, fading to black and white in the wake.
  function waveAt(t) {
    let w = 0, colourWeighted = 0;
    for (const rp of ripples) {
      const r = (now - rp.start) * WAVE_SPEED;
      const fade = 1 - r / maxRadius();
      const d = Math.hypot(t.x - rp.x, t.y - rp.y) - r;
      // sharp ahead of the front, a slower fade in its wake
      const width = d > 0 ? WAVE_WIDTH : WAVE_WIDTH * WAKE;
      const s = Math.exp(-(d * d) / (width * width)) * Math.max(0, fade);
      const colour = d >= 0 ? 1 : Math.max(0, 1 + d / (WAVE_WIDTH * COLOUR_TRAIL));
      w += s;
      colourWeighted += s * colour;
    }
    return { strength: Math.min(1, w), colour: w > 0 ? colourWeighted / w : 1 };
  }

  function update(dt) {
    ripples = ripples.filter((rp) => (now - rp.start) * WAVE_SPEED < maxRadius());
    let busy = ripples.length > 0;
    for (const t of tiles) {
      if (t.pending && now >= t.pending.at) {
        t.from = t.mode;
        t.mode = t.pending.mode;
        t.switchStart = now;
        t.pending = null;
      }
      if (t.pending || now - t.switchStart < SWITCH_MS) busy = true;

      let target = 0;
      if (pointer) {
        const d = Math.hypot(t.x - pointer.x, t.y - pointer.y) / REACH;
        target = Math.max(0, 1 - d);
        target *= target;
      }
      if (calm()) t.glow = target;
      else t.glow += (target - t.glow) * Math.min(1, dt / 140);
      // keep animating while anything is lit; at rest the field is invisible
      if (Math.abs(target - t.glow) > 0.002 || t.glow > 0.002) busy = true;

      if (ripples.length) {
        const wv = waveAt(t);
        t.wave = wv.strength;
        t.waveColour = wv.colour;
      } else {
        t.wave = 0;
        t.waveColour = 1;
      }

      if (!calm()) {
        // turning a pure mode by theta shifts its phase by l * theta, so the
        // colours cycle at the same rate whatever l is
        const l = Math.max(1, Math.abs(MODES[t.mode].l));
        t.angle += (dt * SPIN * (1 + 4 * t.glow + 6 * t.wave)) / l;
      }
    }
    return busy;
  }

  // colour = 1 draws the phase in full colour, 0 in black and white
  function drawSprite(idx, x, y, size, angle, alpha, colour) {
    if (alpha <= 0.002) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const a = Math.min(1, alpha);
    if (colour > 0.002) {
      ctx.globalAlpha = a * colour;
      ctx.drawImage(sprites[idx], -size / 2, -size / 2, size, size);
    }
    if (colour < 0.998) {
      ctx.globalAlpha = a * (1 - colour);
      ctx.drawImage(monoSprites[idx], -size / 2, -size / 2, size, size);
    }
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const base = root.dataset.theme === "dark" ? ALPHA.dark : ALPHA.light;
    for (const t of tiles) {
      const size = cell * TILE_FILL * (1 + 0.15 * t.glow + 0.3 * t.wave);
      const hover = ALPHA_HOVER * t.glow;
      const wave = ALPHA_WAVE * t.wave;
      const alpha = base + hover + wave;
      // the cursor always shows colour; the ripple's share follows its wake
      const colour = hover + wave > 0 ? (hover + wave * (t.waveColour ?? 1)) / (hover + wave) : 1;
      const s = calm() ? 1 : Math.min(1, (now - t.switchStart) / SWITCH_MS);
      const f = s * s * (3 - 2 * s);
      if (f < 1) drawSprite(t.from, t.x, t.y, size * (1 - 0.25 * f), t.angle, alpha * (1 - f), colour);
      drawSprite(t.mode, t.x, t.y, size * (0.75 + 0.25 * f), t.angle, alpha * f, colour);
    }
  }

  let running = false;
  let visible = true;
  let last = 0;
  function frame() {
    if (!running) return;
    const t = performance.now();  // same clock as the click handler
    const dt = last ? Math.min(t - last, 100) : 16;
    last = t;
    now = t;
    const keepGoing = update(dt);
    draw();
    if (keepGoing && visible && !document.hidden) requestAnimationFrame(frame);
    else running = false;
  }
  function kick() {
    if (running || !visible || document.hidden) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  }

  document.addEventListener("themechange", () => { buildSprites(); draw(); kick(); });
  document.addEventListener("visibilitychange", kick);
  reduceMotion.addEventListener && reduceMotion.addEventListener("change", kick);
  window.addEventListener("resize", layout);

  buildSprites();
  layout();
})();
