/* Vitrina 2D por capas: lámina recortada y animada (animacion.js), mar de puntos de fondo
   y visor a pantalla completa. Nada reacciona al paso del ratón (pedido por el usuario). */
const Vitrina = (() => {
  let stage, img, ph, fallback, lbImg;

  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Mar de puntos de luz, el mismo dibujo que la escena de SaltyMar (prototipo/web/olas.js), en calma:
  // cada punto es un punto del agua proyectado en perspectiva; las filas se separan hacia el horizonte,
  // las crestas brillan más que los valles y una niebla los apaga a lo lejos. Bajo la lámina el agua
  // se oscurece un poco (sombra), sin tocar la lámina. El paso del tiempo no depende de los fotogramas.
  const SEA_TONES = 14;
  const SEA_ION = [173, 216, 239], SEA_DEEP = [70, 118, 150];
  // Rizos sobre el mar de fondo: longitud (unidades del dibujo), periodo (s), desvío (rad), peso
  const SEA_RIPPLES = [[1.15, 1.7, -0.35, 1], [0.72, 1.3, 0.42, 0.7], [1.7, 2.0, 0.05, 0.6]];
  const mixRGB = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // Dibujo del mar sobre un contexto 2D, sin bucle ni observadores: lo usan la ficha (startSea) y las
  // miniaturas sin descubrir de la Dex (descubrir.js). options: tint (color de las crestas, [r, g, b]),
  // shadow (sombra bajo la lámina) y horizon (altura del horizonte, de 0 a 1).
  function createSeaPainter(ctx, options = {}) {
    let tint = options.tint || SEA_ION, shadow = options.shadow !== false;
    const horizonAt = options.horizon || 0.5;
    let anchorX = 0.5;
    let W = 0, H = 0, n = 0, X, Z, SX, SY, S, level;
    let focal = 1, horizon = 0, cam = 1.25, near = 1, far = 24;
    const phase = [0, 0, 0, 0, 0];
    const T = 7.5, omega = 2 * Math.PI / T;          // mar de fondo largo y tranquilo
    const A = 0.2, L = 6.2;                          // amplitud y longitud de onda del dibujo

    function grid() {
      focal = Math.max(W * 0.62, H * 0.95);
      horizon = H * horizonAt;
      // La fila más cercana cae justo bajo el borde inferior: no se calculan puntos que no se ven
      near = Math.max(0.8, (0.9 * focal * cam) / (H - horizon));
      const rows = W < 600 ? 44 : 56, open = (W / 2) / focal * 1.1;
      const xs = [], zs = [];
      for (let i = 0; i < rows; i++) {
        const z = near * (far / near) ** (i / (rows - 1));
        const step = (W < 600 ? 0.13 : 0.1) * z ** 0.62, half = z * open;
        // Cada fila empieza desplazada: así los puntos no se alinean en una columna en el centro
        const shift = ((i * 0.618034) % 1) * step;
        for (let x = -Math.floor(half / step) * step - shift; x <= half; x += step) { xs.push(x); zs.push(z); }
      }
      X = Float32Array.from(xs); Z = Float32Array.from(zs); n = xs.length;
      SX = new Float32Array(n); SY = new Float32Array(n); S = new Float32Array(n); level = new Uint8Array(n);
    }

    // Altura del agua en (x, z): llega de frente hacia quien mira, con un segundo tren algo girado
    function heightAt(x, z) {
      const k = 2 * Math.PI / L, k2 = k / 0.62, g2 = Math.PI + 0.35;
      const p1 = -k * z - phase[0];
      const p2 = k2 * (x * Math.sin(g2) + z * Math.cos(g2)) - phase[1];
      // Cresta algo más afilada que el valle, como en el mar real
      let y = A * (Math.sin(p1) + 0.16 * Math.cos(2 * p1) + 0.3 * Math.sin(p2));
      SEA_RIPPLES.forEach(([lr, , dev, w], i) => {
        const a = Math.PI + dev, kr = 2 * Math.PI / lr;
        y += 0.018 * w * Math.sin(kr * (x * Math.sin(a) + z * Math.cos(a)) - phase[2 + i]);
      });
      return y;
    }

    function paint() {
      if (!W || !H || !n) return;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);

      // Luz fría en el horizonte, aplastada
      ctx.save();
      ctx.translate(W / 2, horizon);
      ctx.scale(1, 0.22);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.75);
      glow.addColorStop(0, `rgba(${tint[0]},${tint[1]},${tint[2]},0.14)`);
      glow.addColorStop(1, `rgba(${tint[0]},${tint[1]},${tint[2]},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(-W, -H * 4, W * 2, H * 8);
      ctx.restore();

      // Sombra bajo la lámina
      const sx0 = W * anchorX, sy0 = horizon + (H - horizon) * 0.42;
      const rx = W * 0.27, ry = (H - horizon) * 0.24;

      const cx = W / 2;
      for (let i = 0; i < n; i++) {
        const x = X[i], z = Z[i], y = heightAt(x, z);
        const px = cx + focal * x / z, py = horizon + focal * (cam - y) / z;
        SX[i] = px; SY[i] = py;
        S[i] = clamp(focal * 0.021 / z, 1, 3.2);   // la escena es más pequeña que la de SaltyMar
        const fog = clamp((z - near) / (0.5 * near), 0, 1) * Math.exp(-1.5 * (z / far));
        const crest = clamp(0.5 + 0.5 * (y / A), 0, 1);
        let b = Math.min(1, fog * 1.1 * (0.4 + 0.6 * crest * crest));
        if (shadow) {
          const dx = (px - sx0) / rx, dy = (py - sy0) / ry;
          b *= 1 - 0.42 * Math.exp(-1.6 * (dx * dx + dy * dy));
        }
        level[i] = Math.round(b * (SEA_TONES - 1));
      }

      ctx.globalCompositeOperation = 'lighter';
      // Hilos finos a lo largo de algunas filas: dan sensación de superficie
      const [lr, lg, lb] = mixRGB(SEA_ION, tint, 0.75);
      ctx.lineWidth = 1;
      for (let i = 0, row = 0; i < n; row++) {
        const z = Z[i];
        let j = i;
        while (j < n && Z[j] === z) j++;
        if (row % 3 === 1 && z > near * 1.3) {
          ctx.strokeStyle = `rgba(${lr},${lg},${lb},${(0.1 * Math.exp(-2.4 * (z / far))).toFixed(3)})`;
          ctx.beginPath();
          for (let k = i; k < j; k++) (k === i ? ctx.moveTo : ctx.lineTo).call(ctx, SX[k], SY[k]);
          ctx.stroke();
        }
        i = j;
      }
      // Un relleno por tono, no por punto
      const valley = mixRGB(SEA_DEEP, tint, 0.55);
      for (let b = 1; b < SEA_TONES; b++) {
        const k = b / (SEA_TONES - 1), [r, g, bl] = mixRGB(valley, tint, k ** 0.8);
        ctx.fillStyle = `rgba(${r},${g},${bl},${(0.95 * k).toFixed(3)})`;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          if (level[i] !== b) continue;
          const s = S[i];
          ctx.rect(SX[i] - s / 2, SY[i] - s / 2, s, s);
        }
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(173, 216, 239, 0.12)';
      ctx.fillRect(0, Math.round(horizon) - 0.5, W, 1);
    }

    function advance(dt) {
      phase[0] += omega * dt;
      phase[1] += omega * 1.27 * dt;          // mar de fondo secundario más corto
      SEA_RIPPLES.forEach(([, p], i) => { phase[2 + i] += (2 * Math.PI / p) * dt; });
    }

    return {
      resize(width, height) { W = width; H = height; if (W && H) grid(); },
      setAnchorX(x) { anchorX = x; },
      setTint(rgb) { tint = rgb || SEA_ION; },
      setShadow(on) { shadow = !!on; },
      advance,
      paint,
      get width() { return W; },
      get height() { return H; }
    };
  }

  // Mar de la ficha: el dibujo anterior con su bucle a 30 fotogramas, que solo corre mientras se ve.
  // options: las de createSeaPainter y anchor (el elemento de la lámina: la sombra se centra bajo él).
  function startSea(canvas, options = {}) {
    const ctx = canvas.getContext('2d');
    const sea = createSeaPainter(ctx, options);
    const anchor = options.anchor || null;
    let visible = true, frameId = 0, last = 0;

    function measureAnchor() {
      if (!anchor) return;
      const a = anchor.getBoundingClientRect(), c = canvas.getBoundingClientRect();
      if (a.width && c.width) sea.setAnchorX(clamp((a.left + a.width / 2 - c.left) / c.width, 0.2, 0.8));
    }

    function loop(ms) {
      frameId = 0;
      if (!visible || document.hidden || !sea.width) return;
      if (ms - last >= 32) {
        sea.advance(clamp((ms - last) / 1000, 0, 0.064));   // tras una pausa no hay saltos
        last = ms;
        sea.paint();
      }
      frameId = requestAnimationFrame(loop);
    }

    function play() {
      if (reducedMotion()) { sea.paint(); return; }
      if (!frameId) { last = performance.now(); frameId = requestAnimationFrame(loop); }
    }

    new ResizeObserver(() => {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      if (!W || !H) return;
      const scale = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2.2e6 / (W * H)));
      canvas.width = Math.round(W * scale);
      canvas.height = Math.round(H * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      measureAnchor();
      sea.resize(W, H);
      sea.paint();
      play();
    }).observe(canvas);
    new IntersectionObserver(entries => { visible = entries[0].isIntersecting; if (visible) play(); }).observe(canvas);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) play(); });

    return {
      setTint(rgb) { sea.setTint(rgb); sea.paint(); },
      refresh() { measureAnchor(); sea.paint(); },
      setShadow(on) { sea.setShadow(on); sea.paint(); }
    };
  }

  function showFallback() {
    Animacion.stop();
    img.hidden = true;
    ph.hidden = true;
    img.classList.remove('is-loading');
    fallback.hidden = false;
    document.getElementById('btn-zoom').hidden = true;
  }

  let species = null;
  let alive = false;       // solo se mueven las especies ya avistadas

  function animate() {
    if (!alive) Animacion.stop();
    else if (!img.hidden && img.complete && img.naturalWidth) Animacion.start(img, species);
  }

  // La lámina nueva ya está lista para pintarse: deja de taparla la miniatura
  function loaded() {
    const want = img.getAttribute('src');
    const done = () => {
      if (img.getAttribute('src') !== want) return;      // entretanto se eligió otra especie
      img.classList.remove('is-loading');
      ph.hidden = true;
      animate();
    };
    (img.decode ? img.decode() : Promise.resolve()).then(done, done);
  }

  // src: ruta de la lámina o null · thumb: su miniatura, que ocupa su sitio mientras llega · seen: avistada
  // (solo entonces se anima) · fallback: SVG de respaldo
  function show({ src, thumb, seen, alt, fallback: svg, specimen }) {
    species = specimen;
    alive = seen;
    stage.classList.toggle('is-still', !seen);
    fallback.innerHTML = svg;
    if (!src) {
      img.removeAttribute('src');
      showFallback();
      return;
    }
    img.alt = alt;
    img.hidden = false;
    fallback.hidden = true;
    // Si la carga anterior falló, se vuelve a pedir en vez de dejar la imagen rota
    const broken = img.complete && !img.naturalWidth;
    if (img.getAttribute('src') !== src || broken) {
      Animacion.stop();
      // Nunca se ve la especie anterior: la lámina se oculta hasta estar lista y, mientras, se ve su
      // miniatura (pequeña y casi siempre ya guardada desde la Dex)
      img.classList.add('is-loading');
      if (thumb && thumb !== src) { ph.src = thumb; ph.hidden = false; }
      else ph.hidden = true;
      img.src = src;          // al terminar de cargar se anima
    } else {
      animate();
    }
  }

  /* ---------------------------------------------------------------- Visor a pantalla completa
     Sin zoom (pedido por el usuario): solo se mira la lámina entera. Entra y sale desde su sitio en la ficha,
     se pasa de una avistada a otra con flechas o deslizando, se cierra deslizando hacia abajo y, en vertical,
     se puede girar para que el pez apaisado ocupe toda la pantalla. */
  const lb = { open: false, ids: [], i: 0, shiny: null, rot: false, resolve: null, originId: null, originEl: null, opener: null, token: 0 };
  const byId = id => document.getElementById(id);
  const fitRect = (box, aspect) => {
    let w = box.width, h = w / aspect;
    if (h > box.height) { h = box.height; w = h * aspect; }
    return { w, h, cx: box.left + box.width / 2, cy: box.top + box.height / 2 };
  };

  // Desde el sitio de la lámina en la ficha hasta su sitio en el visor (null si no se puede calcular)
  function flipFrom() {
    const el = lb.originEl;
    if (!el || !el.isConnected || !el.naturalWidth) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const aspect = el.naturalWidth / el.naturalHeight;
    const a = fitRect(r, aspect), b = fitRect(byId('lb-frame').getBoundingClientRect(), aspect);
    return `translate(${a.cx - b.cx}px, ${a.cy - b.cy}px) scale(${a.w / b.w})`;
  }

  function layoutLb() {
    const f = byId('lb-frame').getBoundingClientRect();
    const portrait = f.height > f.width * 1.1;       // en vertical, girarla aprovecha la altura
    byId('lb-rotate').hidden = !portrait;
    if (!portrait) lb.rot = false;
    const w = byId('lb-wrap');
    w.style.width = `${lb.rot ? f.height : f.width}px`;
    w.style.height = `${lb.rot ? f.width : f.height}px`;
    w.style.transform = `translate(-50%, -50%) rotate(${lb.rot ? 90 : 0}deg)`;
    byId('lb-rotate').setAttribute('aria-pressed', lb.rot);
  }

  function showLb() {
    const d = lb.resolve(lb.ids[lb.i], lb.shiny);
    const many = lb.ids.length > 1, token = ++lb.token;
    const im = byId('lb-img'), ph = byId('lb-ph');
    byId('lb-name').textContent = d.name;
    byId('lb-sci').textContent = d.sci;
    byId('lb-count').textContent = many ? `${lb.i + 1} / ${lb.ids.length}` : '';
    byId('lb-prev').hidden = byId('lb-next').hidden = !many;
    const sh = byId('lb-shiny');
    sh.hidden = !d.hasShiny;
    sh.setAttribute('aria-pressed', d.shiny);
    // Mientras llega la lámina grande se ve su miniatura, nunca la especie anterior
    im.classList.add('is-loading');
    if (d.thumb && d.thumb !== d.src) { ph.src = d.thumb; ph.hidden = false; } else ph.hidden = true;
    im.alt = d.name;
    im.src = d.src;
    const done = () => {
      if (token !== lb.token) return;
      im.classList.remove('is-loading');
      ph.hidden = true;
    };
    (im.decode ? im.decode() : Promise.resolve()).then(done, done);
    layoutLb();
  }

  function openLightbox({ ids, index, resolve, originEl, onDismiss }) {
    Object.assign(lb, { open: true, ids, i: index, resolve, originId: ids[index], originEl, onDismiss, shiny: null, rot: false, opener: document.activeElement });
    const box = byId('lightbox');
    box.hidden = false;
    showLb();
    byId('lb-close').focus();
    if (reducedMotion()) return;
    box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    const from = flipFrom();
    if (from) byId('lb-stage').animate([{ transform: from }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  }

  function closeLightbox(instant) {
    if (!lb.open) return;
    lb.open = false;
    lb.token++;
    const box = byId('lightbox');
    const finish = () => {
      box.hidden = true;
      box.style.background = '';
      byId('lb-stage').style.transform = '';
      if (lb.opener && lb.opener.isConnected && lb.opener.focus) lb.opener.focus();
    };
    if (reducedMotion() || instant) { finish(); return; }
    // Vuelve a su sitio solo si sigue siendo la misma especie y no está girada; si no, se desvanece
    const from = !lb.rot && lb.ids[lb.i] === lb.originId ? flipFrom() : null;
    box.style.pointerEvents = 'none';
    const cur = byId('lb-stage').style.transform || 'none';
    const anims = [box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' })];
    if (from) anims.push(byId('lb-stage').animate([{ transform: cur }, { transform: from }], { duration: 280, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }));
    Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => {
      anims.forEach(a => a.cancel());
      box.style.pointerEvents = '';
      finish();
    });
  }

  function stepLightbox(dir) {
    if (!lb.open || lb.ids.length < 2) return;
    lb.i = (lb.i + dir + lb.ids.length) % lb.ids.length;
    lb.shiny = null;
    showLb();
    if (!reducedMotion()) byId('lb-stage').animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
  }

  function initLightbox() {
    const box = byId('lightbox'), frame = byId('lb-frame'), stage = byId('lb-stage');
    byId('lb-prev').addEventListener('click', () => stepLightbox(-1));
    byId('lb-next').addEventListener('click', () => stepLightbox(1));
    byId('lb-rotate').addEventListener('click', () => { lb.rot = !lb.rot; layoutLb(); });
    byId('lb-shiny').addEventListener('click', () => {
      lb.shiny = !lb.resolve(lb.ids[lb.i], lb.shiny).shiny;
      showLb();
    });
    window.addEventListener('resize', () => { if (lb.open) layoutLb(); });

    // Teclado: flechas para cambiar de especie y tabulador atrapado dentro del visor
    document.addEventListener('keydown', e => {
      if (!lb.open) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); }
      else if (e.key === 'Tab') {
        const items = [...box.querySelectorAll('button')].filter(b => !b.hidden);
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });

    // Deslizar: a los lados cambia de especie, hacia abajo cierra
    let drag = null;
    frame.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || !lb.open) return;
      drag = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, mode: null };
      frame.setPointerCapture(e.pointerId);
    });
    frame.addEventListener('pointermove', e => {
      if (!drag) return;
      drag.dx = e.clientX - drag.x;
      drag.dy = e.clientY - drag.y;
      if (!drag.mode && Math.max(Math.abs(drag.dx), Math.abs(drag.dy)) > 8) drag.mode = drag.dy > Math.abs(drag.dx) ? 'down' : 'side';
      if (drag.mode === 'down') {
        stage.style.transform = `translateY(${Math.max(0, drag.dy)}px)`;
        box.style.background = `rgba(6, 13, 16, ${1 - Math.min(Math.max(0, drag.dy) / 320, 0.6)})`;
      } else if (drag.mode === 'side') {
        stage.style.transform = `translateX(${drag.dx * 0.4}px)`;
      }
    });
    const release = () => {
      if (!drag) return;
      const { mode, dx, dy } = drag;
      drag = null;
      const cur = stage.style.transform || 'none';
      stage.style.transform = '';
      box.style.background = '';
      if (mode === 'down' && dy > 90) { stage.style.transform = cur; lb.onDismiss(); return; }
      if (mode === 'side' && Math.abs(dx) > 60) { stepLightbox(dx < 0 ? 1 : -1); return; }
      if (mode && !reducedMotion()) stage.animate([{ transform: cur }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    };
    frame.addEventListener('pointerup', release);
    frame.addEventListener('pointercancel', release);
  }

  /* Respuesta de los botones: hundido al tocar; al soltar, rebote, un destello donde se ha tocado
     y un pequeño gesto del icono. Nada de esto retrasa la acción. */
  const TAPPABLE = '.btn, .vitrina-nav button, .vitrina-close, .vitrina-zoom, .lb-nav, .chip, .filter-toggle, .sym-btn';

  function initTap() {
    let pressed = null;
    const release = () => { pressed?.classList.remove('is-pressed'); pressed = null; };
    document.addEventListener('pointerdown', e => {
      release();
      const el = e.target.closest(TAPPABLE);
      if (!el || el.disabled || e.button > 0) return;
      pressed = el;
      el.classList.add('is-pressed');
    }, { passive: true });
    // pointercancel: el dedo estaba desplazando la página, no pulsando
    document.addEventListener('pointerup', release, { passive: true });
    document.addEventListener('pointercancel', release, { passive: true });
    window.addEventListener('blur', release);

    // En captura, antes de que la acción vuelva a pintar el botón o lo oculte
    document.addEventListener('click', e => {
      const el = e.target.closest(TAPPABLE);
      if (!el || el.disabled || reducedMotion()) return;
      const box = el.getBoundingClientRect();
      const keyboard = !e.detail;
      const x = keyboard ? box.width / 2 : e.clientX - box.left;
      const y = keyboard ? box.height / 2 : e.clientY - box.top;
      const id = el.id;
      setTimeout(() => {
        // Algunos botones se crean de nuevo al pulsarlos (Avistada, Shiny): el efecto va en el nuevo
        const target = el.isConnected ? el
          : (id && document.getElementById(id)) || document.elementFromPoint(box.left + x, box.top + y)?.closest(TAPPABLE);
        if (target) bounce(target, x, y);
      }, 0);
    }, true);
  }

  function bounce(el, x, y) {
    el.animate([{ scale: 0.95 }, { scale: 1.035, offset: 0.45 }, { scale: 0.992, offset: 0.75 }, { scale: 1 }],
      { duration: 420, easing: 'ease-out' });

    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.querySelector(':scope > .tap-fx')?.remove();
    const fx = document.createElement('span');
    fx.className = 'tap-fx';
    fx.setAttribute('aria-hidden', 'true');
    fx.style.setProperty('--x', `${x}px`);
    fx.style.setProperty('--y', `${y}px`);
    fx.style.setProperty('--d', `${Math.max(el.offsetWidth, el.offsetHeight) * 2.4}px`);
    el.append(fx);
    setTimeout(() => fx.remove(), 520);

    const icon = el.querySelector(':scope > svg');
    if (!icon) return;
    const label = `${el.id} ${el.getAttribute('aria-label') || ''} ${el.textContent}`;
    const move = /anterior|atrás/i.test(label) ? [{ translate: '0' }, { translate: '-3px' }, { translate: '0' }]
      : /siguiente/i.test(label) ? [{ translate: '0' }, { translate: '3px' }, { translate: '0' }]
        : /shiny/i.test(label) ? [{ rotate: '0deg', scale: 1 }, { rotate: '45deg', scale: 1.3 }, { rotate: '90deg', scale: 1 }]
          : [{ scale: 1 }, { scale: 1.18 }, { scale: 1 }];
    icon.animate(move, { duration: 380, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)' });
  }

  function init() {
    stage = document.getElementById('stage');
    img = document.getElementById('specimen-img');
    ph = document.getElementById('specimen-ph');
    fallback = document.getElementById('specimen-fallback');
    initLightbox();

    startSea(document.getElementById('sea-canvas'), { anchor: document.getElementById('specimen-art') });
    Animacion.init(document.getElementById('specimen-art'), document.getElementById('specimen-canvas'), animate);
    img.addEventListener('load', loaded);
    img.addEventListener('error', () => { if (img.hasAttribute('src')) showFallback(); });
    document.getElementById('specimen-art').addEventListener('click', () => {
      if (!img.hidden && !stage.classList.contains('is-locked')) window.openLightbox();
    });
    // Safari puede ignorar el «sin zoom» de la cabecera: el pellizco se corta también aquí, en toda la app
    document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
    // Sin un oyente de toque, Safari del iPhone no dibuja el estado :active de los botones
    document.addEventListener('touchstart', () => {}, { passive: true });
    initTap();

    // La pantalla completa es para mirar la lámina entera: ni pellizco, ni doble clic, ni rueda la amplían
    const lightbox = document.getElementById('lightbox');
    const block = e => e.preventDefault();
    lightbox.addEventListener('wheel', block, { passive: false });
    for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'touchmove']) {
      lightbox.addEventListener(type, block, { passive: false });
    }
  }

  return { init, show, openLightbox, closeLightbox, stepLightbox, startSea, createSeaPainter, reducedMotion };
})();
