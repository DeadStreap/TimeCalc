import { describeDay, formatDuration, formatHM } from '../domain/time.js';
import { clear, el, icon } from './dom.js';
import { destroyMap, mountMap } from './map.js';

const ICON_BY_KIND = {
  walk: 'i-walk',
  metro: 'i-metro',
  bus: 'i-bus',
  tram: 'i-tram',
  trolley: 'i-trolley',
  transfer: 'i-transfer',
  pathway: 'i-transfer',
  transit: 'i-bus',
};

const plural = (n, forms) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
};

const formatDistance = (meters) => {
  if (!meters) return '';
  if (meters >= 1000) return `${(meters / 1000).toFixed(1).replace('.', ',')} км`;
  return `${meters} м`;
};

const legDuration = (seconds) => {
  if (seconds < 60) return '<1 мин';
  return `${Math.round(seconds / 60)} мин`;
};

function legTitle(stage) {
  if (stage.kind === 'metro') {
    return [
      stage.routeNumber
        ? el('span', {
            class: 'line-badge',
            style: `--line:${stage.lineColor || 'var(--accent)'}`,
            text: stage.routeNumber,
          })
        : null,
      'Метро',
    ];
  }
  if (stage.kind === 'bus') return `Автобус ${stage.routeNumber}`.trim();
  if (stage.kind === 'trolley') return `Троллейбус ${stage.routeNumber}`.trim();
  if (stage.kind === 'tram') return `Трамвай ${stage.routeNumber}`.trim();
  if (stage.kind === 'walk') return 'Пешком';
  if (stage.kind === 'transfer') return 'Пересадка';
  if (stage.kind === 'pathway') return 'Переход';
  return 'Транспорт';
}

function legSubtitle(stage) {
  if (stage.kind === 'walk') return formatDistance(stage.distanceM);

  if (stage.kind === 'transfer') {
    const parts = [];
    if (stage.waitMin > 0) parts.push(`Ожидание ${stage.waitMin} мин`);
    if (stage.distanceM > 0) parts.push(formatDistance(stage.distanceM));
    return parts.join(' · ') || 'Переход между остановками';
  }

  if (stage.kind === 'pathway') return 'Внутри метро';

  if (['metro', 'bus', 'trolley', 'tram', 'transit'].includes(stage.kind)) {
    const parts = [];
    if (stage.fromStop && stage.toStop) parts.push(`${stage.fromStop} → ${stage.toStop}`);
    else if (stage.fromStop || stage.toStop) parts.push(stage.fromStop || stage.toStop);
    if (stage.stopsCount > 1) {
      parts.push(`${stage.stopsCount} ${plural(stage.stopsCount, ['остановка', 'остановки', 'остановок'])}`);
    }
    return parts.join(' · ');
  }

  return '';
}

function legRow(stage) {
  const row = el('li', {
    class: `leg ${stage.kind === 'walk' ? 'pedestrian' : 'transit'}`,
  });
  if (stage.lineColor) row.style.setProperty('--line', stage.lineColor);

  const ico = el(
    'span',
    { class: 'leg-ico', 'aria-hidden': 'true' },
    icon(ICON_BY_KIND[stage.kind] || 'i-bus')
  );
  if (stage.kind === 'metro') ico.style.color = stage.lineColor || 'var(--accent)';
  else if (['bus', 'trolley', 'tram', 'transit'].includes(stage.kind)) {
    ico.style.color = 'var(--blue-text)';
  }

  const subtitle = legSubtitle(stage);
  row.append(
    ico,
    el(
      'span',
      { class: 'leg-body' },
      el('span', { class: 'leg-name' }, legTitle(stage)),
      subtitle ? el('span', { class: 'leg-sub', text: subtitle }) : null
    ),
    el(
      'span',
      { class: 'leg-time' },
      formatHM(stage.start),
      el('small', { text: legDuration(stage.durationSec) })
    )
  );
  return row;
}

function specsFor(trip, prep, buffer) {
  const specs = [
    ['В пути', formatDuration(trip.durationMin)],
    ['Пересадок', String(trip.transfers)],
  ];
  if (buffer > 0) specs.push(['Запас', `${buffer} мин`]);
  if (prep > 0) specs.push(['Сборы', `${prep} мин`]);
  return specs;
}

function heroBlock({ tone = '', kicker, time, detail, specs }) {
  return el(
    'div',
    { class: `hero ${tone}`.trim() },
    el('p', { class: 'k', text: kicker }),
    el('p', { class: 't', text: time }),
    detail ? el('p', { class: 'd', text: detail }) : null,
    el(
      'div',
      { class: 'specs' },
      specs.map(([label, value]) =>
        el(
          'span',
          { class: 'spec' },
          el('span', { class: 'sl', text: label }),
          ' ',
          el('b', { text: value })
        )
      )
    )
  );
}

