/* Vida para las láminas: la imagen 2D se deforma sobre una malla (WebGL, sin modelos ni librerías).

   La idea para que se vea natural: un pez visto de lado no mueve la cola arriba y abajo, la mueve
   hacia el que mira y hacia el fondo. Por eso la onda ocurre en profundidad y solo se ve su efecto:
   la cola se acorta al girar, crece un poco al acercarse y cambia de luz. Las aletas traseras
   ondulan.

   Regla: la cabeza y las branquias no se deforman nunca. Si algo se mueve ahí, parece que el pez
   nada con la cabeza. No añadir respiración, boca ni aletas pectorales colocadas a ojo.

   La silueta de cada lámina se mide para saber dónde están el lomo y el vientre. Para no perder
   nitidez, la textura se prepara al tamaño del lienzo, con filtro bicúbico y al doble de resolución.
   Se asume el animal mirando a la izquierda. Sin WebGL o con "menos movimiento", imagen fija. */
const Animacion = (() => {
  const COLS = 120, ROWS = 60;
  const FILL = 0.94;          // margen para que el movimiento no se salga
  const SUPERSAMPLE = 2;      // se dibuja al doble y el navegador lo reduce: nítido también en movimiento
  const MAX_RATIO = 4;        // tope de píxeles del lienzo por píxel CSS
  const RAMP = 2.2;           // segundos en pasar de imagen quieta a movimiento pleno

  /* Longitudes en fracciones de la lámina, ritmos en radianes por segundo.
     tail: onda en profundidad · from: dónde empieza (0 cabeza, 1 cola) · waves: ondas a lo largo
     beat: ritmo de la cola · fin/finBeat: aletas del borde · hold: por delante de aquí nada se deforma
     fluke: cola de cetáceo (arriba-abajo) · wing: aleteo · sway: vaivén anclado abajo
     arms: brazos · pulse: manto que bombea · drift: flotación del cuerpo entero (0 en los peces: su cabeza no se mueve nada) */
  const MOTIONS = {
    reefFish:  { tail: 0.062, from: 0.46, waves: 0.70, beat: 3.0, fin: 0.0030, finBeat: 4.2, drift: 0 },
    pelagic:   { tail: 0.038, from: 0.62, waves: 0.70, beat: 5.2, fin: 0.0010, finBeat: 6.0, drift: 0 },
    shark:     { tail: 0.060, from: 0.42, waves: 0.80, beat: 1.8, fin: 0.0010, finBeat: 2.0, drift: 0 },
    trumpet:   { tail: 0.018, from: 0.60, waves: 1.00, beat: 2.4, fin: 0.0040, finBeat: 7.5, hold: 0.60, drift: 0 },
    puffer:    { tail: 0.045, from: 0.68, waves: 0.55, beat: 3.4, fin: 0.0050, finBeat: 8.0, hold: 0.55, drift: 0 },
    eel:       { tail: 0.045, from: 0.22, waves: 1.40, beat: 2.2, fin: 0.0020, finBeat: 3.0, hold: 0.35, drift: 0 },
    cetacean:  { fluke: 0.030, from: 0.52, waves: 0.35, beat: 1.35, drift: 0.9 },
    ray:       { wing: 0.022, beat: 1.5, hold: 0.22, drift: 0.6 },
    flatfish:  { fin: 0.0050, finBeat: 2.6, hold: 0.32, drift: 0.12 },
    turtle:    { wing: 0.013, beat: 1.15, hold: 0.28, drift: 1.0 },
    octopus:   { arms: 0.010, pulse: 0.006, beat: 1.1, drift: 0.45 },
    squid:     { arms: 0.0055, pulse: 0.005, fin: 0.0060, finBeat: 3.6, beat: 1.5, drift: 0.8 },
    anemone:   { sway: 0.022, beat: 0.85, drift: 0 },
    crab:      { pulse: 0.0030, fin: 0.0022, finBeat: 1.7, beat: 1.4, hold: 0, drift: 0.10 },
    lobster:   { pulse: 0.0025, fin: 0.0030, finBeat: 1.6, beat: 1.3, hold: 0, drift: 0.18 },
    nudi:      { pulse: 0.0060, fin: 0.0055, finBeat: 1.4, beat: 0.9, hold: 0, drift: 0.18 }
  };
  const PATTERNS = {
    seahorse: { fin: 0.0045, finBeat: 9.0, hold: 0.45, drift: 1.2 },
    mola:     { fin: 0.0120, finBeat: 1.7, beat: 1.7, drift: 0 },
    star:     { pulse: 0.0018, beat: 0.5, drift: 0 },
    urchin:   { fin: 0.0024, finBeat: 1.1, beat: 0.6, hold: 0, drift: 0 }
  };
  const PARTS = ['tail', 'from', 'waves', 'beat', 'fin', 'finBeat', 'hold', 'fluke', 'wing', 'sway', 'arms', 'pulse', 'drift'];

  const profile = species => ({ hold: 0.46, ...(PATTERNS[species.m.pat] || MOTIONS[species.m.arch] || MOTIONS.reefFish) });

  const VERTEX = `
    attribute vec2 aUv;
    attribute float aBody;     // altura dentro de la silueta: 0 lomo, 1 vientre
    uniform vec4 uRect;        // x, y, ancho, alto de la lámina en píxeles del lienzo
    uniform vec2 uCanvas;
    uniform float uRamp, uPhase, uEffort, uFinPhase, uTime;
    uniform float uTail, uFrom, uWaves, uHold, uFin, uFluke, uWing, uSway, uArms, uPulse, uDrift, uBeat;
    varying vec2 vUv;
    varying float vShade;

    // Cuánto se acerca (+) o se aleja (-) cada punto del cuerpo: nada en la cabeza, máximo en la cola
    float envelope(float x) {
      float e = clamp((x - uFrom) / (1.0 - uFrom), 0.0, 1.0);
      return e * e * (1.6 - 0.6 * e);
    }
    float depth(float x) {
      return uTail * uEffort * envelope(x) * sin(x * uWaves * 6.2832 - uPhase);
    }
    float slopeAt(float x) { return (depth(x + 0.01) - depth(x - 0.01)) / 0.02; }

    void main() {
      vec2 uv = aUv;                       // x: 0 cabeza (izquierda) → 1 cola; y: 0 arriba → 1 abajo
      vec2 p = uv;
      float shade = 0.0;

      if (uTail > 0.0) {
        // Lo que gira se ve más corto: se acumula el acortamiento desde la cabeza hasta este punto
        float lost = 0.0;
        float span = max(uv.x - uFrom, 0.0) / 8.0;
        for (int i = 0; i < 8; i++) {
          float s = slopeAt(uFrom + span * (float(i) + 0.5));
          lost += (1.0 - 1.0 / sqrt(1.0 + s * s)) * span;
        }
        float z = depth(uv.x);
        p.x -= lost * 1.8;
        p.y = 0.5 + (p.y - 0.5) * (1.0 + z * 0.85);     // perspectiva
        p.y += z * 0.07;
        shade += clamp(slopeAt(uv.x) * 0.16, -0.075, 0.075) * smoothstep(uFrom - 0.1, uFrom + 0.2, uv.x);
      }

      // Todo lo que va por delante de uHold (cabeza y branquias) se queda como está
      float free = uHold > 0.0 ? smoothstep(uHold, uHold + 0.22, uv.x) : 1.0;

      // Aletas del borde: una onda corta por la parte trasera del lomo y del vientre
      float edge = smoothstep(0.52, 1.0, abs(aBody - 0.5) * 2.0) * free;
      float ripple = sin(uv.x * 17.0 - uFinPhase + step(0.5, aBody) * 1.9);
      p.y += edge * ripple * uFin;
      p.x += edge * cos(uv.x * 17.0 - uFinPhase) * uFin * 0.45;
      shade += edge * ripple * min(uFin * 6.0, 0.05);

      // Cetáceos: la cola bate en vertical
      if (uFluke > 0.0) {
        float e = envelope(uv.x);
        float w = uv.x * uWaves * 6.2832 - uPhase;
        p.y += e * sin(w) * uFluke * uEffort;
        p.x -= e * abs(cos(w)) * uFluke * 0.30;
        shade += e * cos(w) * min(uFluke * 2.0, 0.06);
      }

      // Aleteo amplio (rayas, tortugas): los extremos van con retraso respecto al centro
      if (uWing > 0.0) {
        vec2 c = uv - 0.5;
        float w = clamp(dot(c, c) * 3.0, 0.0, 1.0) * free;
        float a = uPhase - length(c) * 3.4;
        p.y += w * sin(a) * uWing;
        p.x += w * cos(a) * uWing * 0.18 * sign(c.x);
        shade += w * cos(a) * min(uWing * 2.5, 0.055);
      }

      // Anclado abajo: el oleaje empuja todo a la vez y las puntas tiemblan un poco más
      if (uSway > 0.0) {
        float w = pow(1.0 - uv.y, 1.7);
        p.x += w * uSway * (sin(uPhase + uv.y * 1.4) + 0.30 * sin(uPhase * 1.9 + uv.x * 8.0 + uv.y * 4.0));
        p.y += w * uSway * 0.22 * sin(uPhase * 1.3 + uv.x * 10.0);
      }

      // Brazos de cefalópodo, cada vez más libres lejos de la cabeza
      if (uArms > 0.0) {
        float w = smoothstep(0.38, 1.0, max(uv.x, uv.y));
        p.x += w * uArms * sin(uPhase * 1.25 + uv.y * 8.0 + uv.x * 3.0);
        p.y += w * uArms * cos(uPhase + uv.x * 9.0);
      }

      // Manto que se hincha y se vacía
      p = 0.5 + (p - 0.5) * (1.0 + uPulse * sin(uTime * uBeat * 1.15));

      p = mix(uv, p, uRamp);
      vec2 px = uRect.xy + uRect.zw * p;

      // Flotación del cuerpo entero, muy leve y sin girar: un cabeceo haría bascular la cabeza
      px.y += uDrift * uRamp * uCanvas.y * (0.0038 * sin(uTime * 0.55) + 0.0014 * sin(uTime * 0.93 + 2.0));
      px.x += uDrift * uRamp * uCanvas.x * 0.0022 * sin(uTime * 0.29);

      vUv = uv;
      vShade = shade * uRamp;
      gl_Position = vec4(px.x / uCanvas.x * 2.0 - 1.0, 1.0 - px.y / uCanvas.y * 2.0, 0.0, 1.0);
    }`;

  // Bicúbico Catmull-Rom en 9 lecturas: no emborrona al moverse entre píxeles
  const FRAGMENT = `
    precision highp float;
    uniform sampler2D uTex;
    uniform vec2 uTexSize;
    varying vec2 vUv;
    varying float vShade;
    void main() {
      vec2 pos = vUv * uTexSize;
      vec2 p1 = floor(pos - 0.5) + 0.5;
      vec2 f = pos - p1;
      vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
      vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
      vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
      vec2 w3 = f * f * (-0.5 + 0.5 * f);
      vec2 w12 = w1 + w2;
      vec2 a = (p1 - 1.0) / uTexSize;
      vec2 b = (p1 + w2 / w12) / uTexSize;
      vec2 c = (p1 + 2.0) / uTexSize;
      vec4 color =
        (texture2D(uTex, vec2(a.x, a.y)) * w0.x + texture2D(uTex, vec2(b.x, a.y)) * w12.x + texture2D(uTex, vec2(c.x, a.y)) * w3.x) * w0.y +
        (texture2D(uTex, vec2(a.x, b.y)) * w0.x + texture2D(uTex, vec2(b.x, b.y)) * w12.x + texture2D(uTex, vec2(c.x, b.y)) * w3.x) * w12.y +
        (texture2D(uTex, vec2(a.x, c.y)) * w0.x + texture2D(uTex, vec2(b.x, c.y)) * w12.x + texture2D(uTex, vec2(c.x, c.y)) * w3.x) * w3.y;
      color.a = clamp(color.a, 0.0, 1.0);
      gl_FragColor = vec4(clamp(color.rgb * (1.0 + vShade), 0.0, color.a), color.a);   // alfa premultiplicado
    }`;

  let canvas, host, gl, uniforms, indexCount, texture, bodyBuffer;
  let source = null;          // imagen original cargada
  let motion = MOTIONS.reefFish;
  let frame = 0, inView = true, ready = false, failed = false;
  let began = 0;              // cuándo empezó a moverse esta lámina
  let seed = 0;               // para que dos especies no se muevan al compás
  let onReady = () => {};
  let lost = false;           // el sistema ha retirado el contexto gráfico y aún no lo ha devuelto

  const stillWanted = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function compile(type, code) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  function attribute(program, name, size, data) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    return buffer;
  }

  function setup() {
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) throw new Error('sin WebGL');
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);

    const points = [], indices = [];
    for (let y = 0; y <= ROWS; y++) for (let x = 0; x <= COLS; x++) points.push(x / COLS, y / ROWS);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * (COLS + 1) + x;
        indices.push(i, i + 1, i + COLS + 1, i + 1, i + COLS + 2, i + COLS + 1);
      }
    }
    indexCount = indices.length;
    attribute(program, 'aUv', 2, new Float32Array(points));
    bodyBuffer = attribute(program, 'aBody', 1, new Float32Array((COLS + 1) * (ROWS + 1)));
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    uniforms = {};
    const names = ['uRect', 'uCanvas', 'uTexSize', 'uRamp', 'uPhase', 'uEffort', 'uFinPhase', 'uTime',
      ...PARTS.filter(n => n !== 'finBeat').map(n => 'u' + n[0].toUpperCase() + n.slice(1))];
    for (const name of names) uniforms[name] = gl.getUniformLocation(program, name);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    texture = null;
  }

  // Mide la silueta columna a columna y dice, para cada punto de la malla, si cae en lomo, flanco o vientre
  function measureBody(image) {
    const width = COLS + 1, height = 160;
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, width, height);
    const alpha = ctx.getImageData(0, 0, width, height).data;

    let top = [], bottom = [];
    for (let x = 0; x < width; x++) {
      let first = -1, last = -1;
      for (let y = 0; y < height; y++) {
        if (alpha[(y * width + x) * 4 + 3] > 60) { if (first < 0) first = y; last = y; }
      }
      top.push(first < 0 ? null : first / height);
      bottom.push(first < 0 ? null : (last + 1) / height);
    }
    // Columnas vacías (márgenes): se copia la más cercana. Después se suaviza para no dar tirones
    const fill = list => list.map((v, i) => {
      for (let d = 0; v === null && d < list.length; d++) v = list[i - d] ?? list[i + d] ?? null;
      return v ?? 0.5;
    });
    const smooth = list => list.map((_, i) => {
      let sum = 0;
      for (let d = -4; d <= 4; d++) sum += list[Math.max(0, Math.min(list.length - 1, i + d))];
      return sum / 9;
    });
    top = smooth(smooth(fill(top)));
    bottom = smooth(smooth(fill(bottom)));

    const body = new Float32Array((COLS + 1) * (ROWS + 1));
    for (let y = 0; y <= ROWS; y++) {
      for (let x = 0; x <= COLS; x++) {
        const v = (y / ROWS - top[x]) / Math.max(0.05, bottom[x] - top[x]);
        body[y * (COLS + 1) + x] = Math.max(-0.1, Math.min(1.1, v));
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, bodyBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, body);
  }

  // Reducción por mitades: conserva el detalle mejor que reducir de golpe
  function downscale(image, width, height) {
    let current = image, w = image.naturalWidth, h = image.naturalHeight;
    const step = (nw, nh) => {
      const c = document.createElement('canvas');
      c.width = nw; c.height = nh;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(current, 0, 0, nw, nh);
      current = c; w = nw; h = nh;
    };
    while (w >= width * 2 && h >= height * 2) step(Math.round(w / 2), Math.round(h / 2));
    if (w !== width || h !== height) step(width, height);
    return current;
  }

  // Ajusta el lienzo a la pantalla y prepara la textura a ese tamaño exacto
  function resize() {
    if (!gl || !source) return false;
    const ratio = Math.min((window.devicePixelRatio || 1) * SUPERSAMPLE, MAX_RATIO);
    // El lienzo mide 1/FILL de la lámina (CSS): con el margen, la especie queda del mismo tamaño que la foto fija
    const width = Math.round(host.clientWidth / FILL * ratio), height = Math.round(host.clientHeight / FILL * ratio);
    if (!width || !height) return false;
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);

    // Medidas enteras: en reposo, cada píxel de la textura cae justo en uno de la pantalla
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const scale = Math.min(width / source.naturalWidth, height / source.naturalHeight) * FILL;
    const w = Math.max(1, Math.min(max, Math.round(source.naturalWidth * scale)));
    const h = Math.max(1, Math.min(max, Math.round(source.naturalHeight * scale)));
    const tw = Math.min(source.naturalWidth, w), th = Math.min(source.naturalHeight, h);

    if (texture) gl.deleteTexture(texture);
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, downscale(source, tw, th));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.uniform4f(uniforms.uRect, Math.round((width - w) / 2), Math.round((height - h) / 2), w, h);
    gl.uniform2f(uniforms.uCanvas, width, height);
    gl.uniform2f(uniforms.uTexSize, tw, th);
    return true;
  }

  function draw(ms) {
    const age = Math.max(0, (ms - began) / 1000);
    const t = age + seed;
    const ramp = Math.min(1, age / RAMP);
    const beat = motion.beat || 1;
    // Los animales no baten como un reloj: a ratos aprietan y a ratos planean
    const effort = 0.74 + 0.20 * Math.sin(t * 0.41) * Math.sin(t * 0.23 + 1.3) + 0.12 * Math.sin(t * 0.17 + 0.4);
    gl.uniform1f(uniforms.uRamp, ramp * ramp * (3 - 2 * ramp));
    gl.uniform1f(uniforms.uTime, t);
    gl.uniform1f(uniforms.uEffort, effort);
    gl.uniform1f(uniforms.uPhase, t * beat + 0.55 * Math.sin(t * 0.37) + 0.25 * Math.sin(t * 0.89));
    gl.uniform1f(uniforms.uFinPhase, t * (motion.finBeat || 3) + 0.8 * Math.sin(t * 0.53));
    for (const part of PARTS) {
      if (part === 'finBeat') continue;
      gl.uniform1f(uniforms['u' + part[0].toUpperCase() + part.slice(1)], motion[part] || 0);
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
  }

  // Solo se dibuja mientras se ve: ahorra batería
  function loop(ms) {
    frame = 0;
    if (!ready || !inView || document.hidden) return;
    draw(ms);
    frame = requestAnimationFrame(loop);
  }

  function play() {
    if (!frame && ready && inView && !document.hidden) frame = requestAnimationFrame(loop);
  }

  function stop() {
    ready = false;
    source = null;
    cancelAnimationFrame(frame);
    frame = 0;
    onReady = () => {};       // un reintento pendiente de otra especie ya no vale
    if (host) host.classList.remove('animated');
  }

  function start(image, species) {
    // La misma lámina ya en marcha (se ha guardado una nota, por ejemplo): que siga sin saltos
    if (ready && source === image && image.currentSrc === image.dataset.playing) return;
    stop();
    if (failed || lost || stillWanted()) return;
    try {
      if (!gl) setup();
      source = image;
      motion = profile(species);
      seed = (species.id * 7.31) % 40;
      if (!resize()) { onReady = () => start(image, species); return; }  // vitrina aún sin tamaño
      measureBody(image);
      image.dataset.playing = image.currentSrc;
      ready = true;
      began = performance.now();
      draw(began);
      host.classList.add('animated');
      play();
    } catch (error) {
      console.warn('Animación no disponible:', error.message);
      failed = true;
      stop();
    }
  }

  function init(hostElement, canvasElement, onRestore) {
    host = hostElement;
    canvas = canvasElement;
    document.addEventListener('visibilitychange', play);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; stop(); gl = null; });
    canvas.addEventListener('webglcontextrestored', () => { lost = false; onRestore(); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => { inView = entries[0].isIntersecting; play(); }).observe(host);
    }
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => {
        if (ready && resize()) { draw(performance.now()); return; }
        const retry = onReady;
        if (!ready && host.clientWidth) { onReady = () => {}; retry(); }
      }).observe(host);
    }
  }

  return { init, start, stop, profile };
})();
