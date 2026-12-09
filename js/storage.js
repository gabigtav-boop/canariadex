/* Persistencia local (localStorage) + exportar / importar JSON.
   La clave y el formato son los de la versión de un solo archivo, así que sus copias siguen valiendo. */
const Store = (() => {
  const KEY = 'canariadex_atlas_v1';
  let sightings = {};
  let onError = () => {};
  let onChange = () => {};

  const isObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

  // Deja solo registros con forma válida
  function sanitize(raw) {
    const clean = {};
    for (const [key, value] of Object.entries(raw)) {
      const id = Number(key);
      if (!Number.isInteger(id) || id < 1 || !isObject(value)) continue;
      const count = Math.max(0, Math.floor(Number(value.count) || 0));
      const note = typeof value.note === 'string' ? value.note : '';
      if (!count && !note) continue;
      clean[id] = { count, shiny: count > 0 && Boolean(value.shiny), note };
    }
    return clean;
  }

  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!isObject(parsed) || !isObject(parsed.sightings)) throw new Error('formato');
      sightings = sanitize(parsed.sightings);
    } catch (e) {
      // Guarda aparte lo ilegible antes de que el siguiente guardado lo pise
      try { if (raw) localStorage.setItem(`${KEY}_ilegible`, raw); } catch (_) {}
      sightings = {};
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ sightings })); }
    catch (e) { onError(); }
  }

  const get = id => sightings[id];
  const count = id => (get(id) && get(id).count) || 0;
  const isSeen = id => count(id) > 0;
  const isShiny = id => Boolean(get(id) && get(id).shiny);
  const note = id => (get(id) && get(id).note) || '';
  const total = () => Object.keys(sightings).length;

  // "count" se mantiene en el formato (copias antiguas), aunque la app solo distingue avistada o no
  function setSeen(id, on) {
    const value = on ? Math.max(1, count(id)) : 0;
    const text = note(id);
    if (!value && !text) delete sightings[id];
    else sightings[id] = { count: value, shiny: value > 0 && isShiny(id), note: text };
    save();
  }

  function setShiny(id, on) {
    if (!isSeen(id)) return;
    sightings[id].shiny = Boolean(on);
    save();
  }

  function setNote(id, text) {
    if (!get(id)) {
      if (!text) return;
      sightings[id] = { count: 0, shiny: false, note: text };
    } else {
      sightings[id].note = text;
      if (!text && !sightings[id].count) delete sightings[id];
    }
    save();
  }

  function parseImport(text) {
    const parsed = JSON.parse(text);
    if (!isObject(parsed) || !isObject(parsed.sightings)) throw new Error('formato');
    return sanitize(parsed.sightings);
  }

  function replaceAll(next) { sightings = next; save(); }

  // Solo rellena especies sin ningún registro: nunca pisa datos propios
  function addMissing(entries) {
    let added = 0;
    for (const [id, value] of Object.entries(entries)) {
      if (sightings[id]) continue;
      sightings[id] = value;
      added++;
    }
    save();
    return added;
  }

  function exportFile() {
    const blob = new Blob([JSON.stringify({ sightings }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `canariadex-atlas-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // Otra pestaña ha guardado (el acceso directo abre una nueva cada vez): se adopta su copia
  // antes de que el siguiente guardado de esta la pise
  window.addEventListener('storage', e => {
    if (e.key !== KEY && e.key !== null) return;
    sightings = {};
    load();
    onChange();
  });

  return {
    load, get, isSeen, isShiny, note, total,
    setSeen, setShiny, setNote, parseImport, replaceAll, addMissing, exportFile,
    set onError(fn) { onError = fn; },
    set onChange(fn) { onChange = fn; }
  };
})();
