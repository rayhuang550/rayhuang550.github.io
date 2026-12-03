/* Interactive 3D in project headers (class .m3d; .viewer is the art page lightbox).
   Drag to orbit, scroll or pinch to zoom (scroll only after a click in the viewer, so the page still
   scrolls past it), right-drag or two fingers to pan the splat. The background is the element's CSS one.
   Markup: <div class="model m3d" data-glb="model.glb" data-label="..."><img src="poster.jpg" alt="...">
             <script type="application/json" class="m3d-labels">[{"object":"Bearing","main":"Bearing","sub":"608-2RS","group":"a"}]</script></div>
           <div class="model m3d" data-splat="scene.spz" data-view='{"eye":[...],"target":[...]}'>...</div>
   A GLB with an animation gets Assembled / Exploded buttons: the clip plays forward to explode and
   backward to assemble, the camera swings to a side view and refits, and once the parts settle the
   callouts draw in (dot, leader, name, spec), each group of parts labelled on its outer side.
   The poster image stays up until the first frame is drawn, and stays for good if WebGL or a load fails.
   Needs the import map for "three", "three/addons/" and "@sparkjsdev/spark" in the page. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

for (const el of document.querySelectorAll(".m3d")) {
  start(el).catch((err) => {
    console.error("viewer:", err);
    el.classList.add("failed");
  });
}

async function start(el) {
  const splat = el.dataset.splat;
  const renderer = new THREE.WebGLRenderer({ antialias: !splat, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, splat ? 1.5 : 2));
  renderer.setClearColor(new THREE.Color(getComputedStyle(el).backgroundColor || "#f1f1f1"));
  const canvas = renderer.domElement;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", el.dataset.label || el.querySelector("img")?.alt || "3D view");
  el.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(splat ? 44 : 30, 16 / 9, 0.01, 200);
  scene.add(camera);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enableZoom = false;   // turned on by a click in the viewer, off again when the pointer leaves
  controls.zoomToCursor = true;

  const hint = document.createElement("span");
  hint.className = "vw-hint";
  hint.textContent = splat ? "Drag to look around" : "Drag to rotate";
  el.append(hint);

  const state = { used: false };
  const use = () => {
    if (state.used) return;
    state.used = true;
    el.classList.add("used");
    controls.autoRotate = false;
  };
  canvas.addEventListener("pointerdown", () => { use(); controls.enableZoom = true; });
  canvas.addEventListener("pointerleave", () => { controls.enableZoom = false; });
  controls.addEventListener("start", use);

  const view = { tick() {}, draw() { renderer.render(scene, camera); }, resize() {} };
  if (splat) await setupSplat(el, scene, camera, controls, renderer);
  else Object.assign(view, await setupGlb(el, scene, camera, controls, renderer, state));

  // draw only while on screen
  let visible = false;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: "100px" }).observe(el);
  const size = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    view.resize(w, h);
  };
  new ResizeObserver(size).observe(el);
  size();

  const clock = new THREE.Clock();
  let first = true;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    if (!visible || document.hidden) return;
    view.tick(dt);
    controls.update(dt);
    view.draw(dt);
    if (first) { first = false; requestAnimationFrame(() => el.classList.add("ready")); }
  });
}

/* ---------- gaussian splat (Spark) ---------- */
async function setupSplat(el, scene, camera, controls, renderer) {
  const { SparkRenderer, SplatMesh } = await import("@sparkjsdev/spark");
  scene.add(new SparkRenderer({ renderer }));
  const v = JSON.parse(el.dataset.view || '{"eye":[0,1,5],"target":[0,0,0]}');
  camera.position.fromArray(v.eye);
  controls.target.fromArray(v.target);
  const d = camera.position.distanceTo(controls.target);
  controls.minDistance = d * 0.25;
  controls.maxDistance = d * 1.6;
  controls.maxPolarAngle = Math.PI * 0.62;   // a little below level, never under the floor
  controls.screenSpacePanning = true;
  controls.rotateSpeed = 0.6;

  const progress = document.createElement("span");
  progress.className = "vw-load";
  el.append(progress);
  const mesh = new SplatMesh({
    url: el.dataset.splat,
    onProgress: (e) => { if (e.lengthComputable) progress.textContent = `Loading ${Math.round((100 * e.loaded) / e.total)}%`; },
  });
  scene.add(mesh);
  await mesh.initialized;
  progress.remove();
}

