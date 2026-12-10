/* Lógica de la Dex: catálogo, filtros, ficha, colección y arranque offline.
   Los datos salen de data/especies.json; la persistencia está en storage.js y la vitrina en vitrina.js. */

let SPECIES = [];
let SPECIES_MAP = new Map();
let CATEGORIES = [], RARITY_META = {}, HABITATS = [], ACTIVITIES = [], TRAITS = [];
let HUELLAS = {};   // huella de cada lámina y miniatura (scripts/optimizar_imagenes.py)
let PESOS = {};     // KB de cada lámina y su miniatura, los escribe scripts/optimizar_imagenes.py

const ART_CACHE = 'canariadex-art';   // el mismo nombre que en sw.js

let currentView = 'atlas';
let selectedId = 20;
let shinyPreview = false;
let noteTimer = null;
let pendingNote = null;     // { id, text } sin guardar todavía

const emptyFilters = () => ({ cat: 'Todas', query: '', status: 'todas', rarity: null, habitat: null, activity: null, trait: null });
let filters = emptyFilters();

const $ = id => document.getElementById(id);
const pad = id => String(id).padStart(3, '0');
const normalize = text => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const hasCaution = s => Boolean(s.caution) || s.tags.some(t => ['Venenoso', 'Urticante', 'Eléctrico'].includes(t));

/* Ruta de la lámina o miniatura, o null si esa imagen todavía no existe */
function artPath(s, shiny, folder) {
  if (shiny) return s.laminaShiny ? `assets/${folder}/${pad(s.id)}_shiny.webp` : null;
  return s.lamina ? `assets/${folder}/${pad(s.id)}.webp` : null;
}

// Cifras: espacio fino alrededor de la raya y espacio fino sin salto antes de la unidad
const depthText = s => s.depth ? `${s.depth[0]}\u2009–\u2009${s.depth[1]}\u202Fm` : 'Sin dato';

// Iconos de línea de la ficha (1,5 px de trazo, como la marca)
const ICONS = {
  eye: '<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M1.9 10c1.6-3.4 4.6-5.4 8.1-5.4s6.5 2 8.1 5.4c-1.6 3.4-4.6 5.4-8.1 5.4S3.5 13.4 1.9 10z"/><circle cx="10" cy="10" r="2.7"/></svg>',
  seen: '<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.6"/><path class="tick" pathLength="1" stroke-dasharray="1" d="M6.6 10.3l2.3 2.3 4.6-4.9"/></svg>',
  // Candado de las especies sin descubrir: el arco gira sobre su pata derecha al abrirse (descubrir.js)
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="lock-shackle" d="M8.25 11V8.1a3.75 3.75 0 0 1 7.5 0V11"/><rect class="lock-body" x="5.5" y="11" width="13" height="9.5" rx="2.4"/><circle class="lock-key" cx="12" cy="15" r="1.1"/><path class="lock-key" d="M12 15.8v1.7"/></svg>',
  compare: '<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><rect x="2.4" y="4" width="6.6" height="12" rx="1.8"/><rect x="11" y="4" width="6.6" height="12" rx="1.8"/><path d="M4.7 8h2M4.7 10.8h2M13.3 8h2M13.3 10.8h2"/></svg>',
  sparkle: '<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.2c.5 4.3 3.1 6.9 7.6 7.6-4.5.7-7.1 3.3-7.6 7.8-.5-4.5-3.1-7.1-7.6-7.8 4.5-.7 7.1-3.3 7.6-7.6z"/></svg>'
};

const rarityStyle = key => `--r-color:var(--r-${key})`;

/* ------------------------------------------------------------------ Vistas */
function showView(view) {
  currentView = view;
  $('view-atlas').hidden = view !== 'atlas';
  $('fieldbar').hidden = view !== 'atlas';
  $('view-collection').hidden = view !== 'collection';
  $('view-identify').hidden = view !== 'identify';
  $('tab-identify').setAttribute('aria-pressed', view === 'identify');
  $('tab-atlas').setAttribute('aria-pressed', view === 'atlas');
  $('tab-collection').setAttribute('aria-pressed', view === 'collection');
  if (view === 'collection') renderCollection();
  else if (view === 'identify') Identificar.show();
  else renderCatalog();
  Page.to(0);
}

// Quién se desplaza: la zona .page en móvil y tableta, la ventana en pantalla ancha
const Page = (() => {
  const box = () => {
    const el = document.getElementById('page');
    return getComputedStyle(el).overflowY === 'visible' ? null : el;
  };
  return {
    y: () => box() ? box().scrollTop : window.scrollY,
    to: (top, behavior = 'auto') => (box() || window).scrollTo({ top, behavior }),
    by: dy => (box() || window).scrollBy(0, dy)
  };
})();

// Identificar o Colección, encima de la Dex: «atrás» vuelve a ella por donde ibas
function viewLayer(view) {
  let scroll = 0;
  return {
    type: 'view',
    view,
    open() { if (currentView === 'atlas') scroll = Page.y(); showView(this.view); },
    close() { showView('atlas'); Page.to(scroll); }
  };
}

// Pestañas. Volver a pulsar la actual sube arriba del todo
function switchView(view) {
  flushNote();
  const top = Nav.top();
  if (view === currentView && (!top || top.type === 'view')) {
    Page.to(0, Vitrina.reducedMotion() ? 'auto' : 'smooth');
    return;
  }
  if (view === 'atlas') {
    Nav.unwind(0);
    if (currentView !== 'atlas' && !Nav.depth()) showView('atlas');
  } else if (top && top.type === 'view') {
    top.view = view;
    showView(view);
  } else {
    Nav.unwind(0);
    Nav.push(viewLayer(view));
  }
}

function updateHeaderProgress() {
  const seen = SPECIES.filter(s => Store.isSeen(s.id)).length;
  $('hdr-seen').textContent = seen;
  $('hdr-total').textContent = SPECIES.length;
  $('hdr-bar').style.width = `${Math.round((seen / SPECIES.length) * 100)}%`;
}

/* ------------------------------------------------------------------ Filtros */
function renderCategories() {
  $('cat-strip').innerHTML = CATEGORIES.map(c =>
    `<button type="button" class="cat-btn" aria-pressed="${filters.cat === c}" onclick="setCategory('${c}')">${c}</button>`
  ).join('');
}

function renderFilterChips() {
  const chip = (pressed, action, label) => `<button type="button" class="chip" aria-pressed="${pressed}" onclick="${action}">${label}</button>`;
  const group = (key, values) => values.map(v => chip(filters[key] === v, `toggleFilter('${key}','${v}')`, v)).join('');

  $('chips-status').innerHTML = [['todas', 'Todas'], ['avistadas', 'Avistadas'], ['pendientes', 'Pendientes']]
    .map(([k, label]) => chip(filters.status === k, `setStatusFilter('${k}')`, label)).join('');
  $('chips-rarity').innerHTML = Object.entries(RARITY_META)
    .map(([k, v]) => chip(filters.rarity === k, `toggleFilter('rarity','${k}')`, `<span class="rarity-inline" data-rarity="${k}" style="${rarityStyle(k)}">${v.label}</span>`)).join('');
  $('chips-habitat').innerHTML = group('habitat', HABITATS);
  $('chips-activity').innerHTML = group('activity', ACTIVITIES);
  $('chips-traits').innerHTML = group('trait', TRAITS);

  $('filter-dot').hidden = !(filters.status !== 'todas' || filters.rarity || filters.habitat || filters.activity || filters.trait);
}

