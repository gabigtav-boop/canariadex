/* Vida para las láminas: la imagen 2D se deforma sobre una malla (WebGL, sin modelos ni librerías).

   La idea para que se vea natural: un pez visto de lado no mueve la cola arriba y abajo, la mueve
   hacia el que mira y hacia el fondo. Por eso la onda ocurre en profundidad y solo se ve su efecto:
   la cola se acorta al girar, crece un poco al acercarse y cambia de luz. Las aletas traseras
   ondulan.

   Regla: la cabeza y las branquias no se deforman nunca. Si algo se mueve ahí, parece que el pez
   nada con la cabeza. No añadir respiración, boca ni aletas pectorales colocadas a ojo.
   Lo mismo vale para lo rígido: caparazones, conchas y el manto del pulpo se quedan quietos.

   Cada animal se mueve según cómo vive (revisado el 10-12-2026, de conocimiento general): los que
   descansan en el fondo casi no se mueven, los gallos nadan ondulando las aletas, las rayas vistas
   desde arriba baten las alas a la vez, las tortugas solo mueven las aletas. Donde hace falta saber
   dónde está cada brazo o aleta, se anota por n.º de especie (RIGS): son posiciones medidas sobre la
   lámina actual (0 a 1, desde arriba a la izquierda). Si se cambia una de esas láminas, revisarlas.

   La silueta de cada lámina se mide para saber dónde están el lomo y el vientre. Para no perder
   nitidez, la textura se prepara al tamaño del lienzo, con filtro bicúbico y al doble de resolución.
   Salvo lo anotado en RIGS, se asume el animal mirando a la izquierda. Sin WebGL o con "menos
   movimiento", imagen fija. */
