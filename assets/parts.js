/* Long-form parts with subsections (.part > .prose.subs > h3): while a subsection is being read, its name
   shows as a grey second line under the part's sticky title ("How it works" / "Firmware").
   A subsection counts as current once its heading has scrolled above 40% of the window height.
   Below 1000px the title isn't sticky, and styles.css hides the line. */
(() => {
  const parts = [...document.querySelectorAll('.part')].map(part => {
    const h2 = part.querySelector(':scope > h2');
    const subs = [...part.querySelectorAll(':scope > .prose.subs > h3')];
    if (!h2 || !subs.length) return null;
    const now = document.createElement('span');
    now.className = 'now';
    now.setAttribute('aria-hidden', 'true');
    h2.append(now);
    return { subs, now, cur: null };
  }).filter(Boolean);
  if (!parts.length) return;

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let queued = false;
  const update = () => {
    queued = false;
    const line = innerHeight * 0.4;
    for (const p of parts) {
      let cur = null;
      for (const h of p.subs) if (h.getBoundingClientRect().top < line) cur = h;
      if (cur === p.cur) continue;
      p.cur = cur;
      p.now.textContent = cur ? cur.textContent : '';
      if (cur && !calm.matches)
        p.now.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
          { duration: 220, easing: 'ease-out' });
    }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  update();
})();
