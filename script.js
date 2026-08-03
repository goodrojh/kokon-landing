/* =========================================================
   КОКОН — интерактив
   ========================================================= */
/* Страховка: если что-то ниже упадёт — «шторы» всё равно раскроются */
setTimeout(() => {
  if (document.body.classList.contains("is-open")) return;
  document.body.classList.add("is-open");
  document.documentElement.style.setProperty("--cur-left-x", "30vw");
  document.documentElement.style.setProperty("--cur-right-x", "30vw");
}, 2500);

(() => {
"use strict";

const root   = document.documentElement;
const body   = document.body;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const fine   = matchMedia("(hover: hover) and (pointer: fine)");

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smoothstep = (e0, e1, v) => { const x = clamp((v - e0) / (e1 - e0)); return x * x * (3 - 2 * x); };
const lerp  = (a, b, t) => a + (b - a) * t;
const seg   = (s, a, b, c, d) => {
  const enter = smoothstep(a, b, s), exit = smoothstep(c, d, s);
  return { enter, exit, active: enter * (1 - exit) };
};
const easeOut = t => 1 - Math.pow(1 - t, 3);

/* =========================================================
   1. КУРСОР-ЛЮВЕРС + СТРОЧКА
   ========================================================= */
(function cursor(){
  if (!fine.matches) return;

  const ring  = document.querySelector(".cursor-ring");
  const dot   = document.querySelector(".cursor-dot");
  const label = document.querySelector(".cursor-label");
  const cv    = document.querySelector(".stitch-canvas");
  const ctx   = cv.getContext("2d");

  let tx = innerWidth / 2, ty = innerHeight / 2;
  let rx = tx, ry = ty, dx = tx, dy = ty;
  let lastStitchX = tx, lastStitchY = ty;
  const stitches = [];
  const LIFE = 1500;

  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    cv.style.width = innerWidth + "px"; cv.style.height = innerHeight + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size();
  addEventListener("resize", size);

  addEventListener("pointermove", e => {
    tx = e.clientX; ty = e.clientY;
    body.classList.add("cursor-on");
    if (reduce.matches) return;
    const d = Math.hypot(tx - lastStitchX, ty - lastStitchY);
    if (d > 26) {
      stitches.push({ x1: lastStitchX, y1: lastStitchY, x2: tx, y2: ty, t: performance.now() });
      lastStitchX = tx; lastStitchY = ty;
      if (stitches.length > 90) stitches.shift();
    }
  }, { passive: true });

  addEventListener("pointerdown", () => ring.style.setProperty("--press", "1"));
  document.addEventListener("mouseleave", () => body.classList.remove("cursor-on"));

  /* подписи и «горячее» состояние */
  const HOT = "a,button,summary,input,.threat-card,.layer-plate,.cfg-opt,[data-cursor]";
  document.addEventListener("pointerover", e => {
    const t = e.target.closest(HOT);
    if (!t) return;
    body.classList.add("cursor-hot");
    const txt = t.dataset.cursor || t.closest("[data-cursor]")?.dataset.cursor || "";
    label.textContent = txt;
    label.style.display = txt ? "" : "none";
  });
  document.addEventListener("pointerout", e => {
    if (!e.target.closest(HOT)) return;
    if (e.relatedTarget && e.relatedTarget.closest?.(HOT)) return;
    body.classList.remove("cursor-hot");
  });

  (function frame(now){
    rx = lerp(rx, tx, .16); ry = lerp(ry, ty, .16);
    dx = lerp(dx, tx, .42); dy = lerp(dy, ty, .42);
    ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
    dot.style.transform  = `translate3d(${dx}px,${dy}px,0)`;

    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!reduce.matches) {
      ctx.lineCap = "round";
      for (let i = stitches.length - 1; i >= 0; i--) {
        const s = stitches[i];
        const age = (now - s.t) / LIFE;
        if (age >= 1) { stitches.splice(i, 1); continue; }
        const a = (1 - age) * (1 - age);
        ctx.strokeStyle = `rgba(228,118,46,${a * .85})`;
        ctx.lineWidth = 1.6 + a * .9;
        ctx.setLineDash([5, 7]);
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    requestAnimationFrame(frame);
  })(performance.now());
})();

/* =========================================================
   2. КИНОСЦЕНА
   ========================================================= */
(function cinema(){
  const section = document.querySelector(".cinema");
  if (!section) return;

  const track    = document.querySelector(".threat-track");
  const controls = document.querySelector(".threat-controls");
  const prevBtn  = document.querySelector(".threat-prev");
  const nextBtn  = document.querySelector(".threat-next");

  let targetMouseX = 0, targetMouseY = 0, mouseX = 0, mouseY = 0;
  let targetScroll = 0, smoothScroll = 0, started = false, pending = false;
  let openStart = 0;

  const scrollDist = () =>
    clamp(-section.getBoundingClientRect().top, 0, section.offsetHeight - innerHeight);

  /* ---------- бесконечный слайдер угроз ---------- */
  let cards = [], originals = 0, active = 0;

  function setupSlider(){
    const source = Array.from(track.children);
    originals = source.length;
    const frag = document.createDocumentFragment();
    for (let set = 0; set < 3; set++)
      source.forEach((card, i) => {
        const c = card.cloneNode(true);
        c.dataset.i = set * originals + i;
        frag.appendChild(c);
      });
    track.replaceChildren(frag);
    cards = Array.from(track.children);
    active = originals;

    cards.forEach(card => {
      card.addEventListener("click", () => select(card));
      card.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(card); }
      });
    });
    track.addEventListener("transitionend", normalize);
    updateSlider();
  }
  function updateSlider(){
    if (!cards.length) return;
    const w = cards[0].offsetWidth;
    const gap = parseFloat(getComputedStyle(track).columnGap || "0") || 0;
    root.style.setProperty("--th-shift", `${-(w + gap) * active}px`);
    cards.forEach(c => c.classList.toggle("is-active", Number(c.dataset.i) === active));
  }
  const move   = d => { active += d; updateSlider(); };
  const select = c => { const i = Number(c.dataset.i); if (Number.isFinite(i)) { active = i; updateSlider(); } };
  function jump(i){
    track.classList.add("is-jumping"); active = i; updateSlider();
    requestAnimationFrame(() => requestAnimationFrame(() => track.classList.remove("is-jumping")));
  }
  function normalize(){
    if (active >= originals * 2) jump(active - originals);
    else if (active < originals) jump(active + originals);
  }

  /* ---------- кадр ---------- */
  function update(now){
    pending = false;

    targetScroll = scrollDist();
    if (!started || reduce.matches) { smoothScroll = targetScroll; started = true; }
    else smoothScroll = lerp(smoothScroll, targetScroll, .14);
    if (Math.abs(smoothScroll - targetScroll) < .08) smoothScroll = targetScroll;

    mouseX = lerp(mouseX, targetMouseX, .12);
    mouseY = lerp(mouseY, targetMouseY, .12);

    const s = smoothScroll;
    const openT = openStart ? easeOut(clamp((now - openStart) / 1500)) : 0;

    const f2 = seg(s, 560, 900, 1300, 1620);          // шторы расходятся, авто уходит
    const f3 = seg(s, 1760, 2140, 2540, 2700);        // скан и вторая панель
    const progress   = clamp(s / 2900);
    const introExit  = smoothstep(90, 650, s);
    const thEnter    = Math.pow(smoothstep(2950, 3650, s), 1.55);
    const thCtrl     = smoothstep(3500, 3800, s);
    const blur       = clamp(f2.active + f3.active);
    const drift      = Math.pow(f2.enter, 1.5);

    const set = (k, v) => root.style.setProperty(k, v);
    const mX = reduce.matches ? 0 : mouseX;
    const mY = reduce.matches ? 0 : mouseY;

    set("--mx", mX.toFixed(4));
    set("--my", mY.toFixed(4));

    /* фон */
    set("--bg-scale", (1.12 + progress * .18 + f2.enter * .12).toFixed(4));
    set("--bg-x", `${mX * -18}px`);
    set("--bg-y", `${mY * -10}px`);
    set("--blur-px", `${blur * 13}px`);
    set("--bg-bright", (1 - blur * .3).toFixed(3));

    /* шторка-градиент */
    set("--shade-z", f2.active > .02 ? "6" : "0");
    set("--shade-a1", (blur * .5).toFixed(3));
    set("--shade-a2", (blur * .42).toFixed(3));
    set("--shade-a3", (blur * .56).toFixed(3));

    /* заголовок и вводный текст */
    set("--title-y", `${introExit * -210}px`);
    set("--title-scale", (1 - introExit * .09).toFixed(4));
    set("--title-op", (1 - introExit).toFixed(3));
    set("--intro-y", `${introExit * 90}px`);
    set("--intro-op", (1 - introExit).toFixed(3));

    /* автомобиль */
    set("--car-x", `calc(-50% + ${mX * 20}px)`);
    set("--car-y", `${mY * 9 + progress * -70 - f2.exit * 800}px`);
    set("--car-bottom", `${20 - f2.enter * 28}vh`);
    set("--car-grow", (1 + f2.enter * 1.55).toFixed(4));
    set("--car-scale", (1 + progress * .2 + f2.exit * .5).toFixed(4));

    /* шторы из тентовой ткани */
    const partBase  = 30 * openT;                       // раскрытие после загрузки
    const partExtra = drift * 34;                       // расхождение по скроллу
    set("--cur-left-x",  `${partBase + partExtra + mX * -1.2}vw`);
    set("--cur-right-x", `${partBase + partExtra + mX *  1.2}vw`);
    set("--cur-y", `${mY * 12 - drift * 90}px`);
    set("--cur-scale", (1 + f2.enter * .16).toFixed(4));
    set("--cur-op", (1 - f2.exit * .85).toFixed(3));

    /* макро-кадр капель */
    set("--f2-op", (f2.active * (1 - f3.enter)).toFixed(3));
    set("--f2-x", `calc(-50% + ${mX * 12}px)`);
    set("--f2-y", `calc(-50% + ${mY * 9 - f2.exit * 150}px)`);
    set("--f2-scale", (1.06 + f2.enter * .1 + f2.exit * .08).toFixed(4));

    /* 3D-скан */
    set("--scan-op", (f3.active * .9).toFixed(3));
    set("--scan-scale", (1.02 + f3.enter * .16).toFixed(4));
    set("--scan-y", `${mY * -14 - f3.exit * 60}px`);

    /* сюжетные панели */
    set("--pa-op", (f2.active * (1 - f2.exit)).toFixed(3));
    set("--pa-y", `calc(-50% + ${-f2.exit * 86 + (1 - f2.enter) * 58}px)`);
    set("--pb-op", (f3.active * (1 - f3.exit)).toFixed(3));
    set("--pb-y", `calc(-50% + ${-f3.exit * 86 + (1 - f3.enter) * 58}px)`);

    /* слайдер угроз */
    set("--th-vis", thEnter > .01 ? "visible" : "hidden");
    set("--th-x", `${(1 - thEnter) * 420}vw`);
    set("--th-ctrl-op", thCtrl.toFixed(3));
    controls.classList.toggle("is-ready", thCtrl > .98);

    const busy =
      Math.abs(smoothScroll - targetScroll) > .08 ||
      Math.abs(mouseX - targetMouseX) > .001 ||
      Math.abs(mouseY - targetMouseY) > .001 ||
      openT < 1;
    if (busy) tick();
  }
  function tick(){
    if (pending) return;
    pending = true;
    requestAnimationFrame(update);
  }

  addEventListener("scroll", tick, { passive: true });
  addEventListener("resize", () => { updateSlider(); tick(); });
  addEventListener("pointermove", e => {
    targetMouseX = e.clientX / innerWidth  - .5;
    targetMouseY = e.clientY / innerHeight - .5;
    tick();
  }, { passive: true });

  prevBtn?.addEventListener("click", () => move(-1));
  nextBtn?.addEventListener("click", () => move(1));

  setupSlider();
  tick();

  /* открытие «штор» после загрузки */
  const open = () => {
    if (openStart) return;
    openStart = performance.now();
    body.classList.add("is-open");
    tick();
  };
  const hero = document.querySelector(".car-img");
  if (document.readyState === "complete") setTimeout(open, 320);
  else addEventListener("load", () => setTimeout(open, 320));
  setTimeout(open, 3600); // страховка
  if (hero && !hero.complete) hero.addEventListener("load", tick);
})();

