/* =========================================================
   ELEVATE — SHARED PRICING
   =========================================================
   Single source of truth for every price on the site. Both the public
   estimator (script.js) and the manager app's quote calculator
   (admin.js) read from here, so a price only ever gets changed in
   one place and the two can never quote different numbers.

   Loaded as a plain script before both, exposing window.EWD_PRICING.
   ========================================================= */
window.EWD_PRICING = {
  /* Build cost */
  BASE_PER_PAGE:  700,    // per page
  BASE_FLOOR:     2500,   // minimum build cost, however few the pages
  REV_COST:       200,    // per round of changes beyond the free ones
  FREE_REVISIONS: 2,
  HIGH_MULT:      1.2,    // upper end of the quoted range
  FIRST_CLIENT_DISCOUNT: 500,

  /* Rush fee as a share of the subtotal, keyed by delivery weeks */
  URGENCY_MULT: { 1: 0.30, 2: 0.15, 3: 0.10, 4: 0.05, 5: 0, 6: 0, 7: 0, 8: 0 },

  /* Once-off add-ons */
  FEATURES: [
    { id: 'contact_form',   label: 'Contact Form',          price: 500,  desc: 'A form so visitors can message you directly from the site' },
    { id: 'booking',        label: 'Booking System',        price: 1000, desc: 'Let customers book appointments or sessions online' },
    { id: 'whatsapp',       label: 'WhatsApp Integration',  price: 350,  desc: 'A one-tap button so visitors can chat to you on WhatsApp' },
    { id: 'maps',           label: 'Google Maps & Business',price: 500,  desc: 'Shows your location and opening hours so people can find you' },
    { id: 'seo',            label: 'SEO Package',           price: 1000, desc: 'Helps your site show up higher when people search Google' },
    { id: 'gallery',        label: 'Photo Gallery',         price: 500,  desc: 'A gallery page to show off your products, work or space' },
    { id: 'blog',           label: 'Blog / News Section',   price: 750,  desc: 'A place to post updates, news or articles over time' },
    { id: 'analytics',      label: 'Google Analytics',      price: 500,  desc: 'See how many people visit your site and what they look at' },
    { id: 'data_storage',   label: 'Online Data Storage',   price: 800,  desc: 'Powers things like saved bookings, forms or a login area' },
    { id: 'social',         label: 'Social Media Links',    price: 250,  desc: 'Buttons linking to your Facebook, Instagram and more' },
  ],

  /* Care plans. On a monthly plan Website Care is included and Business
     Care is an upgrade (MONTHLY.CARE_UPGRADE). The standalone prices
     below apply only to sites paid for once-off. */
  CARE_PLANS: [
    { id: 'none',          label: 'No care plan',            shortLabel: 'No thanks',              price: 0,   desc: "I'll sort hosting and updates myself, or decide later" },
    { id: 'website_care',  label: 'Website Care — R299/mo',  shortLabel: 'Website Care',           price: 299, desc: 'Hosting, SSL, backups, security updates & minor content changes' },
    { id: 'business_care', label: 'Business Care — R499/mo', shortLabel: 'Business Care',          price: 499, desc: 'Everything in Website Care, plus priority support & monthly updates' },
  ],

  /* Monthly plans: the build spread out, with Website Care included.
     The monthly price follows the package anchors (once-off price ->
     monthly price) in a straight line between them, rounded up to end
     in 9, never below FLOOR, and above the last anchor it keeps rising
     at the same rate as the last stretch. */
  MONTHLY: {
    TERM_MONTHS:   12,       // minimum term; the site is the client's after this many payments
    ANCHORS:       [[2999, 299], [5999, 499], [9999, 799]],
    FLOOR:         299,
    INCLUDED_CARE: 'website_care',
    CARE_UPGRADE:  200,      // Business Care on a monthly plan (the R299 -> R499 gap)
  },

  /* Headline packages (display only — the estimator prices per page).
     Each one's monthly price is filled in below from MONTHLY.ANCHORS. */
  PACKAGES: [
    { label: 'Starter',      price: 2999 },
    { label: 'Professional', price: 5999 },
    { label: 'Premium',      price: 9999 },
  ],

  /* Business details used on generated quotes */
  BUSINESS: {
    name:    'Elevate Web Design',
    phone:   '082 536 8312',
    email:   'elevatewebdesigns26@gmail.com',
    website: 'www.elevatewebdesign.co.za',
    social:  '@elevatewebdesigns',
    /* EFT details printed on the quote document. Leave blank to print
       "banking details are sent once you accept" instead. */
    bank: {
      bank:          '',
      accountName:   '',
      accountNumber: '',
      branchCode:    '',
    },
  },
  QUOTE_VALID_DAYS: 30,
};

