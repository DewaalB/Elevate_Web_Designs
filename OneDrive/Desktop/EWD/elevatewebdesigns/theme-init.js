/* Runs in <head>, before style.css, so a saved light theme is applied on
   the very first paint (no dark-to-light flash). It's an external file
   because the site's Content-Security-Policy blocks inline scripts.
   It also flags that JS is running (html.js), which some effects use so
   that, without JS, the page simply shows its final state. */
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  // Arriving on a link to a section (e.g. /#pricing): lay out every section
  // up front so the browser lands on it exactly (see "skip off-screen
  // sections" at the end of style.css)
  if (location.hash.length > 1) root.classList.add('cv-all');
  try {
    if (localStorage.getItem('ewd-theme') === 'light') root.setAttribute('data-theme', 'light');
  } catch (e) { /* storage blocked: stay on the default dark theme */ }
})();