/* ---------- mesh model with an optional explode clip ---------- */
async function setupGlb(el, scene, camera, controls, renderer, state) {
  const [{ GLTFLoader }, { DRACOLoader }, { RoomEnvironment }, { ConvexHull }] = await Promise.all([
    import("three/addons/loaders/GLTFLoader.js"),
    import("three/addons/loaders/DRACOLoader.js"),
    import("three/addons/environments/RoomEnvironment.js"),
    import("three/addons/math/ConvexHull.js"),
  ]);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 6, 4);
  scene.add(key, new THREE.HemisphereLight(0xffffff, 0xd8d8d8, 0.35));

  const draco = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/gltf/");
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(el.dataset.glb);
  const model = gltf.scene;
  scene.add(model);

  // explode clip: Blender writes one clip per part, timed from the scene's frame 1: merge them and start at 0
  let clip = null;
  if (gltf.animations.length) {
    const tracks = gltf.animations.flatMap((c) => c.tracks.map((t) => t.clone()));   // clones: tracks share time arrays
    const t0 = Math.min(...tracks.map((t) => t.times[0]));
    tracks.forEach((t) => t.shift(-t0));
    clip = new THREE.AnimationClip("explode", -1, tracks);
  }
  const mixer = clip ? new THREE.AnimationMixer(model) : null;
  let action = null;
  if (mixer) {
    action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
  }

  // aim at the box centre and stand far enough back that the box fills at most 90% of the view from the
  // current height; while auto-rotating, whichever way it is turned (the worst of 16 headings)
  const fit = (box, dir, all = true) => {
    const t = box.getCenter(new THREE.Vector3());
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * camera.aspect, m = 0.9;
    const elev = Math.asin(THREE.MathUtils.clamp(dir.clone().normalize().y, -1, 1));
    const corners = [...Array(8)].map((_, i) => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(t));
    const Z = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let d = 0;
    const az0 = Math.atan2(dir.x, dir.z);
    for (let k = 0; k < (all ? 16 : 1); k++) {
      const az = az0 + (k / 16) * Math.PI * 2;
      Z.set(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az));
      X.crossVectors(up, Z).normalize();
      Y.crossVectors(Z, X);
      for (const r of corners) {
        const z = r.dot(Z);
        d = Math.max(d, z + Math.abs(r.dot(X)) / (th * m), z + Math.abs(r.dot(Y)) / (tv * m));
      }
    }
    return { t, d };
  };
  const boxNow = () => { model.updateMatrixWorld(true); return new THREE.Box3().setFromObject(model); };
  const boxAt = (t) => { if (mixer) { action.time = t; mixer.update(0); } return boxNow(); };
  const E = boxAt(clip ? clip.duration : 0);   // exploded first, then leave the model assembled
  const S = boxAt(0);
  if (action) action.paused = true;

  // start from the front-right, a little above, both units side by side
  const dir = new THREE.Vector3(0.9, 0.38, 0.45).normalize();
  const f0 = fit(S, dir);
  controls.target.copy(f0.t);
  camera.position.copy(f0.t).addScaledVector(dir, f0.d);
  controls.minDistance = S.getSize(new THREE.Vector3()).length() * 0.5;
  controls.maxDistance = E.getSize(new THREE.Vector3()).length() * 4;
  controls.enablePan = false;
  controls.rotateSpeed = 0.7;
  controls.minPolarAngle = Math.PI * 0.08;   // not straight down
  controls.maxPolarAngle = Math.PI * 0.7;    // a little of the underside
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.6;

  const draw = () => renderer.render(scene, camera);

  el.m3d = { camera, controls, model };   // handle for tests in the console
  if (!action) return {};

  const labelData = JSON.parse(el.querySelector(".m3d-labels")?.textContent || "[]");
  const labels = labelData.length ? makeLabels(el, model, camera, labelData, ConvexHull) : null;

  let zoom = 1;          // the visitor's zoom relative to the fitted distance, kept through a switch
  let fitAll = true;     // whether the current framing allows for auto-rotate (see fit)
  let moving = false;
  let swing = null;      // side view the camera turns to while exploding, until the visitor drags
  let holdAssemble = 0;  // seconds to wait for the callouts to fold away before the parts move
  const ui = document.createElement("div");
  ui.className = "vw-ui";
  ui.setAttribute("role", "group");
  ui.setAttribute("aria-label", "Model view");
  const buttons = ["Assembled", "Exploded"].map((label, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-pressed", String(i === 0));
    b.addEventListener("click", () => go(i === 1));
    ui.append(b);
    return b;
  });
  el.append(ui);
  controls.addEventListener("start", () => { swing = null; });

  const off = new THREE.Vector3(), center = new THREE.Vector3(), look = new THREE.Vector3();
  function go(explode) {
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === (explode ? 1 : 0))));
    const box = boxNow();
    off.subVectors(camera.position, controls.target);
    zoom = THREE.MathUtils.clamp(off.length() / fit(box, off, fitAll).d, 0.35, 3);
    if (explode) {
      controls.autoRotate = false;
      // the nearer of the two side views: both units side by side, callouts out to the sides
      const sx = off.x >= 0 ? 1 : -1;
      swing = new THREE.Vector3(sx * 0.96, 0.27, sx * 0.08).normalize();
      holdAssemble = 0;
      fitAll = false;
      action.timeScale = 1;
      action.paused = false;
    } else {
      swing = null;
      controls.autoRotate = !reduced && !state.used;
      holdAssemble = labels && labels.shown() ? (reduced ? 0 : 0.28) : 0;
      fitAll = controls.autoRotate;
      labels?.hide();
      action.timeScale = -1;
      action.paused = holdAssemble > 0;
    }
    if (reduced) action.time = explode ? clip.duration : 0;
    moving = true;
  }

  // during a switch, ease the camera toward a fit of the parts and their destination
  const tick = (dt) => {
    if (!moving) return;
    if (holdAssemble > 0) {
      holdAssemble -= dt;
      if (holdAssemble <= 0) action.paused = false;
    } else {
      mixer.update(dt);
    }
    if (action.timeScale > 0 && action.time >= clip.duration - 0.1) labels?.show();
    const box = boxNow().union(action.timeScale > 0 ? E : S);   // where the parts are and where they are going
    off.subVectors(camera.position, controls.target);
    const dist = off.length();
    const k = reduced ? 1 : 1 - Math.exp(-dt * 5);
    look.copy(off).normalize();
    if (swing) look.lerp(swing, k).normalize();
    const f = fit(box, look, fitAll), want = f.d * zoom;
    center.copy(f.t);
    controls.target.lerp(center, k);
    camera.position.copy(controls.target).addScaledVector(look, dist + (want - dist) * k);
    const done = holdAssemble <= 0 && (action.timeScale > 0 ? action.time >= clip.duration : action.time <= 0);
    const turned = !swing || look.angleTo(swing) < 1e-3;
    if (done && turned && controls.target.distanceTo(center) < want * 1e-3 && Math.abs(want - dist) < want * 1e-3) moving = false;
  };

  return {
    tick,
    draw: (dt) => { draw(); labels?.update(dt); },
    resize: (w, h) => { labels?.resize(w, h); },
  };
}