/* Format a number as Rands, e.g. 2999 -> "R2,999".
   Built by hand rather than toLocaleString('en-ZA') — that locale's ICU
   data inserts a space as the thousands separator (e.g. "R2 999"), not
   a comma, inconsistent with every hardcoded price elsewhere on the
   site and not guaranteed to render the same across browsers anyway. */
window.EWD_PRICING.fmt = function (n) {
  return 'R' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

/* Monthly price for a build of `buildTotal` Rand (before any first-time
   discount, which is credited against the first payments instead).
   Business Care adds the upgrade; any other care id means the included
   Website Care. */
window.EWD_PRICING.monthlyFor = function (buildTotal, careId) {
  const M = window.EWD_PRICING.MONTHLY;
  const A = M.ANCHORS;
  const total = Math.max(0, Number(buildTotal) || 0);

  let raw;
  if (total <= A[0][0]) {
    raw = A[0][1];
  } else {
    // The segment the total falls in, or the last one when it's past the end
    let i = 1;
    while (i < A.length - 1 && total > A[i][0]) i++;
    const [x0, y0] = A[i - 1], [x1, y1] = A[i];
    raw = y0 + (total - x0) * (y1 - y0) / (x1 - x0);
  }

  // Round up to the next price ending in 9 (the epsilon absorbs float noise,
  // so an exact anchor like 499 stays 499 rather than becoming 509)
  const base = Math.max(M.FLOOR, Math.ceil((raw + 1 - 1e-6) / 10) * 10 - 1);
  return base + (careId === 'business_care' ? M.CARE_UPGRADE : 0);
};

window.EWD_PRICING.PACKAGES.forEach(p => { p.monthly = window.EWD_PRICING.monthlyFor(p.price); });

/* The one calculation both the public estimator and the manager app use.
   Takes the raw selections, returns every line of the breakdown. */
window.EWD_PRICING.calculate = function (opts) {
  const P = window.EWD_PRICING;
  const pages      = Number(opts.pages) || 1;
  const revisions  = Number(opts.revisions) || 0;
  const urgency    = Number(opts.urgency) || 5;
  const featureIds = opts.featureIds || [];
  const payMode    = opts.payMode === 'once' ? 'once' : 'monthly';
  // Care is part of every monthly plan, so "none" means the included plan
  const carePlanId = payMode === 'monthly' && (!opts.carePlanId || opts.carePlanId === 'none')
    ? P.MONTHLY.INCLUDED_CARE
    : (opts.carePlanId || 'none');
  const applyDiscount = !!opts.firstTimeDiscount;

  const baseAmt = Math.max(P.BASE_FLOOR, pages * P.BASE_PER_PAGE);
  const revAmt  = Math.max(0, revisions - P.FREE_REVISIONS) * P.REV_COST;

  const features = P.FEATURES.filter(f => featureIds.includes(f.id));
  const featureAmt = features.reduce((sum, f) => sum + f.price, 0);

  const subtotal   = baseAmt + revAmt + featureAmt;
  const urgencyPct = P.URGENCY_MULT[urgency] || 0;
  const urgencyAmt = subtotal * urgencyPct;

  const discount   = applyDiscount ? P.FIRST_CLIENT_DISCOUNT : 0;
  const buildTotal = subtotal + urgencyAmt;
  const total      = Math.max(0, buildTotal - discount);

  const care = P.CARE_PLANS.find(c => c.id === carePlanId) || P.CARE_PLANS[0];

  /* Monthly plan: priced on the build before the discount; the discount
     is credited against the first payments instead of cutting the price. */
  const perMonth = P.monthlyFor(buildTotal, care.id);
  const term     = P.MONTHLY.TERM_MONTHS;

  return {
    pages, revisions, urgency, payMode,
    baseAmt, revAmt, featureAmt, urgencyAmt, urgencyPct, discount,
    features,
    buildTotal: Math.round(buildTotal),
    low:  Math.round(total),
    high: Math.round(total * P.HIGH_MULT),
    carePrice: care.price,
    careLabel: care.shortLabel,
    careId: care.id,
    monthly: {
      perMonth,
      term,
      careUpgrade: care.id === 'business_care' ? P.MONTHLY.CARE_UPGRADE : 0,
      discountCredit: discount,
      contractTotal: Math.max(0, perMonth * term - discount),
    },
  };
};
