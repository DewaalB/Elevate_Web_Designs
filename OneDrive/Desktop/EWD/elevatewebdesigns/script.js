/* =========================================
   ELEVATE WEB DESIGN — script.js (mobile-fixed)
   ========================================= */

/* ── UTM TRACKING ──
   Captured once from the URL a visitor actually arrived on, so a lead
   can be traced back to the ad/post/link that brought them — attached
   to both Firestore writes below. Always sent (possibly empty), never
   trusted as anything more than a label: it's attacker-reachable, so
   admin.js must escape it before rendering. */
const utmParams = (() => {
  const p = new URLSearchParams(window.location.search);
  return {
    utm_source:   (p.get('utm_source')   || '').slice(0, 99),
    utm_medium:   (p.get('utm_medium')   || '').slice(0, 99),
    utm_campaign: (p.get('utm_campaign') || '').slice(0, 99),
  };
})();

/* ── SCROLL: progress bar, back-to-top, nav background ──
   One passive listener, and the work happens at most once per frame. The
   page height is measured only when it can change (resize / content
   change), never inside the scroll handler, so scrolling never forces a
   layout. The progress bar moves with transform: scaleX (compositor only)
   rather than width. */
const prog      = document.getElementById('scroll-progress');
const backToTop = document.getElementById('back-to-top');
const nav       = document.getElementById('nav');
let scrollMax = 1, vh = innerHeight, scrollTicking = false;
let navScrolled = null, topShown = null;

function measureScroll() {
  vh = innerHeight;
  scrollMax = Math.max(1, document.documentElement.scrollHeight - vh);
  onScrollFrame();
}
function onScrollFrame() {
  scrollTicking = false;
  const y = scrollY;
  prog.style.transform = `scaleX(${Math.min(1, y / scrollMax)})`;
  const scrolled = y > 50, showTop = y > vh;
  if (scrolled !== navScrolled) nav.classList.toggle('scrolled', navScrolled = scrolled);
  if (showTop !== topShown) backToTop.classList.toggle('show', topShown = showTop);
}
window.addEventListener('scroll', () => {
  if (!scrollTicking) { scrollTicking = true; requestAnimationFrame(onScrollFrame); }
}, { passive: true });
window.addEventListener('resize', measureScroll, { passive: true });
// Its first callback comes right after the first layout, so measuring there
// costs nothing extra (reading scrollHeight during start-up would force one)
new ResizeObserver(measureScroll).observe(document.body);

backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

/* ── COPY TO CLIPBOARD (phone / email) ── */
document.querySelectorAll('.copy-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    const text = btn.dataset.copy;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    const originalLabel = btn.getAttribute('aria-label');
    showToast('Copied', `${text} is on your clipboard.`);
    btn.classList.add('copied');
    btn.setAttribute('aria-label', 'Copied!');
    setTimeout(() => {
      btn.classList.remove('copied');
      btn.setAttribute('aria-label', originalLabel);
    }, 1600);
  });
});

/* ── CUSTOM CURSOR (desktop only) ── */
const isMobile = () => window.matchMedia('(max-width: 900px)').matches || ('ontouchstart' in window);
const cursor   = document.getElementById('cursor');
const ring     = document.getElementById('cursor-ring');
let mx = 0, my = 0, rx = 0, ry = 0;

/* Moved with the translate property (compositor only, no layout), at most
   once a frame, and the trailing ring's loop stops once it has caught up
   with the pointer, so a still mouse costs nothing.
   Not with transform: style.css grows and shrinks the cursor with the scale
   property, which the browser applies outside transform, so it multiplied
   the position too and threw the cursor across the screen on every hover. */
if (!isMobile()) {
  let cursorFrame = 0;
  const hand  = document.getElementById('cursor-hand');
  const place = (el, x, y) => { el.style.translate = `${x}px ${y}px`; };

  function animCursor() {
    place(cursor, mx, my);
    place(hand, mx, my);
    rx += (mx - rx) * 0.12; ry += (my - ry) * 0.12;
    if (Math.abs(mx - rx) < 0.1 && Math.abs(my - ry) < 0.1) { rx = mx; ry = my; }
    place(ring, rx, ry);
    cursorFrame = (rx !== mx || ry !== my) ? requestAnimationFrame(animCursor) : 0;
  }

  document.addEventListener('mousemove', e => {
    mx = e.clientX; my = e.clientY;
    if (!cursorFrame) cursorFrame = requestAnimationFrame(animCursor);
  }, { passive: true });

  // Over these the dot turns into a finger pointer (style.css hides the
  // computer's own one on the same list, as that can only snap in). Set from
  // whatever is under the pointer now, so a button that disappears when it's
  // clicked can't leave the finger behind.
  const CLICKABLE = 'a, button, .feature-toggle, .care-toggle, .est-range, .toast';
  const root = document.documentElement;
  const setHover = on => document.body.classList.toggle('cursor-hover', on);
  root.classList.add('has-cursor');
  document.addEventListener('mouseover', e => {
    // During the theme wipe the browser reports the bare page instead of what's
    // under the pointer; ignoring that keeps the finger steady on the button
    if (e.target !== root) setHover(!!(e.target.closest && e.target.closest(CLICKABLE)));
  });
  root.addEventListener('mouseleave', () => setHover(false)); // left the window
}

/* ── MOBILE MENU (slide-in drawer) ──
   A real <dialog>: showModal() puts it above everything else, switches off
   the page behind it and keeps the keyboard inside. The slide is in
   style.css (.is-open); closing waits for it before the dialog is shut. */
const hamburger = document.getElementById('hamburger');
const drawer    = document.getElementById('drawer');

function setDrawer(open) {
  drawer.classList.toggle('is-open', open);
  document.documentElement.classList.toggle('drawer-open', open); // stops the page behind scrolling
}
function openDrawer() {
  drawer.showModal();
  void drawer.offsetWidth; // register the off-screen position first, so it slides in from there
  setDrawer(true);
}
async function closeDrawer() {
  setDrawer(false);
  // Nothing to wait for with reduced motion, so it shuts straight away
  await Promise.allSettled(drawer.getAnimations().map(a => a.finished));
  drawer.close();
}

hamburger.addEventListener('click', openDrawer);
document.getElementById('drawer-close').addEventListener('click', closeDrawer);
// A tap on the dimmed page counts as a tap on the dialog itself, not on anything in it
drawer.addEventListener('click', e => { if (e.target === drawer) closeDrawer(); });
drawer.addEventListener('cancel', e => { e.preventDefault(); closeDrawer(); }); // Esc
drawer.addEventListener('close', () => setDrawer(false)); // however it was closed, never leave the page locked
// Turned or resized to the desktop layout, which has no menu button
window.matchMedia('(max-width: 900px)').addEventListener('change', e => {
  if (!e.matches) drawer.close();
});

// Added before the smooth-scroll handler further down, so the page is
// unlocked by the time that one scrolls it
drawer.querySelectorAll('a').forEach(a => {
  a.addEventListener('click', async () => {
    await closeDrawer(); // hands focus back to the menu button...
    const section = a.hash && document.querySelector(a.hash);
    if (!section) return;
    section.tabIndex = -1; // ...so move it on to the section that was chosen
    section.focus({ preventScroll: true });
    section.addEventListener('blur', () => section.removeAttribute('tabindex'), { once: true });
  });
});

