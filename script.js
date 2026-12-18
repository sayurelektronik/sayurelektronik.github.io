// A week of traffic as a city: one tower per hour, seven days deep.
// The patterns match the synthetic data in the network-kpi-pipeline project.
(function () {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const stage = $("stage"), canvas = $("city"), tip = $("tip"), status = $("status");
  const ctx = canvas.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const HOURS = 24, DAYS = 7, TOTAL = 120, REPAIR_MS = 3600;
  const CELLS = { Downtown: 36, Suburbs: 42, Industrial: 18, Coast: 24 };
  const NAMES = {
    en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    id: ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"],
  };
  const TEXT = {
    en: {
      start: () => "Each tower is one hour of traffic in a made-up network. Click one to lose its data.",
      held: (d, h, n) => `${d} ${h} is held back: only ${n} of ${TOTAL} cells arrived. The daily report leaves it out.`,
      fixed: (d, h) => `${d} ${h} is repaired. The late data arrived, so the hour is back in the report.`,
      tip: (d, h, v) => `${d} ${h}, ${v}% of peak`,
    },
    id: {
      start: () => "Setiap gedung adalah satu jam trafik di jaringan buatan. Klik salah satu untuk menghilangkan datanya.",
      held: (d, h, n) => `${d} ${h} ditahan: hanya ${n} dari ${TOTAL} sel yang datanya tiba. Jam ini tidak masuk laporan harian.`,
      fixed: (d, h) => `${d} ${h} sudah diperbaiki. Data susulan tiba, jadi jam ini masuk laporan lagi.`,
      tip: (d, h, v) => `${d} ${h}, ${v}% dari puncak`,
    },
  };

  let region = "Suburbs", message = null, hover = -1, touched = false;
  let W = 0, H = 0, tw = 0, th = 0, ox = 0, oy = 0, rise = 0;
  const marks = {}; // "region:index" -> "held" or "fixed"
  const towers = [];
  for (let d = 0; d < DAYS; d++)
    for (let h = 0; h < HOURS; h++) towers.push({ d, h, index: d * HOURS + h, level: 0, red: 0, gold: 0 });
  const backToFront = [...towers].sort((a, b) => a.d + a.h - (b.d + b.h));

  const lang = () => (root.lang === "id" ? "id" : "en");
  const clock = (h) => String(h).padStart(2, "0") + ":00";

  function bump(hour, peak, width) {
    let distance = Math.abs(hour - peak);
    distance = Math.min(distance, 24 - distance);
    return Math.exp(-((distance / width) ** 2) / 2);
  }

  function demand(name, day, hour) {
    const weekend = day >= 5;
    let level;
    if (name === "Downtown") {
      level = 0.1 + 0.8 * bump(hour, 13, 3.5) + 0.2 * bump(hour, 19, 2);
      if (weekend) level *= 0.45;
    } else if (name === "Suburbs") {
      level = 0.12 + 0.3 * bump(hour, 7, 1.5) + 0.8 * bump(hour, 20.5, 2.8);
      if (weekend) level += 0.2 * bump(hour, 13, 4);
    } else if (name === "Industrial") {
      level = weekend ? 0.15 : 0.15 + 0.5 * (hour >= 6 && hour < 22);
    } else {
      level = 0.12 + (weekend ? 0.85 : 0.3) * bump(hour, 16, 3.8);
    }
    const noise = Math.abs(Math.sin((day * 24 + hour + name.length * 31) * 127.1) * 43758.5453) % 1;
    return Math.min(1, level * (0.88 + noise * 0.22));
  }

  // Drawing ---------------------------------------------------------------
  const STOPS = [[0, [32, 58, 148]], [0.45, [45, 110, 240]], [0.8, [70, 190, 255]], [1, [190, 240, 255]]];
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  function ramp(v) {
    for (let i = 1; i < STOPS.length; i++)
      if (v <= STOPS[i][0]) return mix(STOPS[i - 1][1], STOPS[i][1], (v - STOPS[i - 1][0]) / (STOPS[i][0] - STOPS[i - 1][0]));
    return STOPS[STOPS.length - 1][1];
  }
  const css = (c, shade) => `rgb(${c.map((v) => Math.min(255, v * shade) | 0)})`;
  const px = (h, d) => ox + ((h - d) * tw) / 2;
  const py = (h, d) => oy + ((h + d) * th) / 2;

  function shape(points) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }

  // Corners of a tower footprint: back, right, front, left.
  function foot(t) {
    const g = 0.1;
    return [[t.h + g, t.d + g], [t.h + 1 - g, t.d + g], [t.h + 1 - g, t.d + 1 - g], [t.h + g, t.d + 1 - g]]
      .map(([h, d]) => [px(h, d), py(h, d)]);
  }

  function ground() {
    const m = 0.6, deep = th * 0.7;
    const c = [[-m, -m], [HOURS + m, -m], [HOURS + m, DAYS + m], [-m, DAYS + m]].map(([h, d]) => [px(h, d), py(h, d)]);
    const down = ([x, y]) => [x, y + deep];
    shape([c[3], c[2], down(c[2]), down(c[3])]); ctx.fillStyle = "#12285f"; ctx.fill();
    shape([c[2], c[1], down(c[1]), down(c[2])]); ctx.fillStyle = "#0c1c47"; ctx.fill();
    shape(c); ctx.fillStyle = "#0e2050"; ctx.fill();
    ctx.strokeStyle = "rgba(125,180,255,.35)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = "rgba(190,212,255,.85)";
    ctx.font = `600 ${Math.max(10, tw * 0.28)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = "right"; ctx.textBaseline = "top";
    for (let h = 0; h < HOURS; h += 6) ctx.fillText(clock(h), px(h + 0.6, DAYS + m) - 2, py(h + 0.6, DAYS + m) + deep + 2);
    ctx.textAlign = "left";
    for (let d = 0; d < DAYS; d += tw < 30 ? 3 : 1) ctx.fillText(NAMES[lang()][d].slice(0, 3), px(HOURS + m, d + 0.4) + 6, py(HOURS + m, d + 0.4) + deep * 0.6);
  }

  function tower(t, sweep) {
    const f = foot(t);
    const up = Math.max(1.5, t.level * rise);
    const top = f.map(([x, y]) => [x, y - up]);
    let color = ramp(demand(region, t.d, t.h));
    color = mix(color, [251, 191, 36], t.gold);
    color = mix(color, [251, 91, 107], t.red);
    const near = Math.max(0, 1 - Math.abs(t.h - sweep) / 2.2);
    const lit = 1 + near * 0.35 + (t.index === hover ? 0.4 : 0);

    const left = ctx.createLinearGradient(0, f[3][1] - up, 0, f[2][1]);
    left.addColorStop(0, css(color, 0.72 * lit)); left.addColorStop(1, css(color, 0.3 * lit));
    const right = ctx.createLinearGradient(0, f[1][1] - up, 0, f[2][1]);
    right.addColorStop(0, css(color, 0.5 * lit)); right.addColorStop(1, css(color, 0.18 * lit));
    shape([f[3], f[2], top[2], top[3]]); ctx.fillStyle = left; ctx.fill();
    shape([f[2], f[1], top[1], top[2]]); ctx.fillStyle = right; ctx.fill();
    shape(top); ctx.fillStyle = css(color, lit); ctx.fill();
  }

  // The outline of a missing hour goes on top, so taller towers never hide it.
  function ghost(t) {
    const f = foot(t);
    const full = Math.max(demand(region, t.d, t.h) * rise, th * 1.6);
    const top = f.map(([x, y]) => [x, y - full]);
    shape([f[3], f[2], f[1], top[1], top[0], top[3]]);
    ctx.fillStyle = `rgba(251,91,107,${0.3 * t.red})`; ctx.fill();
    ctx.strokeStyle = `rgba(255,150,160,${t.red})`; ctx.lineWidth = 1.5;
    ctx.stroke();
    shape([top[3], top[2], top[1]]); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(...f[2]); ctx.lineTo(...top[2]); ctx.stroke();
  }

  function draw(sweep) {
    ctx.clearRect(0, 0, W, H);
    ground();
    backToFront.forEach((t) => tower(t, sweep));
    backToFront.forEach((t) => { if (t.red > 0.05) ghost(t); });
  }

  // Motion ----------------------------------------------------------------
  const born = performance.now();
  let visible = true, last = born, queued = 0;
  function frame(now) {
    queued = 0;
    const dt = Math.max(0, Math.min(50, now - last)); last = now;
    const ease = calm ? 1 : 1 - Math.exp(-dt / 170);
    for (const t of towers) {
      const mark = marks[`${region}:${t.index}`];
      const waiting = !calm && now - born < 200 + (t.h + t.d) * 45;
      const goal = waiting || mark === "held" ? 0 : demand(region, t.d, t.h);
      t.level += (goal - t.level) * ease;
      t.red += ((mark === "held" ? 1 : 0) - t.red) * ease;
      t.gold += ((mark === "fixed" ? 1 : 0) - t.gold) * ease;
    }
    draw(calm ? -99 : ((now - born) / 260) % (HOURS + 14) - 5);
    if (!calm) play();
  }
  // With reduced motion, frames are drawn only when something changes.
  function play() { if (visible && !queued) queued = requestAnimationFrame(frame); }

  function resize() {
    W = stage.clientWidth;
    tw = W / (W < 560 ? 19.4 : 17.6); th = tw * 0.56; rise = tw * 3.6;
    ox = (DAYS * tw) / 2 + tw * (W < 560 ? 2.3 : 1.15); oy = rise * 0.7 + th * 0.6;
    H = Math.round(oy + ((HOURS + DAYS + 1.2) * th) / 2 + th * 1.6);
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = W * ratio; canvas.height = H * ratio; canvas.style.height = H + "px";
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw(-99);
    play();
  }

  // Interaction -----------------------------------------------------------
  function inside(x, y, points) {
    let hit = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i], [xj, yj] = points[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }
  function pick(event) {
    const box = canvas.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    for (let i = backToFront.length - 1; i >= 0; i--) {
      const t = backToFront[i], f = foot(t), up = Math.max(1.5, t.level * rise);
      const lift = ([a, b]) => [a, b - up];
      if (inside(x, y, [f[3], f[2], f[1], lift(f[1]), lift(f[0]), lift(f[3])])) return t;
    }
    return null;
  }
  function point(event) {
    const t = pick(event);
    hover = t ? t.index : -1;
    canvas.style.cursor = t ? "pointer" : "";
    tip.hidden = !t;
    if (t) {
      tip.textContent = TEXT[lang()].tip(NAMES[lang()][t.d], clock(t.h), Math.round(demand(region, t.d, t.h) * 100));
      const x = Math.min(W - tip.offsetWidth - 8, Math.max(8, px(t.h + 0.5, t.d + 0.5) - tip.offsetWidth / 2));
      const y = Math.max(0, py(t.h + 0.5, t.d + 0.5) - t.level * rise - 56);
      tip.style.transform = `translate(${x}px, ${y}px)`;
    }
    play();
  }
  function lose(index) {
    const where = region, key = `${where}:${index}`;
    if (marks[key] === "held") return;
    marks[key] = "held";
    message = { kind: "held", index, where };
    paint();
    setTimeout(() => {
      marks[key] = "fixed";
      message = { kind: "fixed", index, where };
      paint();
    }, REPAIR_MS);
  }

  function paint() {
    document.querySelectorAll("[data-region]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.region === region));
    document.querySelectorAll("[data-set-lang]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.setLang === lang()));
    const kind = message ? message.kind : "start";
    status.dataset.kind = kind;
    status.textContent = message
      ? TEXT[lang()][kind](NAMES[lang()][(message.index / HOURS) | 0], clock(message.index % HOURS), TOTAL - CELLS[message.where])
      : TEXT[lang()].start();
    play();
  }

  canvas.addEventListener("pointermove", point);
  canvas.addEventListener("pointerleave", () => { hover = -1; tip.hidden = true; play(); });
  canvas.addEventListener("click", (event) => {
    const t = pick(event);
    if (t) { touched = true; lose(t.index); }
  });
  $("break").addEventListener("click", () => {
    touched = true;
    const busy = towers.filter((t) => !marks[`${region}:${t.index}`] && demand(region, t.d, t.h) > 0.3);
    if (busy.length) lose(busy[(Math.random() * busy.length) | 0].index);
  });
  document.querySelectorAll("[data-region]").forEach((b) => b.addEventListener("click", () => {
    touched = true; region = b.dataset.region; message = null; paint();
  }));
  document.querySelectorAll("[data-set-lang]").forEach((b) => b.addEventListener("click", () => {
    root.lang = b.dataset.setLang;
    try { localStorage.setItem("lang", root.lang); } catch (e) {}
    paint();
  }));

  // A quiet skyline closes the page.
  for (let h = 0; h < 48; h++) {
    const bar = document.createElement("i");
    bar.style.height = 12 + demand("Suburbs", 4 + ((h / 24) | 0), h % 24) * 88 + "%";
    $("skyline").append(bar);
  }

  // Scroll: reading line, name in the top bar, and one entrance per block.
  const hero = document.querySelector(".hero");
  let ticking = false;
  function onScroll() {
    ticking = false;
    const room = root.scrollHeight - innerHeight;
    root.style.setProperty("--read", room > 0 ? Math.min(1, scrollY / room) : 0);
    root.classList.toggle("past", scrollY > hero.offsetHeight * 0.3);
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  if (root.classList.contains("motion")) {
    const enter = [
      [".head", "up"], [".tile", "up"],
      [".shot", "screen"], [".steps li", "right"], [".two h2", "up"], [".line li", "left"], [".tools li", "up"], [".portrait", "rise"], [".talk", "up"],
    ];
    const seen = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("seen");
      seen.unobserve(entry.target);
      // Hand the element back to its own hover transitions.
      setTimeout(() => entry.target.removeAttribute("data-in"), 2200);
    }), { threshold: 0.12 });
    const watch = (el, kind, i) => { el.dataset.in = kind; el.style.setProperty("--i", i); };
    enter.forEach(([selector, kind]) => document.querySelectorAll(selector).forEach((el) => {
      watch(el, kind, Math.min([...el.parentElement.children].indexOf(el), 7));
      seen.observe(el);
    }));
    [...$("skyline").children].forEach((bar, i) => bar.style.setProperty("--i", i));
    seen.observe($("skyline"));
  }

  resize();
  paint();
  new ResizeObserver(() => { if (stage.clientWidth !== W) resize(); }).observe(stage);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; play(); }).observe(stage);
  document.fonts.ready.then(play);
  // Show the idea once, unless the visitor gets there first.
  if (!calm) setTimeout(() => { if (!touched) lose(4 * HOURS + 19); }, 4500);
})();