function setCategory(c) { filters.cat = c; renderCategories(); renderCatalog(); }
function setStatusFilter(s) { filters.status = s; renderFilterChips(); renderCatalog(); }
function toggleFilter(key, val) { filters[key] = filters[key] === val ? null : val; renderFilterChips(); renderCatalog(); }

function toggleFiltersDrawer() {
  const drawer = $('filters-drawer');
  const open = drawer.hidden;
  drawer.hidden = !open;
  $('btn-filters').setAttribute('aria-expanded', open);
}

function clearSearch() {
  filters.query = '';
  $('search-input').value = '';
  $('search-clear').hidden = true;
  renderCatalog();
}

function resetFilters() {
  filters = emptyFilters();
  $('search-input').value = '';
  $('search-clear').hidden = true;
  renderCategories();
  renderFilterChips();
  renderCatalog();
}

function getFilteredSpecies() {
  const q = normalize(filters.query.trim());
  return SPECIES.filter(s => {
    if (filters.cat !== 'Todas' && s.cat !== filters.cat) return false;
    if (filters.status === 'avistadas' && !Store.isSeen(s.id)) return false;
    if (filters.status === 'pendientes' && Store.isSeen(s.id)) return false;
    if (filters.rarity && s.rarity !== filters.rarity) return false;
    if (filters.habitat && !s.habitats.includes(filters.habitat)) return false;
    if (filters.activity && !s.activity.includes(filters.activity)) return false;
    if (filters.trait === 'Shiny' && !s.shiny) return false;
    if (filters.trait === 'Migratorio' && !s.tags.includes('Migratorio')) return false;
    if (filters.trait === 'Endemismo' && !s.tags.includes('Endemismo')) return false;
    if (filters.trait === 'Precaución' && !hasCaution(s)) return false;
    if (!q) return true;
    const num = pad(s.id);
    return [s.name, s.sci, s.antes || '', ...(s.alias || []), s.desc, ...s.habitats, ...s.tags].some(t => normalize(t).includes(q))
      || num.includes(q) || `#${num}`.includes(q);
  });
}

/* ------------------------------------------------------------------ Catálogo */
function plateArt(s) {
  // Sin descubrir: arte fijo con la silueta recortada y un candado (estilo en app.css, fondo en descubrir.js)
  if (!Store.isSeen(s.id)) {
    const src = artPath(s, false, 'thumbs');
    const pic = src ? `<img class="thumb" src="${src}" alt="" loading="lazy" decoding="async">` : getSpecimenSVG(s, false, false);
    return `${pic}<span class="lock plate-lock" title="Sin descubrir">${ICONS.lock}</span>`;
  }
  const shiny = Store.isShiny(s.id);
  const src = artPath(s, shiny, 'thumbs');
  // Sin lámina todavía: un dibujo genérico de su forma, rotulado para no tomarlo por la especie
  if (!src) return `${getSpecimenSVG(s, true, shiny)}<span class="noart">Dibujo orientativo</span>`;
  return `<img class="thumb" src="${src}" data-id="${s.id}" alt="" loading="lazy" decoding="async">`;
}

function plateElement(s) {
  const seen = Store.isSeen(s.id);
  const r = RARITY_META[s.rarity];
  const template = document.createElement('template');
  template.innerHTML = `
    <button type="button" class="plate${seen ? ' seen' : ''}" data-species="${s.id}" style="${rarityStyle(s.rarity)}" onclick="selectSpecimen(${s.id}, true)">
      <span class="plate-top">
        <span class="plate-num">${pad(s.id)}</span>
        <span class="plate-flags">
          ${Store.isShiny(s.id) ? `<span class="shiny-glyph" title="Variante Shiny">${ICONS.sparkle}</span>` : ''}
          ${seen ? '<span class="seen-mark">Avistada</span>' : ''}
        </span>
      </span>
      <span class="plate-art${seen ? '' : ' is-hidden'}">${plateArt(s)}</span>
      <span class="plate-name">${s.name}</span>
      <span class="plate-sci">${s.sci}</span>
      ${artPath(s, false, 'thumbs') ? '' : `<span class="plate-desc">${s.desc}</span>`}
      <span class="plate-meta"><span class="rarity-inline" data-rarity="${s.rarity}" style="${rarityStyle(s.rarity)}">${r.label}</span><span class="num">${s.depth ? depthText(s) : ''}</span></span>
    </button>`.trim();
  return template.content.firstChild;
}

let grid = null;
const plates = new Map();

function buildGrid() {
  grid = document.createElement('div');
  grid.className = 'plates-grid';
  plates.clear();
  Descubrir.reset();
  for (const s of SPECIES) {
    const plate = plateElement(s);
    plates.set(s.id, plate);
    grid.appendChild(plate);
  }
}

function updatePlate(id) {
  const old = plates.get(id);
  if (!old) return;
  const plate = plateElement(SPECIES_MAP.get(id));
  old.replaceWith(plate);
  plates.set(id, plate);
}

function renderCatalog() {
  const list = getFilteredSpecies();
  const count = $('catalog-count');
  count.hidden = list.length === SPECIES.length;
  count.textContent = `${list.length} de ${SPECIES.length} especies`;
  $('drawer-count').textContent = `${list.length} coincidencias`;
  const container = $('catalog-container');

  if (!list.length) {
    container.innerHTML = `<div class="empty-state"><p>Ninguna especie coincide con la búsqueda o los filtros.</p><button type="button" class="btn" onclick="resetFilters()">Restablecer filtros</button></div>`;
    return;
  }

  if (!grid) buildGrid();
  const shown = new Set(list.map(s => s.id));
  for (const [id, plate] of plates) {
    plate.hidden = !shown.has(id);
    plate.setAttribute('aria-current', selectedId === id);
  }
  if (container.firstElementChild !== grid) container.replaceChildren(grid);
}