/* Highlights the section being read. The observer watches a thin strip 40%
   down the screen, so exactly one section is in it at a time. Sections with
   no link in the menu simply leave nothing highlighted. */
{
  const links = [...drawer.querySelectorAll('.drawer-nav a')];
  const spy = new IntersectionObserver(entries => {
    const current = entries.filter(e => e.isIntersecting).pop();
    if (!current) return;
    links.forEach(a => {
      if (a.hash === '#' + current.target.id) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }, { rootMargin: '-40% 0px -59% 0px' });
  document.querySelectorAll('main > section').forEach(s => spy.observe(s));
}

/* ── LIVE PORTFOLIO PREVIEWS ──
   Each .live-preview card holds a real iframe of the actual client site,
   rendered at a fixed desktop size (1440x900, set in style.css) then
   scaled down to fit the card at whatever width it's actually displayed
   at — recalculated on resize so it stays correct across breakpoints.
   The card's background-image (a screenshot) is visible until the
   iframe reports itself loaded, so a slow or unreachable client site
   never leaves a blank card.

   Each preview is a whole website (its own scripts, images and database
   connection, several MB), so none of them load with the page. The
   iframe's address waits in data-src and is only set for the card in the
   centre of the carousel, once the page has finished loading and the
   carousel is close to the screen. The side cards keep their screenshots
   (style.css hides their iframes). */
const LIVE_PREVIEW_WIDTH = 1440;
let pageLoaded = document.readyState === 'complete';
let carouselNear = false;

function wakeLivePreviews() {
  if (!pageLoaded || !carouselNear) return;
  const frame = document.querySelector('.portfolio-item.is-active .live-preview-frame[data-src]');
  if (!frame) return;
  frame.src = frame.dataset.src;
  frame.removeAttribute('data-src');
}

document.querySelectorAll('.live-preview').forEach(card => {
  const frame = card.querySelector('.live-preview-frame');
  if (!frame) return;

  // Sized from the ResizeObserver entry (fires after layout, before paint),
  // never by reading clientWidth while the page is still being built
  new ResizeObserver(([entry]) => {
    frame.style.transform = `scale(${entry.contentRect.width / LIVE_PREVIEW_WIDTH})`;
  }).observe(card);

  frame.addEventListener('load', () => frame.classList.add('loaded'));
});

{
  const pf = document.getElementById('pf-carousel');
  if (pf) {
    new IntersectionObserver(([entry]) => {
      carouselNear = entry.isIntersecting;
      wakeLivePreviews();
    }, { rootMargin: '400px 0px' }).observe(pf);
  }
  if (!pageLoaded) window.addEventListener('load', () => { pageLoaded = true; wakeLivePreviews(); }, { once: true });
}

/* ── PRE-RENDER SKIPPED SECTIONS ──
   style.css skips laying out off-screen sections (content-visibility) so
   the first load is fast. Left at that, each section would be laid out the
   moment it scrolls into view, which shows up as a hitch mid-scroll (the
   pricing table is the biggest). So once the page has loaded, sections are
   laid out ahead of time, nearest first, one per idle moment. */
{
  const queue = [...document.querySelectorAll('#services, #portfolio, #portal-demo, #about, #process, #pricing, #faq, #estimator, #skills, #contact, body > footer')];
  const idle = window.requestIdleCallback || (fn => setTimeout(fn, 50));
  // One section per idle moment. The hero's animations keep the browser
  // busy every frame, so idle moments are short (a few ms); waiting for a
  // long one would mean waiting forever. A short gap between sections
  // keeps each piece of work on its own, away from scroll frames.
  const step = () => {
    const el = queue.shift();
    if (!el || document.documentElement.classList.contains('cv-all')) return;
    el.classList.add('cv-ready');
    void el.offsetHeight; // lay it out now, inside the idle period, not in a later scroll frame
    if (queue.length) setTimeout(() => idle(step, { timeout: 1500 }), 120);
  };
  const start = () => setTimeout(() => idle(step, { timeout: 1500 }), 300);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

/* ── PRIVACY POLICY MODAL ──
   Opened from the footer link and from the consent-notice links above
   the contact form / estimator ("By submitting, you agree to my Privacy
   Policy"), so any element with .privacy-trigger opens it too. */
const privacyOverlay = document.getElementById('privacy-overlay');
const privacyClose   = document.getElementById('privacy-close');

if (privacyOverlay && privacyClose) {
  document.querySelectorAll('#privacy-link, .privacy-trigger').forEach(el => {
    el.addEventListener('click', () => privacyOverlay.classList.add('open'));
  });
  privacyClose.addEventListener('click', () => privacyOverlay.classList.remove('open'));
  privacyOverlay.addEventListener('click', e => {
    if (e.target === privacyOverlay) privacyOverlay.classList.remove('open');
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') privacyOverlay.classList.remove('open');
  });
}

/* ── TERMS & CONDITIONS MODAL (same pattern as Privacy Policy) ── */
const termsLink    = document.getElementById('terms-link');
const termsOverlay = document.getElementById('terms-overlay');
const termsClose   = document.getElementById('terms-close');

if (termsLink && termsOverlay && termsClose) {
  termsLink.addEventListener('click', () => termsOverlay.classList.add('open'));
  termsClose.addEventListener('click', () => termsOverlay.classList.remove('open'));
  termsOverlay.addEventListener('click', e => {
    if (e.target === termsOverlay) termsOverlay.classList.remove('open');
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') termsOverlay.classList.remove('open');
  });
}

/* ── FAQ ACCORDION ── */
document.querySelectorAll('.faq-question').forEach(btn => {
  btn.addEventListener('click', () => {
    const item = btn.closest('.faq-item');
    const open = !item.classList.contains('open');
    item.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
  });
});

/* ── SMOOTH SCROLL ── */
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener('click', e => {
    const href = a.getAttribute('href');
    if (href === '#') {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const target = document.querySelector(href);
    if (target) {
      e.preventDefault();
      // Lay out every section first, so the jump lands exactly on the target
      // even if sections on the way haven't been shown yet (style.css, .cv-all)
      document.documentElement.classList.add('cv-all');
      target.scrollIntoView({ behavior: 'smooth' });
    }
  });
});

/* ── TYPING EFFECT ── */
const words = ['ONLINE.', 'GROWING.', 'THRIVING.', 'FOUND.', 'ELEVATED.'];
let wi = 0, ci = 0, deleting = false;
const typingEl = document.getElementById('typing-el');

// Each letter re-lays out the hero, so typing pauses while it's off screen
let typingOnScreen = true;
new IntersectionObserver(([e]) => { typingOnScreen = e.isIntersecting; }).observe(typingEl);

function type() {
  if (!typingOnScreen || document.hidden) { setTimeout(type, 500); return; }
  const word = words[wi];
  if (!deleting) {
    typingEl.textContent = word.slice(0, ci + 1); ci++;
    if (ci === word.length) { deleting = true; setTimeout(type, 1800); return; }
  } else {
    typingEl.textContent = word.slice(0, ci - 1); ci--;
    if (ci === 0) { deleting = false; wi = (wi + 1) % words.length; }
  }
  setTimeout(type, deleting ? 60 : 100);
}
setTimeout(type, 1500);

/* ── PARTICLES (debounced resize, only on non-reduced-motion) ── */
// The live query is for code that runs later (the odometer), so a change to
// the setting applies without a reload; prefersReduced is the value at load.
const reduceMotion   = window.matchMedia('(prefers-reduced-motion: reduce)');
const prefersReduced = reduceMotion.matches;
const canvas = document.getElementById('particles-canvas');
const cssCyanRGB = () => getComputedStyle(document.documentElement).getPropertyValue('--cyan-rgb').trim() || '0,212,255';
// Read on the first frame drawn rather than during start-up, where
// getComputedStyle would force a style recalculation of the whole page
let particleRGB = null;
document.addEventListener('themechange', () => { particleRGB = null; });

if (canvas && !prefersReduced) {
  const ctx = canvas.getContext('2d');
  let pts = [];
  let resizeTimer;

  function resize(w, h) {
    canvas.width  = Math.round(w);
    canvas.height = Math.round(h);
  }

  function initPts() {
    pts = [];
    // Fewer points on small screens: the line pass is n², and phones have the least CPU to spare
    const cap = canvas.width < 700 ? 36 : 80;
    const n = Math.min(cap, Math.floor(canvas.width * canvas.height / 12000));
    for (let i = 0; i < n; i++) {
      pts.push({
        x:  Math.random() * canvas.width,
        y:  Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        r:  Math.random() * 1.5 + 0.5,
        a:  Math.random()
      });
    }
  }

  // Sized by a ResizeObserver: the first callback arrives after the first
  // layout (no forced layout at start-up), later ones are debounced
  let sized = false;
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    const apply = () => { resize(width, height); initPts(); };
    clearTimeout(resizeTimer);
    if (!sized) { sized = true; apply(); }
    else resizeTimer = setTimeout(apply, 200);
  }).observe(canvas);

  let mousePt = { x: -9999, y: -9999 };
  const heroSection = document.getElementById('hero');
  if (heroSection) {
    heroSection.addEventListener('mousemove', e => {
      const r = canvas.getBoundingClientRect();
      mousePt = { x: e.clientX - r.left, y: e.clientY - r.top };
    }, { passive: true });
    heroSection.addEventListener('mouseleave', () => {
      mousePt = { x: -9999, y: -9999 };
    });
  }

  /* Same look as before, drawn far more cheaply: the colour is set once per
     frame and alpha varies through globalAlpha, distances are compared
     squared (no square root unless a line is actually drawn), and lines are
     grouped into a few opacity bands so each band is one stroke() call
     instead of one per line. */
  const BANDS = 6;
  const bandPaths = () => Array.from({ length: BANDS }, () => []);

  function strokeBands(bands, maxAlpha, width) {
    ctx.lineWidth = width;
    for (let b = 0; b < BANDS; b++) {
      const segs = bands[b];
      if (!segs.length) continue;
      ctx.globalAlpha = maxAlpha * (b + 0.5) / BANDS;
      ctx.beginPath();
      for (let k = 0; k < segs.length; k += 4) { ctx.moveTo(segs[k], segs[k + 1]); ctx.lineTo(segs[k + 2], segs[k + 3]); }
      ctx.stroke();
    }
  }

  function drawParticles() {
    if (!particleRGB) particleRGB = cssCyanRGB();
    const W = canvas.width, H = canvas.height, color = `rgb(${particleRGB})`;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    for (const p of pts) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;
      ctx.globalAlpha = 0.3 + p.a * 0.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const links = bandPaths(), mouseLinks = bandPaths();
    const mx2 = mousePt.x, my2 = mousePt.y;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 < 14400) { // 120²
          const band = Math.min(BANDS - 1, Math.floor((1 - Math.sqrt(d2) / 120) * BANDS));
          links[band].push(a.x, a.y, b.x, b.y);
        }
      }
      const dx = a.x - mx2, dy = a.y - my2, d2 = dx * dx + dy * dy;
      if (d2 < 25600) { // 160²
        const band = Math.min(BANDS - 1, Math.floor((1 - Math.sqrt(d2) / 160) * BANDS));
        mouseLinks[band].push(a.x, a.y, mx2, my2);
      }
    }
    strokeBands(links, 0.12, 0.5);
    strokeBands(mouseLinks, 0.3, 0.8);
    ctx.globalAlpha = 1;
  }

  // Only animate while the hero is on screen and the tab is visible
  let particleFrame = 0, heroOnScreen = true;
  const loop = () => { drawParticles(); particleFrame = requestAnimationFrame(loop); };
  const syncParticles = () => {
    const run = heroOnScreen && !document.hidden;
    if (run && !particleFrame) particleFrame = requestAnimationFrame(loop);
    if (!run && particleFrame) { cancelAnimationFrame(particleFrame); particleFrame = 0; }
  };
  new IntersectionObserver(([e]) => { heroOnScreen = e.isIntersecting; syncParticles(); }).observe(canvas);
  document.addEventListener('visibilitychange', syncParticles);
  syncParticles();
}

