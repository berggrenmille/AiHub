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