/* ------------------------------------------------------------------ Reparto lista / ficha */
/* Solo en pantalla ancha: en el móvil la ficha ya se abre encima de la lista. */
const Reparto = (() => {
  const KEY = 'canariadex_vista';
  const GRIP = 22, MIN_FICHA = 400, MIN_LISTA = 300, AMPLIA = 900;
  let view = 'both';        // 'both' | 'list' | 'detail'
  let share = 0.43;         // parte de la ficha cuando se ven las dos
  let layout, timer = 0, width = 0, savedScroll = 0, savedId = null;

  function detailWidth(total) {
    if (view === 'list') return 0;
    if (view === 'detail') return total - GRIP;
    return Math.round(Math.max(MIN_FICHA, Math.min(share * total, total - GRIP - MIN_LISTA)));
  }

  function setDetail(px) {
    layout.style.setProperty('--detail-w', `${px}px`);
    layout.classList.toggle('is-amplia', px >= AMPLIA);
  }

  function paint() {
    width = layout.clientWidth;
    if (width) setDetail(detailWidth(width));
  }

  function buttons() {
    const left = $('split-left'), right = $('split-right');
    const hadFocus = document.activeElement;
    left.hidden = view === 'detail';
    right.hidden = view === 'list';
    if (hadFocus === left && left.hidden) right.focus();
    if (hadFocus === right && right.hidden) left.focus();
    left.title = view === 'list' ? 'Mostrar la ficha' : 'Ver solo la ficha';
    right.title = view === 'detail' ? 'Mostrar la lista' : 'Ver solo la lista';
    left.setAttribute('aria-label', left.title);
    right.setAttribute('aria-label', right.title);
  }

  // Lámina que debe quedarse en su sitio cuando la cuadrícula cambia de columnas
  function anchorPlate() {
    const edge = $('fieldbar').getBoundingClientRect().bottom;
    const plates = [...layout.querySelectorAll('.plate:not([hidden])')];
    const current = plates.find(p => p.getAttribute('aria-current') === 'true');
    const box = current && current.getBoundingClientRect();
    if (box && box.bottom > edge && box.top < window.innerHeight) return current;
    return plates.find(p => p.getBoundingClientRect().top >= edge);
  }

  function set(next, slide = true) {
    if (next === view) { paint(); return; }
    const was = view;
    const wide = window.innerWidth >= 1024 && layout.clientWidth > 0;
    const pane = layout.querySelector('.catalog-pane');
    const anchor = wide && was !== 'detail' && next !== 'detail' && Page.y() > 0 ? anchorPlate() : null;
    const anchorTop = anchor ? anchor.getBoundingClientRect().top : 0;
    if (wide && next === 'detail') { savedScroll = Page.y(); savedId = selectedId; }

    // Ancho final del contenido, fijado durante el deslizamiento para que no se recoloque a cada paso
    const listNow = layout.querySelector('#catalog-container').offsetWidth;
    const detailNow = $('vitrina-pane').offsetWidth;
    const style = getComputedStyle(pane);
    const padding = was === 'detail' ? 2 * parseFloat(getComputedStyle(document.querySelector('.topbar')).paddingLeft)
      : parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);

    view = next;
    const total = layout.clientWidth;
    const detail = detailWidth(total);
    const list = total - GRIP - detail;
    layout.style.setProperty('--list-inner', `${list > 0 ? list - padding : listNow}px`);
    layout.style.setProperty('--detail-inner', `${detail > 0 ? detail : detailNow}px`);

    clearTimeout(timer);
    layout.classList.toggle('is-sliding', slide && wide);
    layout.dataset.vista = view;
    if (total) {
      layout.style.setProperty('--detail-w', `${detail}px`);
      if (detail > 0) layout.classList.toggle('is-amplia', detail >= AMPLIA);
    }
    buttons();
    save();

    // La lista vuelve por donde iba; si mientras tanto cambiaste de especie, hasta ella
    if (wide && was === 'detail') {
      if (savedId === selectedId) Page.to(savedScroll);
      else {
        const plate = layout.querySelector(`[data-species="${selectedId}"]`);
        if (plate && !plate.hidden) plate.scrollIntoView({ block: 'center' });
      }
    }
    const keep = () => { if (anchor) Page.by(anchor.getBoundingClientRect().top - anchorTop); };
    const done = () => { layout.classList.remove('is-sliding'); paint(); keep(); };
    if (slide && wide) { keep(); timer = setTimeout(done, 340); }
    else done();
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ view, share })); } catch (e) { /* sin sitio: no se recuerda */ }
  }

  function drag(e) {
    if (e.button || e.target.closest('button')) return;
    e.preventDefault();
    const split = $('split');
    const startX = e.clientX;
    let px = null;
    split.setPointerCapture(e.pointerId);

    const move = ev => {
      if (px === null) {
        if (Math.abs(ev.clientX - startX) < 4) return;
        set('both', false);
        layout.classList.add('is-dragging');
      }
      const box = layout.getBoundingClientRect();
      px = Math.round(Math.max(0, Math.min(box.right - ev.clientX - GRIP / 2, box.width - GRIP)));
      setDetail(px);
    };
    const end = () => {
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', end);
      split.removeEventListener('pointercancel', end);
      layout.classList.remove('is-dragging');
      if (px === null) return;
      const total = layout.clientWidth;
      if (px < MIN_FICHA * 0.6) set('list');
      else if (total - GRIP - px < MIN_LISTA * 0.7) set('detail');
      else { share = px / total; paint(); save(); }
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', end);
    split.addEventListener('pointercancel', end);
  }

  function init() {
    layout = $('view-atlas');
    try {
      const saved = JSON.parse(localStorage.getItem(KEY)) || {};
      if (['both', 'list', 'detail'].includes(saved.view)) view = saved.view;
      if (saved.share > 0 && saved.share < 1) share = saved.share;
    } catch (e) { /* valor dañado: reparto normal */ }
    layout.dataset.vista = view;
    buttons();
    paint();

    $('split-left').addEventListener('click', () => set(view === 'list' ? 'both' : 'detail'));
    $('split-right').addEventListener('click', () => set(view === 'detail' ? 'both' : 'list'));
    $('split').addEventListener('pointerdown', drag);
    $('split').addEventListener('dblclick', e => {
      if (e.target.closest('button')) return;
      share = 0.43;
      if (view === 'both') { paint(); save(); } else set('both');
    });

    if ('ResizeObserver' in window) {
      new ResizeObserver(() => { if (layout.clientWidth !== width) paint(); }).observe(layout);
    }
  }

  const showList = () => { if (view === 'detail') set('both'); };
  const showDetail = () => { if (view === 'list') set('both'); };

  return { init, showList, showDetail };
})();

/* ------------------------------------------------------------------ Ficha */
function selectSpecimen(id, openSheetIfMobile = false) {
  if (!SPECIES_MAP.has(id)) return;
  flushNote();
  if (openSheetIfMobile) {
    if (MOBILE_SHEET.matches) {
      // En el móvil la ficha es una pantalla encima: cada paso se puede deshacer
      if (!Nav.has('sheet')) { Nav.push(sheetLayer(id)); return; }
      if (id !== selectedId) { Nav.push(speciesLayer(selectedId, id)); return; }
    } else if (currentView !== 'atlas') {
      switchView('atlas');
    }
  }
  showSpecies(id);
  if (openSheetIfMobile) Reparto.showDetail();     // elegir con la ficha cerrada la abre
}

function showSpecies(id) {
  flushNote();
  // Cada especie nueva se lee desde arriba
  if (id !== selectedId) {
    for (const box of $('vitrina-pane').querySelectorAll('.vitrina-scroll, .specimen-body')) box.scrollTop = 0;
  }
  selectedId = id;
  shinyPreview = Store.isShiny(id);

  renderSpecimenPanel();
  // Solo se tocan las que cambian, no las 237 láminas en cada toque
  document.querySelectorAll('[data-species][aria-current="true"]').forEach(el => { if (Number(el.dataset.species) !== id) el.setAttribute('aria-current', 'false'); });
  document.querySelectorAll(`[data-species="${id}"]`).forEach(el => el.setAttribute('aria-current', 'true'));
}