/* ── SERVICE CARD TILT (desktop only) ── */
if (!isMobile()) {
  // The card is measured once on entry (not on every mousemove) and the
  // tilt is applied at most once per frame. A scroll moves the card under a
  // still pointer, so it drops the measurement and the next move re-measures.
  let forgetTiltRect = () => {};
  window.addEventListener('scroll', () => forgetTiltRect(), { passive: true });
  document.querySelectorAll('.service-card').forEach(card => {
    let r = null, ex = 0, ey = 0, frame = 0;
    const apply = () => {
      frame = 0;
      if (!r) return;
      const x = (ex - r.left) / r.width;
      const y = (ey - r.top)  / r.height;
      card.style.transform = `perspective(600px) rotateY(${(x - 0.5) * 6}deg) rotateX(${(0.5 - y) * 6}deg)`;
      card.style.setProperty('--mx', x * 100 + '%');
      card.style.setProperty('--my', y * 100 + '%');
    };
    card.addEventListener('mouseenter', () => {
      r = card.getBoundingClientRect();
      forgetTiltRect = () => { r = null; };
    });
    card.addEventListener('mousemove', e => {
      if (!r) r = card.getBoundingClientRect();
      ex = e.clientX; ey = e.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
    }, { passive: true });
    card.addEventListener('mouseleave', () => {
      r = null;
      cancelAnimationFrame(frame); frame = 0;
      card.style.transform = '';
    });
  });
}

/* ── SCROLL REVEAL ── */
const revealEls = document.querySelectorAll('.reveal');
const ro = new IntersectionObserver((entries) => {
  entries.forEach((entry, i) => {
    if (entry.isIntersecting) {
      setTimeout(() => entry.target.classList.add('visible'), i * 60);
      ro.unobserve(entry.target);
    }
  });
}, { threshold: 0.08 });
revealEls.forEach(el => ro.observe(el));

/* ── STAT COUNTERS ── */
const counters = document.querySelectorAll('[data-count]');
const co = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    const el     = entry.target;
    const target = parseInt(el.dataset.count, 10);
    const suffix = el.dataset.suffix || '+';
    let current  = 0;
    const step   = Math.max(1, Math.ceil(target / 40));
    const timer  = setInterval(() => {
      current = Math.min(current + step, target);
      el.textContent = current + suffix;
      if (current >= target) clearInterval(timer);
    }, 35);
    co.unobserve(el);
  });
}, { threshold: 0.5 });
counters.forEach(c => co.observe(c));

/* ── Fill NOTIFY_WORKER_URL in once the Cloudflare relay is deployed
   (see cf-worker/README.md) — NOTIFY_SITE_KEY must match the SITE_SECRET
   set on that Worker. Both are safe to ship in public JS: this only ever
   triggers a push to the admin's own device, it can't read or change
   anything, and the Worker rate-limits it regardless. ── */
const NOTIFY_WORKER_URL = 'https://elevate-lead-notify.dewaalb3.workers.dev';
const NOTIFY_SITE_KEY   = '2fe506792f6ef59b03293f39b7acaed63e76bb7e26af8737';

