/* Resume page: draws the PDF's first page as a plain sheet of paper with pdf.js (loaded from jsDelivr), instead of
   the browser's PDF viewer. The page is a canvas redrawn sharp at every width, with pdf.js's invisible text layer on
   top so the text can be selected and found, and the PDF's links (the email) placed over it.
   Updating the resume only takes a new assets/resume.pdf. If pdf.js can't load, the sheet falls back to the
   browser's own viewer. */
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
const box = document.querySelector('.paper[data-pdf]');

if (box) {
  try {
    const lib = await import(PDFJS + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    const page = await (await lib.getDocument(box.dataset.pdf).promise).getPage(1);
    const base = page.getViewport({ scale: 1 });
    box.style.aspectRatio = `${base.width} / ${base.height}`;

    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const text = document.createElement('div');
    text.className = 'textLayer';
    // links are placed in percent of the page, so they follow the sheet at any width
    const links = (await page.getAnnotations()).filter(a => a.subtype === 'Link' && a.url).map(a => {
      const [x1, y1, x2, y2] = base.convertToViewportRectangle(a.rect), l = document.createElement('a');
      l.href = a.url;
      l.className = 'pdflink';
      l.setAttribute('aria-hidden', 'true');   // the same text is readable in the text layer
      l.tabIndex = -1;
      Object.assign(l.style, {
        left: Math.min(x1, x2) / base.width * 100 + '%', top: Math.min(y1, y2) / base.height * 100 + '%',
        width: Math.abs(x2 - x1) / base.width * 100 + '%', height: Math.abs(y2 - y1) / base.height * 100 + '%',
      });
      return l;
    });

    // the text layer is laid out once; pdf.js sizes it with the --scale-factor variable, which follows the width
    await new lib.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: base }).render();

    let task = null, drawn = 0;
    async function draw() {
      const w = box.clientWidth, dpr = Math.min(devicePixelRatio || 1, 3);
      box.style.setProperty('--scale-factor', w / base.width);
      if (!w || w * dpr === drawn) return;
      drawn = w * dpr;
      const vp = page.getViewport({ scale: w * dpr / base.width });
      const c = document.createElement('canvas');   // draw off screen, then swap, so a resize never shows a blank sheet
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      task?.cancel();
      task = page.render({ canvasContext: c.getContext('2d'), viewport: vp });
      try { await task.promise; } catch { return; }   // cancelled by a newer draw
      canvas.width = c.width; canvas.height = c.height;
      canvas.getContext('2d').drawImage(c, 0, 0);
    }
    await draw();
    box.replaceChildren(canvas, text, ...links);
    box.classList.add('drawn');
    let raf = 0;
    new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }).observe(box);
  } catch (err) {
    const o = document.createElement('object');
    o.data = box.dataset.pdf; o.type = 'application/pdf'; o.setAttribute('aria-label', 'Resume PDF');
    box.replaceChildren(o);
    box.classList.add('native');
  }
}