/* =========================================================
   3. ПОЯВЛЕНИЕ БЛОКОВ
   ========================================================= */
(function reveals(){
  const items = document.querySelectorAll(".reveal");
  if (!items.length) return;
  if (reduce.matches || !("IntersectionObserver" in window)) {
    items.forEach(i => i.classList.add("is-in"));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e, i) => {
      if (!e.isIntersecting) return;
      setTimeout(() => e.target.classList.add("is-in"), i * 90);
      io.unobserve(e.target);
    });
  }, { threshold: .18, rootMargin: "0px 0px -8% 0px" });
  items.forEach(i => io.observe(i));
})();

/* =========================================================
   4. ЛАБОРАТОРИЯ СЛОЁВ
   ========================================================= */
(function layers(){
  const plates = document.querySelectorAll(".layer-plate");
  const panels = document.querySelectorAll(".li-panel");
  if (!plates.length) return;

  const show = n => {
    plates.forEach(p => {
      const on = p.dataset.layer === String(n);
      p.classList.toggle("is-active", on);
      p.setAttribute("aria-selected", on ? "true" : "false");
    });
    panels.forEach(p => p.classList.toggle("is-active", p.dataset.layer === String(n)));
  };
  plates.forEach(p => {
    p.addEventListener("click", () => show(p.dataset.layer));
    p.addEventListener("pointerenter", () => { if (fine.matches) show(p.dataset.layer); });
  });
})();