function notifyAdmin(name, pkg) {
  if (NOTIFY_WORKER_URL.includes('REPLACE-ME')) return; // relay not deployed yet
  fetch(`${NOTIFY_WORKER_URL}/notify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-site-key': NOTIFY_SITE_KEY },
    body: JSON.stringify({ name, package: pkg })
  }).catch(() => { /* best-effort — the lead is already saved either way */ });
}

/* ══════════════════════════════════════════
   COST ESTIMATOR LOGIC
   All prices and the calculation itself live in pricing.js, shared with
   the manager app's quote calculator so the two can never disagree.
══════════════════════════════════════════ */
const PRICING = window.EWD_PRICING;
const fmt = PRICING.fmt;

/* Build the feature, payment and care-plan pickers from the shared price list. */
const tick = '<div class="ft-check"><svg viewBox="0 0 10 8"><polyline points="1,4 3.5,7 9,1"/></svg></div>';

const PAY_OPTIONS = [
  { id: 'once', label: 'Once-off', desc: 'Pay the full price upfront, once your site is live' },
  ...PRICING.MONTHLY.TERMS.map(t => ({ id: String(t), label: `${t} months`, desc: `${t} equal payments, no interest, then it's yours` })),
];

let payChoice = 'once';                          // 'once', or the number of months as a string
const isMonthly  = () => payChoice !== 'once';

function radioOption(inputClass, name, prefix, opt, checked) {
  return `
    <label class="care-toggle${checked ? ' selected' : ''}" for="${prefix}-${opt.id}">
      <input type="radio" name="${name}" id="${prefix}-${opt.id}" class="${inputClass}" value="${opt.id}"${checked ? ' checked' : ''}>
      ${tick}
      <div class="ft-text"><span class="ft-label">${opt.label}</span><span class="ft-desc">${opt.desc}</span></div>
    </label>`;
}

function renderEstimatorOptions() {
  document.getElementById('feature-grid').innerHTML = PRICING.FEATURES.map(f => `
    <label class="feature-toggle" for="ft-${f.id}">
      <input type="checkbox" id="ft-${f.id}" class="ft-input" value="${f.id}">
      ${tick}
      <div class="ft-text"><span class="ft-label">${f.label}</span><span class="ft-desc">${f.desc}</span></div>
    </label>
  `).join('');

  document.getElementById('pay-grid').innerHTML =
    PAY_OPTIONS.map(o => radioOption('pt-input', 'pay-mode', 'pt', o, o.id === payChoice)).join('');
  renderCareOptions('none');
}

/* The care picker follows the payment choice: while paying monthly, Website
   Care is included and Business Care is an upgrade; paying once-off keeps
   the standalone plans, including "no thanks". */
function renderCareOptions(selectedId) {
  const M = PRICING.MONTHLY;
  const plans = isMonthly()
    ? PRICING.CARE_PLANS.filter(c => c.id !== 'none').map(c => ({
        id: c.id,
        label: c.id === M.INCLUDED_CARE ? `${c.shortLabel} — included` : `${c.shortLabel} — +${fmt(M.CARE_UPGRADE)}/mo`,
        desc: c.desc,
      }))
    : PRICING.CARE_PLANS.map(c => ({ id: c.id, label: c.id === 'none' ? c.shortLabel : c.label, desc: c.desc }));
  if (!plans.some(p => p.id === selectedId)) selectedId = plans[0].id;

  document.getElementById('care-grid').innerHTML =
    plans.map(p => radioOption('ct-input', 'care-plan', 'ct', p, p.id === selectedId)).join('');
  document.getElementById('care-sub').textContent = isMonthly()
    ? 'Website Care (hosting, SSL, backups, security updates and minor content changes) is included until your last payment. After that it\'s optional.'
    : 'Optional, billed monthly on top of the once-off price. Add it now, host elsewhere, or decide later.';
}
renderEstimatorOptions();

// Kept up to date on every estimator change, so the contact form's
// "Custom Quote" option can show the figure without recalculating it.
let lastEstimate = { low: 0, high: 0, carePrice: 0, careLabel: 'No care plan', payMode: 'once', perMonth: 0, term: 0 };

function updateCustomQuoteHint() {
  const pkgSelect = document.getElementById('package');
  const hint      = document.getElementById('custom-quote-hint');
  if (!pkgSelect || !hint) return;
  if (pkgSelect.value === 'Custom Quote') {
    const careSuffix = lastEstimate.carePrice > 0
      ? ` + ${fmt(lastEstimate.carePrice)}/mo care plan`
      : '';
    document.getElementById('custom-quote-amount').textContent = lastEstimate.payMode === 'monthly'
      ? `${fmt(lastEstimate.perMonth)}/mo for ${lastEstimate.term} months (hosting & care included)`
      : `${fmt(lastEstimate.low)} once-off${careSuffix}`;
    hint.hidden = false;
  } else {
    hint.hidden = true;
  }
}

function calcEstimate() {
  const pages     = +document.getElementById('sl-pages').value;
  const revisions = +document.getElementById('sl-revisions').value;
  const urgency   = +document.getElementById('sl-urgency').value;

  const featureIds = [...document.querySelectorAll('.ft-input:checked')].map(i => i.value);
  const careEl     = document.querySelector('.ct-input:checked');
  const carePlanId = careEl ? careEl.value : 'none';

  const monthly = isMonthly();
  const payMode = monthly ? 'monthly' : 'once';
  const q = PRICING.calculate({ pages, revisions, urgency, featureIds, carePlanId, payMode, termMonths: payChoice });
  const m = q.monthly;

  // Headline: one monthly payment, or the once-off price
  const priceLabel = monthly ? `${m.term} Monthly Payments` : 'Once-off Price';
  const priceText  = monthly ? fmt(m.perMonth) : fmt(q.low);
  document.getElementById('est-price-label').textContent = priceLabel;
  setOdometer(document.getElementById('est-low'), priceText);
  document.getElementById('est-low-per').hidden = !monthly;
  updateEstBar(priceLabel, priceText, monthly);
  document.getElementById('est-price-alt').innerHTML = monthly
    ? `then it's yours and payments stop · ${q.careLabel} included while you pay`
    : 'or ' + PRICING.MONTHLY.TERMS.map(t => `<strong>${fmt(PRICING.monthlyFor(q.low, t))}/mo</strong> for ${t} months`).join(' · ');

  // Care line: on monthly it's the upgrade already in the headline; once-off
  // it's billed separately, so it's never added to the build total.
  const careLine = document.getElementById('est-care-line');
  if (monthly && m.careUpgrade > 0) {
    document.getElementById('est-care-label').textContent = `Includes ${q.careLabel} upgrade`;
    document.getElementById('est-care-val').textContent   = `+${fmt(m.careUpgrade)}/mo`;
    careLine.hidden = false;
  } else if (!monthly && q.carePrice > 0) {
    document.getElementById('est-care-label').textContent = 'Plus ongoing care';
    document.getElementById('est-care-val').textContent   = fmt(q.carePrice) + '/mo';
    careLine.hidden = false;
  } else {
    careLine.hidden = true;
  }

  document.getElementById('est-base-val').textContent     = fmt(q.baseAmt);
  document.getElementById('est-features-val').textContent = q.featureAmt > 0 ? fmt(q.featureAmt) : 'R0';
  document.getElementById('est-rev-val').textContent      = q.revAmt > 0 ? fmt(q.revAmt) : 'R0';
  document.getElementById('est-urgency-val').textContent  = q.urgencyAmt > 0 ? fmt(q.urgencyAmt) + ' (rush)' : 'R0';
  document.getElementById('est-total-label').textContent  = monthly ? 'Website Price' : 'Estimated Total';
  setOdometer(document.getElementById('est-total-val'), fmt(q.low));

  document.getElementById('val-pages').textContent     = pages;
  document.getElementById('val-revisions').textContent = revisions;
  document.getElementById('val-urgency').textContent   = urgency + (urgency === 1 ? ' wk' : ' wks');

  lastEstimate = { low: q.low, high: q.high, carePrice: q.carePrice, careLabel: q.careLabel, payMode, perMonth: m.perMonth, term: m.term };
  updateCustomQuoteHint();

  return {
    low: q.low, high: q.high, pages, revisions, urgency, payMode,
    perMonth: m.perMonth, term: m.term, careUpgrade: m.careUpgrade,
    features: q.features.map(f => f.label), carePrice: q.carePrice, careLabel: q.careLabel
  };
}

['sl-pages', 'sl-revisions', 'sl-urgency'].forEach(id => {
  document.getElementById(id).addEventListener('input', calcEstimate);
});

document.querySelectorAll('.ft-input').forEach(input => {
  input.addEventListener('change', () => {
    input.closest('.feature-toggle').classList.toggle('selected', input.checked);
    calcEstimate();
  });
});

/* Mark the chosen card in a radio group (scoped, since the pay and care
   pickers share the same card style) */
function markSelected(grid, input) {
  grid.querySelectorAll('.care-toggle').forEach(o => o.classList.toggle('selected', o.contains(input)));
}

// Delegated, because both pickers are re-rendered when the payment choice changes
document.getElementById('pay-grid').addEventListener('change', e => {
  if (!e.target.matches('.pt-input')) return;
  markSelected(e.currentTarget, e.target);
  const prevCare = document.querySelector('.ct-input:checked')?.value || 'none';
  payChoice = e.target.value;
  // The included plan isn't a choice the visitor made, so it doesn't carry over to once-off
  renderCareOptions(!isMonthly() && prevCare === PRICING.MONTHLY.INCLUDED_CARE ? 'none' : prevCare);
  calcEstimate();
});

document.getElementById('care-grid').addEventListener('change', e => {
  if (!e.target.matches('.ct-input')) return;
  markSelected(e.currentTarget, e.target);
  calcEstimate();
});

document.getElementById('package').addEventListener('change', updateCustomQuoteHint);

const estCtaBtn = document.getElementById('est-cta-btn');

estCtaBtn.addEventListener('click', () => {
  const nameEl  = document.getElementById('est-name');
  const phoneEl = document.getElementById('est-phone');
  const name    = nameEl.value.trim();
  const phone   = phoneEl.value.trim();

  nameEl.classList.toggle('field-error', !name);
  phoneEl.classList.toggle('field-error', !phone);
  if (!name || !phone) {
    showToast('Missing details', 'Please add your name and WhatsApp number so I can send your quote.', true);
    return;
  }

  const est        = calcEstimate();
  const featureStr = est.features.length ? est.features.join(', ') : 'None selected';
  const msgParts   = [
    `Hi! I'm ${name}, I used the cost estimator on your site.`,
    `Pages: ${est.pages}`,
    `Extra features: ${featureStr}`,
    `Rounds of changes: ${est.revisions}`,
    `Timeline: ${est.urgency} week(s)`,
    `Payment: ${est.payMode === 'monthly' ? `Monthly over ${est.term} months` : 'Once-off'}`,
    ...(est.payMode === 'monthly' ? [`Monthly: ${fmt(est.perMonth)}/mo for ${est.term} months`] : []),
    `Estimate: ${fmt(est.low)} (${est.payMode === 'monthly' ? 'website price' : 'once-off'})`,
    `Care plan: ${est.payMode === 'monthly'
      ? `${est.careLabel} (${est.careUpgrade > 0 ? `+${fmt(est.careUpgrade)}/mo upgrade` : 'included'})`
      : est.carePrice > 0 ? `${est.careLabel} (${fmt(est.carePrice)}/mo)` : 'None'}`,
    "I'd love a confirmed quote!"
  ];
  const summary = msgParts.join('\n');

  // Open WhatsApp immediately, synchronously in the click handler — browsers
  // block window.open() once it happens after an awaited call, so this must
  // fire before the Firestore save below, not after it.
  window.open(`https://wa.me/27825368312?text=${encodeURIComponent(summary)}`, '_blank');
  showToast('Quote sent! 🎉', "I'll message you on WhatsApp and get back within 24 hours.");

  // Log the quote to the manager dashboard in the background (best-effort —
  // a visitor's quote and WhatsApp message are never blocked by this).
  // Firebase loads on demand (firebase-init.js); usually it's already warm by now.
  (window.__fbReady ? window.__fbReady() : Promise.reject(new Error('Firebase loader missing')))
    .then(db => window.__add(window.__col(db, 'leads'), {
      name,
      phone,
      email:     'Not provided',
      package:   `Custom Estimate — ${est.payMode === 'monthly' ? `${fmt(est.perMonth)}/mo × ${est.term}` : fmt(est.low)}`,
      message:   summary,
      source:    'website_estimator',
      createdAt: window.__ts(),
      ...utmParams
    }))
    .catch(err => console.error('Could not save estimator quote to dashboard:', err));

  notifyAdmin(name, 'Custom Estimate');
});

/* ── MOBILE PRICE BAR ──
   Where the estimate panel stacks below the options (.est-result is
   position: static, so there's no sticky sidebar), a slim bar at the foot
   of the screen keeps the live price in view while the visitor works
   through the options. It shows only while the options are on screen, and
   steps aside once the panel itself (price, breakdown, name and number
   fields) comes into view, or while a text field has focus, so it never
   sits over the on-screen keyboard. Tapping it scrolls to the full estimate.
   It's a pointer shortcut that repeats #est-low, so it's aria-hidden and not
   focusable; screen readers get the price from #est-live instead, once,
   after the visitor stops changing options (not at every slider step). */
const estResult   = document.querySelector('.est-result');
const estControls = document.querySelector('.est-controls');
const estBar      = document.getElementById('est-bar');
const estBarLabel = document.getElementById('est-bar-label');
const estBarNum   = document.getElementById('est-bar-num');
const estBarPer   = document.getElementById('est-bar-per');
const estLive     = document.getElementById('est-live');
let barStacked = false, barControlsIn = false, barPanelIn = false, barTyping = false, barShown = false;

function syncEstBar() {
  const show = barStacked && barControlsIn && !barPanelIn && !barTyping;
  if (show === barShown) return;
  barShown = show;
  estBar.classList.toggle('show', show);
  // Keeps anything scrolled into view (e.g. a focused option) clear of the bar
  document.documentElement.classList.toggle('est-bar-on', show);
}

// Read in the observer callback and on resize, when style is already up
// to date, so it never forces a recalculation during start-up
function checkEstLayout() {
  barStacked = getComputedStyle(estResult).position === 'static';
  syncEstBar();
}

const estBarIO = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (e.target === estControls) barControlsIn = e.isIntersecting;
    else barPanelIn = e.isIntersecting;
  }
  checkEstLayout();
});
estBarIO.observe(estControls);
estBarIO.observe(estResult);

