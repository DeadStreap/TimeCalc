import bus from '../assets/icons/bus.svg?raw';
import metro from '../assets/icons/metro.svg?raw';
import swap from '../assets/icons/swap.svg?raw';
import swap2 from '../assets/icons/swap2.svg?raw';
import trolleybus from '../assets/icons/trolleybus.svg?raw';
import walk from '../assets/icons/walk.svg?raw';

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICONS = {
  'i-walk': walk,
  'i-bus': bus,
  'i-metro': metro,
  'i-trolley': trolleybus,
  'i-transfer': swap2,
  'i-swap': swap,
};

/** Добавляет файлы иконок в SVG-спрайт, чтобы работал общий icon(id). */
export function mountIcons() {
  const sprite = document.querySelector('.sprite');
  if (!sprite) return;

  for (const [id, source] of Object.entries(ICONS)) {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    const svg = doc.documentElement;
    const symbol = document.createElementNS(SVG_NS, 'symbol');
    symbol.id = id;
    symbol.setAttribute('viewBox', svg.getAttribute('viewBox') || '0 0 24 24');
    for (const name of ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) {
      const value = svg.getAttribute(name);
      if (value) symbol.setAttribute(name, value);
    }
    for (const child of [...svg.childNodes]) {
      symbol.append(document.importNode(child, true));
    }
    sprite.append(symbol);
  }
}
