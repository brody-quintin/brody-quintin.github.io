(() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const all = (q, r = document) => [...r.querySelectorAll(q)];
  const whenSeen = (el, fn, opt) => new IntersectionObserver(es => es.forEach(e => fn(e.isIntersecting, e)), opt).observe(el);

  // The plotter: a hub that turns, and a screw through it that slides the pen in and out.
  function plotter(svg) {
    const [hx, hy] = svg.dataset.hub.split(" ").map(Number);
    const arm = svg.querySelector(".arm"), rod = svg.querySelector(".rod"), nib = svg.querySelector(".nib"), ring = svg.querySelector(".ring");
    const side = -nib.getAttribute("cy"), turned = svg.closest(".pad") ? 90 : 0;      // the pen sits beside the screw, not on it
    return {
      hx, hy, side,
      to(x, y, down) {
        const dx = x - hx, dy = y - hy, r = Math.sqrt(Math.max(1, dx * dx + dy * dy - side * side));
        const a = (Math.atan2(dy, dx) - Math.atan2(-side, -r)) * 180 / Math.PI - turned;
        arm.setAttribute("transform", `rotate(${a})`);
        ring.setAttribute("transform", `rotate(${a + r * 7})`);
        rod.setAttribute("transform", `translate(${-r} 0)`);
        nib.setAttribute("r", down ? .46 : .22);
        return { a, r };
      }
    };
  }

  // Move the pen along a list of strokes, lifting it in between.
  function draw(moves, speed, step, done) {
    let i = 0, start = null, stopped = false;
    const tick = now => {
      if (stopped) return;
      start ??= now;
      let m = moves[i], t = (now - start) / 1000 * speed / m.len;
      while (t >= 1) {
        step(m, 1);
        start += m.len / speed * 1000;
        if (++i === moves.length) return done && done();
        m = moves[i]; t = (now - start) / 1000 * speed / m.len;
      }
      step(m, t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return () => { stopped = true; };
  }

  // Run step(0..1) for some milliseconds. Returns a way to stop it.
  function over(ms, step, done) {
    let start = null, stopped = false;
    const tick = now => {
      if (stopped) return;
      start ??= now;
      const t = Math.min(1, (now - start) / ms);
      step(t);
      t < 1 ? requestAnimationFrame(tick) : done && done();
    };
    requestAnimationFrame(tick);
    return () => { stopped = true; };
  }

  // Spider Bot from above, facing left. Three feet stay planted while the other three step, like the real gait.
  function spider(svg) {
    const make = (tag, cls, box) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); e.setAttribute("class", cls); box.append(e); return e; };
    const g = make("g", "bot", svg), REACH = 2.3;
    svg.insertBefore(g, svg.querySelector(".plotter"));
    const legs = [-1, 0, 1].flatMap(row => [-1, 1].map(side => ({
      hip: [row * 3.3, side * 2.2], foot: [row * 8.2, side * (row ? 6.5 : 7.3)], half: (row + (side + 1) / 2) & 1 ? .5 : 0,
      lines: ["claw", "leg", "bone"].map(c => make("path", c, g)), joints: [0, 1].map(() => make("circle", "joint", g))
    })));
    make("path", "body", g).setAttribute("d", "M-2.6 -3H2.6L4.7 -1.5V1.5L2.6 3H-2.6L-4.7 1.5V-1.5Z");
    const eye = make("circle", "joint", g); eye.setAttribute("cx", -4); eye.setAttribute("r", .42);
    return {
      g,
      pose(x, y, walked) {
        g.setAttribute("transform", `translate(${x} ${y})`);
        for (const l of legs) {
          const u = (((walked / (4 * REACH) + l.half) % 1) + 1) % 1, swing = u >= .5, v = swing ? (u - .5) * 2 : u * 2;
          const step = swing ? REACH - 2 * REACH * (v * v * (3 - 2 * v)) : -REACH + 2 * REACH * v, lift = swing ? 1 - .1 * Math.sin(Math.PI * v) : 1;
          const [hx, hy] = l.hip, fx = l.foot[0] + step, fy = l.foot[1] * lift, at = k => [hx + (fx - hx) * k, hy + (fy - hy) * k];
          l.lines.forEach((p, i) => p.setAttribute("d", `M${hx} ${hy}L${at(i ? .74 : 1)}`));
          l.joints.forEach((c, i) => { const [a, b] = at(.42 + i * .32); c.setAttribute("cx", a); c.setAttribute("cy", b); c.setAttribute("r", .5); });
        }
      }
    };
  }

  /* ---- the name on the front page: Spider Bot brings the plotter in, and the plotter writes ---- */
  const scenes = all(".scene").map(svg => {
    const p = plotter(svg), park = [p.hx - 7.9, p.hy - p.side];
    const paths = all(".ink path", svg).map(el => {
      const m = el.transform.baseVal.consolidate()?.matrix;
      return { el, len: el.getTotalLength(), x: m ? m.e : 0, y: m ? m.f : 0 };
    });
    const at = (s, t) => { const q = s.el.getPointAtLength(s.len * t); return [q.x + s.x, q.y + s.y]; };
    const rig = svg.querySelector(".plotter"), put = (dx, size) => rig.setAttribute("transform", `translate(${p.hx + dx} ${p.hy}) scale(${size})`);
    let stops = [];
    const halt = () => { stops.forEach(f => f()); stops = []; svg.querySelector(".bot")?.remove(); put(0, 1); p.to(...park, false); };
    const clear = () => paths.forEach(s => { s.el.style.visibility = "hidden"; });
    p.to(...park, false);
    return {
      svg,
      play() {
        halt(); clear();
        const bot = spider(svg), box = svg.getBoundingClientRect(), unit = box.width / svg.viewBox.baseVal.width;
        const away = (innerWidth - box.left) / unit - p.hx + 10, ms = Math.min(1700, Math.max(850, away * 29));
        const walk = d => { bot.pose(p.hx + d, p.hy, away - d); return d; };
        put(walk(away), 1.07);
        stops.push(over(ms, t => put(walk(away * (1 - t) * (1 - t * .35)), 1.07), () =>
          stops.push(over(300, t => put(0, 1.07 - .07 * t * t), () => {
            this.write();
            stops.push(over(ms * .8, t => walk(away * t * t * (1.6 - .6 * t)), () => bot.g.remove()));
          }))));
      },
      write() {
        let from = park;
        const moves = paths.flatMap(s => {
          const a = at(s, 0), hop = { from, to: a, len: Math.max(1, Math.hypot(a[0] - from[0], a[1] - from[1]) * .45) };
          from = at(s, 1);
          return [hop, { s, len: Math.max(.6, s.len) }];
        });
        moves.push({ from, to: park, len: 9 });
        stops.push(draw(moves, 80, (m, t) => {
          if (m.s) {
            const { el, len } = m.s;
            el.style.visibility = "";
            el.style.strokeDasharray = t < 1 ? `${len * t} ${len + 1}` : "";
            p.to(...at(m.s, t), true);
          } else {
            const e = t * t * (3 - 2 * t);
            p.to(m.from[0] + (m.to[0] - m.from[0]) * e, m.from[1] + (m.to[1] - m.from[1]) * e, false);
          }
        }));
      }
    };
  });
  if (scenes.length) {
    const play = () => scenes.find(s => s.svg.getClientRects().length)?.play();
    const again = document.querySelector(".again");
    again.hidden = false;
    again.onclick = play;
    // Play when someone arrives or reloads, not each time they come back from a project page.
    const how = performance.getEntriesByType("navigation")[0]?.type, inside = document.referrer.startsWith(location.origin + "/");
    if (!calm && how !== "back_forward" && (how === "reload" || !inside)) play();
  }

  /* ---- silent clips: play only on screen, with a pause button ---- */
  const icon = { pause: "M5 3.5V12.5M11 3.5V12.5", play: "M5 3L12.5 8L5 13Z" };
  all(".clip").forEach(box => {
    const v = box.querySelector("video"), b = document.createElement("button");
    let wanted = !calm;
    v.controls = false; v.muted = true;
    b.type = "button";
    b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path/></svg>';
    const show = () => { b.setAttribute("aria-label", wanted ? "Pause video" : "Play video"); b.querySelector("path").setAttribute("d", wanted ? icon.pause : icon.play); };
    b.onclick = () => { wanted = v.paused; wanted ? v.play().catch(() => {}) : v.pause(); show(); };
    box.append(b); show();
    whenSeen(box, on => on && wanted ? v.play().catch(() => { wanted = false; show(); }) : v.pause(), { threshold: .25 });
  });

  /* ---- marble lift: 41 photos of one full turn on one sheet, 7 across ---- */
  all(".crank").forEach(fig => {
    const film = fig.querySelector(".film"), input = fig.querySelector("input");
    let auto = !calm, seen = false;
    const show = () => { const f = Math.round(input.value) % 41; film.style.backgroundPosition = `${f % 7 / 6 * 100}% ${Math.floor(f / 7) / 5 * 100}%`; };
    input.addEventListener("input", () => { auto = false; show(); });
    input.addEventListener("pointerdown", () => { auto = false; });
    whenSeen(fig, on => {
      if (!on || seen) return;
      seen = true;
      const sheet = new Image();
      sheet.onload = () => {
        film.style.backgroundImage = `url("${sheet.src}")`; film.classList.add("ready"); show();
        const t0 = performance.now(), turn = now => {
          const k = Math.min(1, (now - t0) / 3600);
          if (!auto) return;
          input.value = 82 * (1 - (1 - k) ** 3); show();
          if (k < 1) requestAnimationFrame(turn);
        };
        if (auto) requestAnimationFrame(turn);
      };
      sheet.src = "img/lift-turn.jpg";
    }, { rootMargin: "120px" });
  });

  /* ---- plotter page: draw on the sheet, watch the two motors ---- */
  all(".pad").forEach(pad => {
    const svg = pad.querySelector("svg"), p = plotter(svg), ink = svg.querySelector(".drawn");
    const dials = all(".motors svg path", pad), say = pad.querySelector("p");
    let d = "", pos = [48, 18], last = null, pen = false, stop = null, idle;
    const move = (x, y, down) => {
      const dx = x - p.hx, dy = Math.min(-7, y - p.hy), k = Math.min(1, 54 / Math.hypot(dx, dy));
      x = Math.min(94, Math.max(2, p.hx + dx * k)); y = Math.max(2, p.hy + dy * k);
      if (down) { d += `${pen ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`; ink.setAttribute("d", d); }
      pen = down; pos = [x, y];
      const { a, r } = p.to(x, y, down), swing = a * 4, slide = r * 9;
      dials[0].setAttribute("transform", `rotate(${swing + slide})`);
      dials[1].setAttribute("transform", `rotate(${swing - slide})`);
      if (last) {
        const s = Math.abs(swing - last[0]), l = Math.abs(slide - last[1]);
        if (s + l > .8) {
          const text = s > 2.5 * l ? "Same direction: the arm swings." : l > 2.5 * s ? "Opposite directions: the pen slides." : "A mix: it swings and slides at once.";
          clearTimeout(idle); idle = setTimeout(() => { if (say.textContent !== text) say.textContent = text; }, 60);
          last = [swing, slide];
        }
      } else last = [swing, slide];
    };
    const spot = e => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [q.x, q.y]; };
    const halt = () => { stop && stop(); stop = null; };
    svg.addEventListener("pointerdown", e => { halt(); svg.setPointerCapture(e.pointerId); pen = false; move(...spot(e), true); });
    svg.addEventListener("pointermove", e => {
      const held = e.buttons > 0;
      if (stop && !held) return;
      const steps = held && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      (steps.length ? steps : [e]).forEach(c => move(...spot(c), held));
    });
    svg.addEventListener("pointerup", () => { pen = false; });
    svg.addEventListener("keydown", e => {
      const turn = { ArrowLeft: -1, ArrowRight: 1 }[e.key], slide = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (!turn && !slide) return;
      e.preventDefault(); halt();
      const a = Math.atan2(pos[1] - p.hy, pos[0] - p.hx) + (turn || 0) * .035, r = Math.max(7.5, Math.hypot(pos[0] - p.hx, pos[1] - p.hy) + (slide || 0));
      if (!pen) move(...pos, true);
      move(p.hx + r * Math.cos(a), p.hy + r * Math.sin(a), true);
    });
    pad.querySelector("button").onclick = () => { halt(); d = ""; pen = false; ink.setAttribute("d", ""); say.textContent = "Drag on the sheet to draw."; };

    // Start with a flower so there is something on the sheet.
    const flower = t => { const u = t * Math.PI * 2, r = 10.5 + 4 * Math.cos(6 * u); return [48 + r * Math.cos(u - Math.PI / 2), 18 + r * Math.sin(u - Math.PI / 2)]; };
    move(...flower(0), false);
    let seen = false;
    whenSeen(svg, on => {
      if (!on || seen) return;
      seen = true;
      let k = 0;
      const upTo = t => { for (; k <= t * 360; k++) move(...flower(k / 360), true); };
      if (calm) { upTo(1); pen = false; return; }
      stop = draw([{ len: 1 }], 1 / 6, (_, t) => upTo(t), () => { pen = false; stop = null; });
    }, { threshold: .4 });
  });
})();