function dayPrefix(deadline) {
  const day = describeDay(deadline);
  return day === 'сегодня' ? '' : `${day} · `;
}

function timelineCard(trip) {
  return el(
    'section',
    { class: 'card' },
    el('p', { class: 'lbl', text: 'Маршрут' }),
    el('ol', { class: 'timeline' }, trip.stages.map(legRow))
  );
}

function mapsLinks(from, to) {
  const yandex = `https://yandex.ru/maps/2/saint-petersburg/?rtext=${from.lat}%2C${from.lon}~${to.lat}%2C${to.lon}&rtt=masstransit`;
  const gis = `https://2gis.ru/spb/directions/points/${from.lon}%2C${from.lat}%3B${to.lon}%2C${to.lat}`;
  return [
    el('a', {
      class: 'action',
      href: yandex,
      target: '_blank',
      rel: 'noopener',
      text: 'Яндекс Карты',
    }),
    el('a', {
      class: 'action secondary',
      href: gis,
      target: '_blank',
      rel: 'noopener',
      text: '2ГИС',
    }),
  ];
}

function linksCard(from, to) {
  return el(
    'section',
    { class: 'card' },
    el('p', { class: 'lbl', text: 'Рейсы в реальном времени' }),
    el('p', {
      class: 'hint',
      text: 'Здесь время по расписанию. Задержки и фактическое прибытие - в картах.',
    }),
    el('div', { class: 'actions' }, mapsLinks(from, to))
  );
}

function noteLines(plan, deadline, buffer) {
  const lines = [];
  if (plan.status === 'late-departure') {
    if (plan.leaveNow) {
      lines.push(`Если выйти сейчас - будете на месте ~ в ${formatHM(plan.leaveNow.end)}.`);
    } else {
      lines.push('Маршрутов сейчас нет - попробуйте позже.');
    }
  }
  if (plan.status === 'late-wake') {
    lines.push(`Вставать надо было в ${formatHM(plan.wake)}.`);
    if (plan.leaveNow && plan.leaveNow.end < plan.trip.end) {
      lines.push(`Если выйти сейчас - будете на месте ~ в ${formatHM(plan.leaveNow.end)}.`);
    }
  }
  if (plan.status === 'now-ok') {
    const withoutBuffer = buffer > 0 && plan.leaveNow.end > plan.mustArrive;
    lines.push(
      withoutBuffer
        ? `К ${formatHM(deadline)} успеваете, но без запаса ${buffer} мин.`
        : `К ${formatHM(deadline)} успеваете.`
    );
    lines.push(`Вставать надо было в ${formatHM(plan.wake)}.`);
  }
  if (plan.status === 'late') {
    lines.push(`К ${formatHM(deadline)} вы уже не успеваете.`);
    if (plan.wake) lines.push(`Вставать надо было в ${formatHM(plan.wake)}.`);
  }
  return lines;
}

function notesCard(plan, deadline, buffer, onTomorrow) {
  const lines = noteLines(plan, deadline, buffer);
  const canMoveToTomorrow = ['late-departure', 'late'].includes(plan.status);
  if (!lines.length && !canMoveToTomorrow) return null;

  const nodes = lines.map((text) => el('p', { class: 'note', text }));
  if (canMoveToTomorrow) {
    nodes.push(
      el(
        'div',
        { class: 'actions' },
        el('button', {
          type: 'button',
          class: 'action secondary',
          text: 'На завтра',
          onClick: onTomorrow,
        })
      )
    );
  }
  return el('section', { class: 'card notes-card' }, nodes);
}

function mapCard(trip, from, to) {
  const mapElement = el('div', { class: 'map' });
  const card = el(
    'section',
    { class: 'card map-card' },
    el('p', { class: 'lbl', text: 'На карте' }),
    mapElement
  );
  queueMicrotask(() => {
    if (!mapElement.isConnected) return;
    mountMap(mapElement, trip, { from, to }).catch(() => {
      if (mapElement.isConnected) {
        mapElement.textContent = 'Карта не загрузилась - маршрут выше остаётся доступен.';
        mapElement.classList.add('map-failed');
      }
    });
  });
  return card;
}