function setSheet(open, instant) {
  const pane = $('vitrina-pane');
  if (instant) pane.classList.add('no-anim');
  pane.classList.toggle('open', open);
  document.body.style.overflow = open ? 'hidden' : '';
  if (instant) requestAnimationFrame(() => requestAnimationFrame(() => pane.classList.remove('no-anim')));
}

// Ficha en el móvil. Si se abre desde Identificar, «atrás» vuelve a Identificar
function sheetLayer(id) {
  const from = currentView, scroll = Page.y();
  let shown = id;
  return {
    type: 'sheet',
    open(instant) {
      if (currentView !== 'atlas') showView('atlas');
      showSpecies(shown);
      $('vitrina-pane').querySelector('.vitrina-scroll').scrollTop = 0;
      setSheet(true, instant);
    },
    close(instant, reason) {
      flushNote();
      shown = selectedId;
      setSheet(false, instant);
      if (reason !== 'resize' && from !== 'atlas') { showView(from); Page.to(scroll); }
      setTimeout(Descubrir.flush, 300);   // la recién avistada se revela al volver a la Dex, cuando la ficha ya se ha ido
    }
  };
}

// De una ficha a otra parecida o asociada: «atrás» vuelve a la anterior
function speciesLayer(from, to) {
  let shown = to;
  return {
    type: 'species',
    open() { showSpecies(shown); },
    close(instant, reason) {
      if (reason === 'resize') return;      // al ensanchar la pantalla se queda la que se estaba mirando
      shown = selectedId;
      showSpecies(from);
    }
  };
}

function renderStage(s) {
  const seen = Store.isSeen(s.id);
  const shiny = shinyPreview && Boolean(s.shiny);
  // Sin descubrir solo se ve la silueta: basta la miniatura, sin descargar la lámina grande
  const thumb = artPath(s, shiny, 'thumbs');
  const src = seen ? artPath(s, shiny, 'especies') : thumb;

  Vitrina.show({ src, thumb, seen, specimen: s, alt: s.name, fallback: getSpecimenSVG(s, true, shiny) });

  // Sin descubrir: silueta y candado también en la ficha, sin pantalla completa
  $('stage').classList.toggle('is-locked', !seen);
  Descubrir.stageShows(s.id);
  $('stage-badge').hidden = Boolean(src) || !seen;
  $('btn-zoom').hidden = !src || !seen;
}

/* ------------------------------------------------------------------ Datos de la ficha (data/fichas.json) */
let FICHAS = {};
let fichasDate = '';

const ESTADOS = {
  si: ['Sí, se come', 'ok'],
  riesgo: ['Sí, pero con precaución', 'care'],
  restringida: ['Captura restringida', 'care'],
  amenazada: ['Amenazada: mejor no capturarla', 'care'],
  protegida: ['No: está protegida', 'stop'],
  no: ['No: es peligroso', 'stop'],
  sinuso: ['No se suele consumir', 'none'],
  nodato: ['Sin datos fiables', 'none']
};

const PELIGROS = {
  distancia: ['Mantén la distancia', 'care'],
  venenosa: ['Sí: es venenosa', 'stop'],
  urticante: ['Sí: es urticante', 'stop'],
  contacto: ['Sí: es tóxica al tocarla', 'stop'],
  electrica: ['Sí: da descargas eléctricas', 'stop'],
  toxica: ['Tóxica si se come', 'care'],
  hiere: ['Puede herir', 'care'],
  inofensiva: ['No se la considera peligrosa', 'ok'],
  nodato: ['Sin datos fiables', 'none']
};

const FISH_GROUPS = ['Arrecife y fondo', 'Pelágicos', 'Tiburones y rayas'];

const SOURCES = {
  'wikipedia.org': 'Wikipedia',
  'gobiernodecanarias.org': 'Gobierno de Canarias',
  'boe.es': 'BOE',
  'eur-lex.europa.eu': 'EUR-Lex',
  'marinespecies.org': 'WoRMS',
  'redpromar.org': 'RedPROMAR',
  'doi.org': 'Censo «Canarias por una Costa Viva»'
};

const CIGUATERA_URL = 'https://www.gobiernodecanarias.org/pesca/temas/Control_calidad_productos/ciguatera.html';

async function loadFichas() {
  try {
    const response = await fetch('data/fichas.json', { cache: 'no-cache' });
    if (!response.ok) return;
    const data = await response.json();
    FICHAS = data.especies;
    fichasDate = data.revisado;
    renderFicha(SPECIES_MAP.get(selectedId));
  } catch (_) { /* sin datos: la ficha se muestra sin estos apartados */ }
}

function sourceName(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const key = Object.keys(SOURCES).find(k => host === k || host.endsWith(`.${k}`));
  return key ? SOURCES[key] : host;
}

// Frase de relleno que no añade nada al veredicto «Sin datos fiables»
const PELIGRO_SIN_DATO = 'No he encontrado datos sobre peligro para las personas.';

function setVerdict(id, [label, tone]) {
  $(id).textContent = label;
  $(id).className = `cifra veredicto tone-${tone}`;
}

