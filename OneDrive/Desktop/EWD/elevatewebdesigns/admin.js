import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  signOut, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore, collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
  getMessaging, getToken, onMessage
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging.js";
import { createStore } from "./seo/store.js";
import { recommendQuote } from "./seo/growth/quote.js";
import { tone } from "./seo/growth/scoring.js";

/* ── Fill these in once the Cloudflare relay is deployed (see cf-worker/README.md) ── */
const NOTIFY_WORKER_URL = 'https://elevate-lead-notify.dewaalb3.workers.dev';
const VAPID_PUBLIC_KEY  = 'BHQloe6RWA8-h5ZHMtBFWJ2e2qxcJa2DSHuUII5s-mCz-ODt3wKYXzrBoyKSFjJ5-vuFqAHl7v96J6DavzFJs-Q';

const firebaseConfig = {
  apiKey:            "AIzaSyBCXFn13dHeCQ1-SO7-rAXQ2VKy75Vxqjg",
  authDomain:        "elevatewebdesigns-1fc3d.firebaseapp.com",
  projectId:         "elevatewebdesigns-1fc3d",
  storageBucket:     "elevatewebdesigns-1fc3d.firebasestorage.app",
  messagingSenderId: "778173951248",
  appId:             "1:778173951248:web:5922c9dcd1623b9e658995"
};

const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db   = getFirestore(app);

const loginView   = document.getElementById('login-view');
const dashView    = document.getElementById('dash-view');
const loginForm   = document.getElementById('login-form');
const loginBtn    = document.getElementById('login-btn');
const loginError  = document.getElementById('login-error');
const forgotBtn   = document.getElementById('forgot-btn');
const logoutBtn   = document.getElementById('logout-btn');

let allLeads     = [];
let leadsUnsub   = null;
let hasLoadedOnce = false;

/* ── AUTH STATE ── */
onAuthStateChanged(auth, user => {
  if (user) {
    loginView.hidden = true;
    dashView.hidden  = false;
    // Land at the top of the dashboard — otherwise the browser keeps
    // whatever scroll position the login screen was left at.
    window.scrollTo(0, 0);
    loadLeads();
    loadAuditList();
    loadQuotes();
    startIdleTimer();
  } else {
    loginView.hidden = false;
    dashView.hidden  = true;
    window.scrollTo(0, 0);
    stopIdleTimer();
    if (leadsUnsub) { leadsUnsub(); leadsUnsub = null; }
    stopQuotes();
    allLeads = [];
    hasLoadedOnce = false;
  }
});

/* ── AUTO-LOGOUT ON INACTIVITY ──
   Signs you out after 15 minutes of no activity, so a session left open
   on a shared or unattended device doesn't stay live indefinitely. */
const IDLE_LIMIT_MS = 15 * 60 * 1000;
let idleTimer = null;

function startIdleTimer() {
  resetIdleTimer();
  ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'].forEach(evt =>
    document.addEventListener(evt, resetIdleTimer, { passive: true })
  );
}
function stopIdleTimer() {
  clearTimeout(idleTimer);
  ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'].forEach(evt =>
    document.removeEventListener(evt, resetIdleTimer)
  );
}
function resetIdleTimer() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    signOut(auth);
  }, IDLE_LIMIT_MS);
}

const pwToggle = document.getElementById('pw-toggle');
const pwInput  = document.getElementById('login-password');
pwToggle.addEventListener('click', () => {
  const show = pwInput.type === 'password';
  pwInput.type = show ? 'text' : 'password';
  pwToggle.textContent = show ? '🙈' : '👁';
  pwToggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  pwToggle.setAttribute('aria-pressed', String(show));
});

loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  loginError.textContent = '';
  loginError.classList.remove('success');
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  loginBtn.disabled = true;
  loginBtn.textContent = 'Signing in...';
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    loginError.textContent = friendlyAuthError(err.code);
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = 'Sign In';
  }
});

forgotBtn.addEventListener('click', async () => {
  const email = document.getElementById('login-email').value.trim();
  if (!email) {
    loginError.textContent = 'Enter your email above first, then click "Forgot password?"';
    loginError.classList.remove('success');
    return;
  }
  try {
    await sendPasswordResetEmail(auth, email);
    loginError.textContent = 'Password reset email sent — check your inbox.';
    loginError.classList.add('success');
  } catch (err) {
    loginError.textContent = friendlyAuthError(err.code);
    loginError.classList.remove('success');
  }
});

logoutBtn.addEventListener('click', () => signOut(auth));

function friendlyAuthError(code) {
  switch (code) {
    case 'auth/invalid-email': return 'That email address looks invalid.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential': return 'Incorrect email or password.';
    case 'auth/too-many-requests': return 'Too many attempts — try again in a few minutes.';
    default: return 'Something went wrong. Please try again.';
  }
}

/* ── LEADS (live) ──
   A real-time Firestore listener instead of a one-time fetch, so new leads
   (from the contact form or the estimator) appear here the instant they're
   submitted — no refresh needed — and can trigger the alerts below. */
function loadLeads() {
  const emptyState = document.getElementById('empty-state');
  emptyState.textContent = 'Loading leads…';
  emptyState.style.display = 'block';

  if (leadsUnsub) leadsUnsub();

  leadsUnsub = onSnapshot(collection(db, 'leads'), snap => {
    const prevIds = new Set(allLeads.map(l => l.id));
    const nextLeads = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    nextLeads.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    // Only treat leads as "new arrivals" (chime/popup/flash) once we've
    // already loaded once — the initial batch on login shouldn't alert.
    const newOnes = hasLoadedOnce ? nextLeads.filter(l => !prevIds.has(l.id)) : [];

    allLeads = nextLeads;
    hasLoadedOnce = true;

    renderStats();
    renderLeads();
    updateUnreadBadge();

    newOnes.forEach(notifyNewLead);
  }, err => {
    emptyState.textContent = 'Failed to load leads: ' + err.message;
  });
}

/* ══════════════════════════════════════════
   FREE IN-PORTAL NOTIFICATIONS
   No server, no paid plan — works while this dashboard tab is open
   (including in the background/minimized). Four layers, in order of
   how easy they are to miss:
     1. Unread badge on the bell — persists across visits on this device
     2. A sound + slide-in toast the moment a lead arrives
     3. A flashing browser tab title while you're looking elsewhere
     4. An OS-level desktop notification, if you've enabled it
══════════════════════════════════════════ */
const LAST_SEEN_KEY  = 'ewd_admin_last_seen';
let lastSeenAt        = Number(localStorage.getItem(LAST_SEEN_KEY) || Date.now());
let unreadCount       = 0;
let audioCtx          = null;
let titleFlashTimer   = null;
const originalTitle   = document.title;

const bellBtn    = document.getElementById('bell-btn');
const unreadBadge = document.getElementById('unread-badge');
const alertsBtn  = document.getElementById('alerts-btn');
const leadToast  = document.getElementById('lead-toast');

function updateUnreadBadge() {
  unreadCount = allLeads.filter(l => (l.createdAt?.seconds || 0) * 1000 > lastSeenAt).length;
  if (unreadCount > 0) {
    unreadBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    unreadBadge.hidden = false;
  } else {
    unreadBadge.hidden = true;
  }
}

function markAllSeen() {
  lastSeenAt = Date.now();
  localStorage.setItem(LAST_SEEN_KEY, String(lastSeenAt));
  updateUnreadBadge();
  renderLeads();
  stopFlashTitle();
}

bellBtn.addEventListener('click', markAllSeen);

// If you're actually looking at the tab, don't leave it flashing/unread.
window.addEventListener('focus', () => {
  if (!dashView.hidden) { stopFlashTitle(); markAllSeen(); }
});

function playChime() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    [880, 1320].forEach((freq, i) => {
      setTimeout(() => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.2, audioCtx.currentTime + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.35);
        o.connect(g).connect(audioCtx.destination);
        o.start();
        o.stop(audioCtx.currentTime + 0.35);
      }, i * 150);
    });
  } catch { /* audio not available in this browser — safe to skip */ }
}