function heroFor(plan, deadline) {
  const prefix = dayPrefix(deadline);
  const specs = specsFor(plan.trip, plan.prep, plan.buffer);
  const arrival = formatHM(plan.trip.end);
  const departure = formatHM(plan.departure);

  switch (plan.status) {
    case 'ok':
      return heroBlock({
        kicker: 'Вставать в',
        time: formatHM(plan.wake),
        detail: `${prefix}Выйти в ${departure} · на месте в ${arrival}`,
        specs,
      });
    case 'late-wake':
      return heroBlock({
        kicker: 'Выйти в',
        time: departure,
        detail: `${prefix}На месте в ${arrival} · вставать надо было в ${formatHM(plan.wake)}`,
        specs,
      });
    case 'late-departure':
      return heroBlock({
        tone: 'warn',
        kicker: 'Надо было выйти в',
        time: departure,
        detail: `Тогда были бы на месте в ${arrival}`,
        specs,
      });
    case 'now-ok':
      return heroBlock({
        kicker: 'Если выйти сейчас - на месте в',
        time: arrival,
        detail: `К ${formatHM(deadline)} успеваете`,
        specs,
      });
    case 'late':
      return heroBlock({
        tone: 'warn',
        kicker: 'Если выйти сейчас - на месте в',
        time: arrival,
        detail: `К ${formatHM(deadline)} уже не успеваете`,
        specs,
      });
    default:
      return null;
  }
}

export function renderIdle(container) {
  destroyMap();
  clear(container);
  container.append(
    el(
      'div',
      { class: 'hero idle' },
      el('p', { class: 'k', text: 'Пока пусто' }),
      el('p', {
        class: 't',
        text: 'Выберите «Откуда» и «Куда» - покажу, во сколько вставать',
      }),
      el('p', {
        class: 'd',
        text: 'Например: быть к 10:30 · сборы 45 мин · запас 15 мин',
      })
    )
  );
}

export function renderValidation(container, message) {
  destroyMap();
  clear(container);
  container.append(
    el(
      'div',
      { class: 'hero idle' },
      el('p', { class: 'k', text: 'Проверьте форму' }),
      el('p', { class: 't', text: message })
    )
  );
}

export function renderNoRoute(
  container,
  { deadline, from, to, onTomorrow, title, text }
) {
  destroyMap();
  clear(container);
  const actions = [];
  if (from && to) actions.push(...mapsLinks(from, to));
  if (onTomorrow) {
    actions.push(
      el('button', {
        type: 'button',
        class: 'action secondary',
        text: 'На завтра',
        onClick: onTomorrow,
      })
    );
  }
  container.append(
    el(
      'section',
      { class: 'state-card' },
      el('p', { class: 'state-title', text: title || 'Маршрут не найден' }),
      el('p', {
        class: 'state-text',
        text:
          text ||
          `К ${formatHM(deadline)} маршрут не построился. Попробуйте другое время или откройте карты.`,
      }),
      actions.length ? el('div', { class: 'actions' }, actions) : null
    )
  );
}

export function renderError(container, { message, from, to, onRetry }) {
  destroyMap();
  clear(container);
  const actions = [];
  if (onRetry) {
    actions.push(
      el('button', {
        type: 'button',
        class: 'action',
        text: 'Повторить',
        onClick: onRetry,
      })
    );
  }
  if (from && to) actions.push(...mapsLinks(from, to));
  container.append(
    el(
      'section',
      { class: 'state-card error' },
      el('p', { class: 'state-title', text: 'Не удалось получить маршрут' }),
      el('p', {
        class: 'state-text',
        text: message || 'Сервис не ответил. Проверьте связь и попробуйте ещё раз.',
      }),
      actions.length ? el('div', { class: 'actions' }, actions) : null
    )
  );
}

export function renderPlan(
  container,
  { plan, deadline, prep, buffer, from, to, onTomorrow }
) {
  const withExtras = { ...plan, prep, buffer };
  if (!plan.trip) {
    if (plan.status === 'no-route') {
      return renderNoRoute(container, { deadline, from, to, onTomorrow });
    }
    return renderNoRoute(container, {
      deadline,
      from,
      to,
      onTomorrow,
      title: 'Маршрутов сейчас нет',
      text: `К ${formatHM(deadline)} вы уже не успеваете, а ближайших рейсов нет. Попробуйте позже или откройте карты.`,
    });
  }

  const hero = heroFor(withExtras, deadline);
  if (!hero) return renderIdle(container);

  destroyMap();
  clear(container);

  const notes = notesCard(withExtras, deadline, buffer, onTomorrow);
  container.append(
    hero,
    el(
      'div',
      { class: 'result-grid' },
      timelineCard(plan.trip),
      notes,
      linksCard(from, to),
      mapCard(plan.trip, from, to)
    )
  );
}

export function setResultBusy(container, busy) {
  container.setAttribute('aria-busy', String(busy));
  container.classList.toggle('is-busy', busy);

  const existing = container.querySelector('.loading-note');
  if (busy && !existing) {
    container.prepend(
      el('p', {
        class: 'loading-note',
        role: 'status',
        text: 'Строю маршрут по расписанию…',
      })
    );
  } else if (!busy) {
    existing?.remove();
  }
}
