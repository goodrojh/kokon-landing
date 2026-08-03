/* =========================================================
   КОКОН — интерактив

   Принцип производительности: покадровые значения пишутся прямо
   в style элементов сцены. Через custom properties на :root каждый
   кадр инвалидировал бы стили всего документа.
   Меняются только transform и opacity — работа для композитора,
   без layout и repaint.
   ========================================================= */

/* Страховка: если что-то ниже упадёт — «шторы» всё равно раскроются */
setTimeout(() => {
  if (document.body.classList.contains("is-open")) return;
  document.body.classList.add("is-open");
  const l = document.querySelector(".curtain-left");
  const r = document.querySelector(".curtain-right");
  if (l) l.style.transform = "translate3d(-30vw,0,0)";
  if (r) r.style.transform = "translate3d(30vw,0,0)";
}, 2500);

(() => {
"use strict";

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

/* Сглаживание, не зависящее от частоты кадров: на 144 Гц и на 60 Гц
   картинка догоняет скролл за одно и то же время. */
const smoothT = (base, dt) => 1 - Math.pow(1 - base, dt / 16.667);

/* =========================================================
   0. ПЛАВНАЯ ПРОКРУТКА КОЛЕСОМ

   Колесо мыши прокручивает страницу дискретными рывками (~100 px
   на щелчок) — отсюда ощущение слайд-шоу. Перехватываем такие щелчки
   и доводим позицию интерполяцией.
   Тачпад, тач и клавиатуру не трогаем: там прокрутка и так непрерывная,
   а инерция поверх неё только добавила бы задержку.
   ========================================================= */
(function wheelSmoothing(){
  if (reduce.matches || !fine.matches) return;

  let target = scrollY, current = scrollY, running = false, last = 0;
  const maxY = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);

  addEventListener("wheel", e => {
    if (e.ctrlKey) return;                      // зум браузера
    if (e.target instanceof Element && e.target.closest("[data-native-scroll]")) return;

    let d = e.deltaY;
    if (e.deltaMode === 1) d *= 16;             // строки
    else if (e.deltaMode === 2) d *= innerHeight;

    /* Признак «щелчка» колеса: крупная целая дельта. У тачпада дельты
       мелкие и дробные — их пропускаем в браузер без изменений. */
    if (!(Math.abs(d) >= 40 && Number.isInteger(e.deltaY))) { target = scrollY; return; }

    e.preventDefault();
    if (!running) current = scrollY;
    target = Math.min(maxY(), Math.max(0, target + d));
    wake();
  }, { passive: false });

  addEventListener("scroll", () => { if (!running) target = current = scrollY; }, { passive: true });
  addEventListener("resize", () => { target = Math.min(target, maxY()); });

  function frame(now){
    const dt = Math.min(now - last, 64); last = now;
    current = lerp(current, target, smoothT(.17, dt));
    if (Math.abs(current - target) < .5) current = target;
    scrollTo(0, current);
    if (current !== target) requestAnimationFrame(frame); else running = false;
  }
  function wake(){
    if (running) return;
    running = true; last = performance.now();
    requestAnimationFrame(frame);
  }
})();

/* =========================================================
   1. КУРСОР-ЛЮВЕРС + СТРОЧКА
   ========================================================= */
(function cursor(){
  if (!fine.matches) return;

  const ring  = document.querySelector(".cursor-ring");
  const dot   = document.querySelector(".cursor-dot");
  const label = document.querySelector(".cursor-label");
  const cv    = document.querySelector(".stitch-canvas");
  if (!ring || !cv) return;
  const ctx = cv.getContext("2d");

  let tx = innerWidth / 2, ty = innerHeight / 2;
  let rx = tx, ry = ty, dx = tx, dy = ty;
  let lastX = tx, lastY = ty;
  let running = false, last = 0, dirty = false;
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

  function wake(){
    if (running) return;
    running = true; last = performance.now();
    requestAnimationFrame(frame);
  }

  addEventListener("pointermove", e => {
    tx = e.clientX; ty = e.clientY;
    body.classList.add("cursor-on");
    if (!reduce.matches && Math.hypot(tx - lastX, ty - lastY) > 26) {
      stitches.push({ x1: lastX, y1: lastY, x2: tx, y2: ty, t: performance.now() });
      lastX = tx; lastY = ty;
      if (stitches.length > 70) stitches.shift();
    }
    wake();
  }, { passive: true });

  document.addEventListener("mouseleave", () => body.classList.remove("cursor-on"));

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

  function frame(now){
    const dt = Math.min(now - last, 64); last = now;
    const tR = smoothT(.16, dt), tD = smoothT(.42, dt);

    rx = lerp(rx, tx, tR); ry = lerp(ry, ty, tR);
    dx = lerp(dx, tx, tD); dy = lerp(dy, ty, tD);
    ring.style.transform = `translate3d(${rx.toFixed(1)}px,${ry.toFixed(1)}px,0)`;
    dot.style.transform  = `translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0)`;

    /* Полотно чистим и перерисовываем только когда на нём есть стежки —
       иначе полноэкранный clearRect крутился бы вечно. */
    if (stitches.length || dirty) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      dirty = stitches.length > 0;
      ctx.lineCap = "round";
      ctx.setLineDash([5, 7]);
      for (let i = stitches.length - 1; i >= 0; i--) {
        const s = stitches[i];
        const age = (now - s.t) / LIFE;
        if (age >= 1) { stitches.splice(i, 1); continue; }
        const a = (1 - age) * (1 - age);
        ctx.strokeStyle = `rgba(228,118,46,${(a * .85).toFixed(3)})`;
        ctx.lineWidth = 1.6 + a * .9;
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    const moving = Math.abs(rx - tx) > .3 || Math.abs(ry - ty) > .3 ||
                   Math.abs(dx - tx) > .3 || Math.abs(dy - ty) > .3;
    if (moving || stitches.length) requestAnimationFrame(frame);
    else running = false;
  }
  wake();
})();

/* =========================================================
   2. КИНОСЦЕНА
   ========================================================= */
(function cinema(){
  const section = document.querySelector(".cinema");
  if (!section) return;

  const $ = s => document.querySelector(s);
  const el = {
    bg:       $(".bg-img:not(.bg-blur)"),
    bgBlur:   $(".bg-blur"),
    scanWrap: $(".scan-wrap"),
    scanImg:  $(".scan-img"),
    title:    $(".hero-title"),
    car:      $(".car-holder"),
    frame2:   $(".frame2-img"),
    curL:     $(".curtain-left"),
    curR:     $(".curtain-right"),
    shade:    $(".shade"),
    intro:    $(".intro-copy"),
    panelA:   $(".story-panel-a"),
    panelB:   $(".story-panel-b"),
    slider:   $(".threat-slider"),
    controls: $(".threat-controls"),
    track:    $(".threat-track"),
    craftBg:  $(".craft-bg"),
    orderBg:  $(".order-bg"),
  };
  const prevBtn = $(".threat-prev"), nextBtn = $(".threat-next");

  let tmx = 0, tmy = 0, mx = 0, my = 0;
  let target = 0, smooth = 0, started = false;
  let running = false, lastT = 0, openStart = 0, inView = true;

  const dist = () =>
    clamp(-section.getBoundingClientRect().top, 0, section.offsetHeight - innerHeight);

  /* ---------- бесконечный слайдер угроз ---------- */
  let cards = [], originals = 0, active = 0;

  function setupSlider(){
    const source = Array.from(el.track.children);
    originals = source.length;
    const frag = document.createDocumentFragment();
    for (let set = 0; set < 3; set++)
      source.forEach((card, i) => {
        const c = card.cloneNode(true);
        c.dataset.i = set * originals + i;
        frag.appendChild(c);
      });
    el.track.replaceChildren(frag);
    cards = Array.from(el.track.children);
    active = originals;

    cards.forEach(card => {
      card.addEventListener("click", () => select(card));
      card.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(card); }
      });
    });
    el.track.addEventListener("transitionend", normalize);
    updateSlider();
  }
  function updateSlider(){
    if (!cards.length) return;
    const w = cards[0].offsetWidth;
    const gap = parseFloat(getComputedStyle(el.track).columnGap || "0") || 0;
    el.track.style.transform = `translate3d(${-(w + gap) * active}px,0,0)`;
    cards.forEach(c => c.classList.toggle("is-active", Number(c.dataset.i) === active));
  }
  const move   = d => { active += d; updateSlider(); };
  const select = c => { const i = Number(c.dataset.i); if (Number.isFinite(i)) { active = i; updateSlider(); } };
  function jump(i){
    el.track.classList.add("is-jumping"); active = i; updateSlider();
    requestAnimationFrame(() => requestAnimationFrame(() => el.track.classList.remove("is-jumping")));
  }
  function normalize(){
    if (active >= originals * 2) jump(active - originals);
    else if (active < originals) jump(active + originals);
  }

  /* ---------- кадр ---------- */
  function update(now){
    const dt = Math.min(now - lastT, 64); lastT = now;

    target = dist();
    if (!started || reduce.matches) { smooth = target; started = true; }
    else smooth = lerp(smooth, target, smoothT(.19, dt));
    if (Math.abs(smooth - target) < .06) smooth = target;

    const tm = smoothT(.14, dt);
    mx = lerp(mx, tmx, tm); my = lerp(my, tmy, tm);

    const s  = smooth;
    const vh = innerHeight;
    const openT = openStart ? easeOut(clamp((now - openStart) / 1500)) : 0;

    const f2 = seg(s, 560, 900, 1300, 1620);
    const f3 = seg(s, 1760, 2140, 2540, 2700);
    const progress  = clamp(s / 2900);
    const introExit = smoothstep(90, 650, s);
    const thEnter   = Math.pow(smoothstep(2950, 3650, s), 1.55);
    const thCtrl    = smoothstep(3500, 3800, s);
    const dim       = clamp(f2.active + f3.active);
    const drift     = Math.pow(f2.enter, 1.5);
    const pmx = reduce.matches ? 0 : mx;
    const pmy = reduce.matches ? 0 : my;

    /* фон + его размытая копия */
    const bgT = `translate3d(${(pmx * -18).toFixed(1)}px,${(pmy * -10).toFixed(1)}px,0) ` +
                `scale(${(1.12 + progress * .18 + f2.enter * .12).toFixed(4)})`;
    el.bg.style.transform = bgT;
    el.bgBlur.style.transform = bgT;
    el.bgBlur.style.opacity = dim.toFixed(3);
    el.shade.style.opacity = dim.toFixed(3);

    /* заголовок и вводный текст */
    el.title.style.transform = `translate3d(-50%,${(introExit * -210).toFixed(1)}px,0) ` +
                               `scale(${(1 - introExit * .09).toFixed(4)})`;
    el.title.style.opacity = (1 - introExit).toFixed(3);
    el.intro.style.transform = `translate3d(-50%,${(introExit * 90).toFixed(1)}px,0)`;
    el.intro.style.opacity = (1 - introExit).toFixed(3);

    /* автомобиль: рост через scale, позиция через translate — без layout */
    el.car.style.transform =
      `translate3d(calc(-50% + ${(pmx * 20).toFixed(1)}px),` +
      `${(pmy * 9 + progress * -70 + f2.enter * vh * .22 - f2.exit * 800).toFixed(1)}px,0) ` +
      `scale(${(1 + progress * .2 + f2.enter * 1.4 + f2.exit * .5).toFixed(4)})`;

    /* шторы из тентовой ткани */
    const part = 30 * openT + drift * 34;
    const cy = (pmy * 12 - drift * 90).toFixed(1);
    el.curL.style.transform = `translate3d(${(-part + pmx * -1.2).toFixed(2)}vw,${cy}px,0)`;
    el.curR.style.transform = `translate3d(${( part + pmx *  1.2).toFixed(2)}vw,${cy}px,0)`;
    const curOp = (1 - f2.exit * .85).toFixed(3);
    el.curL.style.opacity = curOp; el.curR.style.opacity = curOp;

    /* макро-кадр капель */
    el.frame2.style.opacity = (f2.active * (1 - f3.enter)).toFixed(3);
    el.frame2.style.transform =
      `translate3d(calc(-50% + ${(pmx * 12).toFixed(1)}px),` +
      `calc(-50% + ${(pmy * 9 - f2.exit * 150).toFixed(1)}px),0) ` +
      `scale(${(1.06 + f2.enter * .1 + f2.exit * .08).toFixed(4)})`;

    /* 3D-скан */
    el.scanWrap.style.opacity = (f3.active * .9).toFixed(3);
    el.scanImg.style.transform =
      `translate3d(-50%,calc(-50% + ${(pmy * -14 - f3.exit * 60).toFixed(1)}px),0) ` +
      `scale(${(1.02 + f3.enter * .16).toFixed(4)})`;

    /* сюжетные панели */
    el.panelA.style.opacity = (f2.active * (1 - f2.exit)).toFixed(3);
    el.panelA.style.transform =
      `translate3d(-50%,calc(-50% + ${(-f2.exit * 86 + (1 - f2.enter) * 58).toFixed(1)}px),0)`;
    el.panelB.style.opacity = (f3.active * (1 - f3.exit)).toFixed(3);
    el.panelB.style.transform =
      `translate3d(-50%,calc(-50% + ${(-f3.exit * 86 + (1 - f3.enter) * 58).toFixed(1)}px),0)`;

    /* слайдер угроз */
    el.slider.style.visibility = thEnter > .01 ? "visible" : "hidden";
    el.slider.style.transform = `translate3d(${((1 - thEnter) * 420).toFixed(2)}vw,0,0)`;
    el.controls.style.opacity = thCtrl.toFixed(3);
    el.controls.classList.toggle("is-ready", thCtrl > .98);

    /* параллакс вне киносцены */
    if (el.craftBg)
      el.craftBg.style.transform = `translate3d(${(pmx * -26).toFixed(1)}px,-50%,0)`;
    if (el.orderBg)
      el.orderBg.style.transform =
        `translate3d(${(pmx * -14).toFixed(1)}px,${(pmy * -10).toFixed(1)}px,0) scale(1.06)`;

    const busy = smooth !== target ||
                 Math.abs(mx - tmx) > .001 || Math.abs(my - tmy) > .001 ||
                 openT < 1;
    if (busy || inView) requestAnimationFrame(update);
    else running = false;
  }

  function wake(){
    if (running) return;
    running = true; lastT = performance.now();
    requestAnimationFrame(update);
  }

  /* Пока сцена на экране, цикл крутится непрерывно: перезапуск rAF
     на каждом событии скролла давал заметные рывки. */
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(e => {
      inView = e[0].isIntersecting;
      if (inView) wake();
    }, { rootMargin: "120px" }).observe(section);
  }

  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", () => { updateSlider(); wake(); });
  addEventListener("pointermove", e => {
    tmx = e.clientX / innerWidth  - .5;
    tmy = e.clientY / innerHeight - .5;
    wake();
  }, { passive: true });

  prevBtn?.addEventListener("click", () => move(-1));
  nextBtn?.addEventListener("click", () => move(1));

  setupSlider();
  wake();

  const open = () => {
    if (openStart) return;
    openStart = performance.now();
    body.classList.add("is-open");
    wake();
  };
  if (document.readyState === "complete") setTimeout(open, 320);
  else addEventListener("load", () => setTimeout(open, 320));
  setTimeout(open, 2400);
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
      const node = e.target, to = +node.dataset.count, t0 = performance.now(), dur = 1500;
      (function run(now){
        const t = clamp((now - t0) / dur);
        node.textContent = fmt(Math.round(to * easeOut(t)));
        if (t < 1) requestAnimationFrame(run);
      })(t0);
      io.unobserve(node);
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
  document.querySelectorAll(".btn, .threat-nav").forEach(node => {
    node.addEventListener("pointermove", e => {
      const r = node.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) / r.width;
      const y = (e.clientY - r.top - r.height / 2) / r.height;
      node.style.transform = `translate3d(${(x * 12).toFixed(1)}px,${(y * 8).toFixed(1)}px,0)`;
    });
    node.addEventListener("pointerleave", () => { node.style.transform = ""; });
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
