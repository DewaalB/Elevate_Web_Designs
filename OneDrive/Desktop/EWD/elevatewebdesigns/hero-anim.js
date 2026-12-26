/* ── HERO ANIMATION ──
   Vanilla port of the "Hero Animation" Claude Design composition.
   One 940×720 stage rendered as a pure function of time T on an 8s loop:
   Build (0s) → Click (3.5s) → Reset (7s). */
(function () {
  const root = document.getElementById('hero-anim');
  if (!root) return;

  const W = 940, H = 720;
  const CUES = { Build: 0, Click: 3.5, Reset: 7 };
  const TOTAL = 8;

  const Ease = {
    outCubic: t => (--t) * t * t + 1,
    inOutCubic: t => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
    outBack: t => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  };
  const ease = (T, s, d, e = Ease.outCubic) => e(Math.min(1, Math.max(0, (T - s) / d)));
  const type = (txt, p) => txt.slice(0, Math.round(txt.length * p));

  root.innerHTML = `
    <div class="ha-stage" data-k="stage">
      <div class="ha-browser" data-k="browser">
        <div class="ha-chrome">
          <div class="ha-dots"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div>
          <div class="ha-url" data-k="url"></div>
        </div>
        <div class="ha-body" data-k="body">
          <div class="ha-head"><span data-k="line1"></span><br><span class="ha-accent" data-k="line2"></span><span class="ha-caret" data-k="caret"></span></div>
          <div class="ha-sub" data-k="sub"><div style="width:380px"></div><div style="width:280px"></div></div>
          <div class="ha-cta-wrap">
            <div class="ha-ripple" data-k="ripple"></div>
            <div class="ha-cta" data-k="btn">Get a Quote</div>
          </div>
        </div>
      </div>
      <svg class="ha-cursor" data-k="cursor" width="28" height="34" viewBox="0 0 28 34">
        <path d="M2 2 L2 28 L9 21 L14 32 L19 30 L14 19 L24 19 Z" fill="#fff" stroke="#0a0f1c" stroke-width="2" stroke-linejoin="round" />
      </svg>
    </div>`;

  const $ = {};
  root.querySelectorAll('[data-k]').forEach(el => { $[el.dataset.k] = el; });

  /* Writes only when a value actually changes: most frames change a
     transform or two, and an unchanged textContent / opacity written 60
     times a second would still make the browser re-check layout and style.
     Movement is all transform (compositor), never top / left. */
  const last = new Map();
  const put = (el, key, val, write) => {
    const id = el.dataset.k + key;
    if (last.get(id) === val) return;
    last.set(id, val);
    write(val);
  };
  const style = (el, prop, val) => put(el, prop, val, v => { el.style[prop] = v; });
  const text  = (el, val) => put(el, '#text', val, v => { el.textContent = v; });
  const r2 = n => Math.round(n * 100) / 100;

  function render(T) {
    const b = CUES.Build, k = CUES.Click, r = CUES.Reset;
    const out = 1 - ease(T, r, 0.8, Ease.inOutCubic);
    const float = Math.sin((T / TOTAL) * Math.PI * 4) * 4;

    // Build — URL types, headline writes itself, button pops in
    const hero = ease(T, b + 0.6, 0.7);
    const head = ease(T, b + 1.0, 1.0, Ease.inOutCubic);
    const btn = ease(T, b + 2.4, 0.5, Ease.outBack);
    style($.browser, 'transform', `translate3d(0,${r2(float)}px,0)`);
    style($.url, 'opacity', r2(out));
    text($.url, type('yourbusiness.co.za', ease(T, b + 0.2, 0.8)));
    style($.body, 'opacity', r2(out * hero));
    style($.body, 'transform', `translateY(${r2((1 - hero) * 14)}px)`);
    text($.line1, type('YOUR BUSINESS,', Math.min(1, head * 2)));
    text($.line2, type('ONLINE.', Math.max(0, head * 2 - 1)));
    style($.caret, 'opacity', T > b + 1 && T < b + 2.2 && Math.floor(T * 3) % 2 === 0 ? 1 : 0);
    style($.sub, 'opacity', r2(ease(T, b + 2.0, 0.6)));

    // Click — cursor presses Get a Quote, button turns to Request sent
    const move = ease(T, k, 1.0, Ease.inOutCubic);
    const press = T > k + 1.05 && T < k + 1.25 ? 0.94 : 1;
    const ripple = ease(T, k + 1.1, 0.7);
    const done = ease(T, k + 1.3, 0.5, Ease.outBack) > 0.01;
    style($.ripple, 'opacity', r2(ripple > 0 ? 1 - ripple : 0));
    style($.ripple, 'transform', `scale(${r2(1 + ripple * 0.35)})`);
    style($.btn, 'transform', `scale(${r2(btn * press)})`);
    put($.btn, '.is-done', done, v => $.btn.classList.toggle('is-done', v));
    text($.btn, done ? '✓ Request sent' : 'Get a Quote');
    const cursor = ease(T, k, 0.3) * (1 - ease(T, k + 2.4, 0.4));
    // left:720px / top:660px stay in style.css; the move is a translate from there
    style($.cursor, 'transform', `translate3d(${r2(-506 * move)}px,${r2(-176 * move + float)}px,0) scale(${press})`);
    style($.cursor, 'opacity', r2(cursor * out));
  }

  // Fit the fixed-size stage into the hero-visual column
  // Sized from the ResizeObserver entry: it fires after layout and before
  // paint, so there's no forced layout while the page is starting up
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    const s = Math.min(width / W, height / H);
    $.stage.style.transform = `translate(-50%, -50%) scale(${s || 0})`;
  }).observe(root);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    render(6.5); // static frame: headline written, request sent
    return;
  }

  // Loop only while the hero is on screen
  let raf = 0, visible = true, lastNow = performance.now(), T = 0;
  function frame(now) {
    T = (T + Math.min(0.1, (now - lastNow) / 1000)) % TOTAL;
    lastNow = now;
    render(T);
    raf = requestAnimationFrame(frame);
  }
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !visible) { lastNow = performance.now(); raf = requestAnimationFrame(frame); }
    if (!e.isIntersecting && visible) cancelAnimationFrame(raf);
    visible = e.isIntersecting;
  }).observe(root);
  render(0);
  raf = requestAnimationFrame(frame);
})();
