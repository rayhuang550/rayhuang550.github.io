/* Art page.
   Layout: justified rows. Each row is scaled to fill the width exactly, and the rows are split so their heights
   stay as close as possible to a target (27% of the window width, 220 to 560px).
   Viewer: clicking a picture (or the looping video) zooms it from its place in the grid to full size over a
   near-white backdrop; clicking again (or Esc) zooms it back into the grid. The bottom bar's arrows or the arrow
   keys step through the artworks; pieces with progress pictures add a filmstrip and stage arrows.
   Each picture's --ar (width / height) is set in the markup. */
(() => {
  const g = document.querySelector('.gallery');
  if (!g) return;
  const figs = [...g.querySelectorAll('figure')];
  const ar = figs.map(f => parseFloat(f.style.getPropertyValue('--ar')));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  g.classList.add('js');

  function layout() {
    const cs = getComputedStyle(g);
    const W = g.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 0.5;
    const gap = parseFloat(cs.columnGap) || 0;
    const target = Math.min(560, Math.max(220, innerWidth * 0.27));
    const rowH = (i, j) => (W - gap * (j - i - 1)) / ar.slice(i, j).reduce((s, a) => s + a, 0);
    // choose the row breaks that keep every row's height closest to the target (least squared log error),
    // so the last row fills the width too instead of leaving one picture on its own
    const n = figs.length, cost = [0], cut = [0];
    for (let j = 1; j <= n; j++) {
      cost[j] = Infinity;
      for (let i = j - 1; i >= 0; i--) {
        const h = rowH(i, j);
        if (h < target / 2) break;                 // more pictures only make the row shorter
        const c = cost[i] + Math.log(h / target) ** 2 * (h > target ? 2 : 1);   // tall rows cost more: they blow small files up
        if (c < cost[j]) { cost[j] = c; cut[j] = i; }
      }
    }
    for (let j = n; j > 0; j = cut[j]) {
      const i = cut[j];
      let h = rowH(i, j);
      if (j === n && h > target * 1.5) h = target;  // a last row that would blow up stays at the target height
      for (let k = i; k < j; k++) {
        figs[k].style.width = ar[k] * h + 'px';
        figs[k].style.height = h + 'px';
      }
    }
  }
  layout();
  new ResizeObserver(layout).observe(g);

  // the grid's looping video plays on its own; with reduced motion it shows its poster instead
  if (reduce.matches) g.querySelectorAll('video').forEach(m => { m.removeAttribute('autoplay'); m.pause(); });

  // ---------- viewer ----------
  // The picture sits in a frame sized to fit the screen. A piece with progress pictures (data-progress on its
  // figure, earliest first) gets a filmstrip of its stages under the picture and stage arrows on the picture's
  // edges; it always opens on the finished piece. The bottom bar's arrows and the arrow keys change artwork.
  const v = document.createElement('div');
  v.className = 'viewer';
  v.hidden = true;
  v.setAttribute('role', 'dialog');
  v.setAttribute('aria-modal', 'true');
  v.setAttribute('aria-label', 'Artwork viewer');
  v.innerHTML = `<div class="bg"></div>
    <div class="stage"><div class="frame"><img alt=""><video muted loop playsinline hidden></video>
      <button type="button" class="side prev" data-s="-1" aria-label="Earlier stage">&larr;</button>
      <button type="button" class="side next" data-s="1" aria-label="Later stage">&rarr;</button></div></div>
    <div class="strip" hidden></div>
    <div class="info"><p><b></b><span></span><span class="award"></span></p><div class="ctl"><span class="n"></span>
      <button type="button" data-d="-1" aria-label="Previous artwork">&larr;</button>
      <button type="button" data-d="1" aria-label="Next artwork">&rarr;</button>
      <button type="button" class="x" aria-label="Close viewer">esc &times;</button></div></div>`;
  document.body.append(v);
  const $ = q => v.querySelector(q);
  const stage = $('.stage'), frame = $('.frame'), pic = $('.frame img'), vid = $('.frame video');
  const bg = $('.bg'), info = $('.info'), strip = $('.strip'), prev = $('.side.prev'), next = $('.side.next');
  const T = 420, EASE = 'cubic-bezier(.2,.7,.2,1)';
  let cur = 0, busy = false, stages = [], stg = 0, arNow = 1;
  const thumb = i => figs[i].querySelector('img, video');
  const href = i => figs[i].querySelector('a').href;
  const isVideo = i => thumb(i).tagName === 'VIDEO';

  function stagesOf(i) {
    const pro = (figs[i].dataset.progress || '').split(/\s+/).filter(Boolean).map(s => new URL(s, location.href).href);
    return [...pro.map((src, k) => ({ src, label: pro.length > 1 ? `Progress ${k + 1}` : 'Progress' })), { src: href(i), label: 'Final' }];
  }
  // fit the frame to the screen; a picture with no full-size file (the grid image is the only one) stops at
  // twice its size, since more would look soft
  function size() {
    const t = thumb(cur), hasFull = isVideo(cur) || figs[cur].querySelector('a').getAttribute('href') !== t.getAttribute('src');
    const w = Math.min(stage.clientWidth, stage.clientHeight * arNow, hasFull ? Infinity : 2 * t.getAttribute('width'));
    frame.style.width = w + 'px';
    frame.style.height = w / arNow + 'px';
  }
  addEventListener('resize', () => { if (!v.hidden) size(); });

  function marks() {
    strip.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.k === stg));
    prev.disabled = stg === 0;
    next.disabled = stg === stages.length - 1;
  }
  // the grid picture (already loaded) shows at once; the full-size file replaces it when it has loaded
  function fill(i) {
    cur = (i + figs.length) % figs.length;
    const k = cur, t = thumb(cur), cap = figs[cur].querySelector('figcaption');
    stages = stagesOf(cur); stg = stages.length - 1; arNow = ar[cur];
    const video = isVideo(cur);
    pic.hidden = video; vid.hidden = !video;
    if (video) { vid.poster = t.poster; vid.src = href(cur); vid.play().catch(() => {}); vid.setAttribute('aria-label', t.getAttribute('aria-label') || ''); }
    else {
      vid.pause(); vid.removeAttribute('src');
      pic.src = t.currentSrc || t.src; pic.alt = t.alt;
      const pre = new Image(); pre.src = href(cur);
      pre.decode().then(() => { if (cur === k && stg === stages.length - 1) pic.src = pre.src; }).catch(() => {});
    }
    info.querySelector('b').textContent = cap.querySelector('b').textContent;
    // the medium is the caption's bare text; an award, if any, sits in its own span
    info.querySelector('p span').textContent = [...cap.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    info.querySelector('.award').textContent = cap.querySelector('.award')?.textContent || '';
    $('.n').textContent = `${cur + 1} / ${figs.length}`;
    const staged = stages.length > 1;
    frame.classList.toggle('staged', staged);
    strip.hidden = !staged;
    strip.innerHTML = staged ? stages.map((s, n) => `<button type="button" data-k="${n}"><img src="${s.src}" alt="">${s.label}</button>`).join('') : '';
    marks();
  }
  async function setStage(n) {
    if (n < 0 || n >= stages.length || n === stg) return;
    stg = n; marks();
    const k = cur, im = new Image(); im.src = stages[n].src;
    await im.decode().catch(() => {});
    if (cur !== k || stg !== n) return;
    arNow = im.naturalWidth / im.naturalHeight || ar[cur];
    pic.src = im.src;
    size();
    if (!reduce.matches) pic.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 260, easing: 'ease' });
  }
  // the transform that lays the frame exactly over a thumbnail
  function over(t) {
    const a = t.getBoundingClientRect(), b = frame.getBoundingClientRect();
    return `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width},${a.height / b.height})`;
  }
  const onScreen = t => { const r = t.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const chrome = () => [info, strip, prev, next];

  async function open(i) {
    if (busy) return;
    busy = true;
    fill(i);
    if (!isVideo(cur)) await pic.decode().catch(() => {});
    v.hidden = false;
    size();
    const t = thumb(cur);
    if (isVideo(cur) && t.currentTime) vid.currentTime = t.currentTime;   // the video carries on from the grid
    if (!reduce.matches) {
      t.style.visibility = 'hidden';
      const zoom = frame.animate([{ transform: over(t) }, { transform: 'none' }], { duration: T, easing: EASE });
      bg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T, easing: 'ease' });
      chrome().forEach(el => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T * 0.6, delay: T * 0.4, fill: 'backwards' }));
      await zoom.finished;
      t.style.visibility = '';
    }
    $('.x').focus({ preventScroll: true });
    busy = false;
  }

  async function close() {
    if (v.hidden || busy) return;
    busy = true;
    const t = thumb(cur);
    if (!reduce.matches) {
      const back = onScreen(t);
      if (back) t.style.visibility = 'hidden';
      const anims = [
        bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T, easing: 'ease', fill: 'forwards' }),
        ...chrome().map(el => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T * 0.3, fill: 'forwards' })),
        back ? frame.animate([{ transform: 'none' }, { transform: over(t) }], { duration: T, easing: EASE, fill: 'forwards' })
             : frame.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.94)' }], { duration: T * 0.7, easing: 'ease', fill: 'forwards' }),
      ];
      await Promise.all(anims.map(a => a.finished));
      anims.forEach(a => a.cancel());
    }
    v.hidden = true;
    vid.pause();
    t.style.visibility = '';
    figs[cur].querySelector('a').focus({ preventScroll: true });
    busy = false;
  }

  function step(d) {
    if (v.hidden || busy) return;
    fill(cur + d);
    size();
    if (!reduce.matches) frame.animate([{ opacity: 0, transform: `translateX(${d * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
  }

  g.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    open(figs.indexOf(a.closest('figure')));
  });
  v.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) { if (!e.target.closest('.info, .strip')) close(); }
    else if (b.classList.contains('x')) close();
    else if (b.dataset.s) setStage(stg + +b.dataset.s);
    else if (b.dataset.k) setStage(+b.dataset.k);
    else step(+b.dataset.d);
  });
  v.addEventListener('wheel', e => e.preventDefault(), { passive: false });   // keep the page still behind the viewer
  addEventListener('keydown', e => {
    if (v.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Tab') {   // keep focus on the viewer's buttons
      const bs = [...v.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled), k = bs.indexOf(document.activeElement);
      e.preventDefault();
      bs[(k + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus();
    }
  });
})();