let estLayoutFrame = 0;
window.addEventListener('resize', () => {
  if (!estLayoutFrame) estLayoutFrame = requestAnimationFrame(() => { estLayoutFrame = 0; checkEstLayout(); });
}, { passive: true });

const TYPING_FIELD = 'input:not([type=range], [type=checkbox], [type=radio], [type=button], [type=submit]), textarea';
document.addEventListener('focusin', e => { barTyping = e.target.matches(TYPING_FIELD); syncEstBar(); });
document.addEventListener('focusout', () => { barTyping = false; syncEstBar(); });

estBar.addEventListener('click', () => {
  estResult.scrollIntoView({ behavior: reduceMotion.matches ? 'instant' : 'smooth', block: 'start' });
});

// A function declaration, because calcEstimate() calls it
let estAnnounced = null, estAnnounceTimer = 0, estClearTimer = 0;
function updateEstBar(label, price, monthly) {
  estBarLabel.textContent = label;
  setOdometer(estBarNum, price);
  estBarPer.hidden = !monthly;

  const spoken = `${label}: ${price}${monthly ? ' per month' : ''}`;
  clearTimeout(estAnnounceTimer);
  if (estAnnounced === null) { estAnnounced = spoken; return; } // page load: nothing changed yet
  estAnnounceTimer = setTimeout(() => {
    if (spoken === estAnnounced) return; // e.g. a slider dragged away and back
    estAnnounced = spoken;
    estLive.textContent = spoken;
    // Emptied afterwards so it isn't read a second time when browsing the page
    clearTimeout(estClearTimer);
    estClearTimer = setTimeout(() => { estLive.textContent = ''; }, 5000);
  }, 700);
}

calcEstimate();

/* ── TOAST STACK ──
   Each message is its own toast. The newest sits in front; older ones
   tuck in behind it, offset and scaled down, and the stack fans out into
   a list while hovered or focused (so an Undo button stays reachable).
   showToast(title, msg, isError) still works as before; pass an options
   object instead for { error, action: { label, onClick }, duration }. */
const toastStack = document.getElementById('toast-stack');
const MAX_TOASTS = 3;
const TOAST_ICON_OK  = '<svg viewBox="0 0 24 24" class="tick-draw" aria-hidden="true"><circle cx="12" cy="12" r="10" pathLength="1"/><polyline points="7.5 12.5 10.5 15.5 16.5 9" pathLength="1"/></svg>';
const TOAST_ICON_ERR = '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
let toastsExpanded = false;
let toastCollapseTimer;

const liveToasts = () => [...toastStack.children].filter(t => !t.classList.contains('leaving'));

function layoutToasts() {
  let y = 0;
  liveToasts().forEach((t, i) => {
    t.classList.toggle('front', i === 0);
    t.style.zIndex = String(MAX_TOASTS + 1 - i);
    if (toastsExpanded) {
      t.style.transform = `translateY(${-y}px)`;
      t.style.opacity = '1';
      y += t.offsetHeight + 10;
    } else {
      t.style.transform = `translateY(${-i * 14}px) scale(${1 - i * 0.06})`;
      t.style.opacity = String(1 - i * 0.25);
    }
  });
  toastStack.classList.toggle('expanded', toastsExpanded);
}

function dismissToast(t) {
  if (t.classList.contains('leaving')) return;
  clearTimeout(t._timer);
  t.classList.add('leaving');
  t.style.transform += ' translateY(16px) scale(0.96)';
  t.style.opacity = '0';
  t.style.pointerEvents = 'none';
  if (t.contains(document.activeElement)) document.activeElement.blur();
  layoutToasts();
  setTimeout(() => t.remove(), 450);
}

function showToast(title, msg, opts = {}) {
  if (typeof opts === 'boolean') opts = { error: opts };
  const { error = false, action = null, duration = action ? 6500 : 4500 } = opts;

  const t = document.createElement('div');
  t.className = 'toast' + (error ? ' error' : '');
  t.innerHTML = `<div class="toast-icon">${error ? TOAST_ICON_ERR : TOAST_ICON_OK}</div><div class="toast-body"><strong></strong><span></span></div>`;
  t.querySelector('strong').textContent = title;
  t.querySelector('.toast-body span').textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action.label;
    b.addEventListener('click', () => { action.onClick(); dismissToast(t); });
    t.append(b);
  }
  t.addEventListener('click', e => { if (!e.target.closest('.toast-action')) dismissToast(t); });

  toastStack.prepend(t);
  liveToasts().slice(MAX_TOASTS).forEach(dismissToast);
  // Two frames: let the entry state (below, faded) paint before moving it into place
  requestAnimationFrame(() => requestAnimationFrame(layoutToasts));

  // Don't pull a toast out from under someone who is reading or using it
  const expire = () => { if (toastsExpanded) t._timer = setTimeout(expire, 1500); else dismissToast(t); };
  t._timer = setTimeout(expire, duration);
  return t;
}

function setToastsExpanded(open) {
  clearTimeout(toastCollapseTimer);
  if (open === toastsExpanded) return;
  toastsExpanded = open;
  layoutToasts();
}
toastStack.addEventListener('mouseover', () => setToastsExpanded(true));
toastStack.addEventListener('focusin', () => setToastsExpanded(true));
toastStack.addEventListener('mouseout', e => {
  if (toastStack.contains(e.relatedTarget)) return;
  // A short grace period, so crossing the gap between two toasts doesn't snap the stack shut
  clearTimeout(toastCollapseTimer);
  toastCollapseTimer = setTimeout(() => setToastsExpanded(false), 250);
});
toastStack.addEventListener('focusout', e => {
  if (!toastStack.contains(e.relatedTarget)) setToastsExpanded(false);
});

/* Clear a field's red-border error state the moment the visitor starts fixing it. */
['name', 'email', 'message', 'est-name', 'est-phone'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', () => el.classList.remove('field-error'));
});

