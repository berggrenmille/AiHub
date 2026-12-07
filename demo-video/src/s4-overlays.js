  // ---------------------------------------------------------------- the stinger's overlays
  const alarmAmt = track([
    [T.alarm, 0],
    [T.alarm + 0.15, 1],
    [T.flashIn, 1],
    [T.flashIn + 0.2, 0.25],
    [T.flashOut, 0.25],
    [T.flashOut + 0.2, 0.85],
    [T.credits, 0.85],
    [T.credits + 0.6, 0.3],
  ]);
  const shake = track([
    [T.alarm, 0],
    [T.alarm + 0.05, 13],
    [T.alarm + 1.1, 4],
    [T.sellIn, 2.5],
    [T.flashIn, 2.5],
    [T.flashIn + 0.1, 0],
    [T.flashOut, 0],
    [T.flashOut + 0.1, 3],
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
  const veil = ov("veil");
  const cardFlash = ov(
    "card-flash",
    "card",
    `<div class="eyebrow"><span class="dot"></span>Access request</div><h3>Nils wants to manage your portfolio</h3>
    <div class="row"><div class="toggle on"></div><div class="who"><b>Read holdings</b><span>Prices and positions</span></div><span class="chip">Reads</span></div>
    <div class="row"><div class="toggle unsafe" id="tog-sell"></div><div class="who"><b>Sell holdings</b><span>Without asking each time</span></div><span class="chip unsafe">Destructive</span></div>
    <div class="row"><div class="toggle unsafe" id="tog-never"></div><div class="who"><b>Don't ask me again</b><span>For anything Nils wants to do</span></div></div>
    <div class="btns"><div class="btn" id="btn-flash">${ico.check(24)}<span>Allow</span></div><div class="btn ghost">Read it first</div></div>`,
  );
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