function renderFicha(s) {
  const f = FICHAS[s.id];
  $('v-ficha').hidden = !f;
  $('v-fuentes').hidden = !f;
  $('v-nota').hidden = !(f && f.nota);
  // El peligro y el consumo se responden en las cifras de la escena; abajo no se repiten
  setVerdict('v-peligro', PELIGROS[f ? f.peligro.nivel : 'nodato']);
  setVerdict('v-estado', ESTADOS[f ? f.estado : 'nodato']);
  const dangerNote = f && f.peligro.texto !== PELIGRO_SIN_DATO ? f.peligro.texto : '';
  $('v-peligro-text').textContent = dangerNote;
  $('v-peligro-text').hidden = !dangerNote;
  if (!f) return;

  [['v-donde', f.donde], ['v-hace', f.hace], ['v-come', f.come]].forEach(([id, text]) => {
    $(id).textContent = text || 'Sin dato contrastado';
    $(id).classList.toggle('no-data', !text);
  });

  const edible = f.estado === 'si' || f.estado === 'riesgo';
  $('v-mesa').textContent = f.mesa || (f.estado === 'nodato' ? 'Que no haya datos no significa que sea comestible: no la des por buena.' : '');
  $('v-mesa').hidden = !$('v-mesa').textContent;

  $('v-sabor-row').hidden = !(f.sabor || edible);
  $('v-sabor').textContent = f.sabor || 'No he encontrado una descripción fiable';
  $('v-sabor').classList.toggle('no-data', !f.sabor);

  const fish = FISH_GROUPS.includes(s.cat);
  const warnings = [];
  if (edible && fish) warnings.push('En Canarias hay ciguatera, una intoxicación que ningún cocinado elimina.');
  if (edible) warnings.push('Las normas de pesca cambian: comprueba la vigente antes de capturar.');
  $('v-aviso').hidden = !warnings.length;
  $('v-aviso').textContent = warnings.join(' ');

  $('v-nota').textContent = f.nota || '';

  const urls = edible && fish && !f.fuentes.includes(CIGUATERA_URL) ? [...f.fuentes, CIGUATERA_URL] : f.fuentes;
  const names = urls.map(sourceName);
  $('v-fuentes').hidden = !urls.length;
  $('v-fuentes').open = false;
  $('v-fuentes-list').innerHTML = urls.map((url, i) => {
    const repeated = names.filter(n => n === names[i]).length > 1;
    const order = repeated ? ` (${names.slice(0, i + 1).filter(n => n === names[i]).length})` : '';
    return `<li><a href="${url}" target="_blank" rel="noopener noreferrer">${names[i]}${order}</a></li>`;
  }).join('');
  const date = new Date(`${fichasDate}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  $('v-fuentes-fecha').textContent = `Consultadas el ${date}. Textos de Wikipedia con licencia CC BY-SA 4.0. Los enlaces necesitan conexión.`;
}

function renderSpecimenPanel() {
  const s = SPECIES_MAP.get(selectedId);
  const seen = Store.isSeen(s.id);
  const r = RARITY_META[s.rarity];

  $('v-num').textContent = `#${pad(s.id)}`;
  $('v-cat').textContent = s.cat;
  $('v-name').textContent = s.name;
  $('v-sci').textContent = s.sci;
  $('v-habitat').textContent = s.habitats.join(' · ');
  $('v-depth').textContent = depthText(s);
  $('v-activity').textContent = s.activity ? `Actividad ${s.activity.toLowerCase().replace(/o$/, 'a')}` : '';   // diurna, nocturna, crepuscular
  $('v-rarity').innerHTML = `<span class="rarity-inline" data-rarity="${s.rarity}" style="${rarityStyle(s.rarity)}">${r.label}</span>`;
  $('v-desc').textContent = s.desc;
  renderFicha(s);
  Comparar.renderSection(s);

  const tags = [...s.tags, ...(s.shiny ? ['Shiny'] : [])];
  $('v-tags').hidden = !tags.length;
  $('v-tags').innerHTML = tags.map(t => {
    let cls = 'tag';
    if (['Venenoso', 'Urticante', 'Eléctrico'].includes(t)) cls += ' warn';
    else if (t.includes('Shiny') || t === 'Protegida') cls += ' gold';
    else if (t === 'Endemismo' || t === 'Migratorio') cls += ' sea';
    return `<span class="${cls}">${t}</span>`;
  }).join('');

  $('v-symbiosis').hidden = !s.symbiosis.length;
  $('v-symbiosis-links').innerHTML = s.symbiosis.map(id => {
    const target = SPECIES_MAP.get(id);
    return target ? `<button type="button" class="sym-btn" onclick="selectSpecimen(${id}, true)"><span>#${pad(id)}</span>${target.name}</button>` : '';
  }).join('');

  const btnSeen = $('btn-seen');
  btnSeen.innerHTML = seen ? `${ICONS.seen}<span>Avistada</span>` : `${ICONS.eye}<span>Marcar avistada</span>`;
  btnSeen.className = seen ? 'btn btn-seen' : 'btn btn-primary';
  btnSeen.setAttribute('aria-pressed', seen);

  const btnShiny = $('btn-shiny');
  const shinyLabel = shinyPreview && s.shiny ? s.shiny.label : 'Variante Shiny';
  btnShiny.hidden = !s.shiny;
  btnShiny.setAttribute('aria-pressed', shinyPreview);
  btnShiny.setAttribute('aria-label', shinyLabel);
  btnShiny.innerHTML = `${ICONS.sparkle}<span class="l-short" aria-hidden="true">Shiny</span><span class="l-long">${shinyLabel}</span>`;
  btnShiny.title = shinyLabel;

  $('v-note').value = Store.note(s.id);
  $('v-note-saved').textContent = '';

  renderStage(s);
}

// Acciones de la ficha: barra fija al pie, siempre a la vista sin tener que bajar
const MOBILE_SHEET = window.matchMedia('(max-width: 1023px)');
function placeActions() {
  const actions = $('specimen-actions');
  const compare = $('btn-compare');
  compare.innerHTML = `${ICONS.compare}<span class="btn-label">Comparar</span>`;
  compare.title = 'Comparar con otras especies';
  actions.classList.add('is-dock');
  $('vitrina-pane').append(actions);
}

function refreshViews() {
  updateHeaderProgress();
  renderCatalog();
  renderSpecimenPanel();
  if (currentView === 'collection') renderCollection();
}

// Cambia una sola especie (marcar, Shiny)
function refreshSpecimen(id) {
  updatePlate(id);
  refreshViews();
}

// Cambia todo (importar, reiniciar, láminas nuevas)
function refreshAll() {
  grid = null;
  refreshViews();
}

function unmarkSpecimen(id) {
  Descubrir.cancel(id);
  Store.setSeen(id, false);
  shinyPreview = false;
  refreshSpecimen(id);
}

function toggleSeenCurrent() {
  flushNote();
  const id = selectedId;
  const name = SPECIES_MAP.get(id).name;
  const fx = Descubrir.allowFx(id);      // pulsado muy seguido: sin destello ni partículas
  if (!Store.isSeen(id)) {
    Store.setSeen(id, true);
    if (shinyPreview) Store.setShiny(id, true);
    showToast(`Registrada: ${name}`);
    if (fx) Descubrir.queueReveal(id);
    refreshSpecimen(id);
    if (fx) { Descubrir.flash($('btn-seen')); Descubrir.unlockStage(id); }
    Descubrir.flush();
    return;
  }
  // Solo se pregunta cuando hay algo que perder
  if (!Store.isShiny(id)) { unmarkSpecimen(id); return; }
  askConfirm('Quitar avistamiento', `También se quitará la variante Shiny de ${name}. La nota se conserva.`, () => unmarkSpecimen(id));
}

function toggleShinyCurrent() {
  if (!SPECIES_MAP.get(selectedId).shiny) return;
  flushNote();
  shinyPreview = !shinyPreview;
  Store.setShiny(selectedId, shinyPreview);
  refreshSpecimen(selectedId);
}

function stepSpecimen(dir) {
  const list = getFilteredSpecies();
  if (!list.length) return;
  const idx = list.findIndex(s => s.id === selectedId);
  const next = idx === -1 ? list[0] : list[(idx + dir + list.length) % list.length];
  selectSpecimen(next.id, false);
}

function openLightbox() {
  const s = SPECIES_MAP.get(selectedId);
  if (!Store.isSeen(s.id)) return;          // sin descubrir no se amplía la silueta
  if (!artPath(s, shinyPreview && Boolean(s.shiny), 'especies')) return;
  // El visor recorre las avistadas con lámina, en el orden de la lista actual
  let ids = getFilteredSpecies().filter(x => x.id === s.id || (Store.isSeen(x.id) && x.lamina)).map(x => x.id);
  if (!ids.includes(s.id)) ids = [s.id];   // la búsqueda o el filtro la dejan fuera de la lista: solo ella
  const view = {
    ids,
    index: ids.indexOf(s.id),
    originEl: $('specimen-img'),
    // shiny: null = la que tiene marcada; true / false = la que se está mirando en el visor
    resolve(id, shiny) {
      const x = SPECIES_MAP.get(id);
      const hasShiny = Boolean(x.shiny && x.laminaShiny);
      const want = hasShiny && (shiny === null || shiny === undefined ? (id === s.id ? shinyPreview : Store.isShiny(id)) : shiny);
      return {
        src: artPath(x, want, 'especies'), thumb: artPath(x, want, 'thumbs'),
        name: x.name, sci: x.sci, hasShiny, shiny: want
      };
    },
    onDismiss: closeLightbox
  };
  Nav.push({ type: 'lightbox', once: true, open: () => Vitrina.openLightbox(view), close: instant => Vitrina.closeLightbox(instant) });
}
function closeLightbox() { if (Nav.top() && Nav.top().type === 'lightbox') Nav.back(); }

/* ------------------------------------------------------------------ Cuaderno de campo */
function flushNote() {
  if (!pendingNote) return;
  clearTimeout(noteTimer);
  Store.setNote(pendingNote.id, pendingNote.text);
  pendingNote = null;
  $('v-note-saved').textContent = 'Guardado en el dispositivo';
}

/* ------------------------------------------------------------------ Colección */
function renderCollection() {
  const seen = s => Store.isSeen(s.id);
  const totalSeen = SPECIES.filter(seen).length;
  const withShiny = SPECIES.filter(s => s.shiny);
  const shinySeen = SPECIES.filter(s => Store.isShiny(s.id)).length;
  const endemic = SPECIES.filter(s => s.tags.includes('Endemismo'));

  $('col-kpis').innerHTML = `
    <div><span class="micro">Avistadas</span><p class="sum-value">${totalSeen}<small>de ${SPECIES.length}</small></p><p class="sum-note">${Math.round((totalSeen / SPECIES.length) * 100)} % del atlas</p></div>
    <div><span class="micro">Variantes Shiny</span><p class="sum-value">${shinySeen}<small>de ${withShiny.length}</small></p><p class="sum-note">Fases y dimorfismos</p></div>
    <div><span class="micro">Endemismos</span><p class="sum-value">${endemic.filter(seen).length}<small>de ${endemic.length}</small></p><p class="sum-note">Macaronesia</p></div>`;

  $('col-art-progress').textContent =
    `Láminas ilustradas: ${SPECIES.filter(s => s.lamina).length} de ${SPECIES.length}. Shiny: ${withShiny.filter(s => s.laminaShiny).length} de ${withShiny.length}.`;

  $('col-categories').innerHTML = CATEGORIES.slice(1).map(cat => {
    const items = SPECIES.filter(s => s.cat === cat);
    const ok = items.filter(seen).length;
    // La ventana del grupo enseña la primera especie avistada o, si no hay, la primera con lámina
    const face = items.find(seen) || items.find(s => s.lamina) || items[0];
    const art = plateArt(face);
    return `
      <button type="button" class="cat-progress-item" onclick="jumpToCategory('${cat}')">
        <span class="cat-p-art${Store.isSeen(face.id) ? '' : ' is-hidden'}">${art}</span>
        <span class="cat-p-body">
          <span class="cat-p-name">${cat}</span>
          <span class="cat-p-num">${ok} de ${items.length}</span>
          <span class="bar-thin"><i style="width:${items.length ? (ok / items.length) * 100 : 0}%"></i></span>
        </span>
      </button>`;
  }).join('');

  $('col-rarities').innerHTML = Object.entries(RARITY_META).map(([key, meta]) => {
    const items = SPECIES.filter(s => s.rarity === key);
    const ok = items.filter(seen).length;
    return `
      <div class="rarity-item" style="${rarityStyle(key)}">
        <span class="rarity-inline micro" data-rarity="${key}">${meta.label}</span>
        <p class="sum-value">${ok}<small>de ${items.length}</small></p>
      </div>`;
  }).join('');

  const count = fn => SPECIES.filter(s => fn(s) && seen(s)).length;
  const has = id => Store.isSeen(id);
  const symbiosis = (has(90) && (has(102) || has(116) || has(117))) || (has(91) && has(109)) || (has(99) && has(107));

  const medals = [
    { title: 'Custodio del Veril', desc: 'Avista 15 especies de arrecife y fondo volcánico.', ok: count(s => s.cat === 'Arrecife y fondo') >= 15 },
    { title: 'Santuario del Angelote', desc: 'Registra al Angelote (#060) en los arenales canarios.', ok: has(60) },
    { title: 'Simbiosis de Anémona', desc: 'Avista una pareja simbiótica completa de anémona y crustáceo.', ok: symbiosis },
    { title: 'Mirada Nocturna', desc: 'Registra 6 especies de actividad nocturna.', ok: count(s => s.activity.includes('Nocturno')) >= 6 },
    { title: 'Ruta Atlántica', desc: 'Avista 4 especies migratorias en aguas de Canarias.', ok: count(s => s.tags.includes('Migratorio')) >= 4 },
    { title: 'Variantes Shiny', desc: 'Registra 2 variantes Shiny (fases o dimorfismos).', ok: shinySeen >= 2 },
    { title: 'Cefalópodos', desc: 'Avista 3 especies de pulpos, chocos o calamares.', ok: count(s => s.cat === 'Cefalópodos') >= 3 },
    { title: 'Atlas Completo', desc: `Alcanza las ${SPECIES.length} especies del catálogo marino de Canarias.`, ok: totalSeen === SPECIES.length }
  ];

  $('medals-count').textContent = `${medals.filter(m => m.ok).length} de ${medals.length} conseguidos`;
  $('col-medals').innerHTML = medals.map(m => `
    <div class="medal-card ${m.ok ? 'unlocked' : ''}">
      <span class="medal-mark" role="img" aria-label="${m.ok ? 'Conseguido' : 'Pendiente'}"></span>
      <div><div class="medal-title">${m.title}</div><div class="medal-desc">${m.desc}</div></div>
    </div>`).join('');

  renderOfflineStatus();
}

function jumpToCategory(cat) {
  switchView('atlas');
  resetFilters();
  setCategory(cat);
  Page.to(0);
  Reparto.showList();
}

/* ------------------------------------------------------------------ Datos */
function exportJSON() {
  flushNote();
  Store.exportFile();
  showToast('Copia JSON exportada');
}

function importJSON(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    let incoming;
    try { incoming = Store.parseImport(ev.target.result); }
    catch (_) { showToast('Ese archivo no es una copia de Canariadex'); return; }

    const apply = () => {
      Store.replaceAll(incoming);
      shinyPreview = Store.isShiny(selectedId);
      refreshAll();
      showToast('Copia restaurada correctamente');
    };
    flushNote();
    if (!Store.total()) { apply(); return; }
    askConfirm('Restaurar copia', `La copia tiene ${Object.keys(incoming).length} especies con registro y sustituirá a las ${Store.total()} que hay en este dispositivo.`, apply, 'Sustituir');
  };
  reader.readAsText(file);
}

