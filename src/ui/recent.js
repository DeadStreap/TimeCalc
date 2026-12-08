import { describeDay, formatHM, parseSpbDateTime } from '../domain/time.js';
import { clear, el } from './dom.js';

function meta(item) {
  const date = parseSpbDateTime(`${item.date}T${item.time}:00`);
  if (!date) return item.time;
  return `${describeDay(date)} · ${formatHM(date)}`;
}

export function createRecent({ section, list, clearButton, onSelect, onClear }) {
  clearButton.addEventListener('click', onClear);

  return {
    render(items) {
      clear(list);
      if (!items.length) {
        section.hidden = true;
        return;
      }
      section.hidden = false;
      for (const item of items) {
        const button = el(
          'button',
          { type: 'button', class: 'recent-chip' },
          el('span', { class: 'rc-text', text: `${item.from.name} → ${item.to.name}` }),
          el('span', { class: 'rc-meta', text: meta(item) })
        );
        button.title = `${item.from.name} → ${item.to.name} · ${item.date} ${item.time}`;
        button.addEventListener('click', () => onSelect(item));
        list.append(button);
      }
    },
  };
}
