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

