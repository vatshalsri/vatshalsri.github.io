// Hero figure: two interactive scenes on one canvas (the Laguerre–Gauss light
// modes live in the hero background, see modes-bg.js).
//   qec     - a distance-5 surface code with live syndromes
//   network - a metropolitan quantum network with entanglement swapping
// Every scene answers clicks on the canvas, and the action button below it does
// the same for keyboard users. With reduced motion, nothing moves by itself.
(function () {
  const canvas = document.getElementById("scene-canvas");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const labelEl = document.getElementById("scene-label");
  const textEl = document.getElementById("scene-text");
  const actionEl = document.getElementById("scene-action");
  const switches = document.querySelectorAll(".scene-switch button");
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => reduceMotion.matches;

  let W = 520;
  let H = 520;
  let colors = {};

  // ---- helpers ------------------------------------------------------------
  function readColors() {
    const cs = getComputedStyle(root);
    const v = (n) => cs.getPropertyValue(n).trim();
    colors = {
      bench: v("--bench"), ink: v("--ink"), graphite: v("--graphite"),
      rule: v("--rule"), pump: v("--pump"), paper: v("--paper"),
      warm: v("--warm"), mint: v("--mint"),
      dark: root.dataset.theme === "dark",
    };
  }
  function rgb(hex) {
    let h = hex.replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(hex, a) {
    const [r, g, b] = rgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }
  const font = (size, weight = 500) => `${weight} ${size}px "Outfit", "Helvetica Neue", Arial, sans-serif`;
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // ---- scene 2: surface code -------------------------------------------------
  function QecScene() {
    const d = 5;
    const qIndex = (i, j) => j * d + i;
    const errors = new Uint8Array(d * d); // 0 none, 1 X error, 2 Z error
    const flash = new Float32Array(d * d); // correction ring, 0..1

    // Rotated surface code: faces between qubits, checkerboard X/Z checks,
    // weight-2 X checks on the top and bottom edges, Z checks on left and right.
    const faces = [];
    for (let j = -1; j < d; j++) {
      for (let i = -1; i < d; i++) {
        const corners = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]
          .filter(([a, b]) => a >= 0 && a < d && b >= 0 && b < d);
        const type = (((i + j) % 2) + 2) % 2 === 0 ? "Z" : "X";
        let side = null;
        if (corners.length === 4) side = "bulk";
        else if (corners.length === 2) {
          if ((j === -1 || j === d - 1) && type === "X") side = j === -1 ? "top" : "bottom";
          else if ((i === -1 || i === d - 1) && type === "Z") side = i === -1 ? "left" : "right";
        }
        if (side) faces.push({ i, j, type, side, q: corners.map(([a, b]) => qIndex(a, b)), glow: 0 });
      }
    }

    let s = 60, ox = 0, oy = 0, r = 9;
    let clock = 0;
    let correctAt = null;
    let correcting = null; // { t, qs, cleared }
    let idleSince = 0;

    function layout() {
      const size = Math.min(W, H);
      const pad = size * 0.16;
      s = (size - 2 * pad) / (d - 1);
      ox = (W - (d - 1) * s) / 2;
      oy = (H - (d - 1) * s) / 2;
      r = s * 0.15;
    }
    const qx = (i) => ox + i * s;
    const qy = (j) => oy + j * s;

    // A Z check flags X errors on its qubits; an X check flags Z errors.
    function lit(f) {
      let parity = 0;
      for (const q of f.q) {
        if ((f.type === "Z" && errors[q] === 1) || (f.type === "X" && errors[q] === 2)) parity ^= 1;
      }
      return parity === 1;
    }
    const errorCount = () => errors.reduce((n, e) => n + (e ? 1 : 0), 0);

    function scheduleCorrection(delay) {
      correctAt = clock + delay;
      correcting = null;
    }

    function addRandomError() {
      const free = [];
      for (let q = 0; q < d * d; q++) if (!errors[q]) free.push(q);
      if (!free.length) return;
      const q = pick(free);
      const kind = Math.random() < 0.5 ? 1 : 2;
      errors[q] = kind;
      // Sometimes a neighbour fails too: an error chain, which lights checks
      // only at its two ends.
      if (Math.random() < 0.4) {
        const i = q % d, j = Math.floor(q / d);
        const nb = [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]
          .filter(([a, b]) => a >= 0 && a < d && b >= 0 && b < d && !errors[qIndex(a, b)]);
        if (nb.length) { const [a, b] = pick(nb); errors[qIndex(a, b)] = kind; }
      }
      scheduleCorrection(1900);
    }

    function faceCenter(f) {
      const cx = qx(f.i + 0.5), cy = qy(f.j + 0.5);
      const inset = s * 0.28;
      if (f.side === "top") return [cx, qy(0) - inset];
      if (f.side === "bottom") return [cx, qy(d - 1) + inset];
      if (f.side === "left") return [qx(0) - inset, cy];
      if (f.side === "right") return [qx(d - 1) + inset, cy];
      return [cx, cy];
    }

    function facePath(f) {
      ctx.beginPath();
      if (f.side === "bulk") {
        ctx.rect(qx(f.i), qy(f.j), s, s);
      } else if (f.side === "top") {
        ctx.arc(qx(f.i + 0.5), qy(0), s / 2, Math.PI, 2 * Math.PI);
      } else if (f.side === "bottom") {
        ctx.arc(qx(f.i + 0.5), qy(d - 1), s / 2, 0, Math.PI);
      } else if (f.side === "left") {
        ctx.arc(qx(0), qy(f.j + 0.5), s / 2, Math.PI / 2, (3 * Math.PI) / 2);
      } else {
        ctx.arc(qx(d - 1), qy(f.j + 0.5), s / 2, -Math.PI / 2, Math.PI / 2);
      }
      ctx.closePath();
    }

    function label() {
      if (correcting) {
        const n = correcting.qs.length;
        return `Decoder correcting ${n} error${n === 1 ? "" : "s"}`;
      }
      const n = faces.filter(lit).length;
      if (n) return `Syndrome: ${n} check${n === 1 ? "" : "s"} lit`;
      if (errorCount()) return "Errors present, but no check sees them";
      return "Surface code, distance 5: no errors detected";
    }

    layout();

    return {
      text: "A distance-5 surface code. Click a data qubit to give it an X or Z error. The stabilizer checks around it light up, and that syndrome is what a real-time decoder reads to find and correct errors.",
      action: "Add an error",
      aria: "Surface code lattice of 25 data qubits surrounded by stabilizer checks",
      label,
      onAction: addRandomError,
      onClick(x, y) {
        let best = -1, bestD = Infinity;
        for (let q = 0; q < d * d; q++) {
          const dx = x - qx(q % d), dy = y - qy(Math.floor(q / d));
          const dist = Math.hypot(dx, dy);
          if (dist < bestD) { bestD = dist; best = q; }
        }
        if (bestD > s * 0.45) return;
        errors[best] = (errors[best] + 1) % 3;
        scheduleCorrection(2200);
      },
      resize: layout,
      update(dt) {
        clock += dt;
        const k = calm() ? 1 : Math.min(1, dt / 140);
        for (const f of faces) f.glow += ((lit(f) ? 1 : 0) - f.glow) * k;
        for (let q = 0; q < d * d; q++) flash[q] = Math.max(0, flash[q] - dt / 700);

        if (correctAt !== null && clock >= correctAt) {
          correctAt = null;
          const qs = [];
          for (let q = 0; q < d * d; q++) if (errors[q]) qs.push(q);
          if (qs.length) correcting = { t: 0, qs, cleared: false };
        }
        if (correcting) {
          correcting.t += calm() ? 1000 : dt;
          if (!correcting.cleared && correcting.t >= 450) {
            for (const q of correcting.qs) { errors[q] = 0; flash[q] = calm() ? 0 : 1; }
            correcting.cleared = true;
          }
          if (correcting.t >= 900) { correcting = null; idleSince = clock; }
        }
        if (!calm() && !correcting && correctAt === null && !errorCount() && clock - idleSince > 2600) {
          addRandomError();
        }
      },
      draw() {
        ctx.clearRect(0, 0, W, H);
        const pulse = 0.5 + 0.5 * Math.sin(clock / 260);

        for (const f of faces) {
          facePath(f);
          ctx.fillStyle = f.type === "X"
            ? rgba(colors.pump, colors.dark ? 0.2 : 0.14)
            : rgba(colors.ink, colors.dark ? 0.09 : 0.06);
          ctx.fill();
          if (f.glow > 0.01) {
            ctx.fillStyle = rgba(colors.warm, (0.45 + 0.3 * pulse) * f.glow);
            ctx.fill();
          }
          ctx.lineWidth = 2;
          ctx.strokeStyle = colors.bench;
          ctx.stroke();
        }

        // Measurement qubits at the centre of each check.
        for (const f of faces) {
          const [cx, cy] = faceCenter(f);
          const g = f.glow;
          if (g > 0.01) {
            ctx.save();
            ctx.shadowColor = colors.warm;
            ctx.shadowBlur = 16 * g;
            ctx.beginPath();
            ctx.arc(cx, cy, r * (0.55 + 0.25 * g * pulse), 0, 2 * Math.PI);
            ctx.fillStyle = colors.warm;
            ctx.globalAlpha = Math.max(0.35, g);
            ctx.fill();
            ctx.restore();
          } else {
            ctx.beginPath();
            ctx.arc(cx, cy, r * 0.42, 0, 2 * Math.PI);
            ctx.fillStyle = rgba(colors.graphite, 0.45);
            ctx.fill();
          }
        }

        // Data qubits.
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = font(Math.round(r * 1.15), 700);
        for (let q = 0; q < d * d; q++) {
          const x = qx(q % d), y = qy(Math.floor(q / d));
          if (flash[q] > 0) {
            ctx.beginPath();
            ctx.arc(x, y, r * (1.2 + 1.6 * (1 - flash[q])), 0, 2 * Math.PI);
            ctx.strokeStyle = rgba(colors.mint, flash[q]);
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(x, y, r, 0, 2 * Math.PI);
          const e = errors[q];
          ctx.fillStyle = e ? colors.ink : colors.paper;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = e ? colors.ink : colors.graphite;
          ctx.stroke();
          if (e) {
            ctx.fillStyle = colors.bench;
            ctx.fillText(e === 1 ? "X" : "Z", x, y + 0.5);
          }
        }
      },
    };
  }

  // ---- scene 3: metropolitan quantum network ---------------------------------
  function NetworkScene() {
    const sites = [
      { n: "Leiden", x: 0.36, y: 0.08 },
      { n: "The Hague", x: 0.08, y: 0.36 },
      { n: "Zoetermeer", x: 0.6, y: 0.32 },
      { n: "Delft", x: 0.32, y: 0.55 },
      { n: "Gouda", x: 0.94, y: 0.55 },
      { n: "Schiedam", x: 0.12, y: 0.86 },
      { n: "Rotterdam", x: 0.58, y: 0.9 },
    ];
    const links = [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 5], [3, 6], [5, 6], [4, 6]];
    const adj = sites.map(() => []);
    for (const [a, b] of links) { adj[a].push(b); adj[b].push(a); }

    const DIST = 900;   // photon pairs travel over every link
    const SWAP = 520;   // one entanglement swap per intermediate site
    const LINK = 450;   // end-to-end link appears
    const HOLD = 2600;  // end-to-end link stays
    const FADE = 600;

    let px = [], py = [];
    let clock = 0;
    let req = null;      // { path, t }
    let selected = null;
    let idleSince = 0;

    function layout() {
      const padX = W * 0.13, padY = H * 0.1;
      px = sites.map((s) => padX + s.x * (W - 2 * padX));
      py = sites.map((s) => padY + s.y * (H - 2 * padY));
    }

    function route(a, b) {
      const prev = new Array(sites.length).fill(-1);
      const seen = new Set([a]);
      const queue = [a];
      while (queue.length) {
        const u = queue.shift();
        if (u === b) break;
        for (const v of adj[u]) if (!seen.has(v)) { seen.add(v); prev[v] = u; queue.push(v); }
      }
      const path = [b];
      while (path[0] !== a) path.unshift(prev[path[0]]);
      return path;
    }

    const swapsOf = (path) => Math.max(0, path.length - 2);
    const total = (path) => DIST + SWAP * swapsOf(path) + LINK + HOLD + FADE;

    function start(a, b) {
      const path = route(a, b);
      req = { path, t: calm() ? DIST + SWAP * swapsOf(path) + LINK : 0 };
      selected = null;
    }

    function randomRequest() {
      let a, b, tries = 0;
      do {
        a = Math.floor(Math.random() * sites.length);
        b = Math.floor(Math.random() * sites.length);
        tries++;
      } while ((a === b || route(a, b).length < 3) && tries < 50);
      start(a, b);
    }

    function wavy(x1, y1, x2, y2, phase, amp) {
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const nx = -dy / len, ny = dx / len;
      const waves = Math.max(2, Math.round(len / 22));
      ctx.beginPath();
      for (let k = 0; k <= 48; k++) {
        const u = k / 48;
        const off = amp * Math.sin(u * Math.PI * 2 * waves + phase) * Math.sin(u * Math.PI);
        const x = x1 + dx * u + nx * off, y = y1 + dy * u + ny * off;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    function label() {
      if (selected !== null) return `${sites[selected].n} selected: click a second site`;
      if (!req) return "Metropolitan quantum network";
      const { path, t } = req;
      const A = sites[path[0]].n, B = sites[path[path.length - 1]].n;
      const swaps = swapsOf(path);
      if (t < DIST) return `Entangling each fibre link from ${A} to ${B}`;
      if (t < DIST + SWAP * swaps) {
        const k = Math.floor((t - DIST) / SWAP);
        return `Entanglement swapping at ${sites[path[1 + k]].n}`;
      }
      return `${A} and ${B} share an entangled pair`;
    }

    layout();

    return {
      text: "Click two sites to entangle them. Photon pairs entangle each fibre link, then entanglement swapping at the sites in between joins the links into one end-to-end entangled pair.",
      action: "Connect two sites",
      aria: "Map of a quantum network linking Leiden, The Hague, Zoetermeer, Delft, Gouda, Schiedam and Rotterdam",
      label,
      onAction: randomRequest,
      onClick(x, y) {
        let hit = -1;
        for (let k = 0; k < sites.length; k++) {
          if (Math.hypot(x - px[k], y - py[k]) < 22) hit = k;
        }
        if (hit < 0) { selected = null; return; }
        if (selected === null || selected === hit) { selected = hit; req = null; return; }
        start(selected, hit);
      },
      resize: layout,
      update(dt) {
        clock += dt;
        if (req) {
          const end = DIST + SWAP * swapsOf(req.path) + LINK;
          if (calm()) req.t = Math.max(req.t, end); // hold the finished link, no fade
          else {
            req.t += dt;
            if (req.t >= total(req.path)) { req = null; idleSince = clock; }
          }
        } else if (!calm() && selected === null && clock - idleSince > 1600) {
          randomRequest();
        }
      },
      draw() {
        ctx.clearRect(0, 0, W, H);
        const wobble = clock / 180;

        // Fibre.
        ctx.lineCap = "round";
        ctx.lineWidth = 2;
        ctx.strokeStyle = colors.rule;
        for (const [a, b] of links) {
          ctx.beginPath(); ctx.moveTo(px[a], py[a]); ctx.lineTo(px[b], py[b]); ctx.stroke();
        }

        let endpoints = [];
        if (req) {
          const { path, t } = req;
          const swaps = swapsOf(path);
          const tSwapEnd = DIST + SWAP * swaps;
          const fadeStart = tSwapEnd + LINK + HOLD;
          const alive = calm() ? 1 : 1 - ease((t - fadeStart) / FADE);
          endpoints = [path[0], path[path.length - 1]];

          // Per-link entanglement, from photon arrival until it is swapped away.
          for (let h = 0; h < path.length - 1; h++) {
            const a = path[h], b = path[h + 1];
            const mx = (px[a] + px[b]) / 2, my = (py[a] + py[b]) / 2;
            if (t < DIST) {
              const u = ease(t / DIST);
              // A photon pair leaves a source mid-link, one photon towards each site.
              ctx.save();
              ctx.shadowColor = colors.pump;
              ctx.shadowBlur = 12;
              ctx.fillStyle = colors.pump;
              for (const [ex, ey] of [[px[a], py[a]], [px[b], py[b]]]) {
                ctx.beginPath();
                ctx.arc(mx + (ex - mx) * u, my + (ey - my) * u, 4.5, 0, 2 * Math.PI);
                ctx.fill();
              }
              ctx.restore();
              ctx.beginPath();
              ctx.arc(mx, my, 3, 0, 2 * Math.PI);
              ctx.fillStyle = rgba(colors.pump, 1 - u);
              ctx.fill();
            } else {
              const linkFade = 1 - ease((t - tSwapEnd) / LINK);
              if (linkFade > 0) {
                ctx.lineWidth = 2.5;
                ctx.strokeStyle = rgba(colors.pump, 0.85 * linkFade);
                wavy(px[a], py[a], px[b], py[b], wobble, 4);
              }
            }
          }

          // Entanglement swapping at the intermediate sites, one after another.
          for (let k = 0; k < swaps; k++) {
            const t0 = DIST + SWAP * k;
            const u = (t - t0) / SWAP;
            if (u > 0 && u < 1.4) {
              const n = path[1 + k];
              ctx.beginPath();
              ctx.arc(px[n], py[n], 9 + 26 * ease(u / 1.4), 0, 2 * Math.PI);
              ctx.strokeStyle = rgba(colors.pump, 1 - ease(u / 1.4));
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          }

          // The end-to-end pair: an arc straight between the two sites.
          if (t >= tSwapEnd) {
            const u = calm() ? 1 : ease((t - tSwapEnd) / LINK);
            const a = path[0], b = path[path.length - 1];
            const mx = (px[a] + px[b]) / 2, my = (py[a] + py[b]) / 2;
            const dx = px[b] - px[a], dy = py[b] - py[a];
            const bend = 0.22;
            const cx = mx - dy * bend, cy = my + dx * bend;
            ctx.save();
            ctx.globalAlpha = u * alive;
            ctx.shadowColor = colors.mint;
            ctx.shadowBlur = 14;
            ctx.strokeStyle = colors.mint;
            ctx.lineWidth = 3;
            ctx.setLineDash([2, 7]);
            ctx.lineDashOffset = -clock / 40;
            ctx.beginPath();
            ctx.moveTo(px[a], py[a]);
            ctx.quadraticCurveTo(cx, cy, px[b], py[b]);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Sites.
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        for (let k = 0; k < sites.length; k++) {
          const isEnd = endpoints.includes(k) || selected === k;
          if (selected === k) {
            ctx.beginPath();
            ctx.arc(px[k], py[k], 14, 0, 2 * Math.PI);
            ctx.strokeStyle = colors.pump;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(px[k], py[k], 7, 0, 2 * Math.PI);
          ctx.fillStyle = isEnd ? colors.pump : colors.paper;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = isEnd ? colors.pump : colors.ink;
          ctx.stroke();
          ctx.font = font(13, isEnd ? 700 : 500);
          // A halo in the background colour keeps fibre lines from cutting the name.
          ctx.lineJoin = "round";
          ctx.lineWidth = 5;
          ctx.strokeStyle = colors.bench;
          ctx.strokeText(sites[k].n, px[k], py[k] + 13);
          ctx.fillStyle = isEnd ? colors.ink : colors.graphite;
          ctx.fillText(sites[k].n, px[k], py[k] + 13);
        }
      },
    };
  }

  // ---- runner ----------------------------------------------------------------
  readColors();
  const scenes = { qec: QecScene(), network: NetworkScene() };
  let scene = scenes.qec;
  let lastLabel = null;

  function refreshLabel() {
    const l = scene.label();
    if (l !== lastLabel) { labelEl.textContent = l; lastLabel = l; }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const sc of Object.values(scenes)) sc.resize && sc.resize();
    scene.draw(true);
  }

  function setScene(name) {
    scene = scenes[name];
    switches.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.scene === name)));
    textEl.textContent = scene.text;
    actionEl.textContent = scene.action;
    canvas.setAttribute("aria-label", scene.aria);
    lastLabel = null;
    refreshLabel();
    scene.draw(true);
  }

  let running = false;
  let last = 0;
  let visible = true;
  function frame(t) {
    if (!running) return;
    const dt = last ? Math.min(t - last, 100) : 16;
    last = t;
    scene.update(dt);
    scene.draw(false);
    refreshLabel();
    requestAnimationFrame(frame);
  }
  function updateRunning() {
    const should = visible && !document.hidden;
    if (should && !running) { running = true; last = 0; requestAnimationFrame(frame); }
    else if (!should) running = false;
  }

  switches.forEach((b) => b.addEventListener("click", () => setScene(b.dataset.scene)));
  actionEl.addEventListener("click", () => { scene.onAction(); refreshLabel(); scene.draw(true); });
  canvas.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    scene.onClick(e.clientX - rect.left, e.clientY - rect.top);
    refreshLabel();
    scene.draw(true);
  });
  document.addEventListener("themechange", () => {
    readColors();
    for (const sc of Object.values(scenes)) sc.onTheme && sc.onTheme();
    scene.draw(true);
  });
  document.addEventListener("visibilitychange", updateRunning);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; updateRunning(); }).observe(canvas);
  }
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => scene.draw(true));

  resize();
  setScene("qec");
  updateRunning();
})();
