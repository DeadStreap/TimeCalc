import { BUFFER_CHOICES, PREP_CHOICES } from '../config.js';
import { combineDateTime } from '../domain/time.js';
import { saveSettings } from '../state.js';
import { clear, el } from './dom.js';
import { createPicker } from './picker.js';

export function createForm({ root, state, onChange = () => {} }) {
  const dateInput = root.querySelector('#d-date');
  const timeInput = root.querySelector('#d-time');
  const swapButton = root.querySelector('#swap');

  const emit = () => {
    saveSettings(state);
    onChange();
  };

  const fromPicker = createPicker({
    root: root.querySelector('#f-from'),
    label: 'Откуда',
    placeholder: 'Станция метро, адрес или место',
    onSelect: (point) => {
      state.from = point;
      emit();
    },
  });

  const toPicker = createPicker({
    root: root.querySelector('#f-to'),
    label: 'Куда',
    placeholder: 'Например: Технологический институт',
    onSelect: (point) => {
      state.to = point;
      emit();
    },
  });

  dateInput.value = state.date;
  timeInput.value = state.time;

  dateInput.addEventListener('change', () => {
    state.date = dateInput.value;
    emit();
  });

  timeInput.addEventListener('change', () => {
    state.time = timeInput.value;
    emit();
  });

  root.addEventListener('submit', (event) => {
    event.preventDefault();
    emit();
  });

  const chipSets = { prep: [], buffer: [] };

  function renderValue(name) {
    const stepper = root.querySelector(`[data-stepper="${name}"]`);
    const output = stepper.querySelector('.val');
    output.textContent = `${state[name]} мин`;
    for (const [value, chip] of chipSets[name]) {
      const active = state[name] === value;
      chip.classList.toggle('on', active);
      chip.setAttribute('aria-pressed', String(active));
    }
  }

  function setValue(name, value) {
    const next = Math.min(240, Math.max(0, value));
    if (next === state[name]) return;
    state[name] = next;
    renderValue(name);
    emit();
  }

  function setupStepper(name, label, choices, choicesRoot) {
    const stepper = root.querySelector(`[data-stepper="${name}"]`);
    stepper.setAttribute('role', 'group');
    stepper.setAttribute('aria-label', label);

    stepper.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-step]');
      if (!button) return;
      setValue(name, state[name] + Number(button.dataset.step));
    });

    clear(choicesRoot);
    for (const value of choices) {
      const chip = el('button', {
        type: 'button',
        class: 'chip',
        text: `${value} мин`,
        'aria-pressed': 'false',
        onClick: () => setValue(name, value),
      });
      chipSets[name].push([value, chip]);
      choicesRoot.append(chip);
    }
    renderValue(name);
  }

  setupStepper('prep', 'Сборы дома', PREP_CHOICES, root.querySelector('#prep-chips'));
  setupStepper('buffer', 'Запас на задержки', BUFFER_CHOICES, root.querySelector('#buf-chips'));

  function setPickerValue(picker, point, key) {
    state[key] = point;
    picker.setPoint(point, { silent: true });
  }

  swapButton.addEventListener('click', () => {
    const fromPoint = fromPicker.getPoint();
    const toPoint = toPicker.getPoint();
    const fromText = fromPicker.getText();
    const toText = toPicker.getText();

    if (toPoint) setPickerValue(fromPicker, toPoint, 'from');
    else {
      state.from = null;
      fromPicker.setText(toText, { silent: true });
    }

    if (fromPoint) setPickerValue(toPicker, fromPoint, 'to');
    else {
      state.to = null;
      toPicker.setText(fromText, { silent: true });
    }

    emit();
  });

  if (state.from) fromPicker.setPoint(state.from, { silent: true });
  if (state.to) toPicker.setPoint(state.to, { silent: true });

  return {
    getState: () => state,
    getDeadline: () => combineDateTime(state.date, state.time),
    setValues(values = {}) {
      if ('from' in values) setPickerValue(fromPicker, values.from, 'from');
      if ('to' in values) setPickerValue(toPicker, values.to, 'to');
      if (typeof values.date === 'string') {
        state.date = values.date;
        dateInput.value = values.date;
      }
      if (typeof values.time === 'string') {
        state.time = values.time;
        timeInput.value = values.time;
      }
      if (Number.isInteger(values.prep)) state.prep = values.prep;
      if (Number.isInteger(values.buffer)) state.buffer = values.buffer;
      renderValue('prep');
      renderValue('buffer');
      saveSettings(state);
    },
  };
}
