import { searchAddresses, searchLocal } from '../api/geocode.js';
import { LINE_BY_N } from '../data/metro.js';
import { clear, el, icon } from './dom.js';

const KIND_ICON = {
  metro: 'i-metro',
  stop: 'i-bus',
  train: 'i-metro',
  tram: 'i-tram',
  trolley: 'i-trolley',
  bus: 'i-bus',
};

const SEARCH_DEBOUNCE_MS = 300;
const MAX_CACHE = 50;

let pickerSeq = 0;

export function createPicker({ root, label, placeholder, onSelect = () => {} }) {
  const id = `picker-${++pickerSeq}`;
  const listId = `${id}-list`;
  const errorId = `${id}-error`;
  const statusId = `${id}-status`;

  const input = el('input', {
    type: 'text',
    class: 'picker-input',
    placeholder,
    id: `${id}-input`,
    role: 'combobox',
    'aria-label': label,
    'aria-autocomplete': 'list',
    'aria-expanded': 'false',
    'aria-controls': listId,
    'aria-describedby': statusId,
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
  });
  const spinner = el('span', { class: 'picker-spinner', hidden: true, 'aria-hidden': 'true' });
  const list = el('ul', {
    class: 'suggest',
    id: listId,
    role: 'listbox',
    'aria-label': `${label}: подсказки`,
  });
  const status = el('span', { class: 'visually-hidden', id: statusId, role: 'status' });
  const error = el('p', { class: 'field-error', id: errorId, hidden: true });
  const wrap = el('div', { class: 'picker' }, input, spinner, list, status, error);
  root.append(wrap);

  let items = [];
  let activeIndex = -1;
  let selected = null;
  let lastQuery = '';
  let timer = null;
  let controller = null;
  let seq = 0;
  const cache = new Map();

  const isOpen = () => list.classList.contains('open');

  function open() {
    list.classList.add('open');
    input.setAttribute('aria-expanded', 'true');
  }

  function close() {
    list.classList.remove('open');
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    activeIndex = -1;
  }

  function setStatus(text) {
    status.textContent = text;
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', `${statusId} ${errorId}`);
  }

  function hideError() {
    error.hidden = true;
    input.removeAttribute('aria-invalid');
    input.setAttribute('aria-describedby', statusId);
  }

  function setLoading(loading) {
    spinner.hidden = !loading;
  }

  function optionDots(item) {
    if (!item.lines?.length) return null;
    return el(
      'span',
      { class: 's-dots', 'aria-hidden': 'true' },
      item.lines.map((line) =>
        el('span', {
          class: 'dot',
          style: `background:${LINE_BY_N[line]?.color || 'var(--muted)'}`,
        })
      )
    );
  }

  function applyActive() {
    const options = [...list.querySelectorAll('[role="option"]')];
    options.forEach((option, index) => {
      const active = index === activeIndex;
      option.classList.toggle('act', active);
      option.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const active = options[activeIndex];
    if (active) {
      input.setAttribute('aria-activedescendant', active.id);
      active.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function moveActive(delta) {
    if (!items.length) return;
    open();
    if (activeIndex < 0) {
      activeIndex = delta > 0 ? 0 : items.length - 1;
    } else {
      activeIndex = (activeIndex + delta + items.length) % items.length;
    }
    applyActive();
  }

  function renderItems(found) {
    items = found;
    activeIndex = -1;
    clear(list);

    if (!items.length) {
      list.append(
        el('li', { class: 'suggest-status', text: 'Ничего не найдено. Уточните запрос.' })
      );
      if (document.activeElement === input) open();
      setStatus('Ничего не найдено');
      return;
    }

    const fragment = document.createDocumentFragment();
    items.forEach((item, index) => {
      const option = el(
        'li',
        { id: `${listId}-opt-${index}`, role: 'option', 'aria-selected': 'false' },
        el(
          'span',
          { class: 's-ico', 'aria-hidden': 'true' },
          icon(KIND_ICON[item.kind] || 'i-pin')
        ),
        el(
          'span',
          { class: 's-t' },
          el('span', { class: 's-name', text: item.name }),
          item.sub ? el('span', { class: 's-sub', text: item.sub }) : null
        ),
        optionDots(item)
      );
      option.addEventListener('mousedown', (event) => event.preventDefault());
      option.addEventListener('click', () => choose(item));
      option.addEventListener('mouseenter', () => {
        activeIndex = index;
        applyActive();
      });
      fragment.append(option);
    });
    list.append(fragment);
    if (document.activeElement === input) open();
    setStatus(`Найдено: ${items.length}`);
  }

  function cancelSearch() {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
    seq += 1;
    setLoading(false);
  }

  function choose(item) {
    cancelSearch();
    selected = {
      name: item.name,
      lat: item.lat,
      lon: item.lon,
      kind: item.kind,
    };
    input.value = item.name;
    hideError();
    close();
    setStatus(`Выбрано: ${item.name}`);
    onSelect(selected);
  }

  async function runSearch(query) {
    controller?.abort();
    controller = new AbortController();
    const mySeq = ++seq;
    setLoading(true);
    setStatus('Ищу адрес…');

    try {
      const found = await searchAddresses(query, { signal: controller.signal });
      if (mySeq !== seq) return;
      if (input.value.trim() !== query) return;
      lastQuery = query;
      cache.set(query, found);
      if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
      renderItems(found);
    } catch (error) {
      if (mySeq !== seq || error?.kind === 'aborted') return;
      items = [];
      clear(list);
      list.append(
        el('li', {
          class: 'suggest-status',
          text: 'Не удалось загрузить подсказки. Проверьте связь и попробуйте ещё раз.',
        })
      );
      if (document.activeElement === input) open();
      setStatus('Ошибка загрузки подсказок');
    } finally {
      if (mySeq === seq) setLoading(false);
    }
  }

  function scheduleSearch() {
    const query = input.value.trim();
    clearTimeout(timer);
    controller?.abort();
    seq += 1;
    setLoading(false);

    if (query.length < 2) {
      items = [];
      lastQuery = '';
      clear(list);
      close();
      setStatus('');
      return;
    }

    const cached = cache.get(query);
    if (cached) {
      lastQuery = query;
      renderItems(cached);
      return;
    }

    const local = searchLocal(query);
    if (local.length) {
      lastQuery = query;
      renderItems(local);
    }

    timer = setTimeout(() => runSearch(query), SEARCH_DEBOUNCE_MS);
  }

  input.addEventListener('input', () => {
    if (selected && input.value !== selected.name) {
      selected = null;
      onSelect(null);
    }
    hideError();
    scheduleSearch();
  });

  input.addEventListener('focus', () => {
    if (items.length && input.value.trim() === lastQuery) open();
  });

  input.addEventListener('blur', (event) => {
    if (root.contains(event.relatedTarget)) return;
    close();
    if (input.value.trim() && !selected) {
      showError('Выберите адрес из списка');
    }
  });

  input.addEventListener('keydown', (event) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (isOpen()) moveActive(1);
        else if (items.length) {
          open();
          moveActive(1);
        } else {
          scheduleSearch();
        }
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (isOpen()) moveActive(-1);
        else if (items.length) {
          open();
          moveActive(-1);
        }
        break;
      case 'Enter':
        if (isOpen() || items.length) {
          event.preventDefault();
          const item = items[activeIndex >= 0 ? activeIndex : 0];
          if (item) choose(item);
        }
        break;
      case 'Escape':
        if (isOpen()) {
          event.preventDefault();
          close();
        }
        break;
      case 'Tab':
        close();
        break;
      default:
        break;
    }
  });

  function setPoint(point, { silent = false } = {}) {
    cancelSearch();
    selected = point
      ? { name: point.name, lat: Number(point.lat), lon: Number(point.lon), kind: point.kind }
      : null;
    input.value = point?.name || '';
    hideError();
    close();
    items = [];
    lastQuery = '';
    clear(list);
    setStatus(point ? `Выбрано: ${point.name}` : '');
    if (!silent) onSelect(selected);
  }

  function setText(text, { silent = true } = {}) {
    cancelSearch();
    selected = null;
    input.value = text || '';
    hideError();
    close();
    items = [];
    lastQuery = '';
    clear(list);
    if (!silent) onSelect(null);
  }

  return {
    setPoint,
    setText,
    getPoint: () => selected,
    getText: () => input.value,
    focus: () => input.focus(),
    destroy() {
      clearTimeout(timer);
      controller?.abort();
      wrap.remove();
    },
  };
}