/* =========================================================
   5. СЧЁТЧИКИ
   ========================================================= */
(function counters(){
  const nums = document.querySelectorAll("[data-count]");
  if (!nums.length) return;
  const fmt = v => v.toLocaleString("ru-RU");
  if (reduce.matches || !("IntersectionObserver" in window)) {
    nums.forEach(n => n.textContent = fmt(+n.dataset.count));
    return;
  }
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target, to = +el.dataset.count, t0 = performance.now(), dur = 1500;
      (function run(now){
        const t = clamp((now - t0) / dur);
        el.textContent = fmt(Math.round(to * easeOut(t)));
        if (t < 1) requestAnimationFrame(run);
      })(t0);
      io.unobserve(el);
    });
  }, { threshold: .5 });
  nums.forEach(n => io.observe(n));
})();

/* =========================================================
   6. КОНФИГУРАТОР
   ========================================================= */
(function configurator(){
  const cfg = document.querySelector(".cfg");
  if (!cfg) return;

  const out = k => cfg.querySelector(`[data-out="${k}"]`);
  const priceEl = out("price");
  let shown = 0;

  const state = { mult: 1, base: 14900, days: 6, body: "Седан", grade: "Улица", extras: 0 };

  function readGroups(){
    cfg.querySelectorAll("[data-group]").forEach(group => {
      const name = group.dataset.group;
      const on = group.querySelectorAll(".is-on");
      if (name === "body" && on[0]) {
        state.mult = parseFloat(on[0].dataset.mult);
        state.body = on[0].querySelector("span")?.textContent.trim() || "";
      }
      if (name === "grade" && on[0]) {
        state.base = +on[0].dataset.base;
        state.days = +on[0].dataset.days;
        state.grade = on[0].querySelector("b")?.textContent.trim() || "";
      }
      if (name === "extras") {
        state.extras = Array.from(on).reduce((a, b) => a + (+b.dataset.add || 0), 0);
      }
    });
  }

  function render(){
    readGroups();
    const total = Math.round((state.base * state.mult + state.extras) / 100) * 100;
    out("body").textContent  = state.body;
    out("grade").textContent = state.grade;
    out("days").textContent  = state.days;

    const from = shown, t0 = performance.now(), dur = 520;
    (function run(now){
      const t = clamp((now - t0) / dur);
      const v = Math.round(lerp(from, total, easeOut(t)) / 100) * 100;
      priceEl.textContent = v.toLocaleString("ru-RU");
      if (t < 1) requestAnimationFrame(run); else shown = total;
    })(t0);
  }

  cfg.addEventListener("click", e => {
    const opt = e.target.closest(".cfg-opt");
    if (!opt) return;
    const group = opt.closest("[data-group]");
    if (group.dataset.multi) opt.classList.toggle("is-on");
    else {
      group.querySelectorAll(".cfg-opt").forEach(o => o.classList.remove("is-on"));
      opt.classList.add("is-on");
    }
    render();
  });

  readGroups();
  shown = Math.round((state.base * state.mult + state.extras) / 100) * 100;
  priceEl.textContent = shown.toLocaleString("ru-RU");
})();

