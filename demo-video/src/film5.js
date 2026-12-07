// AiHub demo, director's cut v2 (the third cut plus a satirical stinger after the false ending): named sources (Outlook, Teams, Jira), a connect scene, and a Jira manager who
// briefs on a project, brings in workers to fix what is stuck, and asks for each Jira tool they need.
// Everything is a function of time.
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

  // ---------------------------------------------------------------- the cut's key times
  const T = {
    dur: 124.0,
    outroEnd: 76.8,
    morning: 79.0,
    seven2: 79.4,
    hugo: 80.1,
    alarm: 82.0,
    sellIn: 89.7,
    sell: 90.6,
    askIn: 94.4,
    askType: [94.95, 96.05],
    askSend: 96.25,
    veraLine: 96.9,
    huh: 98.5,
    nilsCam: 98.85,
    nilsClick: 99.75,
    accessIn: 99.95,
    zoomIn: 100.9,
    oh: 102.3,
    accessOut: 103.75,
    credits: 103.9,
    addClick: 105.7,
    declined: 106.8,
    black: 108.3,
    wiseIn: 109.5,
    legalIn: 111.0,
    wiseOut: 122.2,
    logo: 3.95,
    lights: 6.25,
    composerIn: 8.3,
    typeStart: 8.75,
    typeEnd: 10.5,
    send: 10.7,
    raise: 11.6,
    proposalIn: 12.0,
    approve: 14.2,
    proposalOut: 15.1,
    connectIn: 17.5,
    connectClick: 19.05,
    connected: [19.35, 19.75, 20.15], // Outlook, Teams, Jira
    connectOut: 21.4,
    pops: 21.7,
    jiraIn: 25.0,
    jiraFlag: 27.2,
    jiraOut: 29.6,
    fixRaise: 29.5,
    fixIn: 29.8,
    fixApprove: 32.3,
    fixOut: 33.2,
    toolsIn: 33.4,
    toolsToggle: 35.1,
    toolsApprove: 36.3,
    toolsOut: 37.2,
    boardIn: 37.4,
    boardMoves: [39.1, 39.5, 41.3, 42.5],
    boardOut: 44.2,
    meetStart: 48.2,
    meetLive: 50.1,
    meetEnd: 52.7,
    nightIn: 53.3,
    clockRoll: [53.75, 55.0],
    seven: 55.05,
    papers: 56.4,
    briefingIn: 57.7,
    resolve: 62.9,
    briefingOut: 65.2,
    valuesH: 65.6,
    tiles: [66.1, 66.85, 67.6],
    valuesOut: 71.6,
    outroLogo: 71.95,
    camMoves: [[7.3, 1.3], [14.5, 1.4], [17.2, 0.9], [21.2, 0.8], [24.0, 1.0], [37.2, 0.9], [44.1, 0.8], [47.8, 1.2], [52.7, 1.2], [64.9, 0.9]],
  };

  // ---------------------------------------------------------------- icons
  const logo = (s) =>
    `<svg viewBox="0 0 32 32" width="${s}" height="${s}" style="display:block"><rect x="3" y="7" width="26" height="20" rx="5" fill="#7c9cff"/><rect x="7" y="11" width="7" height="6" rx="1.5" fill="#0b1020" opacity=".9"/><rect x="18" y="11" width="7" height="6" rx="1.5" fill="#0b1020" opacity=".9"/><rect x="13" y="19" width="6" height="8" rx="1.5" fill="#0b1020"/><path d="M8 7 L16 2 L24 7" stroke="#7c9cff" stroke-width="2.4" fill="none" stroke-linejoin="round"/></svg>`;
  const line = (s, c, d) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  // Generic glyphs for the sources: no product logos.
  const src = {
    mail: (s, c = "#7cc4ff") => line(s, c, `<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M4 7.500l8 6 8-6"/>`),
    cal: (s, c = "#7cc4ff") => line(s, c, `<rect x="3.500" y="5" width="17" height="15" rx="2.500"/><path d="M3.500 10h17M8 3v4M16 3v4"/>`),
    chat: (s, c = "#b39dff") => line(s, c, `<path d="M4 6.500A2.500 2.500 0 016.500 4h11A2.500 2.500 0 0120 6.500v7a2.500 2.500 0 01-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 014 13.500z"/>`),
    board: (s, c = "#6aa8ff") => line(s, c, `<rect x="3.500" y="4" width="17" height="16" rx="2.500"/><path d="M8 8v8M12 8v5M16 8v6.500"/>`),
    folder: (s, c = "#ffd166") => line(s, c, `<path d="M3.500 7.500A2 2 0 015.500 5.500H10l2 2.500h6.500a2 2 0 012 2v7a2 2 0 01-2 2h-13a2 2 0 01-2-2z"/>`),
    globe: (s, c = "#7fe0a6") => line(s, c, `<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c3 3 3 14 0 17M12 3.500c-3 3-3 14 0 17"/>`),
    chart: (s, c = "#9ad16b") => line(s, c, `<path d="M4 19.500h16M6.500 16l4-5 3.500 3 4.500-7"/>`),
    branch: (s, c = "#f78fb3") => line(s, c, `<circle cx="7" cy="6" r="2.300"/><circle cx="7" cy="18" r="2.300"/><circle cx="17" cy="8" r="2.300"/><path d="M7 8.300v7.400M17 10.300c0 4-10 2-10 5.400"/>`),
  };
  const ico = {
    check: (s, c = "#0b1020") => `<svg viewBox="0 0 24 24" width="${s}" height="${s}"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    send: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}"><path d="M4 12L20 4l-5 16-3.5-6.5z" fill="#0b1020"/></svg>`,
    sun: (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" stroke="#ffbe5c" stroke-width="2.200" stroke-linecap="round" fill="none"><circle cx="12" cy="12" r="4.200" fill="#ffbe5c"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M5.300 18.700l1.800-1.800M16.900 7.100l1.800-1.800"/></svg>`,
    pc: (s) => line(s, "#9db4ff", `<rect x="3" y="4" width="18" height="12" rx="2.500"/><path d="M8.500 20h7M12 16v4"/><path d="M9 10.500l2 2 4-4.500" stroke="#86efac"/>`),
    key: (s) => line(s, "#ffd166", `<circle cx="8" cy="14" r="4.500"/><path d="M11.500 11L20 3M16.500 6.500l2.500 2.500M14 9l2 2"/>`),
    plug: (s) => line(s, "#c9adff", `<path d="M9 3v5M15 3v5M6.500 8h11v3.500a5.500 5.500 0 01-11 0zM12 17v4"/>`),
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

  // id, name, job on the pod sign, source label, source glyph, look
  const SUPS = [
    ["elin", "Elin", "Work schedule", "Outlook", "cal", look("#f5cfb1", "curly", "#8c8f96", "sweater", "#f0a33a", "round_glasses", "#ffd166")],
    ["oskar", "Oskar", "Work inbox", "Outlook", "mail", look("#b97a50", "short", "#3f6e8c", "hoodie", "#2bb3a3", "headphones", "#06d6a0")],
    ["maja", "Maja", "Project Atlas", "Jira", "board", look("#7a4a2c", "afro", "#1d1a1f", "hoodie", "#d4b13a", "earrings", "#6aa8ff")],
    ["saga", "Saga", "Work chats", "Teams", "chat", look("#fbe0cf", "bob", "#d9b26a", "collar", "#e07a3f", "square_glasses", "#b388ff")],
    ["rut", "Rut", "Bookkeeping", "Bank export", "folder", look("#eab48f", "ponytail", "#5e3b23", "collar", "#2e8fc7", "hairclip", "#4cc9f0", "freckles")],
    ["ines", "Ines", "Reading list", "Notes folder", "folder", look("#d89a70", "long", "#1d1a1f", "sweater", "#c94f9b", "round_glasses", "#f78fb3")],
    ["hugo", "Hugo", "News", "Web search", "globe", look("#f5cfb1", "spiky", "#b0472a", "tee", "#4f7cff", "none", "#f4a261", "freckles")],
    ["nils", "Nils", "Portfolio", "Holdings", "chart", look("#5a3720", "long", "#8c8f96", "blazer", "#3c9d4e", "none", "#9ad16b")],
    ["sixten", "Sixten", "Side projects", "GitHub", "branch", look("#fbe0cf", "sidepart", "#3b2a20", "tee", "#e2566e", "beanie", "#06d6a0")],
    ["linus", "Linus", "Shopping", "Web search", "globe", look("#b97a50", "bald", "#1d1a1f", "collar", "#5a6b7d", "scarf", "#ffd166", "mole")],
  ];

  const C = {};
  const cast = [];
  function addChar(id, name, title, lk, seat, k, extra = {}) {
    const c = { id, name, title, look: lk, seat, k, tl: [{ t: -1, kind: "none" }], pres: [], bub: [], sub: [], deskAt: 1e9, deskUntil: 1e9, key: "", mkey: "", ...extra };
    C[id] = c;
    cast.push(c);
    return c;
  }
  addChar("vera", "Vera", "Chief of Staff", look("#99603c", "bun", "#b0472a", "blazer", "#8a63d2", "earrings", "#b388ff"), { x: 83, y: 176 }, 1.15, { grand: true });
  SUPS.forEach(([id, name, job, source, glyph, lk], i) => {
    addChar(id, name, `${job} Supervisor`, lk, { x: pods[i].x + 52, y: pods[i].y + 34 }, 1, { pod: i, job });
    Object.assign(pods[i], { sup: C[id], color: lk.accent, source, glyph, srcOn: 0 });
  });
  const workerSeat = (pod, slot) => ({ x: pods[pod].x + 20 + slot * 124, y: pods[pod].y + 192 });
  const addWorker = (id, name, seed, pod, slot) =>
    addChar(id, name, "Worker", Art.lookFor(seed), workerSeat(pod, slot), 0.625, { pod, slot, small: true, lanyard: pods[pod].color });
  addWorker("pip", "Pip", "pip-7", 2, 0);
  addWorker("juno", "Juno", "juno-3", 2, 1);
  addWorker("otto", "Otto", "otto-12", 4, 0);
  addWorker("wren", "Wren", "wren-5", 8, 0);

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
  const MEET_ORDER = ["elin", "oskar", "maja", "saga", "vera", "rut", "ines", "hugo"];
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
  const papers = [];
  const rings = [];

  const vera = C.vera;
  vera.deskAt = -1;
  vera.tl = [{ t: -1, kind: "desk" }];
  vera.pres = [
    [0, "working"],
    [T.raise, "waiting_for_approval"],
    [T.approve + 0.1, "working"],
    [22, "reviewing"],
    [26, "working"],
    [T.nightIn + 0.4, "idle"],
    [T.seven + 0.1, "working"],
    [T.papers + 0.3, "reviewing"],
    [T.briefingIn - 0.1, "done"],
    [T.briefingOut - 0.2, "working"],
  ];
  vera.bub.push({ a: 7.3, b: 9.7, text: "Morning! What should I look after?" }, { a: 11.8, b: 13.7, text: "I'd bring in four supervisors." });

  // The first four walk in once the proposal is approved, and wait until their accounts are connected.
  const CONNECT_AT = { elin: T.connected[0], oskar: T.connected[0], saga: T.connected[1], maja: T.connected[2] };
  SUPS.slice(0, 4).forEach(([id], i) => {
    const c = C[id];
    pods[i].at = 14.42 + i * 0.14;
    pods[i].srcOn = CONNECT_AT[id];
    c.deskAt = pods[i].at;
    const arrive = walk(c, 14.35 + i * 0.22, doorToSeat(c), "desk");
    const on = CONNECT_AT[id] + 0.05;
    c.pres.push([arrive, "waiting_for_access"], [on, "collecting"], [on + 1.5, "working"]);
    c.sub.push([arrive, "Waiting for access"], [on, null]);
  });
  vary(C.elin, 22.4, T.meetStart - 0.4, 0.1);
  vary(C.saga, 23.1, T.meetStart - 0.4, 0.45);
  vary(C.oskar, 22.8, 44.8, 0.3);
  // Six more pop in as jobs are handed over.
  SUPS.slice(4).forEach(([id], n) => {
    const i = n + 4;
    const c = C[id];
    const at = T.pops + n * 0.22;
    pods[i].at = at;
    pods[i].srcOn = at + 0.25;
    c.deskAt = at;
    c.popIn = true;
    c.tl.push({ t: at + 0.12, kind: "desk" });
    c.pres.push([at, "queued"], [at + 0.9, "collecting"], [at + 2.3, "working"]);
    vary(c, at + 3.6, MEET_ORDER.includes(id) ? T.meetStart - 0.4 : T.nightIn + 0.2, i * 0.23);
    rings.push({ t: at, x: pods[i].x + 132, y: pods[i].y + 120, color: pods[i].color });
  });

  // Maja and the Jira project: she reads the board, flags what is stuck, and offers to bring in workers.
  {
    const m = C.maja;
    m.pres.push([24.2, "collecting"], [T.fixRaise, "waiting_for_approval"], [T.fixApprove + 0.1, "working"], [T.toolsIn, "waiting_for_approval"], [T.toolsApprove + 0.1, "working"], [T.boardMoves[2] + 0.2, "reviewing"], [T.boardOut - 0.1, "working"]);
    m.bub.push({ a: 27.0, b: 29.3, text: "Three bugs block Friday's release." }, { a: 29.75, b: 31.7, text: "I can bring in workers to fix them." }, { a: 33.55, b: 35.4, text: "They need a few Jira tools." }, { a: T.boardMoves[3] + 0.25, b: T.boardOut - 0.15, text: "Two fixes are ready for you." });
    const worker = (id, arrive, leave) => {
      const c = C[id];
      const at = walkArrive(c, arrive, doorToSeat(c), "desk");
      c.deskAt = at;
      c.pres.push([at, "working"]);
      if (leave) {
        c.deskUntil = leave;
        walk(c, leave, doorToSeat(c).reverse(), "none");
      }
      return c;
    };
    const pip = worker("pip", T.boardMoves[0] - 0.2, T.meetEnd + 0.3);
    const juno = worker("juno", T.boardMoves[1] - 0.2, T.meetEnd + 0.55);
    pip.pres.push([T.boardMoves[2], "done"], [T.boardMoves[2] + 1.6, "working"]);
    juno.pres.push([T.boardMoves[3], "done"], [T.boardMoves[3] + 1.6, "working"]);
    pip.bub.push({ a: T.boardMoves[2] - 0.05, b: T.boardMoves[2] + 1.3, text: "Fix is up. PR #482." });
    // Others, for life in the wide shots.
    const otto = worker("otto", 30.0);
    vary(otto, 31.5, T.nightIn + 0.2, 0.6);
    const wren = worker("wren", 45.0, 68.2);
    vary(wren, 46.5, T.nightIn + 0.2, 0.2);
  }
  // Maja walks over to ask Oskar.
  {
    const m = C.maja;
    const o = C.oskar;
    const stand = [o.seat.x + 190, o.seat.y + 138];
    const out = [chairOf(m), [pods[2].x - 9, m.seat.y + 135], stand];
    const there = walk(m, 44.9, out, "stand", { speed: 330, fadeOut: false });
    walk(m, 47.55, [...out].reverse(), "desk", { speed: 330, fadeIn: false });
    m.bub.push({ a: there + 0.05, b: 46.4, text: "Did the client mail about ATL-207?" });
    o.bub.push({ a: 46.45, b: 47.6, text: "On Tuesday. I'll link it." });
    o.pres.push([45.1, "idle"], [47.65, "working"]);
    m.pres.push([48.1, "working"]);
  }
  // The meeting.
  MEET_ORDER.forEach((id, i) => {
    const c = C[id];
    const path = seatToMeet(c);
    walkArrive(c, T.meetLive - 0.05 + i * 0.07, path, "meet", { speed: 620 });
    walk(c, T.meetEnd + i * 0.05, [...path].reverse(), "desk", { speed: 620 });
  });
  C.elin.bub.push({ a: 50.3, b: 51.45, text: "Q4 planning clashes with the review." });
  C.vera.bub.push({ a: 51.35, b: 52.55, text: "Move planning to Thursday?" });

  // Night, then the 07:00 briefing.
  cast.forEach((c, n) => {
    if (c.id === "vera") return;
    if (c.deskUntil < T.nightIn + 1) return;
    const col = c.pod % 5;
    c.pres.push([T.nightIn + 0.45 + n * 0.02, "idle"], [T.seven + 0.15 + col * 0.09, "collecting"], [T.seven + 0.95 + col * 0.06, "working"]);
    if (!c.small) {
      const launch = T.papers + c.pod * 0.09;
      c.pres.push([launch, "done"]);
      papers.push({ t: launch, dur: 0.95, from: [c.seat.x + 70, c.seat.y + 70], to: [176, 300] });
    }
    vary(c, T.briefingOut - 0.3 + n * 0.11, T.alarm, n * 0.17);
  });
  // Life in the last wide shots.
  {
    const s = C.sixten;
    const l = C.linus;
    const stand = [l.seat.x - 26, l.seat.y + 138];
    const out = [chairOf(s), [pods[8].x + 250, s.seat.y + 136], stand];
    walk(s, 66.9, out, "stand", { speed: 300, fadeOut: false });
    walk(s, 69.2, [...out].reverse(), "desk", { speed: 300, fadeIn: false });
    [C.elin, C.maja, C.rut, C.hugo, C.nils, C.ines].forEach((c, i) => {
      const at = 66.2 + i * 0.85;
      c.pres.push([at, "done"], [at + 1.3, "working"]);
    });
  }
  // ---------------------------------------------------------------- the stinger: the next morning
  // After the false ending the AI bubble pops. Most of the office runs, two slump at their desks,
  // Vera asks for calm, and Nils, who was given too much, sells everything.
  const litter = [];
  {
    const RUN = 760;
    C.hugo.bub.push({ a: T.hugo, b: T.alarm + 0.3, text: "The AI bubble just popped." });
    C.saga.bub.push({ a: 83.5, b: 85.2, text: "43 new messages. All in capitals." });
    C.maja.bub.push({ a: 85.0, b: 86.6, text: "Jira is down. Nobody tell them." });
    vera.bub.push({ a: 87.3, b: 88.8, text: "Everyone stay calm." }, { a: T.veraLine, b: T.veraLine + 1.9, text: "You ticked the boxes." });
    C.nils.bub.push({ a: 89.6, b: 91.4, text: "Selling everything." });
    vera.pres.push([T.alarm + 0.2, "waiting_for_approval"], [T.askIn, "idle"]);
    C.saga.pres.push([T.alarm + 0.4, "failed"]);
    C.maja.pres.push([T.alarm + 0.7, "failed"]);
    C.nils.pres.push([T.alarm, "working"], [T.sell + 2.3, "done"]);
    C.hugo.pres.push([T.hugo - 0.3, "idle"]);
    ["elin", "oskar", "rut", "ines", "hugo", "sixten", "linus"].forEach((id, n) => {
      const c = C[id];
      const pod = pods[c.pod];
      const start = T.alarm + 0.25 + n * 0.17 + (id === "hugo" ? 0.4 : 0);
      let y = laneY(pod.row);
      let x = pod.x - 9;
      const path = [chairOf(c), [x, c.seat.y + 135], [x, y]];
      const total = RUN * (T.black + 1.5 - start);
      let len = 0;
      let k = n;
      // Up and down the lanes, now and then cutting through a gap to the other one.
      while (len < total) {
        const nx = k % 2 === 0 ? 1700 - ((k * 53) % 240) : 380 + ((k * 71) % 260);
        path.push([nx, y]);
        len += Math.abs(nx - x);
        x = nx;
        if (k % 3 === 1) {
          const gx = 339 + 282 * ((k * 2 + n) % 5);
          const ny = y === 405 ? 735 : 405;
          path.push([gx, y], [gx, ny]);
          len += Math.abs(gx - x) + 330;
          x = gx;
          y = ny;
        }
        k++;
      }
      walk(c, start, path, "none", { speed: RUN, fadeOut: false });
      c.runFrom = start;
    });
    // The last worker makes for the door.
    C.otto.deskUntil = T.alarm + 0.5;
    walk(C.otto, T.alarm + 0.5, doorToSeat(C.otto).reverse(), "none", { speed: RUN });
    C.otto.runFrom = T.alarm + 0.5;
    // Paper everywhere.
    for (let i = 0; i < 48; i++) {
      const pod = pods[(i * 7) % 10];
      const from = [pod.x + 60 + ((i * 37) % 150), pod.y + 110 + ((i * 53) % 60)];
      litter.push({ t: T.alarm + 0.2 + ((i * 0.37) % 17), dur: 1.1 + (i % 4) * 0.2, from, to: [from[0] + ((i * 97) % 500) - 250, from[1] + ((i * 61) % 300) - 120] });
    }
  }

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
  const alarm = el("div");
  alarm.id = "alarm";
  camera.append(alarm);

  for (const pod of pods) {
    pod.vac = el("div", "vacant");
    Object.assign(pod.vac.style, { left: `${pod.x}px`, top: `${pod.y}px`, width: `${pod.w}px`, height: `${pod.h}px` });
    lVacant.append(pod.vac);
    pod.el = el("div", "pod", `<div class="pod-sign">${pod.sup.job}</div><div class="pod-src">${src[pod.glyph](13)}<span>${pod.source}</span><i class="led"></i></div>`);
    Object.assign(pod.el.style, { left: `${pod.x}px`, top: `${pod.y}px`, width: `${pod.w}px`, height: `${pod.h}px`, borderColor: `${pod.color}73`, background: `${pod.color}33` });
    pod.srcEl = $(".pod-src", pod.el);
    pod.spares = [0, 1].map((slot) => {
      const s = el("div", "spare", Art.spare());
      Object.assign(s.style, { left: `${20 + slot * 124}px`, top: "192px" });
      pod.el.append(s);
      return s;
    });
    lPods.append(pod.el);
    // Data moving from the source to the desk's screen.
    pod.dots = [0, 1, 2].map(() => {
      const d = el("div", "flowdot");
      lFx.append(d);
      return d;
    });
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
  const allPapers = papers.concat(litter);
  allPapers.forEach((p) => {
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
  const svc = (glyph, bg) => `<div class="svc" style="background:${bg}">${src[glyph](28)}</div>`;
  const shade = ov("shade");
  const hudBrand = ov("hud-brand", "", `${logo(40)}<span>AiHub</span>`);
  const composer = ov("composer", "", `<div class="lbl">You, to Vera</div><div class="box"><div class="txt"><span id="typed"></span><span class="caret" id="caret"></span></div><div class="send" id="send">${ico.send(28)}</div></div>`);
  const TYPED = "Watch my Outlook, Teams and our Jira project.";

  const rowsP = ["elin", "oskar", "maja", "saga"]
    .map((id) => {
      const pod = pods[C[id].pod];
      return `<div class="row">${port(id, 54)}<div class="who"><b>${C[id].name}</b><span>${C[id].job} supervisor</span></div><span class="chip" style="display:flex;gap:7px;align-items:center">${src[pod.glyph](16)}${pod.source}</span></div>`;
    })
    .join("");
  const cardProposal = ov(
    "card-proposal",
    "card",
    `<div class="eyebrow"><span class="dot"></span>Proposal from Vera</div><h3>Hire four supervisors</h3>${rowsP}<div class="btns"><div class="btn" id="btn-approve">${ico.check(24)}<span>Approve all</span></div><div class="btn ghost">Not now</div></div>`,
  );
  const cardConnect = ov(
    "card-connect",
    "card",
    `<div class="eyebrow"><span class="dot blue"></span>Connections</div><h3>Connect what you already use</h3>
    <div class="row">${svc("mail", "rgba(124,196,255,.14)")}<div class="who"><b>Outlook</b><span>Mail and calendar</span></div><span class="status">Not connected</span></div>
    <div class="row">${svc("chat", "rgba(179,157,255,.14)")}<div class="who"><b>Teams</b><span>Chats and channels</span></div><span class="status">Not connected</span></div>
    <div class="row">${svc("board", "rgba(106,168,255,.14)")}<div class="who"><b>Jira</b><span>Project Atlas</span></div><span class="status">Not connected</span></div>
    <div class="btns"><div class="btn" id="btn-connect"><span>Sign in</span></div></div>
    <p class="note">You sign in with each provider. AiHub never sees your password.</p>`,
  );
  const statusEls = [...cardConnect.querySelectorAll(".status")];
  const ISSUES = [
    ["ATL-212", "Login fails on Safari", true],
    ["ATL-207", "Export times out on big files", true],
    ["ATL-190", "Payment test fails at random", true],
    ["ATL-198", "Update the onboarding copy", false],
  ];
  const cardJira = ov(
    "card-jira",
    "card",
    `<div class="eyebrow"><span class="dot blue"></span>Jira, Project Atlas</div><h3>Sprint 14, release on Friday</h3>${ISSUES.map(
      ([key, title, bug]) => `<div class="issue"><span class="key">${key}</span><span class="tt">${title}</span>${bug ? `<span class="chip bug">Bug</span>` : `<span class="chip">Task</span>`}</div>`,
    ).join("")}`,
  );
  const issueEls = [...cardJira.querySelectorAll(".issue")];
  const cardFix = ov(
    "card-fix",
    "card",
    `<div class="eyebrow"><span class="dot"></span>Proposal from Maja</div><h3>Bring in two workers to fix them</h3>
    <div class="row">${port("pip", 54)}<div class="who"><b>Pip</b><span>ATL-212: Login fails on Safari</span></div><span class="chip">Pull request</span></div>
    <div class="row">${port("juno", 54)}<div class="who"><b>Juno</b><span>ATL-207: Export times out</span></div><span class="chip">Pull request</span></div>
    <p class="note" style="margin:10px 0 0">They work in the repo on this PC. Nothing merges without you.</p>
    <div class="btns"><div class="btn" id="btn-fix">${ico.check(24)}<span>Approve</span></div><div class="btn ghost">Not now</div></div>`,
  );
  const TICKETS = [
    { key: "ATL-212", title: "Login fails on Safari", who: "Pip", pr: "PR #482", row: 0, moves: [T.boardMoves[0], T.boardMoves[2]] },
    { key: "ATL-207", title: "Export times out", who: "Juno", pr: "PR #483", row: 1, moves: [T.boardMoves[1], T.boardMoves[3]] },
    { key: "ATL-190", title: "Payment test fails", who: "", pr: "", row: 2, moves: [1e9, 1e9] },
  ];
  const board = ov(
    "board",
    "card",
    `<div class="eyebrow"><span class="dot blue"></span>Jira, Project Atlas</div><h3 style="margin-bottom:12px">Workers on the job</h3>
    <div class="kan">${["To do", "In progress", "In review"].map((name, i) => `<div class="col" style="left:${i * 184}px"><span>${name}</span></div>`).join("")}${TICKETS.map(
      (tk) => `<div class="tk"><b>${tk.key}</b><i>${tk.title}</i><em></em></div>`,
    ).join("")}</div>`,
  );
  const tkEls = [...board.querySelectorAll(".tk")];
  const cardTools = ov(
    "card-tools",
    "card",
    `<div class="eyebrow"><span class="dot"></span>Access request</div><h3>Which Jira tools may the workers use?</h3>
    <div class="row"><div class="toggle on"></div><div class="who"><b>Read issues and comments</b><span>Maja already has this</span></div><span class="chip">Reads</span></div>
    <div class="row"><div class="toggle unsafe" id="tog-change"></div><div class="who"><b>Comment and move tickets</b><span>To report progress on the board</span></div><span class="chip high">Changes</span></div>
    <div class="row"><div class="toggle"></div><div class="who"><b>Delete issues</b><span>Asked for on its own, never with the rest</span></div><span class="chip unsafe">Destructive</span></div>
    <div class="btns"><div class="btn" id="btn-tools">${ico.check(24)}<span>Allow</span></div><div class="btn ghost">Decline</div></div>`,
  );
  const bars = [
    ["To do", 0.38, "#8a96aa"],
    ["Doing", 0.28, "#7c9cff"],
    ["Review", 0.22, "#ffd166"],
    ["Done", 0.95, "#4ade80"],
  ];
  const tagSrc = (glyph, text) => `<span class="src">${src[glyph](16)}${text}</span>`;
  const briefing = ov(
    "briefing",
    "card",
    `<div class="head"><div class="sun">${ico.sun(40)}</div><div class="t"><small>Morning briefing, Thursday 07:00</small><b>2 things need you today</b></div><div class="from">${port("vera", 56)}<span>from Vera</span></div></div>
    <div class="cols"><div class="left"><div class="sec">Needs you</div>
      <div class="item" style="--c:#ff5c6c"><div class="meta"><span class="tag">URGENT</span>${tagSrc("board", "Jira, from Maja")}</div><b>Two fixes are ready for your review</b><p>ATL-212 and ATL-207 have pull requests. ATL-190 is still open.</p><div class="acts"><div class="btn small">Open pull requests</div><div class="btn small ghost">Discuss</div></div></div>
      <div class="item" style="--c:#ffa94d"><div class="meta"><span class="tag">TODAY</span>${tagSrc("cal", "Outlook calendar, from Elin")}</div><b>Q4 planning clashes with the project review</b><p>Both at 10:00. Thursday 10:00 is free for everyone.</p><div class="acts"><div class="btn small" id="btn-resolve">Resolve</div><div class="btn small ghost">Discuss</div></div><div class="tick" id="tick">${ico.check(28, "#052e14")}</div></div>
      <div class="sec" style="margin-top:18px">Worth knowing</div>
      <div class="item" style="--c:#8a96aa"><div class="meta"><span class="tag">FYI</span>${tagSrc("chat", "Teams, from Saga")}</div><b>Anna asked for the Q4 numbers by Friday</b><p>In the project-atlas channel, yesterday at 16:42.</p></div>
    </div><div class="right"><div class="sec">Project Atlas</div>
      <div class="chart"><div class="ct">Sprint 14 by status</div><div class="cs">From Jira, by Maja</div><div class="bars">${bars.map(([, , c]) => `<div class="b" style="background:${c}"></div>`).join("")}</div><div class="barl">${bars.map(([l]) => `<span>${l}</span>`).join("")}</div></div>
      <div class="stat"><b id="stat-n">0</b><span>sources checked before 07:00</span></div>
    </div></div>`,
  );
  const items = [...briefing.querySelectorAll(".item")];
  const barEls = [...briefing.querySelectorAll(".bars .b")];
  const clock = ov("clock", "", `<span class="d" id="clock-d">07:00</span><span class="w">Every weekday morning</span>`);
  const valuesH = ov("values-h", "", "An office you stay in charge of.");
  const tiles = [
    [ico.plug(44), "rgba(201,173,255,.16)", "Works with what you use", "Outlook, Teams, Jira and anything else you connect."],
    [ico.key(44), "rgba(255,209,102,.16)", "You hold the keys", "See every grant. Revoke it in a click."],
    [ico.pc(44), "rgba(124,156,255,.16)", "Runs on your own PC", "Records and staff notes stay local."],
  ].map(([icon, bg, title, sub], i) => {
    const tile = ov(`tile-${i}`, "tile", `<div class="ic" style="background:${bg}">${icon}</div><b>${title}</b><span>${sub}</span>`);
    tile.style.left = `${150 + i * 550}px`;
    return tile;
  });
  // ---------------------------------------------------------------- the stinger's overlays
  const alarmAmt = track([
    [T.alarm, 0],
    [T.alarm + 0.15, 1],
    [T.askIn, 1],
    [T.askIn + 0.4, 0.7],
    [T.credits, 0.7],
    [T.credits + 0.6, 0.3],
  ]);
  const shake = track([
    [T.alarm, 0],
    [T.alarm + 0.05, 13],
    [T.alarm + 1.1, 4],
    [T.sellIn, 2.5],
    [T.askIn, 2.5],
    [T.askIn + 0.3, 1.2],
    [T.zoomIn, 1.2],
    [T.zoomIn + 0.2, 0],
    [T.credits - 0.4, 0],
    [T.credits - 0.05, 5],
    [T.credits, 0],
  ]);
  const NEWS = ["AI bubble pops", "Markets fall 38%", "Analysts say they saw it coming", "Graphics cards now cheaper than bread"];
  const banner = ov("banner", "", `<span class="lab">BREAKING</span><div class="roll"><div id="roll">${Array(5).fill(NEWS.map((n) => `<span>${n}</span>`).join("")).join("")}</div></div>`);
  let rollW = 0;
  const HOLD = ["Global index fund", "Tech growth fund", "Nordic small caps", "Green energy fund", "Government bonds"];
  const cardSell = ov(
    "card-sell",
    "card",
    `<div class="eyebrow"><span class="dot red"></span>Portfolio, from Nils</div><h3>Selling everything</h3>${HOLD.map((h) => `<div class="row hold"><div class="who"><b>${h}</b></div><span class="chip safe">Holding</span></div>`).join("")}<div class="stat" style="margin-top:10px"><b id="left-n">5</b><span>holdings left</span></div>`,
  );
  const holdEls = [...cardSell.querySelectorAll(".hold")];
  // You ask Vera why, then open Nils to see for yourself.
  const ASK = "Why are all my assets sold?!";
  const cardNils = ov(
    "card-nils",
    "card",
    `<div class="head2">${port("nils", 60)}<div><div class="eyebrow"><span class="dot red"></span>Access</div><h3>What Nils may do</h3></div></div>
    <div class="row"><div class="toggle on"></div><div class="who"><b>Read holdings</b><span>Prices and positions</span></div><span class="chip">Reads</span></div>
    <div class="row" id="row-sell"><div class="toggle unsafe on"></div><div class="who"><b>Sell holdings</b><span>Ticked by you, three weeks ago</span></div><span class="chip unsafe">Destructive</span></div>
    <div class="row"><div class="toggle unsafe on"></div><div class="who"><b>Don't ask me again</b><span>Ticked by you, the same minute</span></div></div>`,
  );
  const nilsRows = [...cardNils.querySelectorAll(".row")];
  // Out of credits: the whole office stops.
  const credits = ov(
    "credits",
    "card",
    `<svg viewBox="0 0 96 96" width="110" height="110" style="display:block;margin:0 auto 14px"><circle cx="48" cy="48" r="38" fill="none" stroke="#ff8a94" stroke-width="6"/><path d="M48 26v26" stroke="#ff8a94" stroke-width="8" stroke-linecap="round"/><circle cx="48" cy="67" r="5" fill="#ff8a94"/></svg>
    <div class="ttl">OUT OF CREDITS</div><p id="cr-sub">Your staff stopped mid-sentence.</p>
    <div class="btn" id="btn-credits"><span>Add more</span></div><p class="note" id="cr-note">Insufficient funds. Ask Nils.</p>`,
  );
  const next = ov("next", "", `<div>The next morning.</div>`);
  const LEGAL = [
    "AiHub is provided as is, as was, and as it may one day become. By ticking a box, any box, you confirm that you have read it, including the boxes you did not read.",
    "AiHub, its Chief of Staff, its supervisors and their temporary workers accept no liability for losses direct, indirect, incidental, consequential, existential or merely embarrassing. This includes, without limitation: portfolios sold, meetings moved, replies sent in your name, replies not sent in your name, tickets closed as won't fix, and any decision taken at 07:00 while you were asleep.",
    "Past briefings are no guarantee of future briefings. Staff may hallucinate. So may management. \"Don't ask me again\" is a binding lifestyle choice and survives the termination of this agreement, your subscription, and the market.",
    "Credits are non-refundable, non-transferable and, as of this morning, non-existent. Workers are hired at will and leave at the first alarm. The meeting room is provided for decoration.",
    "Nothing in this demo is financial advice, least of all the part where Nils sold everything. If symptoms persist, consult a human. No supervisors were harmed in the making of this film, though several were let go.",
  ];
  const wise = ov("wise", "", `<div id="wise-1">Use responsibly.</div><div id="legal"><div id="legal-in">${LEGAL.map((p) => `<p>${p}</p>`).join("")}</div></div><div id="wise-3">${logo(34)}<span>AiHub</span></div>`);
  const fadeT = track([
    [T.outroEnd - 0.5, 0],
    [T.outroEnd - 0.05, 1],
    [T.morning - 0.15, 1],
    [T.morning + 0.45, 0],
    [T.black, 0],
    [T.black + 0.9, 1],
  ]);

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
    ["Release blocked", "#ff5c6c", "3"],
    ["Invoice overdue", "#ffa94d", "2"],
    ["1:1 clashes with standup", "#5ab0ff"],
    ["Receipts to sort", "#b08cff", "31"],
    ["Unread in Teams", "#b08cff", "43"],
    ["Parent meeting Thursday", "#5ab0ff"],
    ["Open Jira issues", "#7fe0a6", "18"],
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
  const outro = ov("outro", "", `<div id="outro-logo">${logo(170)}</div><div id="outro-word">AiHub</div><div id="outro-tag">Your own office of <b>AI staff</b>.</div><div id="outro-sub">It runs on your PC and works with the tools you already use.</div>`);

  // ---------------------------------------------------------------- timeline data
  const WIDE = [880, 463, 0.93];
  const JIRA = [1160, 250, 1.85];
  const cam = track([
    [0, [880, 463, 1.0]],
    [6.0, [880, 463, 1.0]],
    [7.3, WIDE, E.out],
    [8.7, [470, 300, 1.85]],
    [14.5, [470, 300, 1.85]],
    [16.0, WIDE],
    [17.2, WIDE],
    [18.1, [548, 330, 1.0]],
    [21.2, [548, 330, 1.0]],
    [22.0, WIDE],
    [24.0, [890, 458, 0.97], E.lin],
    [25.0, JIRA],
    [37.2, JIRA],
    [38.1, [1110, 285, 1.62]],
    [44.1, [1110, 285, 1.62]],
    [44.9, [900, 250, 1.9]],
    [47.8, [900, 250, 1.9]],
    [49.0, [1084, 640, 1.38]],
    [52.7, [1084, 640, 1.38]],
    [53.9, WIDE],
    [56.5, WIDE],
    [57.7, [760, 440, 1.02]],
    [64.9, [760, 440, 1.02]],
    [65.8, WIDE],
    [71.6, [880, 460, 0.98], E.lin],
    [T.outroEnd, [880, 455, 0.9], E.out],
    [T.outroEnd + 0.1, WIDE, E.lin],
    [79.5, WIDE],
    [80.3, [762, 545, 1.7]],
    [T.alarm - 0.05, [762, 545, 1.7]],
    [T.alarm + 0.35, WIDE, E.out],
    [82.9, WIDE],
    [83.5, [1180, 300, 1.5]],
    [86.7, [1180, 300, 1.5]],
    [87.3, [430, 300, 1.6]],
    [88.8, [430, 300, 1.6]],
    [89.6, [1160, 560, 1.85]],
    [T.askIn - 0.1, [1160, 560, 1.85]],
    [T.askIn + 0.55, [470, 300, 1.85]],
    [T.nilsCam, [470, 300, 1.85]],
    [T.nilsCam + 0.65, [1160, 560, 1.85]],
    [T.credits - 0.02, [1160, 560, 1.85]],
    [T.credits + 0.35, WIDE, E.out],
    [T.dur, WIDE],
  ]);
  const night = track([
    [T.nightIn, 0],
    [T.nightIn + 0.7, 1],
    [T.seven, 1],
    [T.seven + 0.8, 0],
  ]);
  const dawn = track([
    [T.seven - 0.05, 0],
    [T.seven + 0.45, 1],
    [T.seven + 1.8, 0],
    [T.morning - 0.1, 0],
    [T.morning, 1],
    [T.morning + 2.2, 0],
  ]);
  const dimT = track([
    [T.briefingIn - 0.3, 0],
    [T.briefingIn + 0.4, 0.6],
    [T.briefingOut - 0.5, 0.6],
    [T.briefingOut + 0.1, 0],
    [T.valuesH - 0.2, 0],
    [T.valuesH + 0.3, 0.36],
    [T.valuesOut - 0.3, 0.36],
    [T.valuesOut + 0.1, 0.3],
    [T.outroLogo + 0.35, 0.72],
    [T.outroEnd + 1.9, 0.72],
    [T.outroEnd + 2.0, 0],
  ]);
  const blurT = track([
    [T.briefingIn - 0.3, 0],
    [T.briefingIn + 0.4, 5],
    [T.briefingOut - 0.5, 5],
    [T.briefingOut + 0.1, 0],
    [T.valuesH - 0.2, 0],
    [T.valuesH + 0.3, 1.6],
    [T.valuesOut - 0.3, 1.6],
    [T.outroLogo + 0.35, 7],
    [T.outroEnd + 1.9, 7],
    [T.outroEnd + 2.0, 0],
  ]);
  const CAPS = [
    { a: 6.9, b: 11.3, k: "Chief of Staff", h: "Meet <b>Vera</b>. She runs your office." },
    { a: 11.7, b: 15.0, k: "Recruiting", h: "Say what to look after. <b>She proposes the team.</b>" },
    { a: 15.2, b: 17.4, k: "Your call", h: "You approve. <b>They move in.</b>" },
    { a: 17.6, b: 21.4, k: "Connections", h: "Outlook, Teams, Jira. <b>Connect what you already use.</b>" },
    { a: 21.6, b: 24.0, k: "Responsibilities", h: "Bookkeeping, news, side projects. <b>Add a job any time.</b>" },
    { a: 24.3, b: 29.5, k: "Projects", h: "Maja reads your Jira project and <b>tells you what is stuck.</b>" },
    { a: 29.7, b: 33.3, k: "Projects", h: "Then she offers to <b>bring in workers to fix it.</b>" },
    { a: 33.5, b: 37.2, k: "Access", h: "Every tool that changes something <b>needs its own tick.</b>" },
    { a: 37.4, b: 44.1, k: "Workers", h: "They do the work. <b>You review the result.</b>" },
    { a: 44.4, b: 47.9, k: "Teamwork", h: "They <b>ask each other</b>, like colleagues do." },
    { a: 48.2, b: 53.0, k: "Meetings", h: "Call a meeting. <b>They talk it through.</b>" },
    { a: 53.6, b: 57.5, k: "Every weekday", h: "At <b>07:00</b>, they check what is new." },
    { a: 58.0, b: 65.0, k: "Morning briefing", h: "One briefing. <b>Every item links to its source.</b>" },
    { a: T.alarm + 0.6, b: 87.0, k: "Breaking news", h: "The AI bubble has popped. <b>The office takes it badly.</b>" },
    { a: T.sellIn + 0.1, b: T.askIn - 0.15, k: "Portfolio", h: "Nils was allowed to sell. <b>So he is selling.</b>" },
    { a: T.zoomIn + 1.15, b: T.accessOut, k: "Three weeks ago", h: "You ticked it. <b>You did not read it.</b>" },
  ];
  const CUR = [
    { keys: [[13.15, [1720, 1010]], [14.05, "#btn-approve"], [14.6, "#btn-approve"], [15.1, [1960, 1130]]], clicks: [T.approve] },
    { keys: [[18.2, [900, 1010]], [18.92, "#btn-connect"], [19.5, "#btn-connect"], [20.3, [820, 1150]]], clicks: [T.connectClick] },
    { keys: [[31.4, [1720, 1010]], [32.15, "#btn-fix"], [32.7, "#btn-fix"], [33.15, [1800, 930]]], clicks: [T.fixApprove] },
    { keys: [[34.3, [1800, 930]], [34.98, "#tog-change"], [35.5, "#tog-change"], [36.16, "#btn-tools"], [36.7, "#btn-tools"], [37.2, [1960, 1130]]], clicks: [T.toolsToggle, T.toolsApprove] },
    { keys: [[62.0, [1560, 1040]], [62.75, "#btn-resolve"], [63.3, "#btn-resolve"], [64.0, [1960, 1130]]], clicks: [T.resolve] },
    { keys: [[95.75, [1700, 1010]], [96.18, "#send"], [96.5, "#send"], [96.85, [1840, 1080]]], clicks: [T.askSend] },
    { keys: [[99.0, [1380, 960]], [99.62, [748, 468]], [100.2, [748, 468]], [100.6, [690, 600]]], clicks: [T.nilsClick] },
    { keys: [[104.6, [1560, 1000]], [105.55, "#btn-credits"], [107.7, "#btn-credits"], [108.3, [1620, 1040]]], clicks: [T.addClick] },
  ];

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
    const span = b.querySelector("span") ?? b;
    if (!span.dataset.was) span.dataset.was = span.textContent;
    span.textContent = done ? label : span.dataset.was;
    b.style.transform = `scale(${pulse(t, at)})`;
  }

  // ---------------------------------------------------------------- per frame
  function update(t) {
    // Camera and light
    let [cx, cy, z] = cam(t);
    const sh = shake(t);
    cx += sh * Math.sin(t * 47);
    cy += sh * Math.cos(t * 61);
    const al = alarmAmt(t);
    const wt = Math.min(t, T.credits); // the office's own clock stops when the credits run out
    camera.style.transform = `translate(${960 - cx * z}px, ${510 - cy * z}px) scale(${z})`;
    const n = night(t);
    const lightsP = clamp((t - T.lights) / 0.7);
    const flicker = lightsP > 0 && lightsP < 0.55 && Math.sin(lightsP * 46) > 0.55 ? 0.62 : 1;
    const lights = t < T.lights ? 0.2 : lerp(0.2, 1, E.out(lightsP)) * flicker;
    const blur = blurT(t);
    world.style.filter = `brightness(${(lights * (1.07 - 0.4 * n) * (1 - 0.16 * al)).toFixed(3)}) saturate(${(1.16 - 0.3 * n).toFixed(3)})`;
    alarm.style.opacity = al * (0.5 + 0.2 * Math.sin(wt * Math.PI * 2 * 1.4));
    alarm.style.background = `conic-gradient(from ${(wt * 230) % 360}deg at 50% 46%, rgba(255, 40, 40, 0.55), rgba(255, 40, 40, 0.08) 22%, rgba(255, 40, 40, 0.08) 50%, rgba(255, 40, 40, 0.55) 52%, rgba(255, 40, 40, 0.08) 74%, rgba(255, 40, 40, 0.08))`;
    camera.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
    floorDay.style.opacity = 1 - n;
    const dw = dawn(t);
    floorDawn.style.opacity = dw * 0.9;
    tint.style.background = `rgba(${Math.round(lerp(20, 255, dw))}, ${Math.round(lerp(30, 170, dw))}, ${Math.round(lerp(90, 110, dw))}, ${(0.26 * n * (1 - dw) + 0.13 * dw).toFixed(3)})`;
    dim.style.opacity = dimT(t);
    const dark = n > 0.5 || t < T.lights + 0.15;

    // Pods and their sources
    for (const pod of pods) {
      const p = clamp((t - pod.at) / 0.4);
      pod.vac.style.opacity = 1 - p;
      pod.el.style.opacity = E.out(p);
      pod.el.style.transform = `scale(${lerp(0.88, 1, E.back(p))})`;
      const on = t >= pod.srcOn;
      pod.srcEl.classList.toggle("on", on);
      pod.srcEl.style.transform = `scale(${on ? 1 + 0.22 * Math.sin(clamp((t - pod.srcOn) / 0.4) * Math.PI) : 1})`;
      pod.spares.forEach((s) => (s.style.visibility = "visible"));
    }
    mscreen.innerHTML = t >= T.meetLive && t < T.meetEnd ? `<span class="live">● LIVE</span><b>The week ahead</b>Round 1 of 3` : t >= T.meetStart && t < T.meetLive ? `<span style="color:#ffcf70;font-weight:800">STARTING</span><b>The week ahead</b>` : `<br>No meeting`;

    // Cast and effects, on the office's own clock
    ((t) => {
    for (const c of cast) {
      const st = stateOf(c, t);
      const bub = c.bub.find((b) => t >= b.a && t < b.b);
      const deskOn = t >= c.deskAt && t < c.deskUntil + 0.25;
      let pres = "idle";
      c.stEl.style.display = deskOn ? "" : "none";
      if (deskOn) {
        const away = st.kind !== "desk";
        pres = away ? "idle" : step(c.pres, t, "idle");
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
      // Data flows from the source while a supervisor reads it.
      if (c.pod !== undefined && !c.small) {
        const pod = pods[c.pod];
        const flowing = deskOn && pres === "collecting" && t >= pod.srcOn;
        const from = [pod.x + pod.w - 46, pod.y + 34];
        const to = [c.seat.x + 121, c.seat.y + 66];
        pod.dots.forEach((d, k) => {
          if (!flowing) {
            d.style.display = "none";
            return;
          }
          const q = (t * 1.5 + k / 3) % 1;
          d.style.display = "";
          d.style.left = `${lerp(from[0], to[0], q)}px`;
          d.style.top = `${lerp(from[1], to[1], q)}px`;
          d.style.opacity = Math.sin(q * Math.PI);
        });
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
        c.walkEl.classList.toggle("run", c.runFrom !== undefined && t >= c.runFrom);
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
    for (const pp of allPapers) {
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

    })(wt);

    // Brand and caption
    if (t < T.outroEnd) show(hudBrand, t, 7.0, T.outroLogo - 0.1, { dy: -16, s0: 1 });
    else show(hudBrand, t, T.morning + 0.2, T.black + 0.9, { dy: -16, s0: 1 });
    const cap = CAPS.find((c2) => t >= c2.a && t < c2.b);
    if (cap) {
      if (caption.dataset.k !== cap.h) {
        caption.dataset.k = cap.h;
        capK.textContent = cap.k;
        capH.innerHTML = cap.h;
      }
      show(caption, t, cap.a, cap.b, { dy: 22, s0: 0.98, inD: 0.4, outD: 0.22 });
    } else caption.style.visibility = "hidden";
    shade.style.opacity = Math.max(clamp((t - 6.6) / 0.6) * (1 - clamp((t - T.briefingOut) / 0.5)), clamp((t - T.alarm - 0.3) / 0.5) * (1 - clamp((t - T.credits) / 0.4)));

    // Chat with Vera
    if (t >= T.composerIn && t < 11.5) {
      const fly = E.in(clamp((t - 10.85) / 0.55));
      const pin = clamp((t - T.composerIn) / 0.45);
      composer.style.visibility = "visible";
      composer.style.opacity = E.out(pin) * (1 - fly);
      composer.style.transform = `translate(${(1 - E.out(pin)) * 60 - fly * 620}px, ${-fly * 30}px) scale(${lerp(1, 0.3, fly)})`;
      const chars = Math.floor(TYPED.length * clamp((t - T.typeStart) / (T.typeEnd - T.typeStart)));
      $("#typed").textContent = TYPED.slice(0, chars);
      $("#caret").style.opacity = t > T.typeEnd || Math.floor(t * 2.5) % 2 === 0 ? 1 : 0.15;
      $("#send").style.transform = `scale(${pulse(t, T.send, 0.16)})`;
    } else composer.style.visibility = "hidden";

    // Vera's proposal
    show(cardProposal, t, T.proposalIn, T.proposalOut, { dy: 40, k: 1.1 });
    [...cardProposal.querySelectorAll(".row")].forEach((row, i) => {
      const p = E.out(clamp((t - (T.proposalIn + 0.3 + i * 0.17)) / 0.35));
      row.style.opacity = p;
      row.style.transform = `translateX(${(1 - p) * 40}px)`;
    });
    button("#btn-approve", t, T.approve, "Approved");

    // Connections
    if (show(cardConnect, t, T.connectIn, T.connectOut, { dy: 40, k: 1.1 })) {
      statusEls.forEach((s, i) => {
        const at = T.connected[i];
        const ok = t >= at;
        s.classList.toggle("ok", ok);
        s.textContent = ok ? "Connected" : t >= T.connectClick + 0.1 ? "Signing in…" : "Not connected";
        s.style.transform = `scale(${ok ? 1 + 0.18 * Math.sin(clamp((t - at) / 0.35) * Math.PI) : 1})`;
      });
      const b = $("#btn-connect");
      b.style.transform = `scale(${pulse(t, T.connectClick)})`;
      b.style.opacity = t >= T.connectClick + 0.1 ? 0.55 : 1;
    }

    // The Jira project
    if (show(cardJira, t, T.jiraIn, T.jiraOut, { dy: 40, k: 1.1 })) {
      issueEls.forEach((row, i) => {
        const p = E.out(clamp((t - (T.jiraIn + 0.3 + i * 0.22)) / 0.35));
        const flag = clamp((t - (T.jiraFlag + i * 0.12)) / 0.3);
        const stuck = ISSUES[i][2];
        row.style.opacity = p * (stuck ? 1 : lerp(1, 0.45, clamp((t - T.jiraFlag) / 0.4)));
        row.style.transform = `translateX(${(1 - p) * 40}px) scale(${stuck ? 1 + 0.03 * Math.sin(flag * Math.PI) : 1})`;
        row.style.borderColor = stuck && flag > 0 ? `rgba(255, 92, 108, ${0.25 + 0.6 * flag})` : "";
        row.style.background = stuck && flag > 0 ? `rgba(255, 92, 108, ${0.1 * flag})` : "";
      });
    }
    show(cardFix, t, T.fixIn, T.fixOut, { dy: 40, k: 1.1 });
    button("#btn-fix", t, T.fixApprove, "Approved");
    if (show(board, t, T.boardIn, T.boardOut, { dy: 40, k: 1.26 })) {
      TICKETS.forEach((tk, i) => {
        const p1 = E.inOut(clamp((t - tk.moves[0]) / 0.45));
        const p2 = E.inOut(clamp((t - tk.moves[1]) / 0.45));
        const x = 6 + 184 * (p1 + p2);
        const lift = Math.sin(p1 * Math.PI) + Math.sin(p2 * Math.PI);
        tkEls[i].style.transform = `translate(${x}px, ${36 + tk.row * 65 - lift * 8}px) scale(${1 + 0.05 * lift})`;
        const tag = tkEls[i].querySelector("em");
        const stage2 = t >= tk.moves[1] + 0.3;
        tag.textContent = stage2 ? tk.pr : t >= tk.moves[0] + 0.3 ? tk.who : "";
        tag.className = stage2 ? "pr" : "";
        tag.style.display = tag.textContent ? "" : "none";
      });
    }

    // Access: the Jira tools the workers may use
    show(cardTools, t, T.toolsIn, T.toolsOut, { dy: 40, k: 1.1 });
    $("#tog-change").classList.toggle("on", t >= T.toolsToggle + 0.06);
    button("#btn-tools", t, T.toolsApprove, "Allowed");

    // The night clock
    if (show(clock, t, T.nightIn + 0.3, T.seven + 1.9, { dy: -20 })) {
      const mins = Math.round(lerp(17 * 60 + 42, 31 * 60, E.inOut(clamp((t - T.clockRoll[0]) / (T.clockRoll[1] - T.clockRoll[0])))));
      const d = $("#clock-d");
      d.textContent = `${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
      d.style.color = t >= T.seven ? "#ffd98a" : "#e8edf5";
      d.style.transform = `scale(${t >= T.seven && t < T.seven + 0.4 ? 1 + 0.1 * Math.sin(((t - T.seven) / 0.4) * Math.PI) : 1})`;
    }

    // The briefing
    if (show(briefing, t, T.briefingIn, T.briefingOut, { dy: 70, s0: 0.86, inD: 0.6, outD: 0.4 })) {
      items.forEach((item, i) => {
        const p = E.out(clamp((t - (T.briefingIn + 0.55 + i * 0.4)) / 0.4));
        const resolved = i === 1 && t >= T.resolve + 0.1;
        item.style.opacity = p * (resolved ? 0.62 : 1);
        item.style.transform = `translateY(${(1 - p) * 26}px)`;
      });
      barEls.forEach((bar, i) => {
        const p = E.out(clamp((t - (T.briefingIn + 1.4 + i * 0.12)) / 0.6));
        bar.style.height = `${bars[i][1] * 100}%`;
        bar.style.transform = `scaleY(${Math.max(0.001, p)})`;
      });
      $("#stat-n").textContent = Math.round(11 * E.out(clamp((t - (T.briefingIn + 1.7)) / 1.0)));
      button("#btn-resolve", t, T.resolve, "Resolved");
      $("#tick").style.transform = `scale(${t >= T.resolve + 0.05 ? E.back(clamp((t - T.resolve - 0.05) / 0.35)) : 0})`;
    }

    // Values
    show(valuesH, t, T.valuesH, T.valuesOut, { dy: 24, s0: 0.98 });
    tiles.forEach((tile, i) => show(tile, t, T.tiles[i], T.valuesOut + i * 0.06, { dy: 50, s0: 0.86, inD: 0.55 }));

    // ---- The stinger
    show(next, t, T.outroEnd + 0.25, T.morning - 0.15, { dy: 0, s0: 1, inD: 0.5, outD: 0.4, outDy: 0 });
    if (t >= T.morning && show(clock, t, T.morning + 0.1, T.morning + 2.7, { dy: -20 })) {
      // Seven o'clock again, and something is off.
      const d = $("#clock-d");
      const hit = t >= T.seven2;
      d.textContent = "07:00";
      d.style.color = hit ? "#ff9d9d" : "#e8edf5";
      d.style.transform = `scale(${hit && t < T.seven2 + 0.4 ? 1 + 0.1 * Math.sin(((t - T.seven2) / 0.4) * Math.PI) : 1}) rotate(${hit ? -2.5 : 0}deg)`;
    }
    {
      const on = t >= T.alarm + 0.2 && t < T.black + 0.9;
      banner.style.visibility = on ? "visible" : "hidden";
      if (on) {
        if (!rollW) rollW = $("#roll").scrollWidth / 5;
        banner.style.transform = `translateY(${(1 - E.out(clamp((t - T.alarm - 0.2) / 0.3))) * -80}px)`;
        banner.style.opacity = 1;
        $("#roll").style.transform = `translateX(${-(((Math.min(t, T.credits) - T.alarm) * 210) % rollW)}px)`;
      }
    }
    if (show(cardSell, t, T.sellIn, T.askIn - 0.1, { dy: 40, k: 1.1 })) {
      let left = HOLD.length;
      holdEls.forEach((row, i) => {
        const at = T.sell + i * 0.42;
        const sold = t >= at;
        if (sold) left--;
        const chip = row.querySelector(".chip");
        chip.textContent = sold ? "SOLD" : "Holding";
        chip.className = sold ? "chip unsafe" : "chip safe";
        chip.style.transform = `scale(${sold ? 1 + 0.5 * Math.sin(clamp((t - at) / 0.3) * Math.PI) : 1}) rotate(${sold ? -6 : 0}deg)`;
        row.style.opacity = sold ? 0.6 : 1;
      });
      $("#left-n").textContent = left;
    }
    if (t >= T.askIn && t < T.askSend + 0.75) {
      // You, to Vera, in a hurry.
      const fly = E.in(clamp((t - T.askSend - 0.15) / 0.55));
      const pin = clamp((t - T.askIn) / 0.35);
      composer.style.visibility = "visible";
      composer.style.opacity = E.out(pin) * (1 - fly);
      composer.style.transform = `translate(${(1 - E.out(pin)) * 60 - fly * 620}px, ${-fly * 30}px) scale(${lerp(1, 0.3, fly)})`;
      $("#typed").textContent = ASK.slice(0, Math.floor(ASK.length * clamp((t - T.askType[0]) / (T.askType[1] - T.askType[0]))));
      $("#caret").style.opacity = 1;
      $("#send").style.transform = `scale(${pulse(t, T.askSend, 0.16)})`;
    }
    if (t >= T.accessIn && t < T.accessOut) {
      // Nils's access opens, and the view closes in on the box that was ticked.
      const pin = clamp((t - T.accessIn) / 0.4);
      const pz = E.inOut(clamp((t - T.zoomIn) / 1.0));
      const po = clamp((t - (T.accessOut - 0.25)) / 0.25);
      const row = $("#row-sell");
      const ox = row.offsetLeft + row.offsetWidth / 2;
      const oy = row.offsetTop + row.offsetHeight / 2;
      const beat = pz >= 1 ? 0.5 + 0.5 * Math.sin((t - T.zoomIn) * 7) : 0;
      cardNils.style.visibility = "visible";
      cardNils.style.opacity = E.out(pin) * (1 - po);
      cardNils.style.transformOrigin = `${ox}px ${oy}px`;
      cardNils.style.transform = `translate(${(960 - (1216 + ox)) * pz}px, ${(480 - (176 + oy)) * pz + (1 - E.out(pin)) * 40}px) scale(${lerp(1.1, 2.45, pz)})`;
      cardNils.style.boxShadow = `0 30px 80px rgba(0, 0, 0, 0.6), 0 0 0 9999px rgba(7, 9, 16, ${(0.66 * pz).toFixed(3)})`;
      nilsRows.forEach((r) => (r.style.opacity = r === row ? 1 : lerp(1, 0.38, pz)));
      row.style.boxShadow = pz > 0.2 ? `0 0 0 ${2 + 2 * beat}px rgba(255, 92, 108, ${(0.45 + 0.45 * beat) * pz})` : "";
    } else cardNils.style.visibility = "hidden";
    if (t >= T.credits && t < T.black + 0.9) {
      // Out of credits. Adding more does not go well.
      const pin = clamp((t - T.credits) / 0.4);
      const bad = t >= T.declined;
      const jolt = bad ? 14 * Math.sin((t - T.declined) * 58) * Math.exp(-(t - T.declined) * 7) : 0;
      credits.style.visibility = "visible";
      credits.style.opacity = Math.min(1, pin * 3);
      credits.style.transform = `translateX(${jolt}px) scale(${lerp(1.35, 1, E.back(pin))})`;
      const b = $("#btn-credits");
      b.classList.toggle("bad", bad);
      b.querySelector("span").textContent = bad ? "Card declined" : t >= T.addClick + 0.1 ? "Processing…" : "Add more";
      b.style.opacity = !bad && t >= T.addClick + 0.1 ? 0.6 : 1;
      b.style.transform = `scale(${pulse(t, T.addClick)})`;
      $("#cr-note").style.opacity = E.out(clamp((t - T.declined - 0.35) / 0.4));
    } else credits.style.visibility = "hidden";
    if (t >= T.wiseIn - 0.1) {
      // The calm close, with the small print.
      wise.style.visibility = "visible";
      const out = 1 - clamp((t - T.wiseOut) / 0.8);
      const p1 = E.out(clamp((t - T.wiseIn) / 1.2));
      $("#wise-1").style.opacity = p1 * out;
      $("#wise-1").style.transform = `translateY(${(1 - p1) * 14}px)`;
      const inner = $("#legal-in");
      const roll = clamp((t - T.legalIn) / (T.wiseOut + 0.6 - T.legalIn));
      $("#legal").style.opacity = E.out(clamp((t - T.legalIn) / 1.0)) * out;
      inner.style.transform = `translateY(${lerp(150, 330 - inner.scrollHeight, roll)}px)`;
      $("#wise-3").style.opacity = E.out(clamp((t - T.legalIn - 0.6) / 0.9)) * out;
    } else wise.style.visibility = "hidden";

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
        const x = lerp(lerp(from[0], chip.x, E.out(pin)) + wob[0], 960, collapse);
        const y = lerp(lerp(from[1], chip.y, E.out(pin)) + wob[1], 400, collapse);
        chip.el.style.opacity = Math.min(1, pin * 3) * (1 - clamp((collapse - 0.75) / 0.25));
        chip.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${chip.rot + Math.sin(t * 1.1 + chip.angle) * 1.5}deg) scale(${lerp(1, 0.15, collapse) * lerp(0.7, 1, E.back(pin))})`;
      }
      const h = $("#intro-h");
      const hin = E.out(clamp((t - 0.7) / 0.5));
      const hout = E.in(clamp((t - 3.1) / 0.35));
      h.style.opacity = hin * (1 - hout);
      h.style.transform = `translateY(${(1 - hin) * 30}px) scale(${lerp(1, 0.9, hout)})`;
      const lp = clamp((t - T.logo) / 0.5);
      $("#intro-logo").style.opacity = Math.min(1, lp * 4);
      $("#intro-logo").style.transform = `translate(-50%, -50%) scale(${lp > 0 ? E.back(lp) : 0}) rotate(${(1 - E.out(lp)) * -18}deg)`;
      const rp = clamp((t - T.logo) / 0.8);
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
    if (t >= T.outroLogo - 0.15 && t < T.outroEnd) {
      outro.style.visibility = "visible";
      const lp = clamp((t - T.outroLogo) / 0.55);
      $("#outro-logo").style.opacity = Math.min(1, lp * 4);
      $("#outro-logo").style.transform = `translate(-50%, -50%) scale(${lp > 0 ? E.back(lp) : 0})`;
      [
        ["#outro-word", T.outroLogo + 0.3],
        ["#outro-tag", T.outroLogo + 0.8],
        ["#outro-sub", T.outroLogo + 1.4],
      ].forEach(([sel, at]) => {
        const p = E.out(clamp((t - at) / 0.5));
        $(sel).style.opacity = p;
        $(sel).style.transform = `translateY(${(1 - p) * 28}px)`;
      });
    } else outro.style.visibility = "hidden";
    fade.style.opacity = fadeT(t);
  }

  // What the soundtrack needs to know: the cut's times, who arrives where and when, and what pops.
  window.FILM = {
    T,
    cast: cast.map((c) => ({ id: c.id, small: !!c.small, tl: c.tl.map((e) => ({ t: e.t, kind: e.kind, dur: e.dur ?? 0 })), bub: c.bub.map((b) => ({ a: b.a, b: b.b })) })),
    pods: pods.map((pod) => pod.at),
    papers: papers.map((p) => p.t),
    rings: rings.map((r) => r.t),
  };
  window.DURATION = T.dur;
  window.seek = (t) => {
    update(t);
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = Math.min(t, T.credits) * 1000;
    }
  };
  window.seek(0);
})();