function loadDemoSample() {
  const demo = {};
  [1, 2, 3, 5, 12, 19, 20, 36, 37, 57, 60, 72, 74, 79, 90, 102].forEach(id => {
    demo[id] = {
      count: 1,
      shiny: id === 19 || id === 1,
      note: id === 20 ? 'Mero territorial en la entrada de una cueva a 22 m.' : (id === 19 ? 'Abade Capitán dorado patrullando el veril.' : '')
    };
  });
  const apply = () => {
    const added = Store.addMissing(demo);
    shinyPreview = Store.isShiny(selectedId);
    refreshAll();
    showToast(`Muestra demo: ${added} especies añadidas`);
  };
  flushNote();
  if (!Store.total()) { apply(); return; }
  askConfirm('Cargar muestra demo', 'Se añadirán avistamientos de ejemplo a las especies que aún no tienen registro. Quedarán mezclados con los tuyos.', apply, 'Añadir ejemplos', false);
}

function requestReset() {
  flushNote();
  askConfirm('Reiniciar datos', 'Se eliminarán todos los avistamientos, variantes Shiny y notas de campo guardadas en este dispositivo.', () => {
    Store.replaceAll({});
    shinyPreview = false;
    refreshAll();
    showToast('Datos reiniciados');
  }, 'Borrar todo');
}

