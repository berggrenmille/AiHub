(() => {
  const Art = window.Art;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const E = {
    lin: (p) => p,
    inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    out: (p) => 1 - Math.pow(1 - p, 3),
    in: (p) => p * p * p,
    back: (p) => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2),
  };
  const prog = (t, a, b, e = E.inOut) => e(clamp((t - a) / (b - a)));
  /** A keyframe track: [[time, value or values, ease into this key]]. */
  const track = (keys) => (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const [t0, v0] = keys[i];
      const [t1, v1, e] = keys[i + 1];
      if (t < t1) {
        const p = (e ?? E.inOut)((t - t0) / (t1 - t0));
        return Array.isArray(v0) ? v0.map((v, k) => lerp(v, v1[k], p)) : lerp(v0, v1, p);
      }
    }
    return keys[keys.length - 1][1];
  };
  const step = (list, t, fallback = null) => {
    let v = fallback;
    for (const [at, value] of list) {
      if (at <= t) v = value;
      else break;
    }
    return v;
  };

  // ---------------------------------------------------------------- icons
  const logo = (s) =>
    `<svg viewBox="0 0 32 32" width="${s}" height="${s}" style="display:block"><rect x="3" y="7" width="26" height="20" rx="5" fill="#7c9cff"/><rect x="7" y="11" width="7" height="6" rx="1.5" fill="#0b1020" opacity=".9"/><rect x="18" y="11" width="7" height="6" rx="1.5" fill="#0b1020" opacity=".9"/><rect x="13" y="19" width="6" height="8" rx="1.5" fill="#0b1020"/><path d="M8 7 L16 2 L24 7" stroke="#7c9cff" stroke-width="2.4" fill="none" stroke-linejoin="round"/></svg>`;
  const ico = {
    check: (s, c = "#0b1020") => `<svg viewBox="0 0 24 24" width="${s}" height="${s}"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    send: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}"><path d="M4 12L20 4l-5 16-3.5-6.5z" fill="#0b1020"/></svg>`,
    bolt: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}"><path d="M13 2L4 14h6l-1 8 9-12h-6z" fill="#ffd166"/></svg>`,
    people: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="#9db4ff"><circle cx="9" cy="8" r="3.6"/><path d="M2 20c0-4 3-6.5 7-6.5s7 2.500 7 6.500z"/><circle cx="17.500" cy="9" r="2.800" opacity=".7"/><path d="M17 13.600c3 .2 5 2.200 5 5.400h-4.500" opacity=".7"/></svg>`,
    sun: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" stroke="#ffbe5c" stroke-width="2.200" stroke-linecap="round" fill="none"><circle cx="12" cy="12" r="4.200" fill="#ffbe5c"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M5.300 18.700l1.800-1.800M16.900 7.100l1.800-1.800"/></svg>`,
    pc: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="#9db4ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2.500"/><path d="M8.500 20h7M12 16v4"/><path d="M9 10.500l2 2 4-4.500" stroke="#86efac"/></svg>`,
    key: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="#ffd166" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="14" r="4.500"/><path d="M11.500 11L20 3M16.500 6.500l2.500 2.500M14 9l2 2"/></svg>`,
    note: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="#c9adff" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="7" r="2.600" fill="#c9adff"/><circle cx="18" cy="6" r="2.600"/><circle cx="12" cy="17.500" r="2.600" fill="#c9adff"/><path d="M8.300 8.300l2.500 7M15.800 7.600l-2.600 7.600M8.600 6.800l6.800-.6"/></svg>`,
    cursor: `<svg viewBox="0 0 24 24" width="40" height="40"><path d="M4 2l15 9.500-6.600 1.400L9 19.500z" fill="#fff" stroke="#10141d" stroke-width="1.600" stroke-linejoin="round"/></svg>`,
  };

  // ---------------------------------------------------------------- the floor
  const FW = 1760;
  const FH = 920;
  const chiefRoom = { x: 20, y: 84, w: 310, h: 330 };
  const lounge = { x: 20, y: 432, w: 310, h: 468 };
  const hall = { x: 348, y: 84, w: 1392, h: 642 };
  const mroom = { x: 348, y: 744, w: 1392, h: 156 };
  const TABLE = { y: 848, left: 498, right: 1670 };
  const layout = { width: FW, height: FH, wall: 64, chiefRoom, lounge, hall, meetingRoom: { x: -9000, y: 0, w: 10, h: 10 }, door: { x: 60, y: 900 }, pods: [], seats: [] };
  const pods = Array.from({ length: 10 }, (_, i) => ({ i, col: i % 5, row: Math.floor(i / 5), x: 348 + (i % 5) * 282, y: 84 + Math.floor(i / 5) * 330, w: 264, h: 312 }));

  const look = (skin, hairStyle, hair, outfit, clothing, accessory, accent, mark = "none") => ({
    skin,
    skinShade: Art.shade(skin, 0.12),
    hairStyle,
    hair,
    outfit,
    clothing,
    clothingShade: Art.shade(clothing, 0.22),
    accessory,
    accent,
    mark,
  });

  const SUPS = [
    ["elin", "Elin", "Work schedule", look("#f5cfb1", "curly", "#8c8f96", "sweater", "#f0a33a", "round_glasses", "#ffd166")],
    ["oskar", "Oskar", "Work inbox", look("#b97a50", "short", "#3f6e8c", "hoodie", "#2bb3a3", "headphones", "#06d6a0")],
    ["saga", "Saga", "Personal inbox", look("#fbe0cf", "bob", "#d9b26a", "collar", "#e07a3f", "square_glasses", "#ff8a65")],
    ["nils", "Nils", "Portfolio", look("#5a3720", "long", "#8c8f96", "blazer", "#3c9d4e", "none", "#9ad16b")],
    ["rut", "Rut", "Bookkeeping", look("#eab48f", "ponytail", "#5e3b23", "collar", "#2e8fc7", "hairclip", "#4cc9f0", "freckles")],
    ["ines", "Ines", "Reading list", look("#d89a70", "long", "#1d1a1f", "sweater", "#c94f9b", "round_glasses", "#f78fb3")],
    ["hugo", "Hugo", "News", look("#f5cfb1", "spiky", "#b0472a", "tee", "#4f7cff", "none", "#f4a261", "freckles")],
    ["maja", "Maja", "Research", look("#7a4a2c", "afro", "#1d1a1f", "hoodie", "#d4b13a", "earrings", "#b388ff")],
    ["sixten", "Sixten", "Side projects", look("#fbe0cf", "sidepart", "#3b2a20", "tee", "#e2566e", "beanie", "#06d6a0")],
    ["linus", "Linus", "Shopping", look("#b97a50", "bald", "#1d1a1f", "collar", "#5a6b7d", "scarf", "#ffd166", "mole")],
  ];

  const C = {}; // the cast, by id
  const cast = [];
  function addChar(id, name, title, lk, seat, k, extra = {}) {
    const c = { id, name, title, look: lk, seat, k, tl: [{ t: -1, kind: "none" }], pres: [], bub: [], sub: [], deskAt: 1e9, deskUntil: 1e9, key: "", mkey: "", ...extra };
    C[id] = c;
    cast.push(c);
    return c;
  }
  addChar("vera", "Vera", "Chief of Staff", look("#99603c", "bun", "#b0472a", "blazer", "#8a63d2", "earrings", "#b388ff"), { x: 83, y: 176 }, 1.15, { grand: true });
  SUPS.forEach(([id, name, job, lk], i) => {
    addChar(id, name, `${job} Supervisor`, lk, { x: pods[i].x + 52, y: pods[i].y + 34 }, 1, { pod: i, job });
    pods[i].sup = C[id];
    pods[i].color = lk.accent;
  });
  const workerSeat = (pod, slot) => ({ x: pods[pod].x + 20 + slot * 124, y: pods[pod].y + 192 });
  const addWorker = (id, name, seed, pod, slot) =>
    addChar(id, name, "Helper", Art.lookFor(seed), workerSeat(pod, slot), 0.625, { pod, slot, small: true, lanyard: pods[pod].color });
  addWorker("pip", "Pip", "pip-7", 4, 0);
  addWorker("juno", "Juno", "juno-3", 4, 1);
  addWorker("otto", "Otto", "otto-12", 3, 0);
  addWorker("wren", "Wren", "wren-5", 7, 0);

  // ---------------------------------------------------------------- routes
  const SPEED = 540;
  const plen = (path) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
  function along(path, len, p) {
    let d = p * len;
    for (let i = 0; i < path.length - 1; i++) {
      const seg = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
      if (d <= seg || i === path.length - 2) {
        const q = seg ? clamp(d / seg) : 1;
        return [lerp(path[i][0], path[i + 1][0], q), lerp(path[i][1], path[i + 1][1], q)];
      }
      d -= seg;
    }
    return path[path.length - 1];
  }
  const chairOf = (c) => [c.seat.x + 70 * c.k, c.seat.y + 128 * c.k];
  const laneY = (row) => (row === 0 ? 405 : 735);
  function doorToSeat(c) {
    const pod = pods[c.pod];
    const pts = [
      [100, 884],
      [300, 760],
      [339, 735],
    ];
    const ly = laneY(pod.row);
    if (ly === 405) pts.push([339, 405]);
    if (pod.col > 0) pts.push([pod.x - 9, ly]);
    pts.push([pod.x - 9, c.seat.y + 135 * c.k], chairOf(c));
    return pts;
  }
  const MEET_ORDER = ["elin", "oskar", "saga", "nils", "vera", "rut", "ines", "hugo"];
  const MS = {};
  MEET_ORDER.forEach((id, i) => {
    const spacing = 96;
    const start = (TABLE.left + TABLE.right) / 2 - (spacing * MEET_ORDER.length) / 2;
    MS[id] = { x: start + spacing * (i + 0.5) - 46, y: TABLE.y - 64.4 };
  });
  function seatToMeet(c) {
    const sx = MS[c.id].x + 46;
    const ox = clamp(sx, 1010, 1158);
    const tail = [
      [ox, 735],
      [ox, 776],
      [sx, 815],
      [sx, 848],
    ];
    if (c.id === "vera") return [chairOf(c), [125, 414], [140, 452], [300, 700], [339, 735], ...tail];
    const pod = pods[c.pod];
    return [chairOf(c), [pod.x - 9, c.seat.y + 135 * c.k], [pod.x - 9, 735], ...tail];
  }
  function walk(c, t, path, then, opts = {}) {
    const len = plen(path);
    const dur = len / (opts.speed ?? SPEED);
    c.tl.push({ t, kind: "walk", path, len, dur, fadeIn: opts.fadeIn ?? true, fadeOut: opts.fadeOut ?? true });
    c.tl.push({ t: t + dur, kind: then, pos: path[path.length - 1] });
    return t + dur;
  }
  const walkArrive = (c, arrive, path, then, opts = {}) => walk(c, arrive - plen(path) / (opts.speed ?? SPEED), path, then, opts);

  // ---------------------------------------------------------------- the script
  const vary = (c, from, to, offset = 0) => {
    const seq = ["working", "collecting", "working", "reviewing", "working", "working"];
    let t = from;
    let i = Math.floor(offset * 7) % seq.length;
    while (t < to) {
      c.pres.push([t, seq[i % seq.length]]);
      t += 2.6 + ((i * 37 + offset * 100) % 17) / 10;
      i++;
    }
  };
  const floaters = [];
  const papers = [];
  const rings = [];
  const xp = (c, t, text = "+10 XP") => floaters.push({ t, x: c.seat.x + 70 * c.k, y: c.seat.y + 6, text, color: "#86efac" });

  // Vera is in from the start.
  const vera = C.vera;
  vera.deskAt = -1;
  vera.tl = [{ t: -1, kind: "desk" }];
  vera.pres = [
    [0, "working"],
    [11.6, "waiting_for_approval"],
    [14.3, "working"],
    [20, "reviewing"],
    [24, "working"],
    [39.1, "idle"],
    [40.55, "working"],
    [42.1, "reviewing"],
    [43.1, "done"],
    [48.7, "working"],
  ];
  vera.bub.push({ a: 7.3, b: 9.7, text: "Morning! What should I look after?" }, { a: 11.8, b: 13.7, text: "I'd bring in four supervisors." });

  // The first four walk in once the proposal is approved.
  SUPS.slice(0, 4).forEach(([id], i) => {
    const c = C[id];
    pods[i].at = 14.42 + i * 0.14;
    c.deskAt = pods[i].at;
    const arrive = walk(c, 14.35 + i * 0.22, doorToSeat(c), "desk");
    c.arrive = arrive;
    if (id === "saga") {
      c.pres.push([arrive, "waiting_for_access"], [29.78, "collecting"], [31.1, "working"]);
      c.sub.push([arrive, "Waiting for access"], [29.78, null]);
    } else {
      c.pres.push([arrive, "collecting"], [arrive + 1.3, "working"]);
      vary(c, arrive + 2.4, 31.7, i * 0.31);
    }
  });
  // Six more pop in as jobs are handed over.
  SUPS.slice(4).forEach(([id], n) => {
    const i = n + 4;
    const c = C[id];
    const at = 18.45 + n * 0.24;
    pods[i].at = at;
    c.deskAt = at;
    c.popIn = true;
    c.tl.push({ t: at + 0.12, kind: "desk" });
    c.pres.push([at, "queued"], [at + 0.9, "working"]);
    vary(c, at + 2.2, MEET_ORDER.includes(id) ? 31.7 : 38.9, i * 0.23);
    rings.push({ t: at, x: pods[i].x + 132, y: pods[i].y + 120, color: pods[i].color });
  });

  // Helpers for the big jobs.
  C.rut.bub.push({ a: 21.0, b: 22.7, text: "Big month. I'm bringing in help." });
  const helper = (id, arrive, leave) => {
    const c = C[id];
    const at = walkArrive(c, arrive, doorToSeat(c), "desk");
    c.deskAt = at;
    c.pres.push([at, "working"]);
    vary(c, at + 1.8, leave ?? 38.9, at * 0.13);
    if (leave) {
      c.deskUntil = leave;
      walk(c, leave, doorToSeat(c).reverse(), "none");
    }
  };
  helper("pip", 22.55, 37.3);
  helper("juno", 22.95, 37.55);
  helper("otto", 23.6);
  helper("wren", 29.4, 49.7);

  // Oskar walks over to ask Elin.
  {
    const o = C.oskar;
    const e = C.elin;
    const stand = [e.seat.x + 190, e.seat.y + 138];
    const out = [chairOf(o), [pods[1].x - 9, o.seat.y + 135], stand];
    const there = walk(o, 24.95, out, "stand", { speed: 330, fadeOut: false });
    walk(o, 27.5, [...out].reverse(), "desk", { speed: 330, fadeIn: false });
    o.bub.push({ a: there + 0.05, b: 26.4, text: "Is Thursday 10:00 free?" });
    e.bub.push({ a: 26.45, b: 27.6, text: "Free until noon." });
    e.pres.push([25.3, "idle"], [27.7, "working"]);
    o.pres.push([28.1, "working"]);
  }

  // The meeting.
  MEET_ORDER.forEach((id, i) => {
    const c = C[id];
    const path = seatToMeet(c);
    walkArrive(c, 33.75 + i * 0.07, path, "meet", { speed: 620 });
    walk(c, 37.95 + i * 0.05, [...path].reverse(), "desk", { speed: 620 });
  });
  C.elin.bub.push({ a: 34.35, b: 35.5, text: "Q4 planning clashes with the review." });
  C.nils.bub.push({ a: 35.3, b: 36.3, text: "Sandvik needs a decision too." });
  C.vera.bub.push({ a: 36.1, b: 37.0, text: "Move planning to Thursday?" });

  // Night, then the 07:00 briefing.
  cast.forEach((c, n) => {
    if (c.id === "vera") return;
    if (c.deskUntil < 39) return;
    const col = c.pod % 5;
    c.pres.push([39.05 + n * 0.02, "idle"], [40.6 + col * 0.09, "collecting"], [41.45 + col * 0.06, "working"]);
    if (!c.small) {
      const launch = 41.9 + c.pod * 0.1;
      c.pres.push([launch, "done"]);
      papers.push({ t: launch, dur: 0.95, from: [c.seat.x + 70, c.seat.y + 70], to: [176, 300] });
      xp(c, launch + 0.05);
    }
    vary(c, 48.6 + n * 0.11, 61, n * 0.17);
  });
  // Life in the last wide shots.
  {
    const s = C.sixten;
    const l = C.linus;
    const stand = [l.seat.x - 26, l.seat.y + 138];
    const out = [chairOf(s), [pods[8].x + 250, s.seat.y + 136], stand];
    walk(s, 50.3, out, "stand", { speed: 300, fadeOut: false });
    walk(s, 52.6, [...out].reverse(), "desk", { speed: 300, fadeIn: false });
    [C.elin, C.maja, C.rut, C.hugo, C.nils, C.ines].forEach((c, i) => {
      const at = 49.6 + i * 0.85;
      c.pres.push([at, "done"], [at + 1.3, "working"]);
      xp(c, at);
    });
  }
  pods[0].badge = { t: 42.3, text: "2", color: "#ffa94d" };
  pods[3].badge = { t: 42.5, text: "1 urgent", color: "#ff5c6c" };
  pods[4].badge = { t: 42.7, text: "3", color: "#5ab0ff" };
  cast.forEach((c) => {
    c.tl.sort((a, b) => a.t - b.t);
    c.pres.sort((a, b) => a[0] - b[0]);
    c.sub.sort((a, b) => a[0] - b[0]);
  });

  function stateOf(c, t) {
    let cur = c.tl[0];
    for (const e of c.tl) {
      if (e.t <= t) cur = e;
      else break;
    }
    if (cur.kind === "walk") {
      const [x, y] = along(cur.path, cur.len, clamp((t - cur.t) / cur.dur));
      let o = 1;
      if (cur.fadeIn) o = Math.min(o, (t - cur.t) / 0.14);
      if (cur.fadeOut) o = Math.min(o, (cur.t + cur.dur - t) / 0.12);
      return { kind: "walk", x, y, o: clamp(o) };
    }
    if (cur.kind === "stand") return { kind: "stand", x: cur.pos[0], y: cur.pos[1], o: 1 };
    return { kind: cur.kind };
  }

  // ---------------------------------------------------------------- build the world
  const stage = $("#stage");
  const camera = el("div");
  camera.id = "camera";
  const world = el("div");
  world.id = "world";
  camera.append(world);
  stage.append(camera);

  const floorNight = el("div", "floor", Art.floor(layout, "night", 0, "n"));
  const floorDay = el("div", "floor", Art.floor(layout, "day", 1, "d"));
  const floorDawn = el("div", "floor", Art.floor(layout, "dawn", 0.9, "w"));
  world.append(floorNight, floorDay, floorDawn);

  const mk = (cls = "layer") => {
    const l = el("div", cls);
    world.append(l);
    return l;
  };
  const lVacant = mk();
  const lPods = mk();
  // The meeting room: carpet, glass walls with a wide doorway, a sign, and chairs.
  const chairs = MEET_ORDER.map((id) => `<rect x="${MS[id].x + 46 - 21}" y="${TABLE.y - 48}" width="42" height="52" rx="11" fill="var(--chair)"/>`).join("");
  world.append(
    el(
      "div",
      "layer",
      `<svg class="mroom" viewBox="0 0 ${FW} ${FH}" width="${FW}" height="${FH}"><defs><pattern id="mcarpet" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#252e48"/><circle cx="4" cy="4" r="1" fill="#303b5e"/><circle cx="12" cy="12" r="1" fill="#303b5e"/></pattern></defs>
      <rect x="${mroom.x}" y="${mroom.y}" width="${mroom.w}" height="${mroom.h}" rx="12" fill="url(#mcarpet)"/>
      <g stroke="#77b2dd" stroke-width="5" stroke-linecap="round" fill="none"><path d="M${mroom.x} ${mroom.y} H984 M1184 ${mroom.y} H${mroom.x + mroom.w}"/><path d="M${mroom.x} ${mroom.y} V900 M${mroom.x + mroom.w} ${mroom.y} V900" opacity=".7"/></g>
      <g class="room-sign"><rect x="364" y="870" width="112" height="20" rx="5" fill="#232b3c"/><text x="420" y="884" text-anchor="middle" class="floor-label">Meeting room</text></g>
      ${chairs}</svg>`,
    ),
  );
  const mscreen = el("div", "mscreen");
  world.append(mscreen);
  const lStations = mk();
  const lMeet = mk();
  const mtable = el("div", "mtable");
  world.append(mtable);
  const lWalk = mk();
  const lFx = mk();
  const lBubbles = mk();
  const tint = el("div");
  tint.id = "tint";
  camera.append(tint);

  for (const pod of pods) {
    pod.vac = el("div", "vacant");
    Object.assign(pod.vac.style, { left: `${pod.x}px`, top: `${pod.y}px`, width: `${pod.w}px`, height: `${pod.h}px` });
    lVacant.append(pod.vac);
    pod.el = el("div", "pod", `<div class="pod-sign">${pod.sup.job}<span class="pod-badge"></span></div>`);
    Object.assign(pod.el.style, { left: `${pod.x}px`, top: `${pod.y}px`, width: `${pod.w}px`, height: `${pod.h}px`, borderColor: `${pod.color}73`, background: `${pod.color}33` });
    pod.badgeEl = $(".pod-badge", pod.el);
    pod.spares = [0, 1].map((slot) => {
      const s = el("div", "spare", Art.spare());
      Object.assign(s.style, { left: `${20 + slot * 124}px`, top: "192px" });
      pod.el.append(s);
      return s;
    });
    lPods.append(pod.el);
  }
  [...cast]
    .sort((a, b) => a.seat.y - b.seat.y)
    .forEach((c, n) => {
      c.stEl = el("div", "station");
      c.svgEl = el("div", "ws");
      c.plate = el("div", "nameplate");
      c.stEl.append(c.svgEl, c.plate);
      Object.assign(c.stEl.style, { left: `${c.seat.x}px`, top: `${c.seat.y}px` });
      c.stEl.style.setProperty("--delay", `${-(n * 0.73) % 5}s`);
      lStations.append(c.stEl);
      c.walkEl = el("div", "walker", Art.walking(c.look, c.lanyard));
      Object.assign(c.walkEl.style, { width: `${91 * c.k}px`, height: `${141 * c.k}px`, display: "none" });
      lWalk.append(c.walkEl);
      if (MS[c.id]) {
        c.mEl = el("div", "mfig");
        Object.assign(c.mEl.style, { left: `${MS[c.id].x}px`, top: `${MS[c.id].y}px`, display: "none" });
        lMeet.append(c.mEl);
        c.mTag = el("div", "mtag", c.name);
        c.mTag.style.left = `${MS[c.id].x + 46 - TABLE.left}px`;
        mtable.append(c.mTag);
      }
      c.bub.forEach((b) => {
        b.el = el("div", "bubble", `<span class="ghost">${b.text}</span><span class="live"></span>`);
        b.live = $(".live", b.el);
        lBubbles.append(b.el);
      });
    });
  floaters.forEach((f) => {
    f.el = el("div", "floater", f.text);
    f.el.style.color = f.color;
    lFx.append(f.el);
  });
  papers.forEach((p) => {
    p.el = el("div", "paper");
    lFx.append(p.el);
  });
  rings.forEach((r) => {
    r.el = el("div", "ring");
    r.el.style.borderColor = r.color;
    lFx.append(r.el);
  });

  const dim = el("div");
  dim.id = "dim";
  stage.append(dim);

  // ---------------------------------------------------------------- overlays
  const ov = (id, cls, html) => {
    const e = el("div", `ov ${cls ?? ""}`, html);
    e.id = id;
    stage.append(e);
    return e;
  };
  const port = (id, size) => Art.portrait(C[id].look, size);
  const shade = ov("shade");
  const hudBrand = ov("hud-brand", "", `${logo(40)}<span>AiHub</span>`);
  const hudRight = ov(
    "hud-right",
    "",
    `<div class="pill">${ico.people(24)}<span id="hud-staff">1</span><small>on staff</small></div><div class="pill">${ico.bolt(22)}<div class="bar"><i id="hud-bar"></i></div><span id="hud-energy">200</span><small>energy</small></div>`,
  );
  const composer = ov("composer", "", `<div class="lbl">You, to Vera</div><div class="box"><div class="txt"><span id="typed"></span><span class="caret" id="caret"></span></div><div class="send" id="send">${ico.send(28)}</div></div>`);
  const rowsP = [
    ["elin", "Work calendar"],
    ["oskar", "Work mail"],
    ["saga", "Personal mail"],
    ["nils", "Holdings"],
  ]
    .map(([id, src]) => `<div class="row">${port(id, 54)}<div class="who"><b>${C[id].name}</b><span>${C[id].job} supervisor</span></div><span class="chip">${src}</span></div>`)
    .join("");
  const cardProposal = ov(
    "card-proposal",
    "card",
    `<div class="eyebrow"><span class="dot"></span>Proposal from Vera</div><h3>Hire four supervisors</h3>${rowsP}<div class="btns"><div class="btn" id="btn-approve">${ico.check(24)}<span>Approve all</span></div><div class="btn ghost">Not now</div></div>`,
  );
  const cardAccess = ov(
    "card-access",
    "card",
    `<div class="eyebrow"><span class="dot"></span>Access request</div><h3>Saga wants to read your personal inbox</h3>
    <div class="row"><div class="toggle on"></div><div class="who"><b>Read new mail</b><span>Only what arrived since the last briefing</span></div><span class="chip safe">Reads only</span></div>
    <div class="row"><div class="toggle"></div><div class="who"><b>Send replies</b><span>Stays off unless you tick it</span></div><span class="chip unsafe">Unsafe</span></div>
    <div class="btns"><div class="btn" id="btn-allow">${ico.check(24)}<span>Allow reading</span></div><div class="btn ghost">Decline</div></div>`,
  );
  const cardConclusion = ov(
    "card-conclusion",
    "card",
    `<div class="eyebrow"><span class="dot"></span>Meeting conclusion</div><h3>Move Q4 planning to Thursday 10:00</h3>
    <div class="row">${port("elin", 54)}<div class="who"><b>Task for Elin</b><span>Rebook the room and tell the team</span></div></div>
    <div class="btns"><div class="btn" id="btn-conclude">${ico.check(24)}<span>Approve</span></div><div class="btn ghost">Discuss</div></div>`,
  );
  const bars = [
    ["Rent", 0.95, "#7c9cff"],
    ["Food", 0.52, "#4cc9f0"],
    ["Power", 0.3, "#ffd166"],
    ["Travel", 0.22, "#b388ff"],
    ["Other", 0.41, "#f78fb3"],
  ];
  const briefing = ov(
    "briefing",
    "card",
    `<div class="head"><div class="sun">${ico.sun(40)}</div><div class="t"><small>Morning briefing · Thursday 07:00</small><b>2 things need you today</b></div><div class="from">${port("vera", 56)}<span>from Vera</span></div></div>
    <div class="cols"><div class="left"><div class="sec">Needs you</div>
      <div class="item" style="--c:#ff5c6c"><div class="meta"><span class="tag">URGENT</span>Portfolio · Nils</div><b>Sandvik fell 8.4%</b><p>Past your 7% review rule. 6.2% of the portfolio.</p><div class="acts"><div class="btn small">Resolve</div><div class="btn small ghost">Discuss</div></div></div>
      <div class="item" style="--c:#ffa94d"><div class="meta"><span class="tag">TODAY</span>Work schedule · Elin</div><b>Q4 planning moved to Thursday 10:00</b><p>The room is rebooked and the team knows.</p><div class="acts"><div class="btn small" id="btn-resolve">Resolve</div><div class="btn small ghost">Discuss</div></div><div class="tick" id="tick">${ico.check(28, "#052e14")}</div></div>
      <div class="sec" style="margin-top:18px">Worth knowing</div>
      <div class="item" style="--c:#8a96aa"><div class="meta"><span class="tag">FYI</span>Work schedule · Elin</div><b>Vendor demo cancelled</b><p>Tuesday 13:00 is free again.</p></div>
    </div><div class="right"><div class="sec">From bookkeeping</div>
      <div class="chart"><div class="ct">Spending this month</div><div class="cs">Rut · bank export</div><div class="bars">${bars.map(([, , c]) => `<div class="b" style="background:${c}"></div>`).join("")}</div><div class="barl">${bars.map(([l]) => `<span>${l}</span>`).join("")}</div></div>
      <div class="stat"><b id="stat-n">0</b><span>sources checked before 07:00</span></div>
    </div></div>`,
  );
  const items = [...briefing.querySelectorAll(".item")];
  const barEls = [...briefing.querySelectorAll(".bars .b")];
  const xpBig = ov("xp-big", "", "+25 XP");
  Object.assign(xpBig.style, { font: "800 44px var(--display)", color: "#86efac", textShadow: "0 4px 20px rgba(0,0,0,.6)" });
  const clock = ov("clock", "", `<span class="d" id="clock-d">07:00</span><span class="w">Every weekday morning</span>`);
  const valuesH = ov("values-h", "", "An office you stay in charge of.");
  const tiles = [
    [ico.pc(44), "rgba(124,156,255,.16)", "Runs on your own PC", "Records and staff notes stay local."],
    [ico.key(44), "rgba(255,209,102,.16)", "You hold the keys", "See every grant. Revoke it in a click."],
    [ico.note(44), "rgba(201,173,255,.16)", "Staff who remember", "Linked notes, like a real colleague keeps."],
  ].map(([icon, bg, title, sub], i) => {
    const tile = ov(`tile-${i}`, "tile", `<div class="ic" style="background:${bg}">${icon}</div><b>${title}</b><span>${sub}</span>`);
    tile.style.left = `${150 + i * 550}px`;
    return tile;
  });
  const caption = ov("caption", "", `<div class="k"></div><div class="h"></div>`);
  const capK = $(".k", caption);
  const capH = $(".h", caption);
  const click = ov("click");
  const cursor = ov("cursor", "", ico.cursor);

  const fade = ov("fade");
  Object.assign(fade.style, { inset: 0, background: "#05070b", zIndex: 50, opacity: 0 });
  const CHIPS = [
    ["Meeting moved to 10:00", "#5ab0ff"],
    ["Unread mail", "#ff5c6c", "127"],
    ["Renewal due Friday", "#ffa94d"],
    ["Portfolio −8.4%", "#ff5c6c"],
    ["Invoice overdue", "#ffa94d", "2"],
    ["1:1 clashes with standup", "#5ab0ff"],
    ["Receipts to sort", "#b08cff", "31"],
    ["Reading list", "#7fe0a6", "43"],
    ["Parent meeting Thursday", "#5ab0ff"],
    ["Flight check-in opens", "#b08cff"],
    ["Password expires", "#ffa94d"],
    ["Bills this week", "#ff5c6c", "3"],
  ];
  const intro = ov("intro", "", `<div id="intro-h">A lot to keep an eye on.</div><div id="intro-ring"></div><div id="intro-logo">${logo(190)}</div><div id="intro-word">AiHub</div><div id="intro-tag">What if you had <b>staff</b> for that?</div>`);
  const chipEls = CHIPS.map(([text, color, count], i) => {
    const chip = el("div", "ichip", `<i style="background:${color}"></i>${text}${count ? `<em>${count}</em>` : ""}`);
    intro.insertBefore(chip, intro.firstChild);
    const angle = (i / CHIPS.length) * Math.PI * 2 + 0.26;
    const rx = 610 + (i % 3) * 60;
    const ry = 300 + ((i * 5) % 3) * 38;
    return { el: chip, x: 960 + Math.cos(angle) * rx, y: 500 + Math.sin(angle) * ry, angle, at: 0.15 + ((i * 5) % CHIPS.length) * 0.19, rot: (i % 2 ? 1 : -1) * (2 + (i % 3) * 1.5) };
  });
  const outro = ov("outro", "", `<div id="outro-logo">${logo(170)}</div><div id="outro-word">AiHub</div><div id="outro-tag">Your own office of <b>AI staff</b>.</div><div id="outro-sub">Local · Private · On the job by 07:00</div>`);

  // ---------------------------------------------------------------- timeline data
  const WIDE = [880, 463, 0.93];
  const cam = track([
    [0, [880, 463, 1.0]],
    [6.0, [880, 463, 1.0]],
    [7.3, WIDE, E.out],
    [8.7, [470, 300, 1.85]],
    [14.5, [470, 300, 1.85]],
    [16.0, WIDE],
    [20.7, [890, 458, 0.97], E.lin],
    [21.7, [1190, 290, 1.6]],
    [24.1, [1190, 290, 1.6]],
    [25.0, [640, 250, 1.9]],
    [27.7, [640, 250, 1.9]],
    [28.5, [1160, 250, 1.85]],
    [31.4, [1160, 250, 1.85]],
    [32.5, WIDE],
    [33.0, WIDE],
    [34.2, [1084, 640, 1.38]],
    [38.0, [1084, 640, 1.38]],
    [39.2, WIDE],
    [42.0, WIDE],
    [43.2, [760, 440, 1.02]],
    [48.5, [760, 440, 1.02]],
    [49.4, WIDE],
    [54.6, [880, 460, 0.98], E.lin],
    [60, [880, 455, 0.9], E.out],
  ]);
  const night = track([
    [38.6, 0],
    [39.4, 1],
    [40.5, 1],
    [41.3, 0],
  ]);
  const dawn = track([
    [40.4, 0],
    [40.9, 1],
    [42.2, 0],
  ]);
  const dimT = track([
    [42.9, 0],
    [43.6, 0.6],
    [48.3, 0.6],
    [48.9, 0],
    [49.0, 0],
    [49.5, 0.36],
    [54.2, 0.36],
    [54.6, 0.3],
    [55.2, 0.72],
  ]);
  const blurT = track([
    [42.9, 0],
    [43.6, 5],
    [48.3, 5],
    [48.9, 0],
    [49.0, 0],
    [49.5, 1.6],
    [54.2, 1.6],
    [55.2, 7],
  ]);
  const CAPS = [
    { a: 6.9, b: 11.3, k: "Chief of Staff", h: "Meet <b>Vera</b>. She runs your office." },
    { a: 11.7, b: 15.0, k: "Recruiting", h: "Say what to look after. <b>She proposes the team.</b>" },
    { a: 15.2, b: 18.3, k: "Your call", h: "You approve. <b>They move in.</b>" },
    { a: 18.5, b: 20.75, k: "Responsibilities", h: "Bookkeeping, research, shopping. <b>Add a job any time.</b>" },
    { a: 20.95, b: 24.1, k: "Teams", h: "Supervisors bring in <b>helpers</b> for the big jobs." },
    { a: 24.3, b: 27.75, k: "Teamwork", h: "They <b>ask each other</b>, like colleagues do." },
    { a: 27.95, b: 31.3, k: "Access", h: "Nothing reaches your accounts <b>until you say so.</b>" },
    { a: 31.6, b: 34.6, k: "Meetings", h: "Call a meeting. <b>They talk it through.</b>" },
    { a: 34.8, b: 38.5, k: "Meetings", h: "The conclusion waits for <b>your approval.</b>" },
    { a: 39.0, b: 43.0, k: "Every weekday", h: "At <b>07:00</b>, they check what is new." },
    { a: 43.5, b: 48.5, k: "Morning briefing", h: "One briefing. <b>What needs you comes first.</b>" },
  ];
  const CUR = [
    { keys: [[13.15, [1720, 1010]], [14.05, "#btn-approve"], [14.6, "#btn-approve"], [15.1, [1960, 1130]]], clicks: [14.2] },
    { keys: [[28.9, [1720, 1010]], [29.55, "#btn-allow"], [30.1, "#btn-allow"], [30.6, [1960, 1130]]], clicks: [29.7] },
    { keys: [[36.95, [1560, 960]], [37.6, "#btn-conclude"], [38.0, "#btn-conclude"], [38.45, [1700, 1130]]], clicks: [37.7] },
    { keys: [[45.7, [1560, 1040]], [46.5, "#btn-resolve"], [47.1, "#btn-resolve"], [47.8, [1960, 1130]]], clicks: [46.65] },
  ];
  const TYPED = "Watch my calendar, both inboxes and my portfolio.";

  function show(e, t, a, b, o = {}) {
    const { inD = 0.45, outD = 0.3, dy = 26, s0 = 0.94, outDy = -14, x = 0, k = 1 } = o;
    if (t < a || t >= b) {
      e.style.visibility = "hidden";
      return 0;
    }
    const pin = clamp((t - a) / inD);
    const po = E.in(clamp((t - (b - outD)) / outD));
    const op = E.out(pin) * (1 - po);
    const y = (1 - E.out(pin)) * dy + po * outDy;
    const s = k * lerp(s0, 1, E.back(pin)) * lerp(1, 0.97, po);
    e.style.visibility = "visible";
    e.style.opacity = op;
    e.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    return op;
  }
  const pulse = (t, at, depth = 0.08, dur = 0.28) => (t >= at && t < at + dur ? 1 - depth * Math.sin(((t - at) / dur) * Math.PI) : 1);
  function button(sel, t, at, label) {
    const b = $(sel);
    const done = t >= at + 0.08;
    b.classList.toggle("done", done);
    const span = b.querySelector("span");
    if (span) {
      if (!span.dataset.was) span.dataset.was = span.textContent;
      span.textContent = done ? label : span.dataset.was;
    } else {
      if (!b.dataset.was) b.dataset.was = b.textContent;
      b.textContent = done ? label : b.dataset.was;
    }
    b.style.transform = `scale(${pulse(t, at)})`;
  }

  // ---------------------------------------------------------------- per frame
  function update(t) {
    // Camera and light
    const [cx, cy, z] = cam(t);
    camera.style.transform = `translate(${960 - cx * z}px, ${510 - cy * z}px) scale(${z})`;
    const n = night(t);
    const lightsP = clamp((t - 6.25) / 0.7);
    const flicker = lightsP > 0 && lightsP < 0.55 && Math.sin(lightsP * 46) > 0.55 ? 0.62 : 1;
    const lights = t < 6.25 ? 0.2 : lerp(0.2, 1, E.out(lightsP)) * flicker;
    const bright = lights * (1.07 - 0.4 * n);
    const blur = blurT(t);
    world.style.filter = `brightness(${bright.toFixed(3)}) saturate(${(1.16 - 0.3 * n).toFixed(3)})`;
    camera.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
    floorDay.style.opacity = 1 - n;
    const dw = dawn(t);
    floorDawn.style.opacity = dw * 0.9;
    tint.style.background = `rgba(${Math.round(lerp(20, 255, dw))}, ${Math.round(lerp(30, 170, dw))}, ${Math.round(lerp(90, 110, dw))}, ${(0.26 * n * (1 - dw) + 0.13 * dw).toFixed(3)})`;
    dim.style.opacity = dimT(t);
    const dark = n > 0.5 || t < 6.4;

    // Pods
    for (const pod of pods) {
      const p = clamp((t - pod.at) / 0.4);
      pod.vac.style.opacity = 1 - p;
      pod.el.style.opacity = E.out(p);
      pod.el.style.transform = `scale(${lerp(0.88, 1, E.back(p))})`;
      if (pod.badge && t >= pod.badge.t && t < 48.6) {
        pod.badgeEl.style.display = "";
        pod.badgeEl.textContent = pod.badge.text;
        pod.badgeEl.style.background = pod.badge.color;
        pod.badgeEl.style.transform = `scale(${E.back(clamp((t - pod.badge.t) / 0.35))})`;
      } else pod.badgeEl.style.display = "none";
      pod.spares.forEach((s) => (s.style.visibility = "visible"));
    }
    mscreen.innerHTML = t >= 33.7 && t < 38.0 ? `<span class="live">● LIVE</span><b>The week ahead</b>Round 1 of 3` : t >= 31.8 && t < 33.7 ? `<span style="color:#ffcf70;font-weight:800">STARTING</span><b>The week ahead</b>` : `<br>No meeting`;

    // Cast
    let onStaff = 0;
    for (const c of cast) {
      const st = stateOf(c, t);
      if (st.kind !== "none" || (t >= c.deskAt && t < c.deskUntil)) onStaff++;
      const bub = c.bub.find((b) => t >= b.a && t < b.b);
      const deskOn = t >= c.deskAt && t < c.deskUntil + 0.25;
      c.stEl.style.display = deskOn ? "" : "none";
      if (deskOn) {
        const away = st.kind !== "desk";
        const pres = away ? "idle" : step(c.pres, t, "idle");
        const talking = !!bub && !away;
        const key = `${pres}|${talking}|${away}|${dark}`;
        if (key !== c.key) {
          c.key = key;
          c.svgEl.innerHTML = Art.workstation({ look: c.look, presence: pres, talking, dark, grand: !!c.grand, away, lanyard: c.lanyard });
          c.stEl.className = `station presence-${pres}${c.small ? " small" : ""}`;
        }
        const sub = step(c.sub, t, null);
        const plate = `<b>${c.name}</b><i class="${sub ? "warn" : ""}">${sub ?? (away && st.kind === "meet" ? "In a meeting" : c.title)}</i>`;
        if (plate !== c.plateKey) {
          c.plateKey = plate;
          c.plate.innerHTML = plate;
        }
        const p = c.deskAt < 0 ? 1 : clamp((t - c.deskAt) / 0.4);
        const out = clamp((t - c.deskUntil) / 0.25);
        c.stEl.style.opacity = E.out(p) * (1 - out);
        c.stEl.style.transform = `scale(${c.k * lerp(c.popIn ? 0.6 : 0.9, 1, E.back(p))})`;
        if (c.small && t >= c.deskAt && t < c.deskUntil) pods[c.pod].spares[c.slot].style.visibility = "hidden";
      }
      const walking = st.kind === "walk" || st.kind === "stand";
      c.walkEl.style.display = walking ? "" : "none";
      if (walking) {
        const w = 91 * c.k;
        const h = 141 * c.k;
        c.walkEl.style.left = `${st.x - w / 2}px`;
        c.walkEl.style.top = `${st.y - h * 0.97}px`;
        c.walkEl.style.opacity = st.o;
        c.walkEl.style.zIndex = Math.round(st.y);
        c.walkEl.classList.toggle("still", st.kind === "stand");
      }
      if (c.mEl) {
        const meet = st.kind === "meet";
        c.mEl.style.display = meet ? "" : "none";
        c.mTag.style.display = meet ? "" : "none";
        if (meet) {
          const mkey = `${!!bub}`;
          if (mkey !== c.mkey) {
            c.mkey = mkey;
            c.mEl.innerHTML = Art.seated(c.look, "rest", !!bub);
          }
        } else c.mkey = "";
      }
      for (const b of c.bub) {
        if (b !== bub) {
          b.el.style.display = "none";
          continue;
        }
        let ax;
        let ay;
        if (st.kind === "desk") [ax, ay] = [c.seat.x + 70 * c.k, c.seat.y + 10 * c.k];
        else if (st.kind === "meet") [ax, ay] = [MS[c.id].x + 46, MS[c.id].y - 4];
        else if (walking) [ax, ay] = [st.x, st.y - 141 * c.k * 0.97];
        else {
          b.el.style.display = "none";
          continue;
        }
        const pin = clamp((t - b.a) / 0.28);
        const pout = clamp((t - (b.b - 0.18)) / 0.18);
        b.el.style.display = "";
        b.el.style.left = `${ax}px`;
        b.el.style.top = `${ay - 12}px`;
        b.el.style.opacity = 1 - pout;
        b.el.style.transform = `translate(-50%, -100%) scale(${E.back(pin) * lerp(1, 0.9, pout)})`;
        const chars = Math.ceil(b.text.length * clamp((t - b.a - 0.1) / Math.min(0.7, (b.b - b.a) * 0.45)));
        b.live.textContent = b.text.slice(0, chars);
      }
    }

    // Effects on the floor
    for (const f of floaters) {
      const p = (t - f.t) / 1.3;
      if (p < 0 || p >= 1) {
        f.el.style.display = "none";
        continue;
      }
      f.el.style.display = "";
      f.el.style.left = `${f.x}px`;
      f.el.style.top = `${f.y - 46 * E.out(p)}px`;
      f.el.style.opacity = Math.min(1, p * 6) * (1 - E.in(p));
      f.el.style.transform = `translate(-50%, -100%) scale(${lerp(0.7, 1, E.back(clamp(p * 4)))})`;
    }
    for (const pp of papers) {
      const p = (t - pp.t) / pp.dur;
      if (p < 0 || p >= 1) {
        pp.el.style.display = "none";
        continue;
      }
      const q = E.inOut(p);
      pp.el.style.display = "";
      pp.el.style.left = `${lerp(pp.from[0], pp.to[0], q) - 7}px`;
      pp.el.style.top = `${lerp(pp.from[1], pp.to[1], q) - 9 - Math.sin(q * Math.PI) * 90}px`;
      pp.el.style.opacity = Math.min(1, p * 8, (1 - p) * 6);
      pp.el.style.transform = `rotate(${q * 540}deg) scale(${lerp(1.5, 1, q)})`;
    }
    for (const r of rings) {
      const p = (t - r.t) / 0.6;
      if (p < 0 || p >= 1) {
        r.el.style.display = "none";
        continue;
      }
      const size = lerp(50, 330, E.out(p));
      r.el.style.display = "";
      Object.assign(r.el.style, { left: `${r.x - size / 2}px`, top: `${r.y - size / 2}px`, width: `${size}px`, height: `${size}px`, opacity: 0.9 * (1 - p) });
    }

    // HUD and caption
    show(hudBrand, t, 7.0, 54.9, { dy: -16, s0: 1 });
    show(hudRight, t, 7.2, 54.9, { dy: -16, s0: 1 });
    $("#hud-staff").textContent = onStaff;
    const energy = Math.round(clamp(200 - (t - 7) * 1.05 - (t > 40.5 ? 14 * clamp((t - 40.5) / 2.5) : 0), 60, 200));
    $("#hud-energy").textContent = energy;
    $("#hud-bar").style.width = `${energy / 2}%`;
    const cap = CAPS.find((c2) => t >= c2.a && t < c2.b);
    if (cap) {
      if (caption.dataset.k !== cap.h) {
        caption.dataset.k = cap.h;
        capK.textContent = cap.k;
        capH.innerHTML = cap.h;
      }
      show(caption, t, cap.a, cap.b, { dy: 22, s0: 0.98, inD: 0.4, outD: 0.22 });
    } else caption.style.visibility = "hidden";
    shade.style.opacity = clamp((t - 6.6) / 0.6) * (1 - clamp((t - 48.6) / 0.5));

    // Chat with Vera
    if (t >= 8.3 && t < 11.5) {
      const fly = E.in(clamp((t - 10.85) / 0.55));
      const pin = clamp((t - 8.3) / 0.45);
      composer.style.visibility = "visible";
      composer.style.opacity = E.out(pin) * (1 - fly);
      composer.style.transform = `translate(${(1 - E.out(pin)) * 60 - fly * 620}px, ${-fly * 30}px) scale(${lerp(1, 0.3, fly)})`;
      const chars = Math.floor(TYPED.length * clamp((t - 8.75) / 1.75));
      $("#typed").textContent = TYPED.slice(0, chars);
      $("#caret").style.opacity = t > 10.5 || Math.floor(t * 2.5) % 2 === 0 ? 1 : 0.15;
      $("#send").style.transform = `scale(${pulse(t, 10.7, 0.16)})`;
    } else composer.style.visibility = "hidden";

    // Cards
    show(cardProposal, t, 12.0, 15.1, { dy: 40, k: 1.1 });
    [...cardProposal.querySelectorAll(".row")].forEach((row, i) => {
      const p = E.out(clamp((t - (12.3 + i * 0.17)) / 0.35));
      row.style.opacity = p;
      row.style.transform = `translateX(${(1 - p) * 40}px)`;
    });
    button("#btn-approve", t, 14.2, "Approved");
    show(cardAccess, t, 28.4, 30.8, { dy: 40, k: 1.1 });
    button("#btn-allow", t, 29.7, "Allowed");
    show(cardConclusion, t, 36.7, 38.5, { dy: 40, k: 1.1 });
    button("#btn-conclude", t, 37.7, "Approved");

    // The night clock
    if (show(clock, t, 38.9, 42.3, { dy: -20 })) {
      const mins = Math.round(lerp(17 * 60 + 42, 31 * 60, E.inOut(clamp((t - 39.15) / 1.3))));
      const hh = String(Math.floor(mins / 60) % 24).padStart(2, "0");
      const mm = String(mins % 60).padStart(2, "0");
      const d = $("#clock-d");
      d.textContent = `${hh}:${mm}`;
      const hit = t >= 40.45;
      d.style.color = hit ? "#ffd98a" : "#e8edf5";
      d.style.transform = `scale(${t >= 40.45 && t < 40.85 ? 1 + 0.1 * Math.sin(((t - 40.45) / 0.4) * Math.PI) : 1})`;
    }

    // The briefing
    if (show(briefing, t, 43.2, 48.8, { dy: 70, s0: 0.86, inD: 0.6, outD: 0.4 })) {
      items.forEach((item, i) => {
        const p = E.out(clamp((t - (43.75 + i * 0.4)) / 0.4));
        const resolved = i === 1 && t >= 46.75;
        item.style.opacity = p * (resolved ? 0.62 : 1);
        item.style.transform = `translateY(${(1 - p) * 26}px)`;
      });
      barEls.forEach((bar, i) => {
        const p = E.out(clamp((t - (44.6 + i * 0.12)) / 0.6));
        bar.style.height = `${bars[i][1] * 100}%`;
        bar.style.transform = `scaleY(${Math.max(0.001, p)})`;
      });
      $("#stat-n").textContent = Math.round(34 * E.out(clamp((t - 44.9) / 1.0)));
      button("#btn-resolve", t, 46.65, "Resolved");
      $("#tick").style.transform = `scale(${t >= 46.7 ? E.back(clamp((t - 46.7) / 0.35)) : 0})`;
    }
    if (t >= 46.75 && t < 48.2) {
      const p = (t - 46.75) / 1.45;
      xpBig.style.visibility = "visible";
      xpBig.style.left = "830px";
      xpBig.style.top = `${520 - 70 * E.out(p)}px`;
      xpBig.style.opacity = Math.min(1, p * 8) * (1 - E.in(p));
      xpBig.style.transform = `scale(${lerp(0.6, 1, E.back(clamp(p * 4)))})`;
    } else xpBig.style.visibility = "hidden";

    // Values
    show(valuesH, t, 49.2, 54.5, { dy: 24, s0: 0.98 });
    tiles.forEach((tile, i) => show(tile, t, 49.7 + i * 0.75, 54.5 + i * 0.06, { dy: 50, s0: 0.86, inD: 0.55 }));

    // Cursor
    let curOn = false;
    for (const s of CUR) {
      const first = s.keys[0][0];
      const last = s.keys[s.keys.length - 1][0];
      if (t < first || t >= last) continue;
      const pos = (k) => {
        if (Array.isArray(k)) return k;
        const r = $(k).getBoundingClientRect();
        return [r.left + r.width * 0.55, r.top + r.height * 0.55];
      };
      let i = 0;
      while (i < s.keys.length - 2 && t >= s.keys[i + 1][0]) i++;
      const a = pos(s.keys[i][1]);
      const b = pos(s.keys[i + 1][1]);
      const p = E.inOut(clamp((t - s.keys[i][0]) / (s.keys[i + 1][0] - s.keys[i][0])));
      const x = lerp(a[0], b[0], p);
      const y = lerp(a[1], b[1], p);
      const ct = s.clicks.find((c2) => t >= c2 - 0.08 && t < c2 + 0.5);
      cursor.style.visibility = "visible";
      cursor.style.opacity = Math.min(1, (t - first) / 0.2);
      cursor.style.transform = `translate(${x - 6}px, ${y - 4}px) scale(${ct !== undefined ? pulse(t, ct - 0.08, 0.22, 0.24) : 1})`;
      if (ct !== undefined && t >= ct) {
        const q = (t - ct) / 0.5;
        click.style.visibility = "visible";
        click.style.opacity = 0.9 * (1 - q);
        click.style.transform = `translate(${x - 40}px, ${y - 40}px) scale(${lerp(0.3, 1.5, E.out(q))})`;
      } else click.style.visibility = "hidden";
      curOn = true;
    }
    if (!curOn) {
      cursor.style.visibility = "hidden";
      click.style.visibility = "hidden";
    }

    // Intro
    if (t < 6.5) {
      const leave = clamp((t - 5.75) / 0.7);
      intro.style.visibility = "visible";
      intro.style.opacity = 1 - E.inOut(leave);
      intro.style.transform = `scale(${1 + 0.35 * E.in(leave)})`;
      const collapse = E.in(clamp((t - 3.3) / 0.75));
      for (const chip of chipEls) {
        const pin = clamp((t - chip.at) / 0.6);
        const from = [960 + Math.cos(chip.angle) * 1500, 500 + Math.sin(chip.angle) * 900];
        const wob = [Math.sin(t * 1.7 + chip.angle * 3) * 12, Math.cos(t * 1.3 + chip.angle * 5) * 9];
        let x = lerp(from[0], chip.x, E.back(pin) * 0.0 + E.out(pin)) + wob[0];
        let y = lerp(from[1], chip.y, E.out(pin)) + wob[1];
        x = lerp(x, 960, collapse);
        y = lerp(y, 400, collapse);
        chip.el.style.opacity = Math.min(1, pin * 3) * (1 - clamp((collapse - 0.75) / 0.25));
        chip.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${chip.rot + Math.sin(t * 1.1 + chip.angle) * 1.5}deg) scale(${lerp(1, 0.15, collapse) * lerp(0.7, 1, E.back(pin))})`;
      }
      const h = $("#intro-h");
      const hin = E.out(clamp((t - 0.7) / 0.5));
      const hout = E.in(clamp((t - 3.1) / 0.35));
      h.style.opacity = hin * (1 - hout);
      h.style.transform = `translateY(${(1 - hin) * 30}px) scale(${lerp(1, 0.9, hout)})`;
      const lp = clamp((t - 3.95) / 0.5);
      $("#intro-logo").style.opacity = Math.min(1, lp * 4);
      $("#intro-logo").style.transform = `translate(-50%, -50%) scale(${lp > 0 ? E.back(lp) : 0}) rotate(${(1 - E.out(lp)) * -18}deg)`;
      const rp = clamp((t - 3.95) / 0.8);
      $("#intro-ring").style.opacity = rp > 0 ? 0.8 * (1 - rp) : 0;
      $("#intro-ring").style.transform = `scale(${lerp(0.4, 4.2, E.out(rp))})`;
      const wp = E.out(clamp((t - 4.25) / 0.45));
      $("#intro-word").style.opacity = wp;
      $("#intro-word").style.transform = `translateY(${(1 - wp) * 30}px)`;
      const tp = E.out(clamp((t - 4.75) / 0.45));
      $("#intro-tag").style.opacity = tp;
      $("#intro-tag").style.transform = `translateY(${(1 - tp) * 24}px)`;
    } else intro.style.visibility = "hidden";

    // Outro
    if (t >= 54.7) {
      outro.style.visibility = "visible";
      const lp = clamp((t - 54.85) / 0.55);
      $("#outro-logo").style.opacity = Math.min(1, lp * 4);
      $("#outro-logo").style.transform = `translate(-50%, -50%) scale(${lp > 0 ? E.back(lp) : 0})`;
      [
        ["#outro-word", 55.15],
        ["#outro-tag", 55.65],
        ["#outro-sub", 56.25],
      ].forEach(([sel, at]) => {
        const p = E.out(clamp((t - at) / 0.5));
        $(sel).style.opacity = p;
        $(sel).style.transform = `translateY(${(1 - p) * 28}px)`;
      });
    } else outro.style.visibility = "hidden";
    fade.style.opacity = E.inOut(clamp((t - 59.5) / 0.45));
  }

  // What the soundtrack needs to know: who arrives where and when, and what pops.
  window.FILM = {
    cast: cast.map((c) => ({ id: c.id, small: !!c.small, tl: c.tl.map((e) => ({ t: e.t, kind: e.kind, dur: e.dur ?? 0 })), bub: c.bub.map((b) => ({ a: b.a, b: b.b })) })),
    pods: pods.map((pod) => pod.at),
    papers: papers.map((p) => p.t),
    floaters: floaters.map((f) => f.t),
    rings: rings.map((r) => r.t),
  };
  window.DURATION = 60;
  window.seek = (t) => {
    update(t);
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = t * 1000;
    }
  };
  window.seek(0);
})();