/* =========================================================
   7. ВИДЕО
   ========================================================= */
(function video(){
  const holder = document.querySelector(".video-holder");
  const vid    = document.querySelector(".hero-video");
  const btn    = document.querySelector(".video-toggle");
  if (!holder || !vid) return;

  const label = btn?.querySelector(".bs-label");
  let armed = false;

  const play = () => {
    if (!armed) { vid.preload = "auto"; vid.load(); armed = true; }
    vid.play().then(() => {
      holder.classList.add("is-playing");
      if (label) label.textContent = "Пауза";
    }).catch(() => {});
  };
  const pause = () => {
    vid.pause();
    holder.classList.remove("is-playing");
    if (label) label.textContent = "Смотреть";
  };

  btn?.addEventListener("click", () => vid.paused ? play() : pause());

  if ("IntersectionObserver" in window && !reduce.matches) {
    new IntersectionObserver(entries => {
      entries.forEach(e => e.isIntersecting ? play() : pause());
    }, { threshold: .45 }).observe(holder);
  }
})();

/* =========================================================
   8. ФОРМА
   ========================================================= */
(function form(){
  const f = document.querySelector(".order-form");
  if (!f) return;
  const done = f.querySelector(".form-done");

  f.addEventListener("submit", e => {
    e.preventDefault();
    let ok = true;
    f.querySelectorAll("input[required]").forEach(i => {
      const bad = !i.value.trim();
      i.classList.toggle("is-bad", bad);
      if (bad) ok = false;
    });
    if (!ok) return;
    done.hidden = false;
    f.querySelectorAll("input").forEach(i => { i.value = ""; i.classList.remove("is-bad"); });
    setTimeout(() => { done.hidden = true; }, 7000);
  });

  f.querySelectorAll("input").forEach(i =>
    i.addEventListener("input", () => i.classList.remove("is-bad")));
})();

/* =========================================================
   9. МАГНИТНЫЕ КНОПКИ
   ========================================================= */
(function magnetic(){
  if (!fine.matches || reduce.matches) return;
  document.querySelectorAll(".btn, .threat-nav").forEach(el => {
    el.addEventListener("pointermove", e => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) / r.width;
      const y = (e.clientY - r.top - r.height / 2) / r.height;
      el.style.transform = `translate3d(${x * 12}px, ${y * 8}px, 0)`;
    });
    el.addEventListener("pointerleave", () => { el.style.transform = ""; });
  });
})();

/* =========================================================
   10. ПЛАВНЫЕ ЯКОРЯ
   ========================================================= */
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener("click", e => {
    const id = a.getAttribute("href");
    if (id.length < 2) return;
    const t = document.querySelector(id);
    if (!t) return;
    e.preventDefault();
    t.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "start" });
  });
});

})();