/* ------------------------------------------------------------------ Diálogo y avisos */
let confirmAction = null;
function askConfirm(title, message, action, label, danger = true) {
  const ok = $('confirm-ok');
  ok.textContent = label;
  ok.className = danger ? 'btn btn-danger' : 'btn btn-primary';
  $('confirm-title').textContent = title;
  $('confirm-msg').textContent = message;
  confirmAction = action;
  Nav.push({
    type: 'confirm',
    once: true,
    open() {
      $('modal-confirm').hidden = false;
      $('modal-confirm').querySelector('.btn').focus();     // Cancelar: Intro nunca borra por descuido
    },
    close() {
      $('modal-confirm').hidden = true;
      confirmAction = null;
    }
  });
}

function closeConfirm() { if (Nav.top() && Nav.top().type === 'confirm') Nav.back(); }

function showToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('toast-wrap').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 260); }, 2400);
}

/* ------------------------------------------------------------------ Offline */
const allArtPaths = () => SPECIES.flatMap(s => [false, true].flatMap(shiny =>
  ['especies', 'thumbs'].map(folder => artPath(s, shiny, folder)).filter(Boolean)));

/* Las láminas que se abren se guardan solas (service worker). Guardarlas todas se hace solo
   desde el botón de Colección, que dice antes cuánto ocupan: pueden ser cientos de MB y no se
   descargan por sorpresa con datos móviles. */
let offlineSaving = false;

// Cada lámina con su miniatura, lo que falta por guardar de ella y cuánto ocupa (KB, de especies.json)
async function artStatus() {
  const art = await caches.open(ART_CACHE);
  const files = [];
  for (const s of SPECIES) {
    for (const shiny of [false, true]) {
      const full = artPath(s, shiny, 'especies');
      if (!full) continue;
      const paths = [full, artPath(s, shiny, 'thumbs')];
      files.push({ paths, kb: PESOS[`${pad(s.id)}${shiny ? '_shiny' : ''}`] || null });
    }
  }
  const stored = await Promise.all(files.flatMap(f => f.paths.map(p => art.match(p))));
  // Lámina recién llegada sin peso anotado todavía: se cuenta como la media de las demás
  const known = files.filter(f => f.kb);
  const average = known.length
    ? known.map(f => f.kb).reduce((a, b) => [a[0] + b[0], a[1] + b[1]]).map(v => v / known.length)
    : [1200, 70];
  return files.map((f, i) => {
    const kb = f.kb || average;
    const missing = f.paths.filter((_, j) => !stored[i * 2 + j]);
    return { missing, kb: f.paths.reduce((sum, p, j) => sum + (missing.includes(p) ? kb[j] : 0), 0) };
  });
}

