/* "Se parece a" y comparador de dos o tres especies lado a lado.

   Nunca dice cuál es la que viste: solo pone las diferencias a la vista. La diferencia se escribe
   únicamente donde está anotada en data/identificacion.json. Como faltan muchas láminas, todo lo
   que separa a dos especies tiene que poder leerse sin imagen. */
const Comparar = (() => {
  const MAX = 3;
  let data = null;
  let loading = null;
  let ids = [];
  let opener = null;

  const el = id => document.getElementById(id);

  // Los rasgos y las parecidas los usan también Identificar y la ficha: se piden una sola vez
  function load() {
    if (!loading) {
      loading = fetch('data/identificacion.json', { cache: 'no-cache' })
        .then(response => { if (!response.ok) throw new Error(response.status); return response.json(); })
        .then(json => (data = json))
        .catch(() => { loading = null; return null; });
    }
    return loading;
  }

  // Parecidas de una especie. text = lo que distingue a la otra, o null si no está anotado
  function of(id) {
    if (!data) return { groups: [], others: [] };
    const groups = data.grupos.filter(g => g.diferencias[id]);
    const others = new Map();
    for (const group of groups) {
      for (const [key, text] of Object.entries(group.diferencias)) {
        const other = Number(key);
        if (other !== id && SPECIES_MAP.has(other) && !others.has(other)) others.set(other, text);
      }
    }
    for (const other of (data.parecidas || {})[id] || []) {
      if (SPECIES_MAP.has(other) && !others.has(other)) others.set(other, null);
    }
    return { groups, others: [...others].map(([other, text]) => ({ id: other, text })) };
  }

  function picture(s) {
    const src = artPath(s, false, 'thumbs');
    return src
      ? `<img src="${src}" alt="" loading="lazy" decoding="async">`
      : `${getSpecimenSVG(s, true, false)}<span class="noart">Dibujo orientativo</span>`;
  }

  /* ------------------------------------------------------- En la ficha */
  async function renderSection(s) {
    await load();
    if (s.id !== selectedId) return;
    el('v-parecidas').hidden = !data;
    if (!data) return;

    const { groups, others } = of(s.id);
    el('v-parecidas-lead').textContent = groups.map(g => g.diferencias[s.id]).join(' ');
    el('v-parecidas-lead').hidden = !groups.length;
    const warnings = [...new Set(groups.map(g => g.aviso).filter(Boolean))];
    el('v-parecidas-aviso').textContent = warnings.join(' ');
    el('v-parecidas-aviso').hidden = !warnings.length;

    el('v-parecidas-list').innerHTML = others.map(({ id, text }) => {
      const other = SPECIES_MAP.get(id);
      return `
        <li>
          <button type="button" class="look-row" data-look="${id}">
            <span class="look-art">${picture(other)}</span>
            <span class="look-text">
              <span class="look-name">${other.name}</span>
              <span>${text || other.desc}</span>
              ${text ? '' : '<span class="look-nodiff">Diferencia sin anotar: compárala en una guía.</span>'}
            </span>
          </button>
        </li>`;
    }).join('');

    const note = el('v-parecidas-nota');
    if (!others.length) note.textContent = 'No tengo parecidas anotadas. Eso no significa que no las haya.';
    else if (others.some(o => !o.text)) note.textContent = 'Las que no tienen diferencia anotada salen de RedPROMAR.';
    else note.textContent = '';
    note.hidden = !note.textContent;
  }

  /* ------------------------------------------------------- Lado a lado */
  function danger(id) {
    const ficha = FICHAS[id];
    if (!ficha) return { plain: '', html: 'Sin datos' };
    const [label, tone] = PELIGROS[ficha.peligro.nivel];
    return { plain: ficha.peligro.nivel, html: `<span class="cmp-tone cmp-${tone}">${label}</span>` };
  }

  // Lo que la separa de las otras que se están comparando; si no está anotado, su descripción
  function lookFor(id) {
    const group = data.grupos.find(g => g.diferencias[id] && ids.some(other => other !== id && g.diferencias[other]));
    return group ? group.diferencias[id] : SPECIES_MAP.get(id).desc;
  }

  function rows() {
    const labels = Identificar.labels;
    const trait = (id, key, name) => {
      const values = (data.especies[id] && data.especies[id][key]) || [];
      return values.map(name).join(', ') || 'Sin dato';
    };
    const plain = text => ({ plain: text, html: text });
    return [
      ['En qué fijarse', id => plain(lookFor(id))],
      ['Tamaño', id => plain(trait(id, 't', v => labels.size(v)))],
      ['Colores', id => plain(trait(id, 'c', v => labels.color(v)))],
      ['Marcas', id => plain(trait(id, 'm', v => labels.mark(v)))],
      ['Profundidad', id => plain(depthText(SPECIES_MAP.get(id)))],
      ['Hábitat', id => plain(SPECIES_MAP.get(id).habitats.join(', ') || 'Sin dato')],
      ['Actividad', id => plain(SPECIES_MAP.get(id).activity || 'Sin dato')],
      ['¿Peligrosa?', danger]
    ];
  }

  function render() {
    const species = ids.map(id => SPECIES_MAP.get(id));
    const head = species.map(s => `
      <div class="cmp-head">
        <span class="cmp-art">${picture(s)}</span>
        <span class="cmp-name">${s.name}</span>
        <span class="plate-sci">${s.sci}</span>
        <span class="cmp-links">
          <button type="button" class="reset-link" data-ficha="${s.id}">Ver ficha</button>
          <button type="button" class="reset-link" data-remove="${s.id}">Quitar</button>
        </span>
      </div>`).join('');

    const body = species.length < 2 ? '' : rows().map(([label, value]) => {
      const cells = species.map(s => value(s.id));
      const differs = new Set(cells.map(c => c.plain)).size > 1;
      return `
        <h3 class="micro cmp-label${differs ? ' differs' : ''}">${label}</h3>
        ${cells.map(c => `<div class="cmp-cell">${c.html}</div>`).join('')}`;
    }).join('');

    el('cmp-body').style.setProperty('--n', Math.max(species.length, 1));
    el('cmp-body').innerHTML = head + body;
    el('cmp-hint').textContent = species.length < 2
      ? 'Añade otra especie para compararlas.'
      : 'Tamaño, colores y marcas son orientativos. Los rótulos resaltados indican en qué no coinciden.';
    el('cmp-add').hidden = ids.length >= MAX;
    suggest();
  }

  // Sin escribir nada se ofrecen las parecidas que aún no están puestas
  function suggest() {
    const query = normalize(el('cmp-input').value.trim());
    const free = s => !ids.includes(s.id);
    let list;
    if (query) {
      list = SPECIES.filter(s => free(s) && [s.name, s.sci, ...(s.alias || [])].some(t => normalize(t).includes(query))).slice(0, 8);
    } else {
      list = [...new Set(ids.flatMap(id => of(id).others.map(o => o.id)))].map(id => SPECIES_MAP.get(id)).filter(free).slice(0, 6);
    }
    el('cmp-suggest').innerHTML = list.map(s => `<button type="button" class="chip id-chip" data-add="${s.id}">${s.name}</button>`).join('')
      || (query ? '<span class="id-hint">Ninguna especie con ese nombre.</span>' : '');
  }

  async function open(list) {
    if (!await load()) { showToast('No se pudo cargar el comparador'); return; }
    ids = [...new Set(list)].filter(id => SPECIES_MAP.has(id)).slice(0, MAX);
    if (Nav.has('compare')) { render(); return; }
    Nav.push({ type: 'compare', open: show, close: hide });
  }

  function show() {
    opener = document.activeElement;
    el('cmp-input').value = '';
    render();
    el('compare').hidden = false;
    el('compare').querySelector('.compare-scroll').scrollTop = 0;
    document.body.style.overflow = 'hidden';
    el('cmp-close').focus({ preventScroll: true });
  }

  async function openFor(id) {
    await load();
    open([id, ...of(id).others.slice(0, MAX - 1).map(o => o.id)]);
  }

  function close() { if (Nav.top() && Nav.top().type === 'compare') Nav.back(); }

  function hide() {
    el('compare').hidden = true;
    document.body.style.overflow = el('vitrina-pane').classList.contains('open') ? 'hidden' : '';
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }

  function onClick(e) {
    const hit = name => e.target.closest(`[data-${name}]`);
    let button;
    if (e.target.closest('#cmp-close')) {
      close();
    } else if ((button = hit('add'))) {
      ids = [...ids, Number(button.dataset.add)].slice(0, MAX);
      el('cmp-input').value = '';
      render();
    } else if ((button = hit('remove'))) {
      ids = ids.filter(id => id !== Number(button.dataset.remove));
      render();
    } else if ((button = hit('ficha'))) {
      const id = Number(button.dataset.ficha);
      close();
      selectSpecimen(id, true);
    }
  }

  function init() {
    el('compare').addEventListener('click', onClick);
    el('cmp-input').addEventListener('input', suggest);
    el('v-parecidas-list').addEventListener('click', e => {
      const row = e.target.closest('[data-look]');
      if (row) selectSpecimen(Number(row.dataset.look), true);
    });
  }

  return { init, load, of, renderSection, open, openFor, close };
})();
