// Hero figure: two interactive scenes on one canvas (the Laguerre–Gauss light
// modes live in the hero background, see modes-bg.js).
//   qec     - a surface code growing from distance 3 to 9, then lattice surgery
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

  // ---- scene 1: surface code, growing from distance 3 to 9, then lattice surgery
  // Stages run on their own (unless reduced motion is on); "Next step" moves on
  // by hand. Clicking a data qubit adds an error at any stage.
  function QecScene() {
    const SURGERY_D = 5;       // distance of each patch in the lattice-surgery demo
    const PATCH_HOLD = 7000;   // time on each distance, ms
    const GROW_MS = 1100;      // growth animation between distances
    const FADE_MS = 1000;      // cross-fade between unrelated layouts
    const MERGE_MS = 1200;     // merge and split animations
    const USER_PAUSE = 6000;   // no automatic stage change right after a click
    const stages = [
      { kind: "patch", d: 3 },
      { kind: "patch", d: 5 },
      { kind: "patch", d: 7 },
      { kind: "patch", d: 9 },
      { kind: "surgery", merged: false, hold: 3400, step: "before" },
      { kind: "surgery", merged: true, hold: 5600, step: "merged" },
      { kind: "surgery", merged: false, hold: 3400, step: "after" },
    ];

    // Rotated surface code on the w x h data qubits with top-left corner (i0, j0).
    // Checks sit on the faces between qubits in a checkerboard of X and Z; the
    // weight-2 checks on the top and bottom edges are X, on the left and right Z.
    function rectFaces(w, h, i0, j0) {
      const faces = [];
      const inside = (a, b) => a >= i0 && a < i0 + w && b >= j0 && b < j0 + h;
      for (let j = j0 - 1; j < j0 + h; j++) {
        for (let i = i0 - 1; i < i0 + w; i++) {
          const corners = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].filter(([a, b]) => inside(a, b));
          const type = (((i + j) % 2) + 2) % 2 === 0 ? "Z" : "X";
          let side = null;
          if (corners.length === 4) side = "bulk";
          else if (corners.length === 2) {
            if ((j === j0 - 1 || j === j0 + h - 1) && type === "X") side = j === j0 - 1 ? "top" : "bottom";
            else if ((i === i0 - 1 || i === i0 + w - 1) && type === "Z") side = i === i0 - 1 ? "left" : "right";
          }
          if (side) faces.push({ key: `${i},${j},${side}`, i, j, type, side, q: corners.map(([a, b]) => `${a},${b}`) });
        }
      }
      return faces;
    }
    function rectQubits(w, h, i0, j0) {
      const qs = [];
      for (let j = j0; j < j0 + h; j++) for (let i = i0; i < i0 + w; i++) qs.push({ key: `${i},${j}`, i, j });
      return qs;
    }
    function geometry(stage) {
      let faces, qubits;
      if (stage.kind === "patch") {
        faces = rectFaces(stage.d, stage.d, 0, 0);
        qubits = rectQubits(stage.d, stage.d, 0, 0);
      } else if (stage.merged) {
        faces = rectFaces(2 * SURGERY_D + 1, SURGERY_D, 0, 0);
        qubits = rectQubits(2 * SURGERY_D + 1, SURGERY_D, 0, 0);
      } else {
        faces = [...rectFaces(SURGERY_D, SURGERY_D, 0, 0), ...rectFaces(SURGERY_D, SURGERY_D, SURGERY_D + 1, 0)];
        qubits = [...rectQubits(SURGERY_D, SURGERY_D, 0, 0), ...rectQubits(SURGERY_D, SURGERY_D, SURGERY_D + 1, 0)];
      }
      const is = qubits.map((q) => q.i), js = qubits.map((q) => q.j);
      return {
        faces, qubits,
        cx: (Math.min(...is) + Math.max(...is)) / 2,
        cy: (Math.min(...js) + Math.max(...js)) / 2,
        spanX: Math.max(...is) - Math.min(...is),
        spanY: Math.max(...js) - Math.min(...js),
      };
    }
    // Checks that exist only once the patches merge: the seam.
    const splitKeys = new Set(geometry(stages[4]).faces.map((f) => f.key));

    let index = 0;
    let geo = geometry(stages[0]);
    let trans = null;          // { from, offset: [di, dj] | null, t, dur, grow }
    let errors = new Map();    // qubit key -> 1 (X error) or 2 (Z error)
    let flash = new Map();     // qubit key -> correction ring, 1..0
    let glow = new Map();      // face key -> syndrome glow, 0..1
    let seam = 0;              // seam highlight while merged, 0..1
    let clock = 0, stageTime = 0, idleSince = 0, pauseUntil = 0;
    let correctAt = null;
    let correcting = null;     // { t, keys, cleared }

    // Spacing and centre for a layout, in canvas pixels.
    function fit(g) {
      const size = Math.min(W, H);
      const pad = size * 0.13;
      const s = Math.min((W - 2 * pad) / Math.max(1, g.spanX), (H - 2 * pad) / Math.max(1, g.spanY), size * 0.2);
      return { s, cx: g.cx, cy: g.cy };
    }

    const stage = () => stages[index];
    const errorCount = () => errors.size;
    const lit = (f) => {
      let parity = 0;
      for (const k of f.q) {
        const e = errors.get(k);
        if ((f.type === "Z" && e === 1) || (f.type === "X" && e === 2)) parity ^= 1;
      }
      return parity === 1;
    };

    function scheduleCorrection(delay) { correctAt = clock + delay; correcting = null; }

    // Picks one error, sometimes with a neighbour failing too: an error chain,
    // which lights checks only at its ends.
    function randomErrorPick() {
      const free = geo.qubits.filter((q) => !errors.has(q.key));
      if (!free.length) return null;
      const q = pick(free);
      const kind = Math.random() < 0.5 ? 1 : 2;
      const keys = [q.key];
      if (Math.random() < 0.4) {
        const all = new Set(geo.qubits.map((p) => p.key));
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => `${q.i + a},${q.j + b}`)
          .filter((k) => all.has(k) && !errors.has(k));
        if (nb.length) keys.push(pick(nb));
      }
      return { keys, kind };
    }

    function addRandomError() {
      if (trans) return;
      // A chain along an edge can equal a check itself and light nothing;
      // the demo skips those so every random error visibly lights checks.
      const MAX_TRIES = 12;
      for (let tryNo = 0; tryNo < MAX_TRIES; tryNo++) {
        const choice = randomErrorPick();
        if (!choice) return;
        for (const k of choice.keys) errors.set(k, choice.kind);
        if (geo.faces.some(lit)) break;
        for (const k of choice.keys) errors.delete(k);
      }
      if (errors.size) scheduleCorrection(1900);
    }

    function goTo(next) {
      const from = geo, a = stage(), b = stages[next];
      let offset = null, dur = FADE_MS, grow = false;
      if (a.kind === "patch" && b.kind === "patch" && b.d > a.d) {
        offset = [(b.d - a.d) / 2, (b.d - a.d) / 2]; dur = GROW_MS; grow = true;
      } else if (a.kind === "surgery" && b.kind === "surgery") {
        offset = [0, 0]; dur = MERGE_MS;
      }
      index = next;
      geo = geometry(b);
      errors = new Map(); flash = new Map(); glow = new Map();
      correctAt = null; correcting = null;
      trans = calm() ? null : { from, offset, t: 0, dur, grow, fromStage: a };
      stageTime = 0;
      idleSince = clock;
    }

    // What to draw this frame: faces and qubits with opacities, and the layout.
    function view() {
      const L = fit(geo);
      const all = (g, alpha, layout) => ({
        faces: g.faces.map((f) => ({ f, alpha })),
        qubits: g.qubits.map((q) => ({ q, alpha })),
        layout,
      });
      if (!trans) return all(geo, 1, L);
      const u = ease(trans.t / trans.dur);
      const F = fit(trans.from);
      if (!trans.offset) {
        return u < 0.5 ? all(trans.from, 1 - 2 * u, F) : all(geo, 2 * u - 1, L);
      }
      const [di, dj] = trans.offset;
      const shiftF = (f) => ({ ...f, i: f.i + di, j: f.j + dj, key: `${f.i + di},${f.j + dj},${f.side}` });
      const fromFaces = trans.from.faces.map(shiftF);
      const fromQ = new Set(trans.from.qubits.map((q) => `${q.i + di},${q.j + dj}`));
      const fromF = new Set(fromFaces.map((f) => f.key));
      const toF = new Set(geo.faces.map((f) => f.key));
      const faces = [
        ...geo.faces.map((f) => ({ f, alpha: fromF.has(f.key) ? 1 : u })),
        ...fromFaces.filter((f) => !toF.has(f.key)).map((f) => ({ f, alpha: 1 - u })),
      ];
      const qubits = geo.qubits.map((q) => ({ q, alpha: fromQ.has(q.key) ? 1 : u }));
      const layout = {
        s: F.s + (L.s - F.s) * u,
        cx: F.cx + di + (L.cx - F.cx - di) * u,
        cy: F.cy + dj + (L.cy - F.cy - dj) * u,
      };
      return { faces, qubits, layout };
    }

    function label() {
      const st = stage();
      if (trans && trans.grow) return `Growing the code: distance ${trans.fromStage.d} to ${st.d}`;
      if (correcting) {
        const n = correcting.keys.length;
        return `Decoder correcting ${n} error${n === 1 ? "" : "s"}`;
      }
      const n = geo.faces.filter(lit).length;
      if (n) return `Syndrome: ${n} check${n === 1 ? "" : "s"} lit`;
      if (errorCount()) return "Errors present, but no check sees them";
      if (st.kind === "patch") {
        const t = (st.d - 1) / 2;
        return `Distance ${st.d}: corrects any ${t} error${t === 1 ? "" : "s"}`;
      }
      if (st.step === "before") return "Lattice surgery: two logical qubits";
      if (st.step === "merged") return "Merged: the seam measures X⊗X";
      return "Split again: joint measurement done";
    }

    function caption() {
      const st = stage();
      if (st.kind === "patch") {
        return `A distance-${st.d} surface code: ${st.d * st.d} data qubits hold one logical qubit. Click a data qubit to give it an X or Z error. The checks around it light up, and a real-time decoder reads them to correct it.`;
      }
      return "Lattice surgery, how surface codes compute: two distance-5 logical qubits merge along their edge. The new checks in the seam, in mint, measure X⊗X between them, and splitting them again completes the operation.";
    }

    // ---- drawing helpers, in the frame's layout
    let LX = (i) => i, LY = (j) => j, S = 40;
    function setLayout(l) {
      S = l.s;
      LX = (i) => W / 2 + (i - l.cx) * S;
      LY = (j) => H / 2 + (j - l.cy) * S;
    }
    function facePath(f) {
      ctx.beginPath();
      const x = LX(f.i), y = LY(f.j);
      if (f.side === "bulk") ctx.rect(x, y, S, S);
      else if (f.side === "top") ctx.arc(x + S / 2, y + S, S / 2, Math.PI, 2 * Math.PI);
      else if (f.side === "bottom") ctx.arc(x + S / 2, y, S / 2, 0, Math.PI);
      else if (f.side === "left") ctx.arc(x + S, y + S / 2, S / 2, Math.PI / 2, (3 * Math.PI) / 2);
      else ctx.arc(x, y + S / 2, S / 2, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
    }
    function faceCenter(f) {
      const x = LX(f.i), y = LY(f.j), inset = S * 0.22;
      if (f.side === "top") return [x + S / 2, y + S - inset];
      if (f.side === "bottom") return [x + S / 2, y + inset];
      if (f.side === "left") return [x + S - inset, y + S / 2];
      if (f.side === "right") return [x + inset, y + S / 2];
      return [x + S / 2, y + S / 2];
    }

    return {
      text: caption(),
      caption,
      action: "Add an error",
      aria: "Surface code lattice growing from distance 3 to 9, then two patches joined by lattice surgery",
      label,
      onAction() { addRandomError(); pauseUntil = clock + USER_PAUSE; },
      onNext() { goTo((index + 1) % stages.length); },
      onClick(x, y) {
        if (trans) return;
        setLayout(fit(geo));
        let best = null, bestD = Infinity;
        for (const q of geo.qubits) {
          const dist = Math.hypot(x - LX(q.i), y - LY(q.j));
          if (dist < bestD) { bestD = dist; best = q; }
        }
        if (!best || bestD > S * 0.45) return;
        const next = ((errors.get(best.key) || 0) + 1) % 3;
        if (next) errors.set(best.key, next); else errors.delete(best.key);
        scheduleCorrection(2200);
        pauseUntil = clock + USER_PAUSE;
      },
      resize() {},
      update(dt) {
        clock += dt;
        if (trans) {
          trans.t += dt;
          if (trans.t >= trans.dur) trans = null;
        }
        stageTime += dt;
        const k = calm() ? 1 : Math.min(1, dt / 140);
        for (const f of geo.faces) glow.set(f.key, (glow.get(f.key) || 0) + ((lit(f) ? 1 : 0) - (glow.get(f.key) || 0)) * k);
        for (const [key, v] of flash) { if (v - dt / 700 <= 0) flash.delete(key); else flash.set(key, v - dt / 700); }
        const merged = stage().kind === "surgery" && stage().merged && !trans;
        seam += ((merged ? 1 : 0) - seam) * (calm() ? 1 : Math.min(1, dt / 300));

        if (correctAt !== null && clock >= correctAt) {
          correctAt = null;
          const keys = [...errors.keys()];
          if (keys.length) correcting = { t: 0, keys, cleared: false };
        }
        if (correcting) {
          correcting.t += calm() ? 1000 : dt;
          if (!correcting.cleared && correcting.t >= 450) {
            for (const key of correcting.keys) { errors.delete(key); if (!calm()) flash.set(key, 1); }
            correcting.cleared = true;
          }
          if (correcting.t >= 900) { correcting = null; idleSince = clock; }
        }
        if (calm() || trans) return;

        const st = stage();
        const hold = st.kind === "patch" ? PATCH_HOLD : st.hold;
        const clean = !correcting && correctAt === null && !errorCount();
        if (st.kind === "patch" && clean && stageTime < hold - 2500 && clock - idleSince > 2200) addRandomError();
        if (stageTime >= hold && clean && clock - idleSince > 700 && clock >= pauseUntil) goTo((index + 1) % stages.length);
      },
      draw() {
        ctx.clearRect(0, 0, W, H);
        const v = view();
        setLayout(v.layout);
        const pulse = 0.5 + 0.5 * Math.sin(clock / 260);
        const r = Math.max(3, S * 0.15);

        for (const { f, alpha } of v.faces) {
          if (alpha <= 0.01) continue;
          ctx.globalAlpha = alpha;
          facePath(f);
          ctx.fillStyle = f.type === "X"
            ? rgba(colors.pump, colors.dark ? 0.2 : 0.14)
            : rgba(colors.ink, colors.dark ? 0.09 : 0.06);
          ctx.fill();
          const isSeam = stage().kind === "surgery" && !splitKeys.has(f.key);
          if (isSeam && (seam > 0.01 || trans)) {
            ctx.fillStyle = rgba(colors.mint, (0.28 + 0.2 * pulse) * Math.max(seam, trans ? 0.6 : 0));
            ctx.fill();
          }
          const g = glow.get(f.key) || 0;
          if (g > 0.01) {
            ctx.fillStyle = rgba(colors.warm, (0.45 + 0.3 * pulse) * g);
            ctx.fill();
          }
          ctx.lineWidth = S > 30 ? 2 : 1.25;
          ctx.strokeStyle = colors.bench;
          ctx.stroke();
        }

        // Measurement qubits at the centre of each check.
        for (const { f, alpha } of v.faces) {
          if (alpha <= 0.01) continue;
          ctx.globalAlpha = alpha;
          const [cx, cy] = faceCenter(f);
          const g = glow.get(f.key) || 0;
          if (g > 0.01) {
            ctx.save();
            ctx.shadowColor = colors.warm;
            ctx.shadowBlur = 16 * g;
            ctx.beginPath();
            ctx.arc(cx, cy, r * (0.55 + 0.25 * g * pulse), 0, 2 * Math.PI);
            ctx.fillStyle = colors.warm;
            ctx.globalAlpha = alpha * Math.max(0.35, g);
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
        for (const { q, alpha } of v.qubits) {
          if (alpha <= 0.01) continue;
          ctx.globalAlpha = alpha;
          const x = LX(q.i), y = LY(q.j);
          const fl = flash.get(q.key) || 0;
          if (fl > 0) {
            ctx.beginPath();
            ctx.arc(x, y, r * (1.2 + 1.6 * (1 - fl)), 0, 2 * Math.PI);
            ctx.strokeStyle = rgba(colors.mint, fl);
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(x, y, r, 0, 2 * Math.PI);
          const e = errors.get(q.key);
          ctx.fillStyle = e ? colors.ink : colors.paper;
          ctx.fill();
          ctx.lineWidth = r > 5 ? 1.5 : 1;
          ctx.strokeStyle = e ? colors.ink : colors.graphite;
          ctx.stroke();
          if (e && r >= 6) {
            ctx.fillStyle = colors.bench;
            ctx.fillText(e === 1 ? "X" : "Z", x, y + 0.5);
          }
        }
        ctx.globalAlpha = 1;
      },
    };
  }

  // ---- scene 2: metropolitan quantum network ---------------------------------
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
  const order = Object.keys(scenes);
  const nextEl = document.getElementById("scene-next");
  const thumb = document.querySelector(".scene-switch .scene-thumb");
  const SLIDE_MS = 520;
  let scene = scenes.qec;
  let slide = null; // { from, t, dir }: the previous scene sliding out
  let lastLabel = null, lastText = null;

  function refreshLabel() {
    const l = scene.label();
    if (l !== lastLabel) { labelEl.textContent = l; lastLabel = l; }
    const t = scene.caption ? scene.caption() : scene.text;
    if (t !== lastText) { textEl.textContent = t; lastText = t; }
  }

  // Draws the current scene; during a switch, the old scene slides out one way
  // while the new one slides in behind it.
  function render() {
    if (!slide) { scene.draw(); return; }
    const u = ease(slide.t / SLIDE_MS);
    ctx.clearRect(0, 0, W, H);
    for (const [sc, x] of [[slide.from, -slide.dir * W * u], [scene, slide.dir * W * (1 - u)]]) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.clip();
      sc.draw();
      ctx.restore();
    }
  }

  // The highlight pill under the pressed switch button glides to the new one.
  function placeThumb(animate) {
    const on = [...switches].find((b) => b.getAttribute("aria-pressed") === "true");
    if (!thumb || !on) return;
    thumb.classList.toggle("no-anim", !animate);
    thumb.style.width = on.offsetWidth + "px";
    thumb.style.height = on.offsetHeight + "px";
    thumb.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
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
    placeThumb(false);
    render();
  }

  function setScene(name, animate) {
    const next = scenes[name];
    if (next !== scene && animate && !calm()) {
      const dir = order.indexOf(name) > order.indexOf(order.find((k) => scenes[k] === scene)) ? 1 : -1;
      slide = { from: scene, t: 0, dir };
    }
    scene = next;
    switches.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.scene === name)));
    placeThumb(animate);
    actionEl.textContent = scene.action;
    if (nextEl) nextEl.hidden = !scene.onNext;
    canvas.setAttribute("aria-label", scene.aria);
    lastLabel = lastText = null;
    refreshLabel();
    render();
  }

  let running = false;
  let last = 0;
  let visible = true;
  function frame(t) {
    if (!running) return;
    const dt = last ? Math.min(t - last, 100) : 16;
    last = t;
    if (slide && (slide.t += dt) >= SLIDE_MS) slide = null;
    scene.update(dt);
    render();
    refreshLabel();
    requestAnimationFrame(frame);
  }
  function updateRunning() {
    const should = visible && !document.hidden;
    if (should && !running) { running = true; last = 0; requestAnimationFrame(frame); }
    else if (!should) running = false;
  }

  switches.forEach((b) => b.addEventListener("click", () => setScene(b.dataset.scene, true)));
  actionEl.addEventListener("click", () => { scene.onAction(); refreshLabel(); render(); });
  if (nextEl) nextEl.addEventListener("click", () => { scene.onNext && scene.onNext(); refreshLabel(); render(); });
  canvas.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    scene.onClick(e.clientX - rect.left, e.clientY - rect.top);
    refreshLabel();
    render();
  });
  document.addEventListener("themechange", () => {
    readColors();
    for (const sc of Object.values(scenes)) sc.onTheme && sc.onTheme();
    render();
  });
  document.addEventListener("visibilitychange", updateRunning);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; updateRunning(); }).observe(canvas);
  }
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { placeThumb(false); render(); });

  resize();
  setScene("qec", false);
  updateRunning();
})();
