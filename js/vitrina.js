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

  function openLightbox({ src, name, sci }) {
    lbImg.src = src;
    lbImg.alt = name;
    document.getElementById('lb-name').textContent = name;
    document.getElementById('lb-sci').textContent = sci;
    document.getElementById('lightbox').hidden = false;
    document.getElementById('lb-close').focus();
  }

  function closeLightbox() {
    document.getElementById('lightbox').hidden = true;
  }

  function init() {
    stage = document.getElementById('stage');
    img = document.getElementById('specimen-img');
    ph = document.getElementById('specimen-ph');
    fallback = document.getElementById('specimen-fallback');
    lbImg = document.getElementById('lb-img');

    startSea(document.getElementById('sea-canvas'), { anchor: document.getElementById('specimen-art') });
    Animacion.init(document.getElementById('specimen-art'), document.getElementById('specimen-canvas'), animate);
    img.addEventListener('load', loaded);
    img.addEventListener('error', () => { if (img.hasAttribute('src')) showFallback(); });
    document.getElementById('specimen-art').addEventListener('click', () => {
      if (!img.hidden && !stage.classList.contains('is-locked')) window.openLightbox();
    });
    // La pantalla completa es para mirar la lámina entera: ni pellizco, ni doble clic, ni rueda la amplían
    const lightbox = document.getElementById('lightbox');
    const block = e => e.preventDefault();
    lightbox.addEventListener('wheel', block, { passive: false });
    for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'touchmove']) {
      lightbox.addEventListener(type, block, { passive: false });
    }
  }

  return { init, show, openLightbox, closeLightbox, startSea, createSeaPainter, reducedMotion };
})();