/* ── CONTACT FORM ── */
const submitBtn = document.getElementById('submit-btn');
if (submitBtn) {
  submitBtn.addEventListener('click', async () => {
    const name  = document.getElementById('name')?.value.trim();
    const phone = document.getElementById('phone')?.value.trim();
    const email = document.getElementById('email')?.value.trim();
    const pkg   = document.getElementById('package')?.value;
    const msg   = document.getElementById('message')?.value.trim();

    document.getElementById('name').classList.toggle('field-error', !name);
    document.getElementById('email').classList.toggle('field-error', !email);
    document.getElementById('message').classList.toggle('field-error', !msg);
    if (!name || !email || !msg) {
      showToast('Missing fields', 'Please fill in your name, email and message.', true);
      return;
    }
    submitBtn.disabled    = true;
    submitBtn.textContent = 'Sending...';

    // Firebase loads on demand (firebase-init.js); usually it's already warm by now.
    let db;
    try {
      db = await window.__fbReady();
    } catch {
      showToast('Not connected', 'Please check your connection, or try WhatsApp or email instead.', true);
      submitBtn.innerHTML = 'Send Message ' + sendIcon();
      submitBtn.disabled  = false;
      return;
    }

    // Carry the live estimator figure along when "Custom Quote" is picked,
    // so it lands in the manager dashboard without cluttering what the
    // visitor actually typed in the message box.
    const estimateNote = pkg === 'Custom Quote'
      ? `\n\n(Instant estimate when submitted: ${lastEstimate.payMode === 'monthly' ? `${fmt(lastEstimate.perMonth)}/mo for ${lastEstimate.term} months, or ` : ''}${fmt(lastEstimate.low)} – ${fmt(lastEstimate.high)} once-off)`
      : '';

    try {
      await window.__add(window.__col(db, 'leads'), {
        name,
        phone:     phone || '',
        email,
        package:   pkg || 'Not specified',
        message:   msg + estimateNote,
        source:    'website_contact_form',
        createdAt: window.__ts(),
        ...utmParams
      });

      submitBtn.innerHTML = tickIcon() + ' Message Sent!';
      submitBtn.classList.add('sent');
      showToast('Message received! 🎉', "I'll get back to you within 24 hours.");
      notifyAdmin(name, pkg || 'General enquiry');

      ['name', 'phone', 'email', 'message'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      document.getElementById('package').value = '';

      setTimeout(() => {
        submitBtn.innerHTML = 'Send Message ' + sendIcon();
        submitBtn.classList.remove('sent');
        submitBtn.disabled  = false;
      }, 4000);
    } catch (err) {
      console.error(err);
      showToast('Something went wrong', 'Please try WhatsApp or email instead.', true);
      submitBtn.innerHTML = 'Send Message ' + sendIcon();
      submitBtn.disabled  = false;
    }
  });
}

function tickIcon() {
  return '<svg class="btn-tick tick-draw" viewBox="0 0 24 24" aria-hidden="true"><polyline points="4 12.5 9.5 18 20 6.5" pathLength="1"/></svg>';
}

function sendIcon() {
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`;
}
/* ══════════════════════════════════════════
   UI TRANSITIONS
   1 theme wipe · 2 odometer · 3 text decode · 5 avatar fan-out ·
   9 depth carousel · 4/7/10 portal demo (drag lift, swipe actions,
   delete collapse). 6 toast stack and 8 checkmark draw are above.
   Each respects prefers-reduced-motion.
══════════════════════════════════════════ */

/* ── 2. NUMBER ODOMETER ──
   setOdometer(el, 'R2,875') turns each digit into a 0–9 strip that rolls
   (translateY) to its new value. If the shape of the number changes
   (R999 -> R1,049) the columns are rebuilt and roll up from 0. A
   function declaration, because calcEstimate() calls it while this file
   is still loading. */
function setOdometer(el, text) {
  if (!el) return;
  let sr  = el.querySelector(':scope > .odo-sr');
  let vis = el.querySelector(':scope > .odo-vis');
  if (!vis) {
    el.textContent = '';
    sr  = document.createElement('span');
    sr.className = 'odo-sr visually-hidden';
    vis = document.createElement('span');
    vis.className = 'odo-vis';
    vis.setAttribute('aria-hidden', 'true');
    el.append(sr, vis);
  }
  sr.textContent = text;

  const shape = text.replace(/\d/g, '#');
  if (vis.dataset.shape !== shape) {
    vis.dataset.shape = shape;
    vis.textContent = '';
    const strip = '<span>0</span><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span><span>9</span>';
    for (const ch of text) {
      if (/\d/.test(ch)) {
        const col = document.createElement('span');
        col.className = 'odo-col';
        col.innerHTML = `<span class="odo-ph">0</span><span class="odo-strip">${strip}</span>`;
        vis.append(col);
      } else {
        vis.append(document.createTextNode(ch));
      }
    }
    vis._fresh = true;
  }

  vis._digits = text.match(/\d/g) || [];
  // Reduced motion: no roll-up from 0, the digits are simply set (and the
  // global reduced-motion CSS makes the transition instant)
  if (!vis._fresh || reduceMotion.matches) { vis._fresh = false; rollOdometer(vis); return; }
  // New strips must be drawn once at 0 before they move, or there is nothing
  // to animate from. Waiting two frames does that without forcing a layout
  // (the old offsetWidth read re-laid out the whole page for every number).
  if (!vis._queued) {
    vis._queued = true;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      vis._queued = false; vis._fresh = false;
      rollOdometer(vis);
    }));
  }
}

function rollOdometer(vis) {
  const digits = vis._digits;
  const strips = vis.querySelectorAll('.odo-strip');
  // .odo-quick (the estimator price) settles in about 400ms: a 0.32s roll
  // (style.css) plus at most 4 x 0.02s stagger. Reduced motion: no stagger.
  const stagger = reduceMotion.matches ? 0 : vis.parentElement.classList.contains('odo-quick') ? 0.02 : 0.06;
  strips.forEach((s, i) => {
    const y = `translateY(${-(digits[i] || 0)}em)`;
    if (s.style.transform === y) return;
    s.style.transitionDelay = `${(strips.length - 1 - i) * stagger}s`;
    s.style.transform = y;
  });
}

/* Static numbers marked data-odo (hero figures, pricing cards) start at
   zero and roll up to their value: the hero ones on load, the rest when
   they scroll into view. Reduced motion: they're left as plain text. */
if (!prefersReduced) {
  const primeOdo = el => {
    const final = el.textContent.trim();
    setOdometer(el, final.replace(/\d/g, '0'));
    el.querySelector('.odo-sr').textContent = final;
    return final;
  };
  document.querySelectorAll('[data-odo]').forEach(el => {
    const final = primeOdo(el);
    if (el.closest('#hero')) {
      setTimeout(() => setOdometer(el, final), 650);
      return;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setTimeout(() => setOdometer(el, final), 250);
      io.disconnect();
    }, { threshold: 0.6 });
    io.observe(el);
  });
}

/* ── 1. THEME TOGGLE WITH LIQUID DOTS ──
   The new theme arrives as a splatter of small liquid dots, scattered
   unevenly and landing outward from the click, which swell and run
   together until they cover the screen (View Transitions API; the new
   snapshot is clipped to the union of the dots).
   Browsers without the API, and reduced motion, just switch. The choice is
   remembered; theme-init.js applies it before first paint on the next visit. */
const themeToggle = document.getElementById('theme-toggle');
const isLight = () => document.documentElement.dataset.theme === 'light';

function syncThemeToggle() {
  themeToggle.setAttribute('aria-label', isLight() ? 'Switch to dark theme' : 'Switch to light theme');
}

function applyTheme(theme) {
  if (theme === 'light') document.documentElement.dataset.theme = 'light';
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('ewd-theme', theme); } catch { /* not saved, still applied */ }
  syncThemeToggle();
  document.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
}

if (themeToggle) {
  syncThemeToggle();
  themeToggle.addEventListener('click', e => {
    const next = isLight() ? 'dark' : 'light';
    if (!document.startViewTransition || prefersReduced) { applyTheme(next); return; }

    // From the click point, or the button's centre for a keyboard press
    const r = themeToggle.getBoundingClientRect();
    const x = e.detail ? e.clientX : r.left + r.width / 2;
    const y = e.detail ? e.clientY : r.top + r.height / 2;
    const drops = waterDrops(x, y);

    const transition = document.startViewTransition(() => applyTheme(next));
    transition.ready.then(() => {
      document.documentElement.animate(dropKeyframes(drops), {
        duration: 1300, easing: 'linear', fill: 'forwards', pseudoElement: '::view-transition-new(root)'
      });
    }).catch(() => { /* transition skipped: the theme is already applied */ });
  });
}

/* The liquid dots for one toggle: a splatter of small dots in mixed sizes,
   scattered unevenly (random positions, never a grid), with tiny satellite
   droplets beside some of them. They land in a wave outward from the click,
   wobble as they settle, swell slowly, then flood together so the new theme
   covers the whole screen. Every dot ends far larger than the screen, so
   coverage at the end is guaranteed however they happened to land. */
function waterDrops(x, y) {
  const W = innerWidth, H = innerHeight;
  const rand = (a, b) => a + Math.random() * (b - a);
  const diag = Math.hypot(W, H);
  const reach = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)); // click to the farthest corner
  const small = Math.min(W, H) < 600;
  const count = small ? 22 : 34;
  const drops = [];

  // The first drop, right where the click was
  drops.push({ x, y, r0: small ? 16 : 22, start: 0, swell: 0.5 });

  // Scatter: random positions with a loose, varying minimum gap, so some
  // dots sit close together and others leave wide gaps (uneven, not even)
  let tries = 0;
  while (drops.length < count && tries++ < 600) {
    const px = rand(-0.03, 1.03) * W, py = rand(-0.03, 1.03) * H;
    const gap = rand(30, small ? 80 : 130);
    if (drops.some(d => Math.hypot(d.x - px, d.y - py) < gap)) continue;
    const big = Math.random() < 0.3;
    const dist = Math.hypot(px - x, py - y) / reach;          // 0 at the click, 1 at the far corner
    const start = Math.min(0.55, 0.03 + dist * 0.42 + rand(-0.04, 0.08));
    drops.push({
      x: px, y: py,
      r0: big ? rand(18, small ? 26 : 34) : rand(5, small ? 12 : 15),
      start,
      swell: Math.min(0.82, Math.max(start + 0.18, rand(0.5, 0.72))),
    });
    // A satellite droplet or two thrown off beside some of them
    if (Math.random() < 0.45) {
      const n = Math.random() < 0.4 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const ang = rand(0, Math.PI * 2), off = rand(14, 34);
        drops.push({
          x: px + Math.cos(ang) * off, y: py + Math.sin(ang) * off,
          r0: rand(2.5, 6), start: Math.min(0.6, start + rand(0.02, 0.07)),
          swell: Math.min(0.86, start + rand(0.3, 0.45)),
        });
      }
    }
  }
  drops.forEach(d => { d.rEnd = diag * rand(0.55, 0.8); });
  return drops;
}

/* clip-path keyframes for the dots. Every frame is one path with the same
   commands (two arcs per dot), so the browser blends between frames; each
   dot's own size curve is worked out here, frame by frame:
   land (pop out past its size and wobble back, like liquid settling),
   creep (grow a little), then flood (accelerate out until they all merge). */
function dropKeyframes(drops, steps = 48) {
  const clamp = v => Math.min(1, Math.max(0, v));
  const land = t => 1 - Math.exp(-6 * t) * Math.cos(9 * t); // 0 → overshoots past 1 → settles at 1
  const circle = (cx, cy, r) => {
    const R = r.toFixed(1);
    return `M${(cx - r).toFixed(1)},${cy.toFixed(1)} a${R},${R} 0 1,0 ${(2 * r).toFixed(1)},0 a${R},${R} 0 1,0 ${(-2 * r).toFixed(1)},0z`;
  };
  const radius = (d, t) => {
    if (t <= d.start) return 0;
    const lt = (t - d.start) / 0.14;                          // landing takes 14% of the animation
    let r = d.r0 * (lt >= 1 ? 1 : Math.max(0, land(lt)));
    r *= 1 + 0.6 * clamp((t - d.start) / Math.max(0.01, d.swell - d.start)); // slow creep while waiting
    if (t > d.swell) {
      const f = clamp((t - d.swell) / (1 - d.swell));
      r += (d.rEnd - r) * f * f * f;                          // flood: slow, then fast
    }
    return r;
  };
  const frames = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    frames.push({ clipPath: `path('${drops.map(d => circle(d.x, d.y, radius(d, t))).join(' ')}')`, offset: t });
  }
  return frames;
}

/* ── 3. TEXT DECODE ──
   The highlighted word in each section heading shows as random
   characters when it scrolls into view, then locks into the real word
   letter by letter, left to right. The heading's accessible name is held
   steady while it runs. */
if (!prefersReduced) {
  const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&';

  const decode = el => {
    const final = el.textContent;
    const chars = [...final];
    const heading = el.closest('h2');
    if (heading) heading.setAttribute('aria-label', heading.textContent.replace(/\s+/g, ' ').trim());
    const duration = 500 + chars.length * 55;
    const start = performance.now();
    let lastSwap = 0;

    const frame = now => {
      const t = (now - start) / duration;
      if (t >= 1) {
        el.textContent = final;
        if (heading) heading.removeAttribute('aria-label');
        return;
      }
      if (now - lastSwap > 50) { // swap characters ~20 times a second, not every frame
        lastSwap = now;
        el.textContent = chars.map((ch, i) => {
          if (!/[A-Za-z0-9]/.test(ch)) return ch;
          return t >= 0.2 + 0.8 * (i / chars.length) ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }).join('');
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };

  const decodeIO = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      decodeIO.unobserve(entry.target);
      setTimeout(() => decode(entry.target), 200); // once the heading's fade-in is under way
    });
  }, { threshold: 1, rootMargin: '0px 0px -8% 0px' });

  document.querySelectorAll('.section-title .accent').forEach(el => {
    if (el.children.length === 0) decodeIO.observe(el);
  });
}

/* ── 5. AVATAR FAN-OUT ──
   Hover / focus fans the client avatars out (CSS). Touch screens have no
   hover, so there it plays once on its own shortly after the page loads. */
const heroProof = document.getElementById('hero-proof');
if (heroProof && !prefersReduced && window.matchMedia('(hover: none)').matches) {
  setTimeout(() => {
    heroProof.classList.add('fanned');
    setTimeout(() => heroProof.classList.remove('fanned'), 1600);
  }, 1500);
}

/* ── 9. CAROUSEL DEPTH (Client Work) ──
   The centre card is full size and sharp; the cards either side sit
   smaller, faded and blurred behind it (CSS reads --o / --abs). Arrows,
   dots, arrow keys, swiping and clicking a side card all move it. */
(function initCarousel() {
  const carousel = document.getElementById('pf-carousel');
  const track    = document.getElementById('pf-track');
  if (!carousel || !track) return;

  const items  = [...track.querySelectorAll(':scope > .portfolio-item')];
  const dotsEl = document.getElementById('pf-dots');
  const nameEl = document.getElementById('pf-name');
  const n = items.length;
  let active = 0;

  const info = items.map(it => ({
    name: it.querySelector('h3').textContent,
    tag:  it.querySelector('.portfolio-tag').textContent,
  }));

  const dots = info.map(({ name }, i) => {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'pf-dot';
    d.setAttribute('aria-label', `Show ${name}`);
    d.addEventListener('click', () => go(i));
    dotsEl.append(d);
    return d;
  });

  function go(index) {
    active = (index + n) % n;
    items.forEach((it, j) => {
      let o = j - active;
      if (o > n / 2) o -= n;
      if (o < -n / 2) o += n;
      const abs = Math.abs(o);
      it.style.setProperty('--o', o);
      it.style.setProperty('--abs', Math.min(abs, 1));
      it.style.zIndex = String(10 - abs);
      it.classList.toggle('is-active', o === 0);
      it.classList.toggle('is-far', abs > 1);
      it.setAttribute('aria-label', `${j + 1} of ${n}: ${info[j].name}`);
      it.setAttribute('aria-hidden', String(o !== 0));
      it.querySelectorAll('a').forEach(a => { a.tabIndex = o === 0 ? 0 : -1; });
    });
    dots.forEach((d, j) => d.setAttribute('aria-current', String(j === active)));
    nameEl.innerHTML = '';
    const strong = document.createElement('strong');
    strong.textContent = info[active].name;
    nameEl.append(strong, ` · ${info[active].tag} · ${active + 1} / ${n}`);
    wakeLivePreviews(); // the new centre card's live site, if it hasn't loaded yet
  }

  document.getElementById('pf-prev').addEventListener('click', () => go(active - 1));
  document.getElementById('pf-next').addEventListener('click', () => go(active + 1));
  carousel.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft')  { e.preventDefault(); go(active - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(active + 1); }
  });

  // Swipe / drag sideways (touch-action: pan-y leaves vertical scrolling to the browser)
  let sx = null, sy = 0, swiped = false;
  track.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    sx = e.clientX; sy = e.clientY; swiped = false;
  });
  track.addEventListener('pointerup', e => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      swiped = true;
      go(active + (dx < 0 ? 1 : -1));
    }
  });
  track.addEventListener('pointercancel', () => { sx = null; });
  track.addEventListener('dragstart', e => e.preventDefault());

  // Clicking a side card brings it to the centre instead of following a link
  track.addEventListener('click', e => {
    if (swiped) { e.preventDefault(); e.stopPropagation(); swiped = false; return; }
    const it = e.target.closest('.portfolio-item');
    if (it && !it.classList.contains('is-active')) {
      e.preventDefault();
      go(items.indexOf(it));
    }
  }, true);

  go(0);
})();

/* ── 4 / 7 / 10. PORTAL DEMO ──
   Sample leads only: nothing is sent or saved.
   · Drag lift: drag a row by its handle; it rises with a bigger shadow
     and the others slide out of the way. Keyboard: arrow keys on the handle.
   · Swipe actions: swipe a row left to reveal Archive / Delete (or use
     the ··· button).
   · Delete collapse: a removed row slides out, its height shrinks to zero
     and the rows below slide up. Undo is in the toast. */
(function initPortalDemo() {
  const list = document.getElementById('demo-list');
  if (!list) return;
  const countEl = document.getElementById('demo-count');
  const emptyEl = document.getElementById('demo-empty');
  const liveEl  = document.getElementById('demo-live');

  const LEADS = [
    { av: 'BK', c: '#c87828', name: 'Bakery website',       detail: '5 pages · WhatsApp orders',       status: 'new',       label: 'New' },
    { av: 'PL', c: '#1a6fd8', name: 'Plumber booking form', detail: 'Online bookings · Google Maps',   status: 'contacted', label: 'Contacted' },
    { av: 'GY', c: '#e0424a', name: 'Gym member portal',    detail: 'Member logins · class times',     status: 'quoted',    label: 'Quoted' },
    { av: 'TU', c: '#2f9e4a', name: 'Tutor enrolment',      detail: 'Enrolment forms · parent emails', status: 'new',       label: 'New' },
    { av: 'SA', c: '#8a5cd6', name: 'Salon online store',   detail: 'Product catalogue · EFT orders',  status: 'contacted', label: 'Contacted' },
  ];

  const ICON = {
    grip:    '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/></svg>',
    more:    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    archive: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 001 1h12a1 1 0 001-1V8M10 12h4"/></svg>',
    trash:   '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>',
  };

  const esc = str => String(str).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const liveRows = () => [...list.children].filter(r => !r._removed);
  const nameOf = row => row.querySelector('.demo-name').textContent;
  const announce = msg => { liveEl.textContent = msg; };

  function rowHTML(l) {
    return `
      <div class="demo-row-actions">
        <button type="button" class="demo-act archive" tabindex="-1">${ICON.archive}Archive</button>
        <button type="button" class="demo-act delete" tabindex="-1">${ICON.trash}Delete</button>
      </div>
      <div class="demo-row-main">
        <button type="button" class="demo-handle" aria-label="Reorder ${esc(l.name)}. Use the up and down arrow keys to move it.">${ICON.grip}</button>
        <span class="demo-avatar" style="--c:${l.c}" aria-hidden="true">${esc(l.av)}</span>
        <span class="demo-info"><span class="demo-name">${esc(l.name)}</span><span class="demo-detail">${esc(l.detail)}</span></span>
        <span class="demo-status ${l.status}">${esc(l.label)}</span>
        <button type="button" class="demo-more" aria-label="Actions for ${esc(l.name)}" aria-expanded="false">${ICON.more}</button>
      </div>`;
  }

  function updateCount() {
    const n = liveRows().length;
    setOdometer(countEl, String(n));
    if (n === 0) {
      emptyEl.innerHTML = `
        <svg class="tick-draw" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" pathLength="1"/><polyline points="7.5 12.5 10.5 15.5 16.5 9" pathLength="1"/></svg>
        <strong>All caught up</strong>
        <p>That's every sample lead handled.</p>
        <button type="button" class="demo-reset" data-reset>Bring the sample leads back</button>`;
      emptyEl.hidden = false;
    } else {
      emptyEl.hidden = true;
    }
  }

  // Bumped on every reset, so an Undo from before the reset can't bring back a stale row
  let generation = 0;

  function render() {
    generation++;
    list.innerHTML = '';
    LEADS.forEach(l => {
      const li = document.createElement('li');
      li.className = 'demo-row';
      li._gen = generation;
      li.innerHTML = rowHTML(l);
      list.append(li);
    });
    updateCount();
  }

  /* ── Swipe actions ── */
  function setOpen(row, open) {
    row.classList.toggle('open', open);
    row.querySelector('.demo-more').setAttribute('aria-expanded', String(open));
    row.querySelectorAll('.demo-act').forEach(b => { b.tabIndex = open ? 0 : -1; });
  }
  const closeAll = except => list.querySelectorAll('.demo-row.open').forEach(r => { if (r !== except) setOpen(r, false); });
  const actionsWidth = row => parseFloat(getComputedStyle(row).getPropertyValue('--actions-w')) || 144;

  let suppressClick = false;
  list.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const main = e.target.closest('.demo-row-main');
    if (!main || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const row = main.parentElement;
    if (row.classList.contains('removing')) return;

    const aw = actionsWidth(row);
    const base = row.classList.contains('open') ? -aw : 0;
    const sx = e.clientX, sy = e.clientY;
    let mode = null, x = base;

    const onMove = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!mode) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
          mode = 'swipe';
          row.classList.add('swiping');
          closeAll(row);
          try { main.setPointerCapture(ev.pointerId); } catch { /* pointer already gone */ }
        } else if (Math.abs(dy) > 8) {
          stop(); // a vertical scroll, not a swipe
          return;
        } else return;
      }
      x = base + dx;
      if (x > 0) x *= 0.25;                     // resist dragging the wrong way
      if (x < -aw) x = -aw + (x + aw) * 0.3;    // rubber band past the buttons
      main.style.transform = `translateX(${x}px)`;
    };
    const stop = () => {
      main.removeEventListener('pointermove', onMove);
      main.removeEventListener('pointerup', onUp);
      main.removeEventListener('pointercancel', onUp);
    };
    const onUp = () => {
      stop();
      if (mode !== 'swipe') return;
      suppressClick = true;
      row.classList.remove('swiping');
      main.style.transform = '';
      setOpen(row, x < -aw * 0.45);
    };
    main.addEventListener('pointermove', onMove);
    main.addEventListener('pointerup', onUp);
    main.addEventListener('pointercancel', onUp);
  });

  // Tapping anywhere else closes an open row
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('.demo-row.open')) closeAll();
  });

  /* ── Drag lift (reorder) ── */
  list.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.demo-handle');
    if (!handle || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (list.querySelector('.removing')) return; // wait for a collapse to finish
    e.preventDefault();
    closeAll();

    const row  = handle.closest('.demo-row');
    const rows = liveRows();
    const from = rows.indexOf(row);
    const slot = rows.length > 1
      ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top
      : row.offsetHeight;
    const startY = e.clientY;
    let to = from;

    row.classList.add('dragging');
    row.style.transform = 'scale(1.03)';
    handle.setPointerCapture(e.pointerId);

    const onMove = ev => {
      const minDy = -from * slot - 12;
      const maxDy = (rows.length - 1 - from) * slot + 12;
      const dy = Math.max(minDy, Math.min(maxDy, ev.clientY - startY));
      row.style.transform = `translateY(${dy}px) scale(1.03)`;
      to = Math.max(0, Math.min(rows.length - 1, Math.round(from + dy / slot)));
      rows.forEach((r, i) => {
        if (r === row) return;
        let shift = 0;
        if (from < to && i > from && i <= to) shift = -slot;
        if (from > to && i < from && i >= to) shift = slot;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      // Settle into the new slot, then swap the DOM order with no visible jump
      row.classList.remove('dragging');
      row.style.transform = `translateY(${(to - from) * slot}px)`;
      setTimeout(() => {
        list.classList.add('no-anim');
        rows.forEach(r => { r.style.transform = ''; });
        if (to !== from) list.insertBefore(row, to > from ? rows[to].nextSibling : rows[to]);
        void list.offsetHeight;
        list.classList.remove('no-anim');
        if (to !== from) announce(`${nameOf(row)} moved to position ${to + 1} of ${rows.length}.`);
      }, 290);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  });

  // Keyboard reorder, animated the same way (FLIP: measure, move, slide from the old spot)
  function moveRow(row, dir) {
    const rows = liveRows();
    const i = rows.indexOf(row), j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const before = new Map(rows.map(r => [r, r.getBoundingClientRect().top]));
    list.insertBefore(row, dir > 0 ? rows[j].nextSibling : rows[j]);
    rows.forEach(r => {
      const d = before.get(r) - r.getBoundingClientRect().top;
      if (d) { r.style.transition = 'none'; r.style.transform = `translateY(${d}px)`; }
    });
    void list.offsetHeight;
    rows.forEach(r => { r.style.transition = ''; r.style.transform = ''; });
    row.querySelector('.demo-handle').focus();
    announce(`${nameOf(row)} moved to position ${j + 1} of ${rows.length}.`);
  }

  /* ── Delete collapse (and Undo) ── */
  function removeRow(row, kind) {
    if (row.classList.contains('removing')) return;
    const name = nameOf(row);
    const index = liveRows().indexOf(row);
    const hadFocus = row.contains(document.activeElement);

    row._removed = true;
    row.style.height = `${row.offsetHeight}px`;
    row.classList.add('removing');
    row._timers = [
      setTimeout(() => row.classList.add('collapsed'), 200),
      setTimeout(() => {
        row.remove();
        row.classList.remove('removing', 'collapsed');
        setOpen(row, false);
        row.style.height = '';
      }, 560),
    ];
    updateCount();

    if (hadFocus) {
      const next = liveRows()[Math.min(index, liveRows().length - 1)];
      (next ? next.querySelector('.demo-handle') : document.getElementById('demo-reset')).focus();
    }
    const verb = kind === 'delete' ? 'deleted' : 'archived';
    announce(`${name} ${verb}.`);
    showToast(`Lead ${verb}`, name, { action: { label: 'Undo', onClick: () => restoreRow(row, index) } });
  }

  function restoreRow(row, index) {
    if (row._gen !== generation || !row._removed) return;
    (row._timers || []).forEach(clearTimeout);
    setOpen(row, false);
    if (!row.isConnected) {
      row.classList.add('removing', 'collapsed');
      const rows = liveRows();
      list.insertBefore(row, rows[index] || null);
      void row.offsetHeight;
    }
    // Grow back to full height, then slide the row back in
    row.style.height = `${row.scrollHeight}px`;
    row.classList.remove('collapsed');
    setTimeout(() => row.classList.remove('removing'), 160);
    setTimeout(() => { row.style.height = ''; }, 500);
    row._removed = false;
    updateCount();
    announce(`${nameOf(row)} restored.`);
  }

  /* ── Clicks and keys ── */
  list.addEventListener('click', e => {
    const row = e.target.closest('.demo-row');
    if (!row) return;
    if (e.target.closest('.demo-act.archive')) return removeRow(row, 'archive');
    if (e.target.closest('.demo-act.delete'))  return removeRow(row, 'delete');
    const more = e.target.closest('.demo-more');
    if (more) {
      const open = !row.classList.contains('open');
      closeAll(row);
      setOpen(row, open);
      if (open && e.detail === 0) row.querySelector('.demo-act.archive').focus(); // keyboard
      return;
    }
    if (suppressClick) { suppressClick = false; return; }
    if (row.classList.contains('open') && !e.target.closest('button')) setOpen(row, false);
  });

  list.addEventListener('keydown', e => {
    const handle = e.target.closest('.demo-handle');
    if (handle && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveRow(handle.closest('.demo-row'), e.key === 'ArrowUp' ? -1 : 1);
    }
    if (e.key === 'Escape') {
      const row = e.target.closest('.demo-row.open');
      if (row) { setOpen(row, false); row.querySelector('.demo-more').focus(); }
    }
  });

  const reset = () => { render(); announce('Sample leads reset.'); };
  document.getElementById('demo-reset').addEventListener('click', reset);
  emptyEl.addEventListener('click', e => { if (e.target.closest('[data-reset]')) reset(); });

  render();
})();