const Animacion = (() => {
  const COLS = 120, ROWS = 60;
  const FILL = 0.94;          // margen para que el movimiento no se salga
  const SUPERSAMPLE = 2;      // se dibuja al doble y el navegador lo reduce: nítido también en movimiento
  const MAX_RATIO = 4;        // tope de píxeles del lienzo por píxel CSS
  const RAMP = 2.2;           // segundos en pasar de imagen quieta a movimiento pleno
  const LIMBS = 6;            // brazos, aletas o patas que se pueden mover por separado

  /* Longitudes en fracciones de la lámina, ritmos en radianes por segundo.
     tail: onda en profundidad · from: dónde empieza (0 cabeza, 1 cola) · waves: ondas a lo largo
     beat: ritmo · fin/finBeat: aletas del borde · hold: por delante de aquí las aletas no ondulan
     fluke: cola que bate en el plano de la imagen · flap: alas vistas desde arriba (lag: retraso de
     delante atrás; axis: línea central; disc: dónde acaba el disco) · radial: puntas alrededor de
     center = [x, y, radio x, radio y] (lobes: cuántas van a distinto compás; twitch: a ratos)
     shimmer: temblor de pólipos · mask: de ahí hacia abajo no se mueve · sway: vaivén anclado abajo
     jelly: campana y colgajos · pulse: cuerpo que se hincha · drift: flotación del cuerpo entero
     (0 en los peces: su cabeza no se mueve nada) */
  const MOTIONS = {
    reefFish:  { tail: 0.044, from: 0.50, waves: 0.65, beat: 2.8, fin: 0.0024, finBeat: 3.6 },
    labrid:    { tail: 0.028, from: 0.58, waves: 0.60, beat: 2.4, fin: 0.0026, finBeat: 4.0 },   // nadan sobre todo con las pectorales
    grouper:   { tail: 0.030, from: 0.52, waves: 0.65, beat: 1.7, fin: 0.0020, finBeat: 2.4 },
    sitter:    { tail: 0.011, from: 0.68, waves: 0.50, beat: 1.1, fin: 0.0010, finBeat: 1.6, hold: 0.55 },   // posados en el fondo
    frogfish:  { tail: 0.007, from: 0.76, waves: 0.40, beat: 0.8 },
    trigger:   { tail: 0.012, from: 0.74, waves: 0.50, beat: 2.0, fin: 0.0080, finBeat: 4.2, hold: 0.48 },   // nadan con dorsal y anal
    boxfish:   { tail: 0.022, from: 0.77, waves: 0.45, beat: 3.0, fin: 0.0022, finBeat: 7.0, hold: 0.74 },   // caparazón rígido
    puffer:    { tail: 0.028, from: 0.72, waves: 0.55, beat: 3.0, fin: 0.0030, finBeat: 6.5, hold: 0.62 },
    pelagic:   { tail: 0.028, from: 0.64, waves: 0.65, beat: 4.4, fin: 0.0008, finBeat: 5.0 },
    tuna:      { tail: 0.020, from: 0.72, waves: 0.55, beat: 5.4 },                              // cuerpo tieso, solo la cola
    shark:     { tail: 0.040, from: 0.46, waves: 0.75, beat: 1.7, fin: 0.0006, finBeat: 2.0 },
    giantShark:{ tail: 0.028, from: 0.50, waves: 0.70, beat: 1.0 },
    trumpet:   { tail: 0.013, from: 0.66, waves: 0.90, beat: 2.2, fin: 0.0030, finBeat: 6.0, hold: 0.62 },
    eel:       { tail: 0.028, from: 0.32, waves: 1.30, beat: 1.9, fin: 0.0014, finBeat: 2.6, hold: 0.42 },
    cetacean:  { fluke: 0.020, from: 0.60, waves: 0.35, beat: 1.4, drift: 0.55 },
    whale:     { fluke: 0.015, from: 0.60, waves: 0.35, beat: 0.8, drift: 0.45 },
    ray:       { flap: 0.050, lag: 5, axis: 0.50, disc: 0.55, beat: 1.5, drift: 0.35 },
    torpedo:   { fluke: 0.012, from: 0.68, waves: 0.40, beat: 1.8 },                             // nada con la cola, el disco no
    angel:     { fluke: 0.007, from: 0.64, waves: 0.40, beat: 1.0 },                             // pasa el día enterrado
    guitar:    { fluke: 0.013, from: 0.60, waves: 0.50, beat: 1.4 },
    flatfish:  { fin: 0.0028, finBeat: 2.0, hold: 0.32 },
    mola:      { beat: 1.5 },
    seahorse:  { beat: 1.0, finBeat: 11.0, drift: 0.55 },
    turtle:    { beat: 1.1, drift: 0.60 },
    octopus:   { radial: 0.012, lobes: 5, center: [0.50, 0.40, 0.22, 0.26], beat: 0.9, drift: 0.15 },
    squid:     { fin: 0.0045, finBeat: 3.2, hold: 0.55, beat: 1.4, drift: 0.55 },
    shell:     { beat: 1.0, drift: 0.30 },                                                       // argonauta: la concha no se dobla
    crab:      { radial: 0.0065, lobes: 7, twitch: 1, center: [0.50, 0.45, 0.22, 0.25], beat: 2.6 },
    lobster:   { radial: 0.0055, lobes: 5, twitch: 1, center: [0.55, 0.55, 0.28, 0.26], beat: 2.0 },
    anemone:   { radial: 0.0095, lobes: 9, center: [0.50, 0.40, 0.17, 0.16], mask: 0.68, sway: 0.0045, beat: 0.9 },
    colony:    { shimmer: 0.0022, mask: 0.80, beat: 1.3 },
    gorgonian: { sway: 0.010, beat: 0.7 },
    urchin:    { radial: 0.0028, lobes: 11, center: [0.50, 0.50, 0.20, 0.22], beat: 0.8 },
    slug:      { pulse: 0.0035, fin: 0.0040, finBeat: 1.2, hold: 0, beat: 0.8, drift: 0.12 },
    jelly:     { jelly: 0.035, beat: 1.6, drift: 0.60 },
    floater:   { jelly: 0.012, beat: 0.8, drift: 0.80 }
  };

  // Especies que no se mueven como su grupo. still = imagen fija (conchas, esponja, coral duro, estrellas)
  const BY_ID = {
    labrid: [1, 2, 3, 4, 18, 49, 127, 131, 139, 148, 179],
    grouper: [10, 19, 20, 129, 153, 167, 168, 172, 176, 177],
    sitter: [30, 33, 34, 35, 128, 130, 133, 134, 137, 138, 140, 141, 142, 143, 144, 146, 147, 149, 151, 152, 157, 159, 161],
    frogfish: [42],
    trigger: [16, 17, 126, 173],
    boxfish: [44],
    tuna: [45, 52, 53, 56, 155],
    trumpet: [169],
    giantShark: [71, 188],
    angel: [60],
    guitar: [65],
    torpedo: [63, 186],
    whale: [86, 87, 88, 193, 194, 195, 197, 198],
    shell: [78],
    jelly: [203],
    floater: [202, 204],
    colony: [100, 101],
    gorgonian: [215, 227, 228, 229],
    anemone: [225],
    still: [123, 124, 205, 206, 207, 208, 209, 210, 211, 218, 219, 220, 221, 222, 223, 224, 230]
  };

  // Brazos, aletas y alas: [x raíz, y raíz, x punta, y punta, anchura, fuerza, desfase, modo]
  // Modos: gira en su raíz · se dobla como un brazo · se acorta al batir hacia el que mira · abanico que vibra
  const TURN = 0, BEND = 1, FOLD = 2, FAN = 3;
  const flippers = (a, b, c, d) => [
    [...a, 0.07, 0.085, 0, TURN], [...b, 0.12, 0.085, 0, TURN],          // delanteras, a la vez
    [...c, 0.07, 0.035, 1.6, TURN], [...d, 0.08, 0.035, 1.6, TURN]       // traseras, apenas
  ];
  const RIGS = {
    43: { limbs: [[0.74, 0.475, 0.94, 0.475, 0.085, 0.055, 0, FAN]] },
    55: { limbs: [[0.75, 0.28, 0.83, 0.04, 0.12, 0.10, 0, TURN], [0.70, 0.76, 0.74, 0.96, 0.12, -0.10, 0, TURN],
                  [0.75, 0.28, 0.83, 0.04, 0.12, 0.09, 1.57, FOLD], [0.70, 0.76, 0.74, 0.96, 0.12, 0.09, 1.57, FOLD]] },
    57: { disc: 0.54, flap: 0.048, lag: 7, beat: 1.8 },
    58: { disc: 0.50, flap: 0.048, lag: 7, beat: 1.8 },
    59: { disc: 0.72, flap: 0.045, lag: 3, beat: 1.3 },
    61: { disc: 0.53, axis: 0.47, flap: 0.075, lag: 2 },
    62: { flap: 0, drift: 0.5, beat: 1.3, limbs: [[0.27, 0.46, 0.04, 0.13, 0.17, 0.075, 0, TURN], [0.44, 0.60, 0.77, 0.94, 0.20, -0.075, 0, TURN]] },
    64: { disc: 0.52, flap: 0.038, lag: 8, beat: 2.1 },
    70: { disc: 0.58, axis: 0.48, flap: 0.080, lag: 2, beat: 1.15 },
    72: { center: [0.73, 0.27, 0.22, 0.28] },
    73: { center: [0.66, 0.28, 0.21, 0.21] },
    74: { hold: 0.42, fin: 0.0060, finBeat: 3.0, limbs: [[0.30, 0.52, 0.03, 0.82, 0.17, 0.030, 0, BEND]] },
    75: { fin: 0, limbs: [[0.31, 0.62, 0.04, 0.56, 0.15, 0.035, 0, BEND], [0.38, 0.69, 0.22, 0.93, 0.13, 0.035, 2.1, BEND],
                          [0.74, 0.22, 0.72, 0.05, 0.11, 0.14, 0.4, FOLD], [0.86, 0.31, 0.97, 0.21, 0.11, 0.14, 0.4, FOLD]] },
    76: { hold: 0.56, limbs: [[0.30, 0.55, 0.03, 0.57, 0.30, 0.028, 0, BEND]] },
    77: { hold: 0.74, limbs: [[0.36, 0.55, 0.04, 0.60, 0.30, 0.028, 0, BEND]] },
    79: { limbs: flippers([0.29, 0.26, 0.55, 0.05], [0.29, 0.50, 0.15, 0.95], [0.87, 0.45, 0.97, 0.40], [0.80, 0.64, 0.92, 0.73]) },
    80: { limbs: flippers([0.28, 0.31, 0.50, 0.07], [0.26, 0.56, 0.42, 0.93], [0.82, 0.52, 0.97, 0.59], [0.72, 0.62, 0.83, 0.77]) },
    81: { limbs: flippers([0.27, 0.33, 0.43, 0.05], [0.34, 0.52, 0.55, 0.94], [0.82, 0.55, 0.97, 0.62], [0.70, 0.58, 0.77, 0.67]) },
    82: { limbs: flippers([0.22, 0.32, 0.42, 0.07], [0.27, 0.55, 0.63, 0.93], [0.86, 0.39, 0.94, 0.30], [0.80, 0.49, 0.97, 0.61]) },
    90: { center: [0.50, 0.50, 0.16, 0.18], mask: 1.2, sway: 0 },
    91: { center: [0.50, 0.42, 0.18, 0.18], mask: 1.2, sway: 0.003, radial: 0.011 },
    92: { center: [0.50, 0.48, 0.18, 0.20], mask: 1.2, sway: 0 },
    93: { center: [0.50, 0.36, 0.20, 0.15], mask: 0.52 },
    94: { center: [0.50, 0.40, 0.20, 0.16], mask: 0.60 },
    95: { center: [0.50, 0.36, 0.12, 0.12], mask: 0.52, radial: 0.011 },
    96: { center: [0.50, 0.40, 0.18, 0.15], mask: 0.64 },
    97: { center: [0.55, 0.18, 0.09, 0.08], mask: 0.55, radial: 0.012, sway: 0.007 },
    98: { center: [0.46, 0.40, 0.13, 0.14], mask: 0.62, radial: 0.011 },
    99: { center: [0.50, 0.34, 0.28, 0.14], mask: 0.52, radial: 0.0075 },
    102: { center: [0.46, 0.42, 0.14, 0.15] },
    103: { center: [0.50, 0.42, 0.19, 0.20] },
    104: { center: [0.45, 0.42, 0.22, 0.25] },
    105: { center: [0.50, 0.50, 0.25, 0.30] }
  };

  const GROUP_OF = new Map(Object.entries(BY_ID).flatMap(([name, ids]) => ids.map(id => [id, name])));

  // Movimiento de una especie, o null si debe quedarse quieta
  function profile(species) {
    const { pat, arch } = species.m;
    let name = GROUP_OF.get(species.id)
      || (pat === 'mola' || pat === 'seahorse' || pat === 'urchin' ? pat : null)
      || (arch === 'nudi' ? 'slug' : arch);
    if (name === 'still') return null;
    return { hold: 0.46, axis: 0.5, disc: 0.55, mask: 1.2, ...(MOTIONS[name] || MOTIONS.reefFish), ...RIGS[species.id] };
  }

  const FLOATS = ['tail', 'from', 'waves', 'beat', 'fin', 'hold', 'fluke', 'flap', 'lag', 'axis', 'disc',
    'radial', 'lobes', 'twitch', 'shimmer', 'mask', 'sway', 'jelly', 'pulse', 'drift'];
  const uniformName = part => 'u' + part[0].toUpperCase() + part.slice(1);

  const VERTEX = `
    attribute vec2 aUv;
    attribute float aBody;     // altura dentro de la silueta: 0 lomo, 1 vientre
    uniform vec4 uRect;        // x, y, ancho, alto de la lámina en píxeles del lienzo
    uniform vec2 uCanvas;
    uniform float uRamp, uPhase, uEffort, uFinPhase, uTime;
    uniform float uTail, uFrom, uWaves, uHold, uFin, uFluke, uFlap, uLag, uAxis, uDisc;
    uniform float uRadial, uLobes, uTwitch, uShimmer, uMask, uSway, uJelly, uPulse, uDrift, uBeat;
    uniform vec4 uCenter;
    uniform vec4 uLimb[${LIMBS}];       // raíz y punta
    uniform vec4 uLimbSet[${LIMBS}];    // anchura, fuerza, desfase, modo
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
        shade += clamp(slopeAt(uv.x) * 0.16, -0.06, 0.06) * smoothstep(uFrom - 0.1, uFrom + 0.2, uv.x);
      }

      // Aletas del borde: una onda corta por la parte trasera del lomo y del vientre.
      // Todo lo que va por delante de uHold (cabeza y branquias) se queda como está
      if (uFin > 0.0) {
        float free = uHold > 0.0 ? smoothstep(uHold, uHold + 0.22, uv.x) : 1.0;
        float edge = smoothstep(0.52, 1.0, abs(aBody - 0.5) * 2.0) * free;
        float ripple = sin(uv.x * 17.0 - uFinPhase + step(0.5, aBody) * 1.9);
        p.y += edge * ripple * uFin;
        p.x += edge * cos(uv.x * 17.0 - uFinPhase) * uFin * 0.45;
        shade += edge * ripple * min(uFin * 6.0, 0.045);
      }

      // Cola que bate en el plano de la imagen: cetáceos (arriba-abajo) y peces vistos desde arriba
      if (uFluke > 0.0) {
        float e = envelope(uv.x);
        float w = uv.x * uWaves * 6.2832 - uPhase;
        p.y += e * sin(w) * uFluke * uEffort;
        p.x -= e * abs(cos(w)) * uFluke * 0.30;
        shade += e * cos(w) * min(uFluke * 2.0, 0.05);
      }

      // Rayas vistas desde arriba: las dos alas suben y bajan a la vez, así que las dos se acortan
      // igual hacia la línea central; la luz dice si suben o bajan. La cola no se mueve
      if (uFlap > 0.0) {
        float span = clamp(abs(uv.y - uAxis) / 0.45, 0.0, 1.0);
        float w = span * span * (1.0 - smoothstep(uDisc, uDisc + 0.07, uv.x));
        float lift = sin(uPhase - uv.x * uLag);
        p.y = uAxis + (p.y - uAxis) * (1.0 - uFlap * 1.5 * w * lift * lift);
        p.x += uFlap * 0.35 * w * lift * lift;
        shade += span * lift * (1.0 - smoothstep(uDisc, uDisc + 0.07, uv.x)) * uFlap * 0.9;
      }

      float still = 1.0 - smoothstep(uMask, uMask + 0.14, uv.y);    // columna y base: quietas

      // Puntas alrededor de un cuerpo quieto: brazos de pulpo, patas, tentáculos
      if (uRadial > 0.0) {
        vec2 rel = (uv - uCenter.xy) * uRect.zw;
        float far = length((uv - uCenter.xy) / uCenter.zw);
        float w = smoothstep(1.1, 2.2, far) * still;
        float turn = atan(rel.y, rel.x);                            // lobes es entero: sin saltos al dar la vuelta
        float gate = mix(1.0, smoothstep(0.45, 0.95, sin(uTime * 0.6 + turn * 2.0)), uTwitch);
        vec2 side = vec2(-rel.y, rel.x) / max(length(rel), 1.0);
        p += side * (uRadial * uRect.w * w * gate * sin(uPhase + turn * uLobes - far * 2.0)) / uRect.zw;
      }

      // Colonias de pólipos: cada uno tiembla un poco, la roca no
      if (uShimmer > 0.0) {
        p += still * uShimmer * vec2(sin(uPhase + uv.x * 31.0 + uv.y * 19.0), cos(uPhase * 1.3 + uv.x * 23.0 - uv.y * 29.0));
      }

      // Anclado abajo: el oleaje empuja todo a la vez y las puntas tiemblan un poco más
      if (uSway > 0.0) {
        float w = pow(1.0 - uv.y, 1.7);
        p.x += w * uSway * (sin(uPhase + uv.y * 1.4) + 0.30 * sin(uPhase * 1.9 + uv.x * 8.0 + uv.y * 4.0));
        p.y += w * uSway * 0.22 * sin(uPhase * 1.3 + uv.x * 10.0);
      }

      // Medusa: la campana se cierra y se abre; lo que cuelga llega tarde
      if (uJelly > 0.0) {
        float beat = max(sin(uPhase), 0.0);
        float bell = 1.0 - smoothstep(0.35, 0.65, uv.y);
        p.x = 0.5 + (p.x - 0.5) * (1.0 - uJelly * beat * beat * bell);
        p.x += smoothstep(0.45, 1.0, uv.y) * uJelly * 0.45 * sin(uPhase - uv.y * 5.0);
      }

      // Aletas, alas y brazos sueltos (RIGS). Se calcula en píxeles para que los giros no se deformen
      vec2 moved = vec2(0.0);
      for (int i = 0; i < ${LIMBS}; i++) {
        float force = uLimbSet[i].y;
        if (force != 0.0) {
          vec2 root = uLimb[i].xy * uRect.zw;
          vec2 axis = uLimb[i].zw * uRect.zw - root;
          float len = length(axis);
          axis /= len;
          vec2 across = vec2(-axis.y, axis.x);
          vec2 rel = uv * uRect.zw - root;
          float along = dot(rel, axis) / len;
          float side = dot(rel, across);
          float w = (1.0 - smoothstep(0.8, 1.7, abs(side) / (uLimbSet[i].x * uRect.w)))
                  * smoothstep(0.0, 0.55, along) * (1.0 - smoothstep(1.2, 1.5, along));
          float phase = uPhase + uLimbSet[i].z;
          float mode = uLimbSet[i].w;
          if (mode < 0.5) {
            float a = force * sin(phase) * w;
            moved += vec2(cos(a) * rel.x - sin(a) * rel.y, sin(a) * rel.x + cos(a) * rel.y) - rel;
            shade += w * cos(phase) * abs(force) * 0.35;
          } else if (mode < 1.5) {
            moved += across * (force * len * w * along * sin(phase - along * 3.6 + side / uRect.w * 14.0));
          } else if (mode < 2.5) {
            float s = sin(phase);
            moved -= axis * (dot(rel, axis) * force * w * s * s);
            shade += w * s * force * 0.45;
          } else {
            float wave = sin(uFinPhase + side / uRect.w * 55.0);
            moved += axis * (force * len * w * wave);
            shade += w * wave * 0.05;
          }
        }
      }
      p += moved / uRect.zw;

      // Cuerpo blando que se hincha y se vacía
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
      'uCenter', 'uLimb[0]', 'uLimbSet[0]', ...FLOATS.map(uniformName)];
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

  // Lo que no cambia de un fotograma a otro: se manda una vez por lámina
  function setMotion() {
    for (const part of FLOATS) gl.uniform1f(uniforms[uniformName(part)], motion[part] || 0);
    gl.uniform4fv(uniforms.uCenter, motion.center || [0.5, 0.5, 0.2, 0.2]);
    const limbs = new Float32Array(LIMBS * 4), settings = new Float32Array(LIMBS * 4);
    (motion.limbs || []).slice(0, LIMBS).forEach(([x0, y0, x1, y1, width, force, shift, mode], i) => {
      limbs.set([x0, y0, x1, y1], i * 4);
      settings.set([width, force, shift, mode], i * 4);
    });
    gl.uniform4fv(uniforms['uLimb[0]'], limbs);
    gl.uniform4fv(uniforms['uLimbSet[0]'], settings);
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
    const next = profile(species);
    if (!next || failed || lost || stillWanted()) return;
    try {
      if (!gl) setup();
      source = image;
      motion = next;
      seed = (species.id * 7.31) % 40;
      if (!resize()) { onReady = () => start(image, species); return; }  // vitrina aún sin tamaño
      measureBody(image);
      setMotion();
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