function flashTitle() {
  clearInterval(titleFlashTimer);
  let on = false;
  titleFlashTimer = setInterval(() => {
    document.title = on ? originalTitle : `🔴 New Lead! (${unreadCount})`;
    on = !on;
  }, 1200);
}
function stopFlashTitle() {
  clearInterval(titleFlashTimer);
  titleFlashTimer = null;
  document.title = originalTitle;
}

function showLeadToast(lead) {
  showToast('New lead! 🎉', `${lead.name || 'Someone'} · ${(lead.package || 'General enquiry').split(' — ')[0]}`);
}

function showToast(title, message) {
  document.getElementById('lead-toast-title').textContent = title;
  document.getElementById('lead-toast-msg').textContent = message;
  leadToast.hidden = false;
  requestAnimationFrame(() => leadToast.classList.add('show'));
  clearTimeout(leadToast._hideTimer);
  leadToast._hideTimer = setTimeout(() => {
    leadToast.classList.remove('show');
    setTimeout(() => { leadToast.hidden = true; }, 350);
  }, 6000);
}

function notifyNewLead(lead) {
  playChime();
  showLeadToast(lead);
  if (document.hidden || !document.hasFocus()) flashTitle();

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const n = new Notification('New lead — Elevate Admin', {
        body: `${lead.name || 'Someone'} · ${(lead.package || 'General enquiry').split(' — ')[0]}`,
        tag: lead.id
      });
      n.onclick = () => { window.focus(); n.close(); };
    } catch { /* some browsers restrict this — the toast/sound still fired */ }
  }
}

/* ── Desktop alert opt-in (must be a click, browsers block auto-prompts) ── */
if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
  alertsBtn.hidden = false;
  alertsBtn.addEventListener('click', async () => {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      alertsBtn.textContent = '🔔 Desktop Alerts On';
      alertsBtn.disabled = true;
    } else {
      alertsBtn.textContent = '🔕 Alerts Blocked — check browser settings';
    }
  });
}

/* ══════════════════════════════════════════
   PUSH NOTIFICATIONS — WORKS EVEN WHEN CLOSED
   Uses Firebase Cloud Messaging plus a small free Cloudflare Worker
   relay (see cf-worker/) instead of a paid Firebase Cloud Function.
   Registers this browser's push token with the relay so it knows
   where to deliver the next "new lead" push.
══════════════════════════════════════════ */
const pushBtn = document.getElementById('push-btn');

