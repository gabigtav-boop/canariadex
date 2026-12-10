/* "¿Qué he visto?": propone candidatas a partir de lo que recuerdas.

   Reglas para no confundir especies (no relajarlas):
   - Nunca se da una especie por segura ni se marca sola.
   - Solo la forma descarta. Color, marcas, tamaño y lugar ordenan: bajo el agua se recuerdan mal,
     así que quien falla un dato sigue a la vista, diciendo cuál falla.
   - Antes de marcar se enseñan las parecidas y en qué se distinguen. */
const Identificar = (() => {
  const SHAPES = [
    ['pez', 'Pez de forma normal'], ['alargado', 'Pez alargado y fino'], ['serpiente', 'Como una serpiente'],
    ['fondo', 'Pez posado o enterrado'], ['globo', 'Globo, erizo o cofre'], ['extrano', 'Forma muy rara'],
    ['raya', 'Plano, con alas'], ['tiburon', 'Tiburón'], ['cetaceo', 'Delfín o ballena'], ['tortuga', 'Tortuga'],
    ['cefalopodo', 'Pulpo, choco o calamar'], ['cangrejo', 'Cangrejo'], ['gamba', 'Gamba o langosta'],
    ['anemona', 'Anémona o pólipos'], ['babosa', 'Babosa o gusano'], ['estrella', 'Estrella o erizo de mar']
  ];
  const COLORS = {
    negro: ['Negro', '#16181b'], gris: ['Gris', '#848c92'], plata: ['Plateado', '#c9d3d8'], blanco: ['Blanco', '#f2f4f3'],
    marron: ['Marrón', '#7a5636'], amarillo: ['Amarillo', '#e3c23c'], naranja: ['Naranja', '#e57f2e'], rojo: ['Rojo', '#c8413a'],
    rosa: ['Rosa', '#e58e9b'], verde: ['Verde', '#5f8f56'], azul: ['Azul', '#3d74c4'], morado: ['Morado', '#7e5aa6'],
    translucido: ['Transparente', 'transparent']
  };
  const MARKS = {
    liso: 'Color uniforme', rayas: 'Líneas a lo largo', barras: 'Bandas de arriba abajo', puntos: 'Puntos o lunares',
    manchas: 'Manchas grandes', jaspeado: 'Jaspeado, camuflaje', manchacola: 'Mancha junto a la cola',
    lineasazules: 'Trazos azules brillantes', ribete: 'Aletas o cola con borde', ojos: 'Ojos muy grandes',
    hocico: 'Hocico o pico largo', barbillas: 'Barbillas bajo la boca', espinas: 'Espinas o pinchos', banco: 'En grupo numeroso'
  };
  const SIZES = [[1, 'Menos de 15 cm'], [2, '15 a 50 cm'], [3, '50 cm a 1,5 m'], [4, 'Más de 1,5 m']];
  const DEPTHS = [['0-5', 'Hasta 5 m'], ['5-15', '5 a 15 m'], ['15-30', '15 a 30 m'], ['30-100', 'Más de 30 m']];
  const HABITAT_LABELS = { Veril: 'Roca o veril', Arenal: 'Arena', Sebadal: 'Sebadal', Cueva: 'Cueva o grieta', Azul: 'Mar abierto', Intermareal: 'Charcos y orilla' };
  const RARITY_ORDER = { comun: 0, poco: 1, raro: 2, legendario: 3 };

  const empty = () => ({ shape: null, colors: new Set(), marks: new Set(), size: null, depth: null, habitat: null });
  let answers = empty();
  let data = null;
  let openId = null;       // candidata que se está comparando
  let showRest = false;

  const el = id => document.getElementById(id);
  const traits = id => data.especies[id];

  async function load() {
    if (data) return true;
    data = await Comparar.load();
    if (data) return true;
    el('id-results').innerHTML = '<div class="empty-state"><p>No se pudo cargar el identificador. Abre la app una vez con conexión.</p></div>';
    return false;
  }

  /* ---------------------------------------------------------------- Preguntas */
  const chip = (pressed, key, value, label, extra = '') =>
    `<button type="button" class="chip id-chip" aria-pressed="${pressed}" data-key="${key}" data-value="${value}">${extra}${label}</button>`;
  const question = (title, hint, chips) =>
    `<fieldset class="id-question"><legend>${title}</legend>${hint ? `<p class="id-hint">${hint}</p>` : ''}<div class="chip-list">${chips}</div></fieldset>`;

  const ofShape = () => SPECIES.filter(s => traits(s.id) && traits(s.id).f.includes(answers.shape));

  function renderQuestions() {
    let html = question('¿Qué forma tenía?', '', SHAPES.map(([k, label]) => chip(answers.shape === k, 'shape', k, label)).join(''));

    if (answers.shape) {
      const list = ofShape();
      const colors = Object.keys(COLORS).filter(c => list.some(s => traits(s.id).c.includes(c)));
      const marks = Object.keys(MARKS).filter(m => list.some(s => traits(s.id).m.includes(m)));
      const habitats = Object.keys(HABITAT_LABELS).filter(h => list.some(s => s.habitats.includes(h)));
      html += question('¿De qué colores?', 'Solo los que recuerdes bien. Con la profundidad el rojo se ve pardo o negro.',
        colors.map(c => chip(answers.colors.has(c), 'colors', c, COLORS[c][0], `<i class="id-swatch" style="background:${COLORS[c][1]}"></i>`)).join(''));
      html += question('¿Algo que llamara la atención?', '', marks.map(m => chip(answers.marks.has(m), 'marks', m, MARKS[m])).join(''));
      html += question('¿Qué tamaño?', 'Bajo el agua todo parece un tercio más grande.', SIZES.map(([k, label]) => chip(answers.size === k, 'size', k, label)).join(''));
      html += question('¿A qué profundidad?', '', DEPTHS.map(([k, label]) => chip(answers.depth === k, 'depth', k, label)).join(''));
      html += question('¿Dónde estaba?', '', habitats.map(h => chip(answers.habitat === h, 'habitat', h, HABITAT_LABELS[h])).join(''));
      html += '<button type="button" class="reset-link" data-reset>Empezar de nuevo</button>';
    }
    el('id-questions').innerHTML = html;
  }

  /* ---------------------------------------------------------------- Resultados */
  // Qué datos de los dados no encajan con la especie
  function misses(s) {
    const t = traits(s.id);
    const out = [];
    for (const c of answers.colors) if (!t.c.includes(c)) out.push(`color ${COLORS[c][0].toLowerCase()}`);
    for (const m of answers.marks) if (!t.m.includes(m)) out.push(MARKS[m].toLowerCase());
    if (answers.size && !t.t.includes(answers.size)) out.push('tamaño');
    if (answers.depth && s.depth) {
      const [from, to] = answers.depth.split('-').map(Number);
      if (s.depth[1] <= from || s.depth[0] >= to) out.push(`profundidad (${s.depth[0]}–${s.depth[1]} m)`);
    }
    if (answers.habitat && s.habitats.length && !s.habitats.includes(answers.habitat)) out.push('lugar');
    return out;
  }

  const groupsOf = id => data.grupos.filter(g => g.diferencias[id]);

  function picture(s) {
    const src = artPath(s, false, 'thumbs');
    return src
      ? `<img src="${src}" alt="" loading="lazy" decoding="async">`
      : `${getSpecimenSVG(s, true, false)}<span class="id-noart">Dibujo orientativo</span>`;
  }

  function candidate({ s, miss }) {
    const group = groupsOf(s.id)[0];
    const key = group ? group.diferencias[s.id] : s.desc;
    return `
      <article class="id-card" data-id="${s.id}">
        <button type="button" class="id-card-head" aria-expanded="${openId === s.id}" data-open="${s.id}">
          <span class="id-art">${picture(s)}</span>
          <span class="id-text">
            <span class="id-name">${s.name}</span>
            <span class="plate-sci">${s.sci}</span>
            <span class="id-key">${key}</span>
            <span class="id-meta">
              <span class="rarity-inline" style="${rarityStyle(s.rarity)}">${RARITY_META[s.rarity].label}</span>
              ${hasCaution(s) ? '<span class="id-warn">No tocar</span>' : ''}
              ${Store.isSeen(s.id) ? '<span class="seen-mark">Avistada</span>' : ''}
            </span>
            ${miss.length ? `<span class="id-miss">No encaja: ${miss.join(', ')}</span>` : ''}
          </span>
        </button>
        ${openId === s.id ? comparison(s) : ''}
      </article>`;
  }

  // Con cuáles se confunde según RedPROMAR y no están ya comparadas en un grupo
  function others(s, groups) {
    const done = new Set(groups.flatMap(g => Object.keys(g.diferencias).map(Number)));
    const ids = ((data.parecidas || {})[s.id] || []).filter(id => !done.has(id) && SPECIES_MAP.has(id));
    if (!ids.length) return '';
    return `
      <h4 class="micro">También se confunde con</h4>
      <p class="id-hint">Según RedPROMAR. No tengo la diferencia exacta: contrástala en una guía.</p>
      <ul class="id-compare">
        ${ids.map(id => {
          const other = SPECIES_MAP.get(id);
          return `
            <li>
              <span class="id-art">${picture(other)}</span>
              <span><strong>${other.name}</strong> ${other.desc}</span>
              <button type="button" class="reset-link" data-jump="${id}">Era esta otra</button>
            </li>`;
        }).join('')}
      </ul>`;
  }

  // Antes de marcar: las parecidas, una al lado de otra, con lo que las separa
  function comparison(s) {
    const groups = groupsOf(s.id);
    const blocks = groups.map(g => `
      <h4 class="micro">No confundir · ${g.titulo}</h4>
      ${g.aviso ? `<p class="id-alert">${g.aviso}</p>` : ''}
      <ul class="id-compare">
        ${Object.keys(g.diferencias).map(Number).sort((a, b) => (b === s.id) - (a === s.id)).map(id => {
          const other = SPECIES_MAP.get(id);
          return `
            <li class="${id === s.id ? 'is-this' : ''}">
              <span class="id-art">${picture(other)}</span>
              <span><strong>${other.name}</strong> ${g.diferencias[id]}</span>
              ${id === s.id ? '' : `<button type="button" class="reset-link" data-jump="${id}">Era esta otra</button>`}
            </li>`;
        }).join('')}
      </ul>`).join('');

    return `
      <div class="id-detail">
        <p>${s.desc}</p>
        ${s.shiny ? `<p class="id-hint">También puede verse como: ${s.shiny.label}.</p>` : ''}
        ${s.caution ? `<p class="id-alert">${s.caution}</p>` : ''}
        ${blocks + others(s, groups) || '<p class="id-hint">No tengo una comparación preparada para esta especie. Contrástala en una guía antes de darla por segura.</p>'}
        <div class="id-actions">
          ${Store.isSeen(s.id) ? '' : `<button type="button" class="btn btn-primary" data-seen="${s.id}">Estoy seguro: marcar avistada</button>`}
          <button type="button" class="btn" data-compare="${s.id}">Comparar lado a lado</button>
          <button type="button" class="btn" data-sheet="${s.id}">Ver ficha</button>
        </div>
      </div>`;
  }

  function renderResults() {
    const box = el('id-results');
    if (!answers.shape) {
      box.innerHTML = '<p class="id-intro">Empieza por la forma. Después añade solo lo que recuerdes con seguridad: es mejor dejar una pregunta sin responder que adivinar.</p>';
      el('id-jump').hidden = true;
      return;
    }
    const all = ofShape().map(s => ({ s, miss: misses(s) }))
      .sort((a, b) => a.miss.length - b.miss.length || RARITY_ORDER[a.s.rarity] - RARITY_ORDER[b.s.rarity] || a.s.id - b.s.id);
    const full = all.filter(x => !x.miss.length);
    const near = all.filter(x => x.miss.length === 1);
    // Si nada encaja ni casi, se enseñan las más cercanas en vez de una pantalla vacía
    const best = full.length || near.length ? [] : all.filter(x => x.miss.length === all[0].miss.length);
    const shown = new Set([...full, ...near, ...best]);
    const rest = all.filter(x => !shown.has(x));

    const section = (title, list) => list.length
      ? `<h3 class="id-section">${title} <span>${list.length}</span></h3>${list.map(candidate).join('')}` : '';

    const advice = full.length > 3 ? 'Quedan varias posibles. Añade otro dato o compara una a una.'
      : 'Son posibilidades, no una identificación. Compara antes de marcar.';

    box.innerHTML = `
      <p class="id-intro">${advice}</p>
      ${section('Encajan con todo', full)}
      ${section('Fallan en un dato', near)}
      ${section('Ninguna encaja bien. Las más cercanas', best)}
      ${rest.length ? `<button type="button" class="reset-link id-more" data-rest>${showRest ? 'Ocultar el resto' : `Ver las otras ${rest.length} con esta forma`}</button>` : ''}
      ${showRest ? section('El resto', rest) : ''}
      <p class="id-foot">El atlas tiene ${SPECIES.length} especies: lo que viste puede no estar. Una foto es la mejor forma de confirmarlo.</p>`;

    const jump = el('id-jump');
    jump.hidden = false;
    jump.textContent = `Ver candidatas: ${full.length || near.length || best.length}`;
  }

  function render() {
    renderQuestions();
    renderResults();
  }

  function open(id) {
    openId = id;
    renderResults();
    const card = el('id-results').querySelector(`.id-card[data-id="${id}"]`);
    if (card) card.scrollIntoView({ block: 'nearest' });
  }

  function onQuestion(e) {
    if (e.target.closest('[data-reset]')) {
      answers = empty();
    } else {
      const button = e.target.closest('[data-key]');
      if (!button) return;
      const { key, value } = button.dataset;
      if (key === 'shape') {
        // Cambiar de forma borra lo demás: las preguntas ya no son las mismas
        const next = answers.shape === value ? null : value;
        answers = empty();
        answers.shape = next;
      } else if (key === 'colors' || key === 'marks') {
        if (!answers[key].delete(value)) answers[key].add(value);
      } else {
        const v = key === 'size' ? Number(value) : value;
        answers[key] = answers[key] === v ? null : v;
      }
    }
    openId = null;
    showRest = false;
    const focus = document.activeElement && document.activeElement.dataset;
    const again = focus && focus.key ? `[data-key="${focus.key}"][data-value="${focus.value}"]` : null;
    render();
    if (again) el('id-questions').querySelector(again)?.focus({ preventScroll: true });
  }

  function onResult(e) {
    const hit = name => e.target.closest(`[data-${name}]`);
    let button;
    if ((button = hit('open'))) {
      const id = Number(button.dataset.open);
      open(openId === id ? null : id);
    } else if ((button = hit('jump'))) {
      const id = Number(button.dataset.jump);
      // La otra puede tener distinta forma: entonces se abre su ficha
      if (traits(id).f.includes(answers.shape)) {
        if (!el('id-results').querySelector(`.id-card[data-id="${id}"]`)) showRest = true;
        open(id);
      } else {
        selectSpecimen(id, true);
      }
    } else if ((button = hit('seen'))) {
      const id = Number(button.dataset.seen);
      Store.setSeen(id, true);
      refreshSpecimen(id);
      showToast(`Registrada: ${SPECIES_MAP.get(id).name}`);
      renderResults();
    } else if ((button = hit('compare'))) {
      Comparar.openFor(Number(button.dataset.compare));
    } else if ((button = hit('sheet'))) {
      selectSpecimen(Number(button.dataset.sheet), true);
    } else if (hit('rest')) {
      showRest = !showRest;
      renderResults();
    }
  }

  async function show() {
    if (await load()) render();
  }

  function init() {
    el('id-questions').addEventListener('click', onQuestion);
    el('id-results').addEventListener('click', onResult);
    el('id-jump').addEventListener('click', () => el('id-results').scrollIntoView({ behavior: 'smooth' }));
    // El botón flotante solo está mientras las candidatas no se ven: encima de ellas estorbaba
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => el('id-jump').classList.toggle('is-off', entry.isIntersecting),
        { rootMargin: '0px 0px -40% 0px' }).observe(el('id-results'));
    }
  }

  const labels = {
    size: v => (SIZES.find(([k]) => k === v) || [v, v])[1],
    color: v => (COLORS[v] || [v])[0],
    mark: v => MARKS[v] || v
  };

  return { init, show, labels };
})();