/* ---------- callouts: a dot on the part, a leader out to a column beside its group, name and spec ---------- */
function makeLabels(el, model, camera, data, ConvexHull) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "vw-lines");
  svg.setAttribute("aria-hidden", "true");
  const box = document.createElement("div");
  box.className = "vw-labels";
  box.setAttribute("aria-hidden", "true");
  el.append(svg, box);

  // each part's outline points: the corners of the 3D convex hull of it and its children, in its own frame
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  const items = data.map((d) => {
    const part = model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(d.object));
    if (!part) { console.warn("viewer: no part", d.object); return null; }
    inv.copy(part.matrixWorld).invert();
    const pts = [];
    part.traverse((o) => {
      if (!o.isMesh) return;
      m.multiplyMatrices(inv, o.matrixWorld);
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(m).clone());
    });
    let hull = pts;
    try {
      const h = new ConvexHull().setFromPoints(pts), set = new Set();
      for (const f of h.faces) { let e = f.edge; do { set.add(e.head().point); e = e.next; } while (e !== f.edge); }
      if (set.size >= 4) hull = [...set];
    } catch { /* flat part: keep every point */ }
    const g = document.createElementNS(NS, "g");
    const line = document.createElementNS(NS, "polyline");
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("r", "2.6");
    g.append(line, dot);
    svg.append(g);
    const div = document.createElement("div");
    div.className = "vw-label";
    const main = document.createElement("span");
    main.className = "vw-main";
    main.textContent = d.main;
    div.append(main);
    if (d.sub) {
      const sub = document.createElement("span");
      sub.className = "vw-sub";
      sub.textContent = d.sub;
      div.append(sub);
    }
    box.append(div);
    return { ...d, part, hull, g, line, dot, div, p: 0, delay: 0, w: 0, h: 0, ax: 0, ay: 0, y: 0, x0: 0, x1: 0 };
  }).filter(Boolean);

  const groups = [...new Set(items.map((i) => i.group))];
  const sideOf = {};                       // group -> "l" | "r"
  let W = 1, H = 1, want = 0, compact = false, measured = false;
  // sizes with the spec under the name (2) and beside it (1), for crowded columns
  const measure = () => {
    for (const it of items) {
      const shown = it.div.style.display;
      it.div.style.display = "";
      it.div.classList.remove("in");
      it.w2 = it.div.offsetWidth; it.h2 = it.div.offsetHeight;
      it.div.classList.add("in");
      it.w1 = it.div.offsetWidth; it.h1 = it.div.offsetHeight;
      it.div.style.display = shown;
    }
    measured = items.some((it) => it.w2 > 0);
  };
  document.fonts?.ready.then(() => { measured = false; });

  // screen outline of a part: project its hull points, take their 2D hull, and cut it at its middle row
  const pv = new THREE.Vector3();
  const project = (it) => {
    const pts = [];
    let y0 = Infinity, y1 = -Infinity;
    for (const q of it.hull) {
      pv.copy(q).applyMatrix4(it.part.matrixWorld).project(camera);
      const x = (pv.x * 0.5 + 0.5) * W, y = (0.5 - pv.y * 0.5) * H;
      pts.push([x, y]);
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const hull = hull2d(pts), mid = (y0 + y1) / 2;
    let xa = Infinity, xb = -Infinity;
    for (let i = 0; i < hull.length; i++) {
      const [ax, ay] = hull[i], [bx, by] = hull[(i + 1) % hull.length];
      if ((ay - mid) * (by - mid) > 0 || ay === by) continue;
      const x = ax + ((mid - ay) / (by - ay)) * (bx - ax);
      xa = Math.min(xa, x); xb = Math.max(xb, x);
    }
    if (!isFinite(xa)) { xa = Math.min(...pts.map((p) => p[0])); xb = Math.max(...pts.map((p) => p[0])); }
    it.ay = mid; it.x0 = xa; it.x1 = xb;
    it.minX = Math.min(...hull.map((p) => p[0])); it.maxX = Math.max(...hull.map((p) => p[0]));
  };

  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));
  const clamp01 = (t) => Math.min(1, Math.max(0, t));

  return {
    shown: () => want === 1 || items.some((it) => it.p > 0),
    show() {
      if (want === 1) return;
      want = 1;
      items.forEach(project);
      // top to bottom, like the renders: 50 ms apart
      [...items].sort((a, b) => a.ay - b.ay).forEach((it, i) => { it.delay = reduced ? 0 : i * 0.05; });
    },
    hide() {
      want = 0;
      [...items].sort((a, b) => b.ay - a.ay).forEach((it, i) => { it.delay = reduced ? 0 : i * 0.012; });
    },
    resize(w, h) { W = w; H = h; compact = w < 640; el.classList.toggle("vw-compact", compact); measured = false; },
    update(dt) {
      const active = want === 1 || items.some((it) => it.p > 0);
      svg.style.display = box.style.display = active && W >= 420 ? "" : "none";
      if (!active || W < 420) return;
      if (!measured) measure();
      for (const it of items) project(it);

      // which group sits left on screen labels to its left, the other to its right
      const cx = {};
      for (const g of groups) {
        const its = items.filter((i) => i.group === g);
        cx[g] = its.reduce((s, i) => s + (i.minX + i.maxX) / 2, 0) / its.length;
      }
      const order = [...groups].sort((a, b) => cx[a] - cx[b]);
      order.forEach((g, i) => { sideOf[g] = i === 0 && order.length > 1 ? "l" : "r"; });

      const pad = 12, gap = compact ? 22 : 34;
      // stack each column's text rows without overlap, as close to their parts' rows as fits; if a row
      // has to move more than 20px from its part, every column puts the specs beside the names
      const stack = (its, inline) => {
        for (const it of its) { it.w = inline ? it.w1 : it.w2; it.h = inline ? it.h1 : it.h2; it.inline = inline; }
        const mid = (it) => (compact || inline ? it.h / 2 : 9);
        let y = pad, moved = 0;
        for (const it of its) { it.y = Math.max(it.ay - mid(it), y); y = it.y + it.h + 3; }
        if (y - 3 > H - pad) {
          let lim = H - pad;
          for (let i = its.length - 1; i >= 0; i--) { its[i].y = Math.min(its[i].y, lim - its[i].h); lim = its[i].y - 3; }
        }
        for (const it of its) moved = Math.max(moved, Math.abs(it.y + mid(it) - it.ay));
        return moved;
      };
      const cols = groups.map((g) => ({ left: sideOf[g] === "l", its: items.filter((i) => i.group === g).sort((a, b) => a.ay - b.ay) }));
      const inline = !compact && Math.max(...cols.map((c) => stack(c.its, false))) > 20;
      for (const { left, its } of cols) {
        if (inline) stack(its, true);
        const edge = left ? Math.min(...its.map((i) => i.minX)) : Math.max(...its.map((i) => i.maxX));
        const widest = Math.max(...its.map((i) => i.w));
        const col = left ? Math.max(edge - gap, pad + widest) : Math.min(edge + gap, W - pad - widest);
        for (const it of its) {
          it.side = left ? "l" : "r";
          it.col = col;
          it.ax = left ? it.x0 : it.x1;
        }
      }

      for (const it of items) {
        if (want === 1) { if ((it.delay -= dt) <= 0) it.p = clamp01(it.p + dt / (reduced ? 1e-3 : 0.5)); }
        else if ((it.delay -= dt) <= 0) it.p = clamp01(it.p - dt / (reduced ? 1e-3 : 0.22));
        const left = it.side === "l", s = left ? -1 : 1;
        const ty = it.y + (compact || it.inline ? it.h / 2 : 9);  // leader meets the middle of the name line
        const x1 = it.col - s * 7, xe = x1 - s * Math.min(14, Math.abs(x1 - it.ax) / 2);
        const pts = [[it.ax, it.ay], [xe, it.ay], [x1, ty]];
        const len = Math.hypot(xe - it.ax, 0) + Math.hypot(x1 - xe, ty - it.ay);
        const pLine = ease(clamp01((it.p - 0.1) / 0.55)), pText = ease(clamp01((it.p - 0.5) / 0.5));
        it.line.setAttribute("points", pts.map((q) => q.join(",")).join(" "));
        it.line.style.strokeDasharray = `${len} ${len}`;
        it.line.style.strokeDashoffset = String(len * (1 - pLine));
        it.dot.setAttribute("cx", it.ax);
        it.dot.setAttribute("cy", it.ay);
        it.dot.style.opacity = String(ease(clamp01(it.p / 0.15)));
        it.g.style.display = it.p > 0 ? "" : "none";
        it.div.style.display = it.p > 0 ? "" : "none";
        it.div.classList.toggle("l", left);
        it.div.classList.toggle("in", !!it.inline);
        const tx = left ? it.col - it.w : it.col;
        it.div.style.transform = `translate(${tx + s * (1 - pText) * 8}px, ${it.y}px)`;
        it.div.style.opacity = String(pText);
      }
    },
  };
}

function hull2d(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}