if (!('serviceWorker' in navigator) || !('PushManager' in window) || NOTIFY_WORKER_URL.includes('REPLACE-ME')) {
  // Not set up yet, or unsupported browser — hide rather than offer a dead button.
  pushBtn.hidden = true;
} else {
  pushBtn.addEventListener('click', async () => {
    pushBtn.disabled = true;
    pushBtn.textContent = 'Enabling...';
    try {
      let adminKey = localStorage.getItem('ewd_admin_push_key');
      if (!adminKey) {
        adminKey = prompt('Enter the admin push key (set up once when the relay was deployed):');
        if (!adminKey) throw new Error('Admin key is required to register this device.');
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Notification permission was not granted.');

      const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
      const messaging     = getMessaging(app);
      const fcmToken       = await getToken(messaging, {
        vapidKey: VAPID_PUBLIC_KEY,
        serviceWorkerRegistration: registration
      });
      if (!fcmToken) throw new Error('Could not get a push token from Firebase.');

      const res = await fetch(`${NOTIFY_WORKER_URL}/register-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ fcmToken })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Registration failed — check the admin key.');

      localStorage.setItem('ewd_admin_push_key', adminKey);
      pushBtn.textContent = '📲 Push Enabled ✓';
      pushBtn.disabled = true;

      // Foreground pushes (tab open) reuse the existing toast/sound/badge.
      onMessage(messaging, payload => {
        notifyNewLead({
          name:    payload.notification?.body?.split(' · ')[0] || 'Someone',
          package: payload.notification?.body?.split(' · ')[1] || ''
        });
      });
    } catch (err) {
      console.error('Push setup failed:', err);
      pushBtn.disabled = false;
      pushBtn.textContent = '📲 Enable Push (failed — tap to retry)';
    }
  });
}

/* ══════════════════════════════════════════
   QUOTE CALCULATOR & GENERATOR
   Uses the same shared pricing engine as the public estimator
   (pricing.js), so a quote you send can never disagree with what a
   visitor was shown on the site.
══════════════════════════════════════════ */
const PRICING = window.EWD_PRICING;
const qFmt = PRICING.fmt;

const quoteToggle  = document.getElementById('quote-toggle');
const quoteBody    = document.getElementById('quote-body');
const quoteChevron = document.getElementById('quote-chevron');
const qFinal       = document.getElementById('q-final');
const qResetBtn    = document.getElementById('q-reset');
let finalTouched   = false;

quoteToggle.addEventListener('click', () => {
  const open = quoteBody.hidden;
  quoteBody.hidden = !open;
  quoteChevron.classList.toggle('open', open);
  quoteToggle.setAttribute('aria-expanded', String(open));
});

/* Build the feature checkboxes and care-plan dropdown from the price list */
document.getElementById('q-features').innerHTML = PRICING.FEATURES.map(f => `
  <label class="quote-feature" data-id="${f.id}">
    <input type="checkbox" value="${f.id}">
    <span>${f.label}</span>
    <span class="quote-feature-price">${qFmt(f.price)}</span>
  </label>
`).join('');

const qPay          = document.getElementById('q-pay');
const qCare         = document.getElementById('q-care');
const qMonthly      = document.getElementById('q-monthly');
const qMonthlyReset = document.getElementById('q-monthly-reset');
let monthlyTouched  = false;   // true once a monthly figure is typed by hand

/* Payment choices: once-off, or one entry per payment period in pricing.js.
   The select's value is 'once' or the number of months. */
qPay.innerHTML = '<option value="once">Once-off</option>' +
  PRICING.MONTHLY.TERMS.map(t => `<option value="${t}">Monthly over ${t} months</option>`).join('');
const isMonthly = () => qPay.value !== 'once';
function setPay(payMode, termMonths) {
  const terms = PRICING.MONTHLY.TERMS;
  qPay.value = payMode === 'monthly' ? String(terms.includes(Number(termMonths)) ? Number(termMonths) : terms[0]) : 'once';
}

/* Care plan options follow the payment choice: Website Care is included while
   paying monthly and Business Care is an upgrade; once-off keeps the
   standalone plans. Keeps `selected` (default: the current pick) when it's
   still an option, otherwise falls back to the first one. */
function renderCareSelect(selected) {
  const M = PRICING.MONTHLY;
  const monthly = isMonthly();
  const want = selected ?? qCare.value;
  qCare.innerHTML = PRICING.CARE_PLANS
    .filter(c => !monthly || c.id !== 'none')
    .map(c => `<option value="${c.id}">${monthly
      ? (c.id === M.INCLUDED_CARE ? `${c.shortLabel} — included` : `${c.shortLabel} — +${qFmt(M.CARE_UPGRADE)}/mo`)
      : (c.id === 'none' ? 'None' : `${c.shortLabel} — ${qFmt(c.price)}/mo`)}</option>`)
    .join('');
  qCare.value = [...qCare.options].some(o => o.value === want) ? want : qCare.options[0].value;
}
renderCareSelect('none');

/* The final amount already has any discount off, so it's simply split */
const monthlyFromFinal = (q, finalAmount) => PRICING.monthlyFor(finalAmount, q.monthly.term, q.careId);

/* Pre-fills the quote calculator from an estimator-sourced lead's saved
   message (script.js builds that text in a consistent, parseable shape —
   see the estCtaBtn handler there). Best-effort: falls back to leaving
   whatever's already in the calculator if a field isn't found, rather
   than clobbering it with a wrong guess. */
function applyEstimatorMessageToQuote(message) {
  const pages     = message.match(/Pages:\s*(\d+)/);
  const revisions = message.match(/Rounds of changes:\s*(\d+)/);
  const urgency   = message.match(/Timeline:\s*(\d+)\s*week/);
  const features  = message.match(/Extra features:\s*(.+)/);
  const care      = message.match(/Care plan:\s*([^(\n]+)/);
  const pay       = message.match(/Payment:\s*(Monthly|Once-off)(?:\s+over\s+(\d+))?/i);

  // Estimates sent before monthly plans existed were all once-off
  setPay(pay && /monthly/i.test(pay[1]) ? 'monthly' : 'once', pay?.[2]);
  renderCareSelect(isMonthly() ? undefined : 'none');   // the Care plan line below overrides this

  if (pages)     document.getElementById('q-pages').value     = pages[1];
  if (revisions) document.getElementById('q-revisions').value = revisions[1];
  if (urgency)   document.getElementById('q-urgency').value   = urgency[1];

  if (features && features[1].trim() !== 'None selected') {
    const wanted = features[1].split(',').map(s => s.trim().toLowerCase());
    document.querySelectorAll('#q-features input').forEach(cb => {
      const label = PRICING.FEATURES.find(f => f.id === cb.value)?.label.toLowerCase();
      const on = wanted.includes(label);
      cb.checked = on;
      cb.closest('.quote-feature').classList.toggle('on', on);
    });
  }

  if (care) {
    const wanted = care[1].trim().toLowerCase();
    const plan = PRICING.CARE_PLANS.find(c => c.shortLabel.toLowerCase() === wanted);
    if (plan) renderCareSelect(plan.id);
  }
}

function readQuoteForm() {
  return {
    client:     document.getElementById('q-client').value.trim(),
    business:   document.getElementById('q-business').value.trim(),
    phone:      document.getElementById('q-phone').value.trim(),
    email:      document.getElementById('q-email').value.trim(),
    town:       document.getElementById('q-town').value.trim(),
    project:    document.getElementById('q-project').value.trim(),
    number:     document.getElementById('q-number').value.trim(),
    pages:      Number(document.getElementById('q-pages').value) || 1,
    revisions:  Number(document.getElementById('q-revisions').value) || 0,
    urgency:    Number(document.getElementById('q-urgency').value) || 4,
    featureIds: [...document.querySelectorAll('#q-features input:checked')].map(i => i.value),
    carePlanId: qCare.value,
    payMode:    isMonthly() ? 'monthly' : 'once',
    termMonths: isMonthly() ? Number(qPay.value) : null,
    firstTimeDiscount: document.getElementById('q-discount').checked,
  };
}

/* Why each add-on is on the quote, when it came from a growth report */
const reasonFor = featureId => quoteRec?.items.find(i => i.featureId === featureId)?.reason || '';

/* ── GROWTH REPORT → QUOTE ──
   Pick a saved Website Growth scan and the calculator is pre-filled with
   the pages and add-ons the scan says the site needs, each with a reason.
   Everything stays editable; prices still come only from pricing.js. */
const auditStore   = createStore(db);
const qReport      = document.getElementById('q-report');
const qReportUse   = document.getElementById('q-report-use');
const qRecs        = document.getElementById('q-recs');
let auditList      = [];
let quoteRec       = null;

async function loadAuditList() {
  try {
    auditList = await auditStore.list(50);
  } catch (err) {
    console.error('Could not load saved scans:', err);
    qReport.innerHTML = '<option value="">Couldn\'t load saved scans</option>';
    return;
  }
  const fmtDate = d => d ? d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'unknown date';
  qReport.innerHTML = auditList.length
    ? '<option value="">None (quote from scratch)</option>' + auditList.map(a =>
        `<option value="${escapeAttr(a.id)}">${escapeHtml(a.host || a.url || 'Unknown site')} · ${a.overall >= 0 ? a.overall + '/100' : '—'} · ${fmtDate(a.createdAt)}</option>`).join('')
    : '<option value="">No saved scans yet (run one in Website Growth)</option>';
}

qReport.addEventListener('change', () => {
  qReportUse.disabled = !qReport.value;
  if (!qReport.value && quoteRec) { quoteRec = null; qRecs.hidden = true; updateQuote(); }
});

qReportUse.addEventListener('click', async () => {
  const id = qReport.value;
  if (!id) return;
  qReportUse.disabled = true;
  qReportUse.textContent = 'Loading…';
  try {
    const report = await auditStore.load(id);
    quoteRec = recommendQuote(report);
    applyRecommendation(quoteRec);
  } catch (err) {
    console.error(err);
    qRecs.hidden = false;
    qRecs.innerHTML = `<p class="quote-recs-note">Couldn't load that scan: ${escapeHtml(err.message)}</p>`;
  } finally {
    qReportUse.disabled = !qReport.value;
    qReportUse.textContent = 'Use report';
  }
});

function applyRecommendation(rec) {
  document.getElementById('q-pages').value = rec.pages;
  const ticked = new Set(rec.items.filter(i => i.recommended).map(i => i.featureId));
  document.querySelectorAll('#q-features input').forEach(cb => {
    cb.checked = ticked.has(cb.value);
    cb.closest('.quote-feature').classList.toggle('on', cb.checked);
  });
  renderCareSelect(rec.carePlanId);
  const business = document.getElementById('q-business');
  if (!business.value.trim()) business.value = rec.host;
  const project = document.getElementById('q-project');
  if (!project.value.trim()) project.value = `Website rebuild: ${rec.host}`;
  finalTouched = false;
  renderRecommendation(rec);
  updateQuote();
}

function renderRecommendation(rec) {
  const li = i => `<li><span class="tag ${i.recommended ? 'rec' : 'opt'}">${i.recommended ? 'Added' : 'Optional'}</span>
    <span><strong>${escapeHtml(i.label)}</strong> ${qFmt(i.price)} <span class="why">· ${escapeHtml(i.reason)}</span></span></li>`;
  const care = PRICING.CARE_PLANS.find(c => c.id === rec.carePlanId);
  const monthly = isMonthly();
  const pkgPrice = rec.packagePrice ? ` (${qFmt(rec.packagePrice)})` : '';
  // Website Care is included while paying monthly, so only Business Care is worth calling out there
  const careNote = !care || care.id === 'none' || (monthly && care.id === PRICING.MONTHLY.INCLUDED_CARE) ? ''
    : monthly
      ? `<div class="quote-recs-sub">Care upgrade (optional)</div><p>${escapeHtml(care.shortLabel)} +${qFmt(PRICING.MONTHLY.CARE_UPGRADE)}/mo · <span class="why">${escapeHtml(rec.careReason)}</span></p>`
      : `<div class="quote-recs-sub">Care plan (optional)</div><p>${escapeHtml(care.shortLabel)} · <span class="why">${escapeHtml(rec.careReason)}</span></p>`;
  qRecs.innerHTML = `
    <div class="quote-recs-head">
      <strong>${escapeHtml(rec.host)}</strong>
      ${rec.overall != null ? `<span class="quote-recs-score ${tone(rec.overall)}">${rec.overall}/100</span>` : ''}
      <span class="quote-recs-meta">${rec.sitePages} page${rec.sitePages === 1 ? '' : 's'} found · closest package: ${escapeHtml(rec.packageHint)}${pkgPrice}</span>
    </div>
    ${rec.items.length ? `<div class="quote-recs-sub">Recommended add-ons</div><ul>${rec.items.map(li).join('')}</ul>` : '<p class="quote-recs-has">The scan found no missing add-ons.</p>'}
    ${careNote}
    ${rec.already.length ? `<p class="quote-recs-has">✓ Already on the site: ${rec.already.map(escapeHtml).join(', ')}</p>` : ''}
    ${rec.notes.map(n => `<p class="quote-recs-note">⚠ ${escapeHtml(n)}</p>`).join('')}
  `;
  qRecs.hidden = false;
}

/* When quoting a lead, pre-select a saved scan of their site if their
   email is on a business domain that matches one. */
const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|icloud|me|mweb|telkomsa|webmail|vodamail|aol|proton|protonmail)\./i;
function matchAuditForLead(lead) {
  const domain = (lead.email || '').split('@')[1]?.toLowerCase().trim();
  if (!domain || FREE_MAIL.test(domain)) return null;
  const bare = h => (h || '').toLowerCase().replace(/^www\./, '');
  return auditList.find(a => bare(a.host) === bare(domain)) || null;
}

function updateQuote() {
  const form = readQuoteForm();
  const q = PRICING.calculate(form);
  const monthly = q.payMode === 'monthly';

  /* Breakdown */
  const rows = [
    ['Website build (' + form.pages + ' page' + (form.pages === 1 ? '' : 's') + ')', qFmt(q.baseAmt), ''],
    ['Extra features (' + q.features.length + ')', qFmt(q.featureAmt), ''],
    ['Extra rounds of changes', qFmt(q.revAmt), ''],
    ['Rush fee' + (q.urgencyPct ? ` (+${Math.round(q.urgencyPct * 100)}%)` : ''), qFmt(q.urgencyAmt), ''],
  ];
  if (q.discount > 0) rows.push(['First-time client discount', '-' + qFmt(q.discount), 'discount']);
  if (monthly) rows.push([q.careLabel + (q.monthly.careUpgrade ? ' upgrade' : ''), q.monthly.careUpgrade ? `+${qFmt(q.monthly.careUpgrade)}/mo` : 'Included', 'care']);
  else if (q.carePrice > 0) rows.push([q.careLabel, qFmt(q.carePrice) + '/mo', 'care']);

  document.getElementById('q-breakdown').innerHTML = rows.map(([label, val, cls]) =>
    `<div class="quote-line ${cls}"><span>${label}</span><span>${val}</span></div>`
  ).join('');

  /* Final amount — auto-syncs until the admin types their own figure */
  if (!finalTouched) qFinal.value = q.low;
  qResetBtn.hidden = !finalTouched;
  const finalAmount = Number(qFinal.value) || 0;

  /* Monthly — follows the final amount until the admin types their own figure */
  const calcMonthly = monthlyFromFinal(q, finalAmount);
  if (!monthlyTouched) qMonthly.value = calcMonthly;
  qMonthlyReset.hidden = !monthlyTouched;
  const monthlyAmount = Number(qMonthly.value) || 0;
  document.getElementById('q-monthly-row').hidden = !monthly;
  document.getElementById('q-final-label').textContent = monthly ? 'Website price (split over the months)' : 'Quote this amount';

  document.getElementById('q-range').textContent = monthly
    ? `Calculated: ${qFmt(calcMonthly)}/mo × ${q.monthly.term} months` + (monthlyTouched ? ' (custom monthly in use)' : '')
    : `Calculated range: ${qFmt(q.low)} – ${qFmt(q.high)}` + (finalTouched ? ' (custom amount in use)' : '');

  renderQuoteDoc(form, q, finalAmount, monthlyAmount);
  document.querySelector('#q-sticky .qs-label').textContent = monthly ? 'Monthly' : 'Quote total';
  document.getElementById('q-sticky-total').textContent = monthly ? `${qFmt(monthlyAmount)}/mo` : qFmt(finalAmount);
}

/* "R499/mo" or "R5,999", for saved-quote lists and lead cards */
const quoteAmountText = sq => sq.payMode === 'monthly' ? `${qFmt(sq.monthlyAmount || 0)}/mo × ${sq.termMonths || 12}` : qFmt(sq.finalAmount);

/* ── QUOTE DOCUMENT ──
   The branded A4 quote designed in Claude Design / Canva, filled in live from
   the calculator. Every number comes from the same calculation as the
   breakdown, so the document can't disagree with it. */
const qDoc     = document.getElementById('q-doc');
const qDocWrap = document.getElementById('q-doc-wrap');

/* Today as YYYY-MM-DD in the viewer's own timezone (toISOString would be UTC) */
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
let quoteDateISO = todayISO();   // the date printed on the quote; fixed once a quote is saved

function renderQuoteDoc(form, q, finalAmount, monthlyAmount) {
  const B = PRICING.BUSINESS;
  const monthly = q.payMode === 'monthly';
  const term = q.monthly.term;
  const e = escapeHtml;
  const dateFmt = d => d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' });
  const today = new Date(quoteDateISO + 'T12:00:00');
  const validUntil = new Date(today.getTime() + PRICING.QUOTE_VALID_DAYS * 86400000);
  const weeks = `${form.urgency} week${form.urgency === 1 ? '' : 's'}`;

  /* Line items: [title, note, qty, rate, amount, extra class] */
  const items = [];
  const perPage = q.baseAmt === form.pages * PRICING.BASE_PER_PAGE;
  items.push([`${form.pages}-page website`,
    `Responsive, mobile-friendly design · basic SEO setup · ${PRICING.FREE_REVISIONS} rounds of changes included`,
    perPage ? form.pages : 1, qFmt(perPage ? PRICING.BASE_PER_PAGE : q.baseAmt), qFmt(q.baseAmt)]);
  q.features.forEach(f => items.push([f.label, reasonFor(f.id) || f.desc, 1, qFmt(f.price), qFmt(f.price)]));
  const extraRounds = Math.max(0, form.revisions - PRICING.FREE_REVISIONS);
  if (extraRounds) items.push(['Extra rounds of changes', 'Beyond the rounds included above', extraRounds, qFmt(PRICING.REV_COST), qFmt(q.revAmt)]);
  if (q.urgencyAmt > 0) items.push(['Faster delivery', `Delivered in around ${weeks} (+${Math.round(q.urgencyPct * 100)}%)`, 1, qFmt(q.urgencyAmt), qFmt(q.urgencyAmt)]);
  if (q.discount > 0) items.push(['First-time client discount', '', 1, '-' + qFmt(q.discount), '-' + qFmt(q.discount), 'qd-neg']);
  const adjust = finalAmount - q.low;
  if (adjust !== 0) items.push(['Price adjustment', '', 1, (adjust < 0 ? '-' : '') + qFmt(Math.abs(adjust)), (adjust < 0 ? '-' : '') + qFmt(Math.abs(adjust)), adjust < 0 ? 'qd-neg' : '']);
  const care = PRICING.CARE_PLANS.find(c => c.id === q.careId);
  if (monthly) {
    const up = q.monthly.careUpgrade;
    items.push([`${care.shortLabel} <span>(${up ? 'upgrade, while you pay' : 'included while you pay'})</span>`, care.desc, 1,
      up ? `+${qFmt(up)} / mo` : 'Included', up ? `+${qFmt(up)} / mo` : 'Included', '', true]);
  } else if (q.carePrice > 0) {
    items.push([`${care.shortLabel} plan <span>(optional, monthly)</span>`, care.desc, 1, `${qFmt(q.carePrice)} / mo`, `${qFmt(q.carePrice)} / mo`, '', true]);
  }

  // A calculated payment is rounded up, so the last one is reduced to land on
  // the exact total; a payment typed by hand is taken as is.
  const up = q.monthly.careUpgrade;
  const termTotal = monthlyTouched ? monthlyAmount * term : finalAmount + up * term;
  const lastPayment = termTotal - monthlyAmount * (term - 1);
  const totals = monthly ? `
        <div class="qd-kv"><span>Website price</span><span>${qFmt(finalAmount)}</span></div>
        ${up ? `<div class="qd-kv"><span>${e(care.shortLabel)} (${term} × ${qFmt(up)})</span><span>${qFmt(up * term)}</span></div>` : ''}
        <div class="qd-kv"><span>Total over ${term} months</span><span>${qFmt(termTotal)}</span></div>
        <div class="qd-grand"><span>${term} payments of</span><span>${qFmt(monthlyAmount)}</span></div>
        <div class="qd-note">${lastPayment !== monthlyAmount ? `The last payment is ${qFmt(lastPayment)}. ` : ''}Hosting &amp; ${e(care.shortLabel)} included while you pay. After the last payment the site is yours and the payments stop.</div>`
    : `
        ${q.carePrice > 0 ? `<div class="qd-kv"><span>Monthly, from launch (optional)</span><span>${qFmt(q.carePrice)} / mo</span></div>` : ''}
        <div class="qd-grand"><span>Once-off total</span><span>${qFmt(finalAmount)}</span></div>`;

  const terms = monthly ? `
          <div>No deposit or setup fee.</div>
          <div>First payment is due when the site goes live, then monthly on the same date.</div>
          <div>${term} monthly payments, then the site is yours. You can settle the balance early at no extra cost.</div>
          <div>Hosting and care after the last payment are optional: ${PRICING.CARE_PLANS.filter(c => c.id !== 'none').map(c => `${c.shortLabel} ${qFmt(c.price)}/mo`).join(' or ')}, or host it elsewhere.</div>
          <div>Rounds of changes are included as listed above.</div>
          <div>Prices are in South African Rand (ZAR).</div>`
    : `
          <div>No deposit needed.</div>
          <div>Full payment is due within 7 days of the site going live.</div>
          <div>Rounds of changes are included as listed above.</div>
          <div>Prices are in South African Rand (ZAR).</div>`;

  const row = ([title, note, qty, rate, amount, cls = '', rawTitle = false]) => `
    <tr class="${cls}">
      <td><div class="qd-item">${rawTitle ? title : e(title)}</div>${note ? `<div class="qd-desc">${e(note)}</div>` : ''}</td>
      <td>${qty}</td><td>${rate}</td><td>${amount}</td>
    </tr>`;

  const contactLine = [form.email, form.phone].filter(Boolean).map(e).join(' · ');
  const check = quoteRec && quoteRec.findings.length ? `
    <div class="qd-check">
      <div class="qd-check-head"><span class="qd-label">Website check: ${e(quoteRec.host)}</span>
        ${quoteRec.overall != null ? `<span class="qd-check-score">${quoteRec.overall}/100</span>` : ''}</div>
      <div class="qd-muted">What's holding the current site back:</div>
      <ul>${quoteRec.findings.slice(0, 3).map(f => `<li>${e(f.problem)}</li>`).join('')}</ul>
    </div>` : '';

  const bank = B.bank || {};
  const hasBank = bank.bank || bank.accountName || bank.accountNumber;
  const ref = e(form.number || '');
  const payment = hasBank ? `
      <div class="qd-kv"><span>Bank</span><span>${e(bank.bank)}</span></div>
      <div class="qd-kv"><span>Account name</span><span>${e(bank.accountName)}</span></div>
      <div class="qd-kv"><span>Account number</span><span>${e(bank.accountNumber)}</span></div>
      <div class="qd-kv"><span>Branch code</span><span>${e(bank.branchCode)}</span></div>
      <div class="qd-kv"><span>Reference</span><span>${ref}</span></div>`
    : `<div>Payment is by EFT.</div><div class="qd-muted">Banking details are sent once you accept this quote${ref ? `. Please use <strong>${ref}</strong> as your reference` : ''}.</div>`;

  qDoc.innerHTML = `
    <header class="qd-top">
      <div class="qd-brand">
        <img src="quote-logo.png" alt="${e(B.name)}">
        <div class="qd-tagline">Websites That Elevate Your Business</div>
      </div>
      <div class="qd-title"><strong>QUOTE</strong>${form.number ? `<div class="qd-no">No. ${e(form.number)}</div>` : ''}</div>
    </header>
    <div class="qd-bar"></div>
    <div class="qd-body">
      <div class="qd-cols">
        <div class="qd-stack">
          <div class="qd-label">Prepared for</div>
          <div class="qd-client">${e(form.client || form.business || 'Client')}</div>
          ${form.client && form.business ? `<div>${e(form.business)}</div>` : ''}
          ${contactLine ? `<div class="qd-muted">${contactLine}</div>` : ''}
          ${form.town ? `<div class="qd-muted">${e(form.town)}</div>` : ''}
        </div>
        <div class="qd-stack loose">
          <div class="qd-kv ruled"><span>Quote date</span><span>${dateFmt(today)}</span></div>
          <div class="qd-kv ruled"><span>Valid until</span><span>${dateFmt(validUntil)}</span></div>
          <div class="qd-kv ruled"><span>Project</span><span>${e(form.project || 'Website design & build')}</span></div>
          <div class="qd-kv"><span>Estimated timeline</span><span style="font-weight:600">${weeks}</span></div>
        </div>
      </div>
      ${check}
      <table class="qd-table">
        <thead><tr><th>Description</th><th style="width:48px">Qty</th><th style="width:96px">Rate</th><th style="width:104px">Amount</th></tr></thead>
        <tbody>${items.map(row).join('')}</tbody>
      </table>
      <div class="qd-totals"><div>${totals}
      </div></div>
      <div class="qd-cols qd-terms">
        <div class="qd-stack loose">
          <div class="qd-label">Terms</div>${terms}
          <div class="qd-muted">Timelines depend on content and feedback being supplied on time.</div>
        </div>
        <div class="qd-stack loose">
          <div class="qd-label">Payment details</div>
          ${payment}
        </div>
      </div>
      <footer class="qd-foot">
        <div class="qd-cols qd-sign"><div>Client signature (accepted)</div><div>Date</div></div>
        <div class="qd-contact">
          <span>${e(B.website.replace(/^www\./, ''))}</span><span>${e(B.email)}</span><span>${e(B.phone)}</span><span>${e(B.social || '')}</span>
        </div>
      </footer>
    </div>`;
  fitQuoteDoc();
}

/* Scale the 794px-wide page down to whatever width the panel has */
const PHONE_LARGE_SCALE = 0.85;
function fitQuoteDoc() {
  const w = qDocWrap.clientWidth;
  if (!w) return;
  const fit = Math.min(1, w / 794);
  // Enlarged on a narrow screen: keep text readable and let the page be swiped sideways.
  const scale = docIsLarge() && w < 794 ? Math.max(fit, PHONE_LARGE_SCALE) : fit;
  const pan = scale > fit + 0.001;
  qDocWrap.classList.toggle('pan', pan);
  document.getElementById('q-doc-hint').hidden = !pan;
  qDoc.style.transform = `scale(${scale})`;
  qDocWrap.style.height = `${qDoc.offsetHeight * scale + (pan ? 16 : 0)}px`;
}
const docObserver = new ResizeObserver(fitQuoteDoc);
docObserver.observe(qDocWrap);
docObserver.observe(qDoc);

/* The preview starts small to save room; Enlarge shows it at full size.
   Printing always uses the full A4 layout either way. */
const qSize = document.getElementById('q-size');
function setDocSize(large) {
  qDocWrap.classList.toggle('compact', !large);
  qSize.textContent = large ? 'Make smaller' : 'Enlarge';
  qSize.setAttribute('aria-pressed', String(large));
  try { localStorage.setItem('ewd_quote_doc_large', large ? '1' : '0'); } catch { /* preference only */ }
  fitQuoteDoc();
}
const docIsLarge = () => !qDocWrap.classList.contains('compact');
qSize.addEventListener('click', () => setDocSize(!docIsLarge()));
qDocWrap.addEventListener('click', () => { if (!docIsLarge()) setDocSize(true); });
setDocSize((() => { try { return localStorage.getItem('ewd_quote_doc_large') === '1'; } catch { return false; } })());

/* Any input change recalculates */
['q-client', 'q-business', 'q-phone', 'q-email', 'q-town', 'q-project', 'q-number', 'q-pages', 'q-revisions', 'q-urgency', 'q-care', 'q-discount'].forEach(id => {
  const el = document.getElementById(id);
  el.addEventListener('input', updateQuote);
  el.addEventListener('change', updateQuote);
});
document.querySelectorAll('#q-features input').forEach(cb => {
  cb.addEventListener('change', () => {
    cb.closest('.quote-feature').classList.toggle('on', cb.checked);
    updateQuote();
  });
});
qFinal.addEventListener('input', () => { finalTouched = true; updateQuote(); });
qResetBtn.addEventListener('click', () => { finalTouched = false; updateQuote(); });
qMonthly.addEventListener('input', () => { monthlyTouched = true; updateQuote(); });
qMonthlyReset.addEventListener('click', () => { monthlyTouched = false; updateQuote(); });
qPay.addEventListener('change', () => {
  // The included plan isn't something the client chose, so it doesn't carry over to once-off
  const care = qCare.value;
  renderCareSelect(!isMonthly() && care === PRICING.MONTHLY.INCLUDED_CARE ? 'none' : care);
  if (quoteRec) renderRecommendation(quoteRec);
  updateQuote();
});

document.getElementById('q-print').addEventListener('click', () => window.print());

/* Printing (button or Ctrl+P): name the PDF after the quote, and shrink a
   long quote just enough to keep it on one A4 page. */
let titleBeforePrint = null;
window.addEventListener('beforeprint', () => {
  const form = readQuoteForm();
  titleBeforePrint = document.title;
  document.title = ['Elevate Quote', form.number, form.business || form.client].filter(Boolean).join(' - ');
  const h = qDoc.offsetHeight;
  if (h > 1123 && h < 1123 * 1.35) qDoc.style.zoom = String(1122 / h);
});
window.addEventListener('afterprint', () => {
  if (titleBeforePrint) document.title = titleBeforePrint;
  qDoc.style.zoom = '';
});

/* ══════════════════════════════════════════
   SAVED QUOTES
   Each quote is stored in Firestore ("quotes", admin-only) with a status
   of Draft / Sent / Accepted / Declined and, when it came from a lead, a
   link back to that lead. Marking one Accepted marks the lead Won at the
   quote's total, so Revenue Won stays correct without retyping amounts.
   The agreed total is saved as typed, so reopening a quote later can't
   change its price even if pricing.js changes.
══════════════════════════════════════════ */
const qSave      = document.getElementById('q-save');
const qSave2     = document.getElementById('q-save2');
const setSaveDisabled = v => { qSave.disabled = v; qSave2.disabled = v; };
const qStatus    = document.getElementById('q-status');
const qNumber    = document.getElementById('q-number');
const qSaveMsg   = document.getElementById('q-save-msg');
const qDocLabel  = document.getElementById('q-doc-label');
const qSavedList = document.getElementById('q-saved-list');
let allQuotes      = [];
let quotesUnsub    = null;
let quotesLoaded   = false;
let currentQuoteId = null;   // null = a new quote that hasn't been saved yet
let quoteLeadId    = '';     // lead this quote is for, if any
let openToken      = 0;      // bumped whenever the form is replaced, so a slow report load can't land on the wrong quote
let numberEdited   = false;  // true once the number is typed by hand or belongs to a saved quote

function loadQuotes() {
  if (quotesUnsub) quotesUnsub();
  quotesUnsub = onSnapshot(collection(db, 'quotes'), snap => {
    allQuotes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    allQuotes.sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
    quotesLoaded = true;
    setSaveDisabled(false);
    if (!currentQuoteId && !numberEdited) { qNumber.value = nextQuoteNumber(); updateQuote(); }
    renderSavedQuotes();
    renderLeads(); // lead cards show their latest quote
  }, err => {
    console.error('Could not load quotes:', err);
    qSavedList.innerHTML = `<p class="quote-saved-empty">Couldn't load saved quotes: ${escapeHtml(err.message)}</p>`;
  });
}
function stopQuotes() {
  if (quotesUnsub) { quotesUnsub(); quotesUnsub = null; }
  allQuotes = []; quotesLoaded = false; currentQuoteId = null; quoteLeadId = ''; numberEdited = false;
  setSaveDisabled(true);
}

/* EWD-0001, EWD-0002, … one past the highest number used so far */
function nextQuoteNumber() {
  const max = allQuotes.reduce((m, q) => {
    const n = /^EWD-(\d+)$/.exec(q.number || '');
    return n ? Math.max(m, Number(n[1])) : m;
  }, 0);
  return 'EWD-' + String(max + 1).padStart(4, '0');
}
const latestQuoteForLead = leadId => allQuotes.find(q => q.leadId === leadId) || null;

qNumber.addEventListener('input', () => { numberEdited = true; });
qStatus.addEventListener('change', () => { qSaveMsg.hidden = true; });

let saveMsgTimer;
function showSaveMsg(text, isError = false) {
  qSaveMsg.textContent = text;
  qSaveMsg.classList.toggle('error', isError);
  qSaveMsg.hidden = false;
  const r = qSaveMsg.getBoundingClientRect();
  if (r.bottom < 0 || r.top > window.innerHeight) showToast(isError ? 'Not saved' : 'Quote saved ✓', text);
  clearTimeout(saveMsgTimer);
  saveMsgTimer = setTimeout(() => { qSaveMsg.hidden = true; }, 8000);
}
function updateDocLabel() {
  qDocLabel.textContent = currentQuoteId ? 'Quote document · saved' : 'Quote document · not saved yet';
}

/* Back to a blank quote with the standard starting values */
function resetQuoteForm() {
  ['q-client', 'q-business', 'q-phone', 'q-email', 'q-town', 'q-project'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('q-pages').value = 3;
  document.getElementById('q-revisions').value = PRICING.FREE_REVISIONS;
  document.getElementById('q-urgency').value = 4;
  document.querySelectorAll('#q-features input').forEach(cb => { cb.checked = false; cb.closest('.quote-feature').classList.remove('on'); });
  setPay('once');
  renderCareSelect('none');
  document.getElementById('q-discount').checked = false;
  currentQuoteId = null; quoteLeadId = ''; numberEdited = false; finalTouched = false; monthlyTouched = false; openToken++;
  quoteDateISO = todayISO();
  qStatus.value = 'Draft';
  qNumber.value = quotesLoaded ? nextQuoteNumber() : '';
  quoteRec = null; qRecs.hidden = true; qReport.value = ''; qReportUse.disabled = true;
  qSaveMsg.hidden = true;
  updateDocLabel();
  updateQuote();
  renderSavedQuotes();
}

function openQuote(sq) {
  const token = ++openToken;
  const set = (id, v) => { document.getElementById(id).value = v ?? ''; };
  set('q-client', sq.client); set('q-business', sq.business); set('q-phone', sq.phone); set('q-email', sq.email);
  set('q-town', sq.town); set('q-project', sq.project); set('q-pages', sq.pages); set('q-revisions', sq.revisions);
  set('q-urgency', sq.urgency);
  setPay(sq.payMode, sq.termMonths);   // quotes saved before monthly plans were all once-off
  renderCareSelect(sq.carePlanId || 'none');
  document.getElementById('q-discount').checked = !!sq.firstTimeDiscount;
  const picked = new Set(sq.featureIds || []);
  document.querySelectorAll('#q-features input').forEach(cb => {
    cb.checked = picked.has(cb.value);
    cb.closest('.quote-feature').classList.toggle('on', cb.checked);
  });
  currentQuoteId = sq.id; quoteLeadId = sq.leadId || ''; numberEdited = true;
  quoteDateISO = sq.quoteDate || todayISO();
  qNumber.value = sq.number;
  qStatus.value = sq.status;
  quoteRec = null; qRecs.hidden = true; qReport.value = ''; qReportUse.disabled = true;

  // Keep the agreed total (and monthly) exactly as saved, even if prices have changed since.
  const calc = PRICING.calculate(readQuoteForm());
  finalTouched = sq.finalAmount !== calc.low;
  qFinal.value = sq.finalAmount;
  monthlyTouched = sq.payMode === 'monthly' && sq.monthlyAmount !== monthlyFromFinal(calc, sq.finalAmount);
  if (monthlyTouched) qMonthly.value = sq.monthlyAmount;
  qSaveMsg.hidden = true;
  updateDocLabel();
  updateQuote();
  renderSavedQuotes();

  if (sq.reportId) {
    auditStore.load(sq.reportId).then(report => {
      if (token !== openToken) return;   // moved on to another quote meanwhile
      quoteRec = recommendQuote(report);
      qReport.value = sq.reportId; qReportUse.disabled = false;
      renderRecommendation(quoteRec);
      updateQuote();
    }).catch(() => { /* the scan was deleted; the quote itself is unaffected */ });
  }
}

async function saveQuote() {
  if (!quotesLoaded) return;
  const form = readQuoteForm();
  const number = form.number || nextQuoteNumber();
  if (allQuotes.some(x => x.number === number && x.id !== currentQuoteId)) {
    showSaveMsg(`Quote number ${number} is already used by another quote. Change it and save again.`, true);
    return;
  }
  const finalAmount = Number(qFinal.value) || 0;
  const monthlyAmount = form.payMode === 'monthly' ? Number(qMonthly.value) || 0 : null;
  const status = qStatus.value;
  const data = {
    number, status, leadId: quoteLeadId,
    client: form.client, business: form.business, email: form.email, phone: form.phone, town: form.town, project: form.project,
    quoteDate: quoteDateISO,
    pages: form.pages, revisions: form.revisions, urgency: form.urgency,
    featureIds: form.featureIds, carePlanId: form.carePlanId, firstTimeDiscount: form.firstTimeDiscount,
    payMode: form.payMode, termMonths: form.termMonths, finalAmount, monthlyAmount,
    reportId: quoteRec ? qReport.value : '', reportHost: quoteRec ? quoteRec.host : '',
  };

  setSaveDisabled(true);
  try {
    if (currentQuoteId) {
      await updateDoc(doc(db, 'quotes', currentQuoteId), { ...data, updatedAt: serverTimestamp() });
    } else {
      const ref = await addDoc(collection(db, 'quotes'), { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      currentQuoteId = ref.id;
    }
    qNumber.value = number; numberEdited = true;
    updateDocLabel();
    updateQuote();
    renderSavedQuotes();

    let msg = `Saved ${number}.`;
    if (status === 'Accepted') {
      const lead = quoteLeadId && allLeads.find(l => l.id === quoteLeadId);
      if (lead) {
        if (lead.status !== 'Won' || lead.dealValue !== finalAmount) {
          await updateDoc(doc(db, 'leads', lead.id), { status: 'Won', dealValue: finalAmount });
        }
        msg += ` ${lead.name || 'The lead'} is marked Won at ${qFmt(finalAmount)}.`;
      } else {
        msg += ' No lead is linked to this quote, so Revenue Won was not changed.';
      }
    }
    showSaveMsg(msg);
  } catch (err) {
    console.error('Saving quote failed:', err);
    showSaveMsg(`Couldn't save: ${err.message}`, true);
  } finally {
    setSaveDisabled(!quotesLoaded);
  }
}
qSave.addEventListener('click', saveQuote);
qSave2.addEventListener('click', saveQuote);
document.getElementById('q-jump').addEventListener('click', () =>
  document.querySelector('.quote-doc-section').scrollIntoView({ behavior: 'smooth', block: 'start' }));
// Ctrl/Cmd+S saves the quote while the calculator is open
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !dashView.hidden && !quoteBody.hidden) {
    e.preventDefault();
    saveQuote();
  }
});
document.getElementById('q-new').addEventListener('click', resetQuoteForm);

function renderSavedQuotes() {
  if (!allQuotes.length) {
    qSavedList.innerHTML = '<p class="quote-saved-empty">No saved quotes yet. Build one above and click Save quote.</p>';
    return;
  }
  const fmtDate = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  qSavedList.innerHTML = allQuotes.map(q => `
    <div class="saved-quote ${q.id === currentQuoteId ? 'open' : ''}" data-id="${escapeAttr(q.id)}">
      <div><strong>${escapeHtml(q.number)}</strong><span class="sq-status ${escapeAttr(q.status)}">${escapeHtml(q.status)}</span></div>
      <div class="sq-meta">${escapeHtml([q.business, q.client].filter(Boolean).join(' · ') || 'No name')} · ${fmtDate(q.quoteDate)}</div>
      <div class="sq-amount">${quoteAmountText(q)}</div>
      <div class="sq-actions">
        <button type="button" data-act="open">Open</button>
        <button type="button" data-act="dup">Duplicate</button>
        <button type="button" data-act="del">Delete</button>
      </div>
    </div>`).join('');
}
qSavedList.addEventListener('click', async e => {
  const btn = e.target.closest('button[data-act]');
  const sq = btn && allQuotes.find(q => q.id === btn.closest('.saved-quote').dataset.id);
  if (!sq) return;
  if (btn.dataset.act === 'open') {
    openQuote(sq);
    qDocWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (btn.dataset.act === 'dup') {
    // A fresh Draft with the same contents (and lead), under the next number.
    openQuote(sq);
    currentQuoteId = null; numberEdited = false; quoteDateISO = todayISO();
    qNumber.value = nextQuoteNumber(); qStatus.value = 'Draft';
    updateDocLabel(); updateQuote(); renderSavedQuotes();
    showSaveMsg(`Copied from ${sq.number}. Save it to keep it as a new quote.`);
    qDocWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (btn.dataset.act === 'del') {
    const ok = await showConfirm(`Delete quote ${sq.number}? This can't be undone. (If the lead was already marked Won from it, the lead stays Won.)`);
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'quotes', sq.id));
      if (currentQuoteId === sq.id) resetQuoteForm();
    } catch (err) { showSaveMsg(`Couldn't delete: ${err.message}`, true); }
  }
});

updateDocLabel();
updateQuote();

function renderStats() {
  const now = new Date();
  const weekAgo  = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const toDate = l => l.createdAt?.seconds ? new Date(l.createdAt.seconds * 1000) : null;

  document.getElementById('stat-total').textContent = allLeads.length;
  document.getElementById('stat-week').textContent  = allLeads.filter(l => { const d = toDate(l); return d && d >= weekAgo; }).length;
  document.getElementById('stat-month').textContent = allLeads.filter(l => { const d = toDate(l); return d && d >= monthAgo; }).length;

  const counts = {};
  allLeads.forEach(l => {
    const pkg = (l.package || 'Not specified').split(' — ')[0];
    counts[pkg] = (counts[pkg] || 0) + 1;
  });
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  document.getElementById('stat-top-package').textContent = top ? top[0] : '—';

  const revenue = allLeads
    .filter(l => l.status === 'Won')
    .reduce((sum, l) => sum + (l.dealValue || 0), 0);
  document.getElementById('stat-revenue').textContent = qFmt(revenue);
}

function renderLeads() {
  const list       = document.getElementById('leads-list');
  const emptyState = document.getElementById('empty-state');
  const search     = document.getElementById('search-input').value.trim().toLowerCase();
  const statusF    = document.getElementById('status-filter').value;
  const sortBy     = document.getElementById('sort-select').value;

  const filtered = allLeads.filter(l => {
    const status = l.status || 'New';
    if (statusF && status !== statusF) return false;
    if (!search) return true;
    const hay = `${l.name || ''} ${l.email || ''} ${l.message || ''}`.toLowerCase();
    return hay.includes(search);
  });

  const bySeconds = l => l.createdAt?.seconds || 0;
  switch (sortBy) {
    case 'oldest': filtered.sort((a, b) => bySeconds(a) - bySeconds(b)); break;
    case 'value':  filtered.sort((a, b) => (b.dealValue || 0) - (a.dealValue || 0)); break;
    case 'name':   filtered.sort((a, b) => (a.name || '').localeCompare(b.name || '')); break;
    default:       filtered.sort((a, b) => bySeconds(b) - bySeconds(a)); // newest
  }

  list.querySelectorAll('.lead-card').forEach(el => el.remove());

  if (filtered.length === 0) {
    emptyState.textContent = allLeads.length === 0
      ? 'No leads yet — they\'ll appear here as soon as someone submits the contact form.'
      : 'No leads match your search/filter.';
    emptyState.style.display = 'block';
    return;
  }
  emptyState.style.display = 'none';

  filtered.forEach(lead => list.appendChild(buildLeadCard(lead)));
}

/* ── CONFIRMATION MODAL (replaces native confirm()) ──
   Reusable for any future destructive action, not just lead deletion. */
const confirmOverlay    = document.getElementById('confirm-overlay');
const confirmMessage    = document.getElementById('confirm-message');
const confirmOkBtn      = document.getElementById('confirm-ok-btn');
const confirmCancelBtn  = document.getElementById('confirm-cancel-btn');
let confirmResolve = null;

function showConfirm(message) {
  return new Promise(resolve => {
    confirmResolve = resolve;
    confirmMessage.textContent = message;
    confirmOverlay.classList.add('open');
    confirmOkBtn.focus();
  });
}
function closeConfirm(result) {
  confirmOverlay.classList.remove('open');
  if (confirmResolve) { confirmResolve(result); confirmResolve = null; }
}
confirmOkBtn.addEventListener('click', () => closeConfirm(true));
confirmCancelBtn.addEventListener('click', () => closeConfirm(false));
confirmOverlay.addEventListener('click', e => { if (e.target === confirmOverlay) closeConfirm(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && confirmOverlay.classList.contains('open')) closeConfirm(false);
});

function buildLeadCard(lead) {
  const card = document.createElement('div');
  const isNew = (lead.createdAt?.seconds || 0) * 1000 > lastSeenAt;
  card.className = 'lead-card' + (isNew ? ' is-new' : '');

  const date = lead.createdAt?.seconds
    ? new Date(lead.createdAt.seconds * 1000).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })
    : 'Unknown date';

  const status = lead.status || 'New';

  card.innerHTML = `
    <div class="lead-top">
      <div>
        <div class="lead-name">${escapeHtml(lead.name || 'Unnamed')}${isNew ? '<span class="lead-new-tag">NEW</span>' : ''}</div>
        <div class="lead-meta">
          <a href="mailto:${escapeAttr(lead.email || '')}">${escapeHtml(lead.email || 'No email')}</a>
          ${lead.phone ? ' · <a href="tel:' + escapeAttr(lead.phone) + '">' + escapeHtml(lead.phone) + '</a>' : ''}
        </div>
        ${lead.package ? '<div class="lead-package">' + escapeHtml(lead.package) + '</div>' : ''}
        ${(() => { const sq = latestQuoteForLead(lead.id); return sq ? `<div class="lead-quote-tag">🧾 ${escapeHtml(sq.number)} · ${quoteAmountText(sq)}<span class="sq-status ${escapeAttr(sq.status)}">${escapeHtml(sq.status)}</span></div>` : ''; })()}
        ${(lead.utm_source || lead.utm_medium || lead.utm_campaign) ? '<div class="lead-utm">🔗 ' + escapeHtml(lead.utm_source || '—') + ' · ' + escapeHtml(lead.utm_medium || '—') + ' · ' + escapeHtml(lead.utm_campaign || '—') + '</div>' : ''}
      </div>
      <div>
        <div class="lead-date">${date}</div>
        ${lead.dealValue != null ? `<button type="button" class="lead-value-badge" title="Click to edit deal value">💰 ${qFmt(lead.dealValue)}</button>` : ''}
      </div>
    </div>
    <div class="lead-message">${escapeHtml(lead.message || '')}</div>
    <div class="lead-controls">
      <select class="lead-status" data-status="${status}">
        <option value="New" ${status === 'New' ? 'selected' : ''}>New</option>
        <option value="Contacted" ${status === 'Contacted' ? 'selected' : ''}>Contacted</option>
        <option value="Won" ${status === 'Won' ? 'selected' : ''}>Won</option>
        <option value="Lost" ${status === 'Lost' ? 'selected' : ''}>Lost</option>
      </select>
      <input type="text" class="lead-notes" placeholder="Private notes..." value="${escapeAttr(lead.notes || '')}">
      <span class="save-hint">Saved ✓</span>
      <button class="lead-payment-btn">🧮 Quote</button>
      <button class="lead-delete">Delete</button>
    </div>
  `;

  const statusSel  = card.querySelector('.lead-status');
  const notesInput = card.querySelector('.lead-notes');
  const saveHint   = card.querySelector('.save-hint');
  const deleteBtn  = card.querySelector('.lead-delete');
  const quoteBtn   = card.querySelector('.lead-payment-btn');
  const valueBadge = card.querySelector('.lead-value-badge');

  statusSel.addEventListener('change', async () => {
    const newStatus = statusSel.value;
    const updates = { status: newStatus };

    // Moving to Won and no deal value recorded yet — ask for one, so
    // "Revenue Won" actually means something. Declining just skips it;
    // the badge/prompt can always be added later via the value badge.
    if (newStatus === 'Won' && lead.dealValue == null) {
      const raw = prompt(`Deal value for "${lead.name || 'this lead'}" (Rand, numbers only — leave blank to skip):`);
      const val = Number(raw);
      if (raw && !Number.isNaN(val) && val >= 0) updates.dealValue = val;
    }

    statusSel.dataset.status = newStatus;
    Object.assign(lead, updates);
    await updateDoc(doc(db, 'leads', lead.id), updates);
    flashSaved(saveHint);
    renderStats();
    if ('dealValue' in updates) renderLeads(); // redraw this card with its new value badge
  });

  if (valueBadge) {
    valueBadge.addEventListener('click', async () => {
      const raw = prompt(`Update deal value for "${lead.name || 'this lead'}" (Rand):`, String(lead.dealValue));
      if (raw === null) return;
      const val = Number(raw);
      if (Number.isNaN(val) || val < 0) { alert('Please enter a valid amount.'); return; }
      lead.dealValue = val;
      await updateDoc(doc(db, 'leads', lead.id), { dealValue: val });
      flashSaved(saveHint);
      renderStats();
      renderLeads();
    });
  }

  quoteBtn.addEventListener('click', () => {
    quoteBody.hidden = false;
    quoteChevron.classList.add('open');
    quoteToggle.setAttribute('aria-expanded', 'true');

    // A lead that already has a quote reopens its latest one; use
    // "Duplicate" in Saved quotes to make a revised copy.
    const existing = latestQuoteForLead(lead.id);
    if (existing) {
      openQuote(existing);
      quoteToggle.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    resetQuoteForm();
    quoteLeadId = lead.id;
    document.getElementById('q-client').value = lead.name || '';
    document.getElementById('q-phone').value  = lead.phone || '';
    document.getElementById('q-email').value  = lead.email || '';

    // Offer this lead's own scan if one matches their email domain, ready
    // to apply with "Use report".
    const match = matchAuditForLead(lead);
    qReport.value = match ? match.id : '';
    qReportUse.disabled = !match;

    if (lead.source === 'website_estimator') applyEstimatorMessageToQuote(lead.message || '');
    updateQuote();

    quoteToggle.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  let notesTimer;
  notesInput.addEventListener('input', () => {
    clearTimeout(notesTimer);
    notesTimer = setTimeout(async () => {
      lead.notes = notesInput.value;
      await updateDoc(doc(db, 'leads', lead.id), { notes: notesInput.value });
      flashSaved(saveHint);
    }, 700);
  });

  deleteBtn.addEventListener('click', async () => {
    const ok = await showConfirm(`Delete the lead from "${lead.name || 'this contact'}"? This can't be undone.`);
    if (!ok) return;
    await deleteDoc(doc(db, 'leads', lead.id));
    allLeads = allLeads.filter(l => l.id !== lead.id);
    renderStats();
    renderLeads();
  });

  return card;
}

function flashSaved(el) {
  el.classList.add('show');
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => el.classList.remove('show'), 1500);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
function escapeAttr(str) {
  // Full attribute-value encoding, not just quotes — a lead's name/email/
  // phone/notes are visitor-supplied and only checked for type/length by
  // Firestore rules, never for content, so this is a real XSS boundary,
  // not a formality. & must be encoded first so the later replacements
  // don't get double-escaped.
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

document.getElementById('search-input').addEventListener('input', renderLeads);
document.getElementById('status-filter').addEventListener('change', renderLeads);
document.getElementById('sort-select').addEventListener('change', renderLeads);
document.getElementById('refresh-btn').addEventListener('click', loadLeads);

/* ── EXPORT TO CSV ──
   Always exports every lead, regardless of the current search/filter/sort
   — this button is a full backup, not "export what's on screen." */
function csvField(val) {
  const s = String(val ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

document.getElementById('export-btn').addEventListener('click', () => {
  const columns = [
    'Name', 'Email', 'Phone', 'Package', 'Status', 'Deal Value (ZAR)',
    'Source', 'UTM Source', 'UTM Medium', 'UTM Campaign',
    'Message', 'Notes', 'Created At',
  ];
  const rows = allLeads.map(l => [
    l.name || '', l.email || '', l.phone || '', l.package || '', l.status || 'New',
    l.dealValue != null ? l.dealValue : '',
    l.source || '', l.utm_source || '', l.utm_medium || '', l.utm_campaign || '',
    l.message || '', l.notes || '',
    l.createdAt?.seconds ? new Date(l.createdAt.seconds * 1000).toLocaleString('en-ZA') : '',
  ]);

  const csv = [columns, ...rows].map(row => row.map(csvField).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `elevate-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});
