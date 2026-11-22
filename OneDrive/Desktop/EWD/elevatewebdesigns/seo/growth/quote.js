/* Growth report → quote recommendations, for the admin quote calculator.

   Only ever recommends add-ons that exist in pricing.js (EWD_PRICING.FEATURES),
   at their listed price — this decides WHICH items fit, never what they cost.
   Each item says why, in words a client can read, taken from what the scan
   actually found.

   recommended: true  → ticked automatically (the scan shows a clear gap)
   recommended: false → offered but left unticked (worth asking the client)

   Reports saved before feature detection existed have no report.features;
   items that depend on it are offered unticked with "confirm with the client". */
import { explain } from './explain.js';
import { healthScores } from './scoring.js';

/** Largest page count quoted automatically; bigger sites get flagged as Custom Quote. */
export const MAX_AUTO_PAGES = 12;
const FINDINGS = 5;

const failing = (report, id) => {
  const c = report.checks.find(x => x.id === id);
  return c && (c.status === 'critical' || c.status === 'warning') ? c : null;
};

function pageCountOf(report) {
  if (report.features?.pageCount) return report.features.pageCount;
  return report.pages.filter(p => p.isHtml && !p.aliasOf && !p.offsite && !p.error && (p.status || 200) < 400).length;
}

/** Starter / Professional / Premium by page count, as listed in the packages. */
export function packageFor(pages) {
  if (pages <= 3) return 'Starter';
  if (pages <= 6) return 'Professional';
  if (pages <= MAX_AUTO_PAGES) return 'Premium';
  return 'Custom Quote';
}

/**
 * @param {object} report  a saved Website Growth / SEO audit report
 * @returns {{ host, url, date, overall, areas, pages, sitePages, packageHint, packageMonthly,
 *             items, already, carePlanId, careReason, findings, notes }}
 */
export function recommendQuote(report) {
  const P = window.EWD_PRICING;
  const health = report.growth?.health || healthScores(report, report.growth?.perf || null);
  const f = report.features || null;
  const known = !!f;
  const items = [];
  const already = [];
  const notes = [];

  const add = (featureId, recommended, reason) => {
    const def = P.FEATURES.find(x => x.id === featureId);
    if (def) items.push({ featureId, label: def.label, price: def.price, recommended, reason });
  };
  const has = (key, label) => { if (known && f[key] && (!Array.isArray(f[key]) || f[key].length)) { already.push(label); return true; } return false; };

  /* SEO Package: weak SEO score, or anything critical in SEO */
  const seoScore = health.groups.seo;
  const seoIssues = report.checks.filter(c => ['onpage', 'schema', 'local'].includes(c.category) && (c.status === 'critical' || c.status === 'warning'));
  if ((seoScore != null && seoScore < 85) || seoIssues.some(c => c.status === 'critical')) {
    add('seo', true, `SEO scored ${seoScore ?? '—'}/100 with ${seoIssues.length} issue${seoIssues.length === 1 ? '' : 's'} holding back your Google ranking.`);
  }

  /* Contact form */
  if (!has('form', 'Contact form')) {
    if (known) add('contact_form', true, 'There\'s no contact form, so visitors who are ready to enquire have no quick way to reach you.');
    else if (failing(report, 'local.contact-page')) add('contact_form', true, 'There\'s no clear contact page or form for visitors to enquire.');
  }

  /* WhatsApp */
  if (!has('whatsapp', 'WhatsApp button')) {
    if (known) add('whatsapp', true, 'There\'s no WhatsApp button, and that\'s how most South African customers prefer to make contact.');
    else add('whatsapp', false, 'Couldn\'t check WhatsApp on this older scan, so confirm with the client.');
  }

  /* Google Maps & Business */
  const mapGap = failing(report, 'local.map');
  const localGap = failing(report, 'local.address') || failing(report, 'local.business-schema') || failing(report, 'local.business-details');
  if (!has('maps', 'Google Maps') && (mapGap || localGap)) {
    add('maps', true, mapGap
      ? 'There\'s no map or Google Maps link, so customers can\'t easily find you and Google can\'t link the site to your Business Profile.'
      : 'Your location and business details aren\'t clear to Google, which hurts "near me" searches.');
  } else if (known && f.maps && localGap) {
    add('maps', false, 'There\'s a map, but your business details for Google are incomplete.');
  }

  /* Google Analytics */
  if (!has('analytics', 'Google Analytics')) {
    if (known) add('analytics', true, 'There\'s no visitor tracking, so you can\'t see how many people visit or where they come from.');
    else add('analytics', false, 'Couldn\'t check analytics on this older scan, so confirm with the client.');
  }

  /* Social links */
  if (!has('social', 'Social media links') && known) {
    add('social', true, 'There are no links to your social media pages.');
  }

  /* Blog: only suggested, never ticked, when content is thin */
  const thin = failing(report, 'content.thin') || failing(report, 'content.low-word-count');
  if (thin && !has('blog', 'Blog / news')) {
    add('blog', false, 'Pages have little text, and regular articles are a good way to build content Google can rank.');
  }
  if (known) { has('booking', 'Online booking'); has('gallery', 'Gallery / portfolio'); }

  /* Pages */
  const sitePages = Math.max(1, pageCountOf(report));
  const pages = Math.min(sitePages, MAX_AUTO_PAGES);
  if (sitePages > MAX_AUTO_PAGES) notes.push(`The current site has ${sitePages} pages, which is more than the Premium range, so treat this as a Custom Quote and agree the page count with the client.`);
  if (!known) notes.push('This scan predates feature detection. Re-scan the site for more accurate recommendations.');

  /* Care plan (optional, and the quote says so) */
  const perf = health.areas.performance;
  const security = health.groups.security;
  let carePlanId = 'none', careReason = '';
  if ((perf != null && perf < 70) || (seoScore != null && seoScore < 70)) {
    carePlanId = 'business_care';
    careReason = 'Includes ongoing performance and SEO monitoring, which this site needs.';
  } else if (security != null && security < 80) {
    carePlanId = 'website_care';
    careReason = 'Covers SSL and security updates, the main gaps this scan found.';
  }

  /* Top findings in plain language, in order of impact */
  const findings = (report.recommendations || []).slice(0, FINDINGS).map(r => ({ status: r.status, ...explain(r) }));

  return {
    host: report.rootHost, url: report.homeUrl, date: report.createdAt,
    overall: health.overall, areas: health.areas,
    pages, sitePages, packageHint: packageFor(sitePages),
    packageMonthly: P.PACKAGES.find(p => p.label === packageFor(sitePages))?.monthly ?? null,
    items, already, carePlanId, careReason, findings, notes,
  };
}