function sizeText(kb) {
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  return `${mb.toLocaleString('es-ES', { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

async function renderOfflineStatus() {
  const el = $('col-offline');
  const button = $('btn-offline');
  if (!('caches' in window) || !('serviceWorker' in navigator)) {
    el.textContent = 'Sin conexión: este navegador no permite guardar la app';
    button.hidden = true;
    return;
  }
  if (offlineSaving) return;          // mientras se guardan, el texto lo lleva la descarga
  const files = await artStatus();
  const pending = files.filter(f => f.missing.length);
  const ready = Boolean(navigator.serviceWorker.controller);
  el.textContent = `Sin conexión: ${ready ? 'app guardada' : 'app aún no guardada'} y ${files.length - pending.length} de ${files.length} láminas guardadas. Las que abres se guardan solas.`;
  button.hidden = !pending.length;
  const kb = pending.reduce((sum, f) => sum + f.kb, 0);
  button.textContent = pending.length === 1
    ? `Guardar la que falta (${sizeText(kb)})`
    : `Guardar las ${pending.length} que faltan (≈ ${sizeText(kb)})`;
}

async function saveAllArt() {
  if (offlineSaving || !('caches' in window)) return;
  offlineSaving = true;
  const el = $('col-offline');
  const button = $('btn-offline');
  button.disabled = true;
  button.textContent = 'Guardando…';
  button.classList.add('is-busy');
  button.style.setProperty('--p', '0%');
  let failed = 0, noSpace = false;
  try {
    const art = await caches.open(ART_CACHE);
    const pending = (await artStatus()).filter(f => f.missing.length);
    for (const [i, f] of pending.entries()) {
      el.textContent = 'Guardando láminas para usar sin conexión…';
      button.textContent = `Guardando ${i + 1} de ${pending.length}`;
      button.style.setProperty('--p', `${Math.round(100 * i / pending.length)}%`);
      try {
        for (const path of f.missing) await art.add(path);
      } catch (error) {
        if (error && error.name === 'QuotaExceededError') { noSpace = true; break; }
        failed++;
      }
    }
  } finally {
    offlineSaving = false;
    button.disabled = false;
    button.classList.remove('is-busy');
  }
  if (noSpace) showToast('No queda espacio en el dispositivo para más láminas');
  else if (failed) showToast(`${failed === 1 ? 'Una lámina no se pudo guardar' : `${failed} láminas no se pudieron guardar`}. Comprueba la conexión y vuelve a intentarlo.`);
  else showToast('Láminas guardadas para usar sin conexión');
  renderOfflineStatus();
}

/* Las láminas se sirven siempre desde la caché (sw.js) sin preguntar a la red. Para que una lámina
   regenerada llegue, se compara su huella con la guardada: solo se vuelven a bajar las que cambian
   (y solo si ya estaban guardadas), y se borran las que ya no existen. */
const HUELLAS_KEY = 'canariadex_huellas';
async function syncArtCache() {
  if (!('caches' in window) || !Object.keys(HUELLAS).length) return;
  let old = null;
  try { old = JSON.parse(localStorage.getItem(HUELLAS_KEY)); } catch (_) { /* sin huellas guardadas */ }
  try {
    const art = await caches.open(ART_CACHE);
    const current = new Map();
    for (const s of SPECIES) {
      for (const shiny of [false, true]) {
        const key = `${pad(s.id)}${shiny ? '_shiny' : ''}`;
        const h = HUELLAS[key];
        if (!h) continue;
        current.set(artPath(s, shiny, 'especies'), h[0]);
        current.set(artPath(s, shiny, 'thumbs'), h[1]);
      }
    }
    if (old) {
      for (const [path, hash] of current) {
        if (old[path] && old[path] !== hash && await art.match(path)) {
          try { await art.add(new Request(path, { cache: 'reload' })); } catch (_) { await art.delete(path); }
        }
      }
      for (const req of await art.keys()) {
        const path = new URL(req.url).pathname.replace(/^.*?(assets\/)/, '$1');
        if (/^assets\/(especies|thumbs)\//.test(path) && !current.has(path)) await art.delete(req);
      }
    }
    localStorage.setItem(HUELLAS_KEY, JSON.stringify(Object.fromEntries(current)));
  } catch (_) { /* sin caché disponible: no pasa nada */ }
}

/* ------------------------------------------------------------------ Arranque */
let dataText = '';

function applyData(text) {
  const data = JSON.parse(text);
  dataText = text;
  CATEGORIES = data.categorias;
  SPECIES = [...data.especies].sort((a, b) => a.id - b.id);
  SPECIES_MAP = new Map(SPECIES.map(s => [s.id, s]));
  RARITY_META = data.rarezas;
  HABITATS = data.habitats;
  ACTIVITIES = data.actividades;
  TRAITS = data.rasgos;
  PESOS = data.pesos || {};
  HUELLAS = data.huellas || {};
}

async function fetchData(query = '') {
  const response = await fetch(`data/especies.json${query}`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(response.status);
  return response.text();
}

// Solo con el servidor local: coloca en pantalla las láminas que van llegando a fotos/
function watchNewArt() {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return;
  setInterval(async () => {
    if (document.hidden || pendingNote) return;
    let text;
    try { text = await fetchData('?watch'); } catch (_) { return; }
    if (text === dataText) return;
    const had = new Set(allArtPaths());
    applyData(text);
    syncArtCache();
    const added = SPECIES.filter(s => [false, true].some(shiny => {
      const path = artPath(s, shiny, 'especies');
      return path && !had.has(path);
    }));
    refreshAll();
    if (added.length) showToast(added.length === 1 ? `Nueva lámina: ${added[0].name}` : `${added.length} láminas nuevas`);
  }, 3000);
}

function bindEvents() {
  $('confirm-ok').addEventListener('click', () => {
    const action = confirmAction;
    closeConfirm();
    if (action) action();
  });

  $('search-input').addEventListener('input', e => {
    filters.query = e.target.value;
    $('search-clear').hidden = !e.target.value;
    renderCatalog();
  });

  $('v-note').addEventListener('input', e => {
    pendingNote = { id: selectedId, text: e.target.value };
    $('v-note-saved').textContent = '';
    clearTimeout(noteTimer);
    noteTimer = setTimeout(flushNote, 350);
  });

  // Al pasar a pantalla ancha (girar la tableta) la ficha del móvil deja de ser una pantalla aparte
  window.matchMedia('(min-width: 1024px)').addEventListener('change', e => {
    // Sin animar el cambio de disposición: si no, al estrechar se ve irse una ficha que nadie abrió
    const pane = $('vitrina-pane');
    pane.classList.add('no-anim');
    requestAnimationFrame(() => requestAnimationFrame(() => pane.classList.remove('no-anim')));
    if (e.matches && Nav.has('sheet')) Nav.unwind(Nav.indexOf('sheet'), 'resize');
  });

  // Arrastrar hacia la derecha para volver
  const paneBox = $('vitrina-pane');
  Nav.swipeBack(paneBox, {
    enabled: () => paneBox.classList.contains('open'),
    // De una parecida se vuelve a la ficha anterior: se mueve el contenido, no la pantalla entera
    target: () => Nav.top() && Nav.top().type === 'species' ? paneBox.querySelector('.vitrina-scroll') : paneBox,
    done: () => Nav.back(true)
  });
  Nav.swipeBack($('compare'), { enabled: () => !$('compare').hidden, target: () => $('compare'), done: () => Nav.back(true) });

  window.addEventListener('pagehide', flushNote);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushNote(); });

  // Miniatura que no carga (p. ej. sin cobertura y sin guardar): vuelve al dibujo, rotulado como en plateArt
  $('catalog-container').addEventListener('error', e => {
    const img = e.target;
    if (!img.classList.contains('thumb')) return;
    const s = SPECIES_MAP.get(Number(img.dataset.id));
    img.outerHTML = `${getSpecimenSVG(s, true, Store.isShiny(s.id))}<span class="noart">Dibujo orientativo</span>`;
  }, true);

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (Nav.top() && Nav.top().type !== 'view') Nav.back();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (currentView !== 'atlas' || !$('compare').hidden || !$('lightbox').hidden || !$('modal-confirm').hidden) return;
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    if (e.key === 'ArrowRight') stepSpecimen(1);
    else if (e.key === 'ArrowLeft') stepSpecimen(-1);
  });
}

async function init() {
  try {
    applyData(await fetchData());
    syncArtCache();
  } catch (e) {
    const local = location.protocol === 'file:';
    $('catalog-container').innerHTML = `<div class="empty-state"><p>${local
      ? 'La app no puede leer las especies al abrir el archivo directamente. Sírvela con un servidor local.'
      : 'No se pudieron cargar las especies. Abre la app una vez con conexión.'}</p></div>`;
    return;
  }

  Store.onError = () => showToast('No se pudo guardar en este dispositivo');
  Store.load();
  Store.onChange = () => {
    flushNote();                      // lo que se estuviera escribiendo aquí se guarda encima
    shinyPreview = Store.isShiny(selectedId);
    refreshAll();
    if (currentView === 'identify') Identificar.show();
  };
  Vitrina.init();
  $('stage-lock').innerHTML = ICONS.lock;
  // Al apoyar el dedo en una especie avistada su lámina ya empieza a bajar: la ficha la tiene antes
  const preloaded = new Set();
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest && e.target.closest('.plate[data-species]');
    const s = el && SPECIES_MAP.get(Number(el.dataset.species));
    if (!s || !Store.isSeen(s.id)) return;
    const src = artPath(s, Store.isShiny(s.id), 'especies');
    if (!src || preloaded.has(src)) return;
    preloaded.add(src);
    const image = new Image();
    image.decoding = 'async';
    image.src = src;
  }, { passive: true });
  Descubrir.init({
    lock: ICONS.lock,
    plateFor: id => plates.get(id),
    sheetOpen: () => MOBILE_SHEET.matches && $('vitrina-pane').classList.contains('open')
  });
  placeActions();
  Identificar.init();
  Comparar.init();
  shinyPreview = Store.isShiny(selectedId);
  bindEvents();
  updateHeaderProgress();
  renderCategories();
  renderFilterChips();
  renderCatalog();
  renderSpecimenPanel();
  Reparto.init();
  loadFichas();

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.ready.then(() => { if (currentView === 'collection') renderOfflineStatus(); }).catch(() => {});
  }
  watchNewArt();
}

init();
