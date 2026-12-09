/* Especies sin descubrir en la Dex (pedido por el usuario el 9-12-2026): la miniatura es un arte fijo, la
   silueta recortada de la lámina bajo un foco de luz, sobre una franja quieta del mar de puntos y con un
   candado. La ficha también la muestra en silueta con candado. Al marcarla avistada el candado se abre,
   la especie sale de la silueta con unas partículas de luz y el botón «Avistada» da un destello.

   Rendimiento: nada se anima en reposo. El mar es una sola imagen, dibujada una vez y compartida.
   Efectos: no se repiten si se pulsa muy seguido, se cancelan si se quita el avistamiento y no se hacen
   con «reducir movimiento». Identificar y el comparador siguen en color, para poder reconocer la especie. */
const Descubrir = (() => {
  const FX_GAP = 900;              // ms entre dos cambios de la misma especie para que haya efecto
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const still = () => Vitrina.reducedMotion();

  let lockSVG = '';                // el candado (ICONS.lock de app.js)
  let plateFor = () => null;       // id → elemento de la lámina en la Dex (lo da app.js)
  let sheetOpen = () => false;     // en el móvil la ficha tapa la Dex: el revelado espera a que se cierre

  /* ------------------------------------------------------------ Fondo fijo de las miniaturas */
  // Un solo cuadro del mar de puntos de la ficha, dibujado una vez al abrir la app y compartido por todas
  // las miniaturas sin descubrir como imagen de fondo: sin animación ni lienzos por recuadro.
  function paintStill() {
    const W = 320, H = 180, k = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * k;
    canvas.height = H * k;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const sea = Vitrina.createSeaPainter(ctx, { horizon: 0.6 });
    sea.resize(W, H);
    sea.advance(1.3);                 // un instante con el mar de fondo bien formado
    sea.paint();
    canvas.toBlob(blob => {
      if (blob) document.documentElement.style.setProperty('--sea-still', `url("${URL.createObjectURL(blob)}")`);
    }, 'image/png');
  }

  // La Dex se rehace entera (reiniciar, importar): se olvidan los revelados pendientes
  function reset() {
    revealIO.disconnect();
    pending.clear();
  }

  /* ------------------------------------------------------------ Cuándo hay efecto */
  const lastToggle = new Map();

  // Se llama en cada cambio de avistada; devuelve si toca efecto (no si se pulsa muy seguido)
  function allowFx(id) {
    const now = performance.now(), prev = lastToggle.get(id) || -Infinity;
    lastToggle.set(id, now);
    return !still() && now - prev > FX_GAP;
  }

  /* ------------------------------------------------------------ Revelado de la foto en la Dex */
  const pending = new Set();
  const revealIO = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const id = Number(e.target.dataset.species);
      revealIO.unobserve(e.target);
      if (pending.has(id) && !sheetOpen()) { pending.delete(id); reveal(e.target); }
      else if (pending.has(id)) revealIO.observe(e.target);   // sigue tapada: espera
    }
  });

  function queueReveal(id) { pending.add(id); }

  function cancel(id) {
    pending.delete(id);
    const plate = plateFor(id);
    if (plate) revealIO.unobserve(plate);
    if (stageId === id) clearStage();
  }

  // Revela las pendientes que ya se ven; las demás, cuando aparezcan
  function flush() {
    for (const id of [...pending]) {
      const plate = plateFor(id);
      if (!plate) { pending.delete(id); continue; }
      if (plate.hidden || sheetOpen()) { revealIO.observe(plate); continue; }
      const r = plate.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight && r.width) { pending.delete(id); reveal(plate); }
      else revealIO.observe(plate);
    }
  }

  /* ------------------------------------------------------------ Piezas del desbloqueo */
  const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
  const UNLOCK_AT = 420;           // ms: el candado ya está abierto y empieza a verse la especie

  // El candado se abre: un leve pulso, el arco sube, gira sobre su pata derecha y el candado se va.
  // El color pasa de ion a coral al soltarse, como un «clic».
  function openLock(lock) {
    const shackle = lock.querySelector('.lock-shackle');
    const anims = [
      lock.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)', offset: 0.3 }, { transform: 'scale(1)' }],
        { duration: 300, easing: 'ease-out' }),
      lock.animate([{ color: 'var(--ion)' }, { color: 'var(--coral)' }], { duration: 120, delay: 200, easing: 'ease-out', fill: 'forwards' }),
      lock.animate([{ opacity: 1, transform: 'translateY(0) scale(1)' }, { opacity: 0, transform: 'translateY(-8px) scale(1.1)' }],
        { duration: 320, delay: UNLOCK_AT + 80, easing: EASE, fill: 'forwards' })
    ];
    if (shackle) anims.push(shackle.animate([
      { transform: 'translateY(0) scaleX(1)' },
      { transform: 'translateY(-2.6px) scaleX(1)', offset: 0.34 },
      { transform: 'translateY(-2.6px) scaleX(-1)' }
    ], { duration: 400, delay: 60, easing: EASE, fill: 'forwards' }));
    return anims;
  }

  // La especie sale de la silueta: de negro con filo de luz a su color, con un leve brillo de paso.
  // Sin cambiar de tamaño (pedido por el usuario: la foto no debe encogerse).
  function toColor(el) {
    return el.animate([
      { filter: 'brightness(0) drop-shadow(0 0 1px rgba(173, 216, 239, 0.7))' },
      { filter: 'brightness(1.16) drop-shadow(0 0 8px rgba(173, 216, 239, 0.3))', offset: 0.55 },
      { filter: 'brightness(1) drop-shadow(0 0 0 rgba(173, 216, 239, 0))' }
    ], { duration: 700, delay: UNLOCK_AT, easing: EASE, fill: 'backwards' });
  }

  // Partículas: puntos de luz que suben desde el animal y se apagan (unos pocos en coral, u oro si es Shiny)
  function burst(layer, { n = 18, rx = 30, ry = 26, reach = 1, gold = false } = {}) {
    const glow = document.createElement('span');
    glow.className = 'reveal-glow';
    layer.append(glow);
    glow.animate([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, offset: 0.3 }, { opacity: 0, transform: 'scale(1.2)' }],
      { duration: 800, delay: UNLOCK_AT, easing: 'ease-out', fill: 'both' });
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const r = 0.55 + Math.random() * 0.45;
      p.style.left = `${50 + Math.cos(a) * rx * r}%`;
      p.style.top = `${54 + Math.sin(a) * ry * r}%`;
      p.style.setProperty('--s', `${(1.6 + Math.random() * 1.6).toFixed(1)}px`);
      if (i % 5 === 0) p.className = gold ? 'gold' : 'coral';
      layer.append(p);
      const dx = Math.cos(a) * (6 + Math.random() * 14) * reach, dy = -(12 + Math.random() * 26) * reach;
      p.animate([
        { transform: 'translate(0, 0) scale(0.4)', opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(1)`, opacity: 0 }
      ], { duration: 700 + Math.random() * 350, delay: UNLOCK_AT + 30 + Math.random() * 160, easing: EASE, fill: 'both' });
    }
  }

  function fxLayer() {
    const layer = document.createElement('span');
    layer.className = 'reveal-fx';
    layer.setAttribute('aria-hidden', 'true');
    return layer;
  }

  /* ------------------------------------------------------------ Desbloqueo en la Dex */
  function reveal(plate) {
    const art = plate.querySelector('.plate-art');
    if (!art || art.classList.contains('is-hidden') || art.querySelector('.reveal-fx')) return;
    const pic = art.querySelector('.thumb, svg');
    if (pic) toColor(pic);
    const layer = fxLayer();
    const lock = document.createElement('span');
    lock.className = 'lock plate-lock';
    lock.innerHTML = lockSVG;
    layer.append(lock);
    art.append(layer);
    openLock(lock);
    burst(layer, { gold: Boolean(plate.querySelector('.shiny-glyph')) });
    setTimeout(() => layer.remove(), UNLOCK_AT + 1300);
  }

  /* ------------------------------------------------------------ Desbloqueo en la ficha */
  let stageId = null, stageAnims = [], stageLayer = null, stageTimer = 0;

  function clearStage() {
    stageAnims.forEach(a => a.cancel());
    stageAnims = [];
    if (stageLayer) stageLayer.remove();
    stageLayer = null;
    clearTimeout(stageTimer);
    const stage = document.getElementById('stage');
    if (stage) stage.classList.remove('is-unlocking');
    stageId = null;
  }

  // La ficha cambia de especie mientras se abre el candado: se corta
  function stageShows(id) { if (stageId !== null && stageId !== id) clearStage(); }

  function unlockStage(id) {
    clearStage();
    if (still()) return;
    const stage = document.getElementById('stage');
    const scene = stage.querySelector('.stage-scene');
    const art = document.getElementById('specimen-art');
    const lock = document.getElementById('stage-lock');
    stageId = id;
    stage.classList.add('is-unlocking');           // el candado sigue a la vista mientras se abre
    stageLayer = fxLayer();
    scene.append(stageLayer);
    stageAnims = [...openLock(lock), toColor(art)];
    burst(stageLayer, { n: 26, rx: 34, ry: 30, reach: 1.7, gold: document.getElementById('btn-shiny')?.getAttribute('aria-pressed') === 'true' });
    stageTimer = setTimeout(clearStage, UNLOCK_AT + 1300);
  }

  /* ------------------------------------------------------------ Destello del botón «Avistada» */
  let flashUntil = 0;

  function flash(btn) {
    const now = performance.now();
    if (!btn || still() || now < flashUntil) return;
    flashUntil = now + 700;
    btn.querySelectorAll('.btn-fx, .btn-ring').forEach(el => el.remove());
    const ease = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

    const fx = document.createElement('span');
    fx.className = 'btn-fx';
    fx.innerHTML = '<span class="btn-sheen"></span>';
    const ring = document.createElement('span');
    ring.className = 'btn-ring';
    btn.append(fx, ring);

    fx.firstChild.animate([{ transform: 'translateX(-130%)' }, { transform: 'translateX(130%)' }], { duration: 700, easing: ease, fill: 'both' });
    ring.animate([
      { boxShadow: '0 0 0 0 color-mix(in srgb, var(--coral) 55%, transparent)' },
      { boxShadow: '0 0 0 10px color-mix(in srgb, var(--coral) 0%, transparent)' }
    ], { duration: 700, easing: ease, fill: 'both' });
    btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.03)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
    const ico = btn.querySelector('.ico');
    if (ico) ico.animate([{ transform: 'scale(0.55)', opacity: 0.2 }, { transform: 'scale(1.14)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], { duration: 440, easing: ease });
    const tick = btn.querySelector('.tick');
    if (tick) tick.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 380, delay: 120, easing: ease, fill: 'backwards' });
    setTimeout(() => { fx.remove(); ring.remove(); }, 760);
  }

  function init(options) {
    lockSVG = options.lock;
    plateFor = options.plateFor;
    sheetOpen = options.sheetOpen;
    paintStill();
  }

  return { init, reset, allowFx, queueReveal, cancel, flush, flash, unlockStage, stageShows };
})();
