/* «Atrás» como en el móvil.

   Cada pantalla que se abre encima de otra (otra pestaña, la ficha en el móvil, una parecida, el
   comparador, la pantalla completa, una confirmación) apunta una entrada en el historial del
   navegador. Así el gesto de deslizar desde el borde del iPhone, el botón atrás de Android y el del
   navegador deshacen un paso dentro de la app en vez de salir de ella.

   Además, en la ficha y el comparador se puede volver arrastrando hacia la derecha desde cualquier
   punto. La franja del borde izquierdo se deja libre: ahí manda el gesto del sistema. */
const Nav = (() => {
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const stack = [];       // pantallas abiertas: { type, open(instant), close(instant, reason), once }
  let redo = [];          // las cerradas, por si se avanza con el navegador
  let waiting = 0;        // vueltas atrás pedidas que el navegador aún no ha confirmado
  let queue = [];         // lo que se pidió mientras tanto
  let safety = 0;

  const state = depth => ({ cx: depth });

  function settle() {
    clearTimeout(safety);
    waiting = 0;
    const pending = queue;
    queue = [];
    pending.forEach(task => task());
  }

  // El historial va con retraso respecto a la pantalla: lo que venga detrás espera su turno
  function rewind(steps) {
    waiting = 1;
    safety = setTimeout(settle, 700);
    history.go(-steps);
  }

  function push(layer) {
    if (waiting) { queue.push(() => push(layer)); return; }
    redo = [];
    history.pushState(state(stack.length + 1), '');     // antes de pintar: el gesto del iPhone enseña la pantalla anterior
    stack.push(layer);
    layer.open(false);
  }

  function drop(instant, reason) {
    const layer = stack.pop();
    if (!layer.once) redo.push(layer);
    layer.close(instant, reason);
  }

  // Un paso atrás pedido desde la propia app
  function back(instant = false) {
    if (waiting) { queue.push(() => back(instant)); return; }
    if (!stack.length) return;
    drop(instant);
    rewind(1);
  }

  // Cierra hasta dejar `depth` pantallas abiertas
  function unwind(depth, reason) {
    if (waiting) { queue.push(() => unwind(depth, reason)); return; }
    const steps = stack.length - depth;
    if (steps <= 0) return;
    while (stack.length > depth) drop(true, reason);
    rewind(steps);
  }

  window.addEventListener('popstate', e => {
    if (waiting) { settle(); return; }
    const depth = (e.state && e.state.cx) || 0;
    // Si el sistema ya ha animado la vuelta (el gesto del iPhone), no se anima otra vez
    const instant = Boolean(e.hasUAVisualTransition) || IOS;
    while (stack.length > depth) drop(instant);
    while (stack.length < depth && redo.length) {
      const layer = redo.pop();
      stack.push(layer);
      layer.open(instant);
    }
    if (stack.length < depth) history.back();   // entrada vieja (de antes de recargar): se salta
  });

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  history.replaceState(state(0), '');

  /* ------------------------------------------------------------ Arrastrar para volver */
  const EDGE = 24;        // px del borde que son del sistema

  // options: enabled() · target() el elemento que se arrastra · done() vuelve atrás sin animar
  function swipeBack(area, { enabled, target, done }) {
    let drag = null;

    const reset = () => {
      if (!drag) return;
      const { el } = drag;
      drag = null;
      el.style.transition = 'transform 0.2s ease-out';
      el.style.transform = '';
      setTimeout(() => { el.style.transition = ''; el.classList.remove('is-swiping'); }, 220);
    };

    area.addEventListener('touchstart', e => {
      if (drag) { reset(); return; }          // un segundo dedo cancela
      const t = e.touches[0];
      if (e.touches.length > 1 || t.clientX < EDGE || !enabled()) return;
      if (e.target.closest('textarea, input, select')) return;
      drag = { x: t.clientX, y: t.clientY, dx: 0, speed: 0, at: e.timeStamp, on: false, el: target() };
    }, { passive: true });

    area.addEventListener('touchmove', e => {
      if (!drag) return;
      const t = e.touches[0];
      const dx = t.clientX - drag.x, dy = t.clientY - drag.y;
      if (!drag.on) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        // Solo si va claramente hacia la derecha; si no, es un desplazamiento normal
        if (dx < Math.abs(dy) * 1.4) { drag = null; return; }
        drag.on = true;
        drag.el.classList.add('is-swiping');
        drag.el.style.transition = 'none';
      }
      if (e.cancelable) e.preventDefault();
      const next = Math.max(0, dx);
      drag.speed = (next - drag.dx) / Math.max(1, e.timeStamp - drag.at);
      drag.dx = next;
      drag.at = e.timeStamp;
      drag.el.style.transform = `translateX(${next}px)`;
    }, { passive: false });

    area.addEventListener('touchend', e => {
      if (!drag || !drag.on) { drag = null; return; }
      const { el, dx, speed, at } = drag;
      const flick = speed > 0.4 && e.timeStamp - at < 90 && dx > 30;
      if (dx < area.clientWidth * 0.33 && !flick) { reset(); return; }
      drag = null;
      el.style.transition = 'transform 0.2s ease-out';
      el.style.transform = 'translateX(100%)';
      setTimeout(() => {
        el.style.transition = 'none';
        done();
        el.style.transform = '';
        requestAnimationFrame(() => { el.style.transition = ''; el.classList.remove('is-swiping'); });
      }, 200);
    });

    area.addEventListener('touchcancel', reset);
  }

  return {
    push, back, unwind, swipeBack,
    top: () => stack[stack.length - 1] || null,
    has: type => stack.some(layer => layer.type === type),
    // Posición de la primera pantalla de ese tipo, o -1
    indexOf: type => stack.findIndex(layer => layer.type === type),
    depth: () => stack.length
  };
})();
