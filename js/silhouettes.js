/* Siluetas SVG de respaldo mientras no llega la lámina de cada especie. */
function getSpecimenSVG(s, seen, shiny) {
  const pal = (shiny && s.shiny) ? s.shiny : s.m;
  const p = seen ? pal.p : '#04192a';
  const sec = seen ? pal.s : '#04192a';
  const str = seen ? 'rgba(255,255,255,0.35)' : 'none';
  const arch = s.m.arch;
  let shape = '';

  if (arch === 'reefFish') {
    shape = `<path d="M18 32 C28 16, 56 14, 72 26 L88 18 L84 32 L88 46 L72 38 C56 50, 28 48, 18 32 Z" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M36 19 Q50 10 64 21" fill="none" stroke="${sec}" stroke-width="2.2" stroke-linecap="round"/>
             <circle cx="30" cy="29" r="2.2" fill="${seen ? '#0c0d10' : '#04192a'}"/>`;
  } else if (arch === 'pelagic') {
    shape = s.m.pat === 'mola'
      ? `<ellipse cx="48" cy="32" rx="18" ry="18" fill="${p}" stroke="${str}" stroke-width="1.2"/><path d="M44 14 L52 4 L56 16 M44 50 L52 60 L56 48" fill="${sec}"/>`
      : `<path d="M12 32 C26 20, 60 20, 76 28 L92 17 L85 32 L92 47 L76 36 C60 44, 26 44, 12 32 Z" fill="${p}" stroke="${str}" stroke-width="1.2"/>
         <circle cx="24" cy="30" r="2" fill="${seen ? '#0c0d10' : '#04192a'}"/>`;
  } else if (arch === 'puffer') {
    shape = `<ellipse cx="46" cy="32" rx="22" ry="16" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M68 32 L84 22 L82 42 Z" fill="${sec}"/>
             <circle cx="32" cy="28" r="2.3" fill="${seen ? '#0c0d10' : '#04192a'}"/>`;
  } else if (arch === 'trumpet') {
    shape = s.m.pat === 'seahorse'
      ? `<path d="M52 12 C42 12, 40 22, 46 28 C52 34, 52 44, 44 50 C38 54, 44 58, 50 54" fill="none" stroke="${p}" stroke-width="6" stroke-linecap="round"/>
         <path d="M44 16 L34 17" stroke="${sec}" stroke-width="2.5" stroke-linecap="round"/>`
      : `<path d="M10 32 L78 29 L90 24 L87 32 L90 40 L78 35 Z" fill="${p}" stroke="${str}" stroke-width="1.1"/>
         <circle cx="28" cy="31" r="1.7" fill="${seen ? '#0c0d10' : '#04192a'}"/>`;
  } else if (arch === 'flatfish') {
    shape = `<ellipse cx="48" cy="32" rx="26" ry="17" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M74 32 L86 24 L86 40 Z" fill="${sec}"/>
             <circle cx="31" cy="28" r="1.8" fill="${seen ? '#0c0d10' : '#04192a'}"/><circle cx="35" cy="34" r="1.8" fill="${seen ? '#0c0d10' : '#04192a'}"/>`;
  } else if (arch === 'eel') {
    shape = `<path d="M16 30 C28 18, 42 44, 56 30 C68 18, 78 36, 88 28" fill="none" stroke="${p}" stroke-width="8" stroke-linecap="round"/>
             <path d="M16 30 C28 18, 42 44, 56 30 C68 18, 78 36, 88 28" fill="none" stroke="${sec}" stroke-width="2" stroke-dasharray="4 5" stroke-linecap="round"/>
             <circle cx="19" cy="28" r="1.8" fill="${seen ? '#ece8df' : '#04192a'}"/>`;
  } else if (arch === 'shark') {
    shape = `<path d="M10 34 C24 24, 54 22, 74 30 L90 16 L84 33 L90 44 L72 36 C52 42, 24 42, 10 34 Z" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M44 24 L52 12 L58 25" fill="${sec}"/>
             <circle cx="22" cy="32" r="1.8" fill="${seen ? '#0c0d10' : '#04192a'}"/>`;
  } else if (arch === 'ray') {
    shape = `<path d="M18 32 L48 10 L70 32 L48 54 Z" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M70 32 L92 32" stroke="${sec}" stroke-width="2.2" stroke-linecap="round"/>
             <circle cx="34" cy="28" r="1.7" fill="${seen ? '#0c0d10' : '#04192a'}"/><circle cx="34" cy="36" r="1.7" fill="${seen ? '#0c0d10' : '#04192a'}"/>`;
  } else if (arch === 'octopus') {
    shape = `<ellipse cx="50" cy="22" rx="14" ry="12" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M38 30 Q26 42 22 52 M44 32 Q38 46 34 54 M50 34 Q50 48 50 56 M56 32 Q62 46 66 54 M62 30 Q74 42 78 52" fill="none" stroke="${sec}" stroke-width="3" stroke-linecap="round"/>`;
  } else if (arch === 'squid') {
    shape = `<path d="M18 32 L54 20 L66 32 L54 44 Z" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M66 28 L86 24 M66 32 L88 32 M66 36 L86 40" stroke="${sec}" stroke-width="2.2" stroke-linecap="round"/>`;
  } else if (arch === 'turtle') {
    shape = `<ellipse cx="50" cy="32" rx="18" ry="13" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <circle cx="26" cy="32" r="5" fill="${sec}"/>
             <path d="M40 20 L30 10 M40 44 L30 54 M62 22 L72 16 M62 42 L72 48" stroke="${sec}" stroke-width="4" stroke-linecap="round"/>`;
  } else if (arch === 'cetacean') {
    shape = `<path d="M12 34 C24 18, 56 18, 76 30 L90 22 L86 34 L90 44 L74 36 C54 44, 24 44, 12 34 Z" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M48 20 L54 11 L58 21" fill="${sec}"/>`;
  } else if (arch === 'anemone') {
    shape = `<rect x="36" y="38" width="28" height="14" rx="5" fill="${sec}" stroke="${str}" stroke-width="1"/>
             <path d="M36 38 Q26 22 30 14 M42 38 Q38 20 42 12 M50 38 Q50 18 50 10 M58 38 Q62 20 58 12 M64 38 Q74 22 70 14" fill="none" stroke="${p}" stroke-width="3.2" stroke-linecap="round"/>`;
  } else if (arch === 'crab') {
    shape = `<ellipse cx="50" cy="34" rx="16" ry="11" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M36 28 L24 18 M64 28 L76 18 M34 34 L20 34 M66 34 L80 34 M36 40 L22 48 M64 40 L78 48" stroke="${sec}" stroke-width="2.4" stroke-linecap="round"/>`;
  } else if (arch === 'lobster') {
    shape = `<path d="M26 32 L68 28 L82 32 L68 36 Z" fill="${p}" stroke="${str}" stroke-width="1.2"/>
             <path d="M26 30 L10 18 M26 34 L10 46" stroke="${sec}" stroke-width="1.8" stroke-linecap="round"/>`;
  } else {
    shape = s.m.pat === 'star'
      ? `<polygon points="50,10 56,26 74,26 60,36 65,54 50,43 35,54 40,36 26,26 44,26" fill="${p}" stroke="${str}" stroke-width="1.2"/>`
      : (s.m.pat === 'urchin'
        ? `<circle cx="50" cy="32" r="10" fill="${p}"/><path d="M50 8 L50 56 M26 32 L74 32 M33 15 L67 49 M67 15 L33 49" stroke="${p}" stroke-width="2" stroke-linecap="round"/>`
        : `<ellipse cx="50" cy="34" rx="22" ry="11" fill="${p}" stroke="${str}" stroke-width="1.2"/><path d="M34 25 L30 16 M40 24 L38 15" stroke="${sec}" stroke-width="2.2" stroke-linecap="round"/>`);
  }

  return `<svg viewBox="0 0 100 64" aria-hidden="true">${shape}</svg>`;
}
