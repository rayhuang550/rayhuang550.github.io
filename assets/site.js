/* Page transitions, shared by every page.
   Load it in <head>, without defer, so it is ready before the page first paints:
     <script src="assets/site.js"></script>      (from projects/: ../assets/site.js)
   The fade itself is CSS (the "page transitions" block in styles.css); this file adds three things:
   1. Grow: clicking an element marked data-grow (or the link holding it) grows it into the page that
      link opens; the browser's back button shrinks the page back into it. Reaching the same page any
      other way (the top-bar tabs, for one) just fades.
        data-grow          a picture: it grows into the page's header picture, and the link's <b> title
                           into the h1. The header picture is the [data-hero] element if there is one,
                           else the first img, video, .model or .comp in .head.
        data-grow="page"   a card: it grows into the whole page (<main>).
      If the other page has no matching part, or it's off screen, the pages just fade.
   2. Prerender: hovering a link loads that page in the background, so it is ready when you click.
   3. A link to the page you're already on scrolls back to the top instead of reloading. */
(() => {
  // one transition name per page, from its path: /projects/petvision.html -> vt-projects-petvision
  const slug = u => 'vt-' + (new URL(u, location.href).pathname.replace(/\/index\.html$/, '/')
    .replace(/^\/|\.html$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'home');
  const inView = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
  let named = [];
  const name = (el, n, cls) => {
    if (!el) return;
    el.style.viewTransitionName = n;
    if (cls) el.style.setProperty('view-transition-class', cls);
    named.push(el);
  };
  const clear = () => {
    named.forEach(el => { el.style.viewTransitionName = ''; el.style.removeProperty('view-transition-class'); });
    named = [];
  };

  // the on-screen data-grow element whose link opens `url`
  const cardFor = url => {
    for (const el of document.querySelectorAll('[data-grow]')) {
      const a = el.closest('a[href]') || el.querySelector('a[href]');
      if (a && slug(a.href) === slug(url) && inView(el)) return { el, a };
    }
  };
  const nameCard = ({ el, a }, n) => {
    if (el.dataset.grow === 'page') return name(el, n, 'page');
    name(el, n, 'pic');
    name(a.querySelector('b'), n + '-title');
  };
  // this page's side: its header picture and h1, or the whole page if it has no header picture
  const nameSelf = () => {
    const n = slug(location.href);
    const pic = document.querySelector('[data-hero]') || document.querySelector('.head :is(img, video, .model, .comp)');
    if (!pic) return name(document.querySelector('main'), n, 'page');
    if (!inView(pic)) return;
    name(pic, n, 'pic');
    const h1 = document.querySelector('.head h1');
    if (h1 && inView(h1)) name(h1, n + '-title');
  };
  // Names only pair up when one page holds a card for the other; anything unpaired fades like the rest.
  // Was `url` opened from this page by clicking its card? The click handler below notes it on this
  // page's history entry, so it still holds when the back or forward button returns here.
  const grown = () => history.state && history.state.vtGrow;
  const grewTo = url => !!url && !!grown() && slug(grown()) === slug(url);
  // Where we're going to / coming from. Browsers without the Navigation API (Safari, for now) don't say,
  // so guess the page this page's card opened: a wrong guess only leaves the card unpaired, and it fades.
  const target = act => act ? act.url : grown();

  // Leaving this page: the snapshot is taken right after this runs.
  addEventListener('pageswap', e => {
    clear();
    if (!e.viewTransition) return;
    const to = target(e.activation && e.activation.entry);
    const card = grewTo(to) && cardFor(to);
    card ? nameCard(card, slug(to)) : nameSelf();
    e.viewTransition.finished.finally(clear);
  });

  // Arriving on this page (new load, prerender or back/forward): runs before the first paint.
  addEventListener('pagereveal', e => {
    clear();
    if (!e.viewTransition) return;
    const act = window.navigation && navigation.activation;
    const from = act ? act.from && act.from.url : grown();
    const card = grewTo(from) && cardFor(from);
    card ? nameCard(card, slug(from)) : nameSelf();
    e.viewTransition.finished.finally(clear);
  });
  addEventListener('pageshow', e => { if (e.persisted) clear(); });

  // Prerender same-site pages on hover (not files such as the resume PDF).
  if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
    const s = document.createElement('script');
    s.type = 'speculationrules';
    s.textContent = JSON.stringify({ prerender: [{
      where: { and: [{ href_matches: '/*' }, { not: { href_matches: '/assets/*' } }, { not: { selector_matches: '[target], [download]' } }] },
      eagerness: 'moderate'
    }] });
    document.head.append(s);
  }

  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
    const u = new URL(a.href);
    if (u.origin !== location.origin) return;
    if (slug(u) === slug(location.href)) {
      if (u.hash || u.search !== location.search) return;   // same-page anchor: the browser scrolls to it
      // link to the current page (e.g. Home while on Home): scroll to the top rather than reload
      e.preventDefault();
      scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    // leaving for another page: note whether it was through a card (see grewTo)
    const card = a.closest('[data-grow]') || a.querySelector('[data-grow]');
    try { history.replaceState({ ...history.state, vtGrow: card ? u.href : null }, ''); } catch (err) {}
  });
})();
