import { applySectorTheme, DEFAULT_THEME_DEF } from './theme.js';

const tbody = document.getElementById('discount-tbody');
const statusEl = document.getElementById('discount-status');
const authBox = document.getElementById('admin-auth');
const passwordInput = document.getElementById('admin-password');

applySectorTheme(DEFAULT_THEME_DEF);

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle('is-error', isError);
}

function isValidPercent(text) {
  return /^\d+(\.\d{1,2})?$/.test(text.trim()) && Number(text) >= 0 && Number(text) <= 100;
}

async function saveDiscount(activityType, percentText) {
  if (!isValidPercent(percentText)) {
    setStatus('Enter a percentage between 0 and 100 (up to 2 decimals).', true);
    return;
  }
  try {
    const response = await fetch('/api/discounts', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': passwordInput.value,
      },
      body: JSON.stringify({ activityType, percent: Number(percentText) }),
    });
    const data = await response.json();
    if (!response.ok) {
      setStatus(data.error || 'Could not save the discount.', true);
      return;
    }
    render(data.discounts);
    setStatus(`Saved: ${activityType} → ${Number(percentText)}%.`);
  } catch {
    setStatus('Network error while saving. Please try again.', true);
  }
}

function render(rows) {
  tbody.innerHTML = '';
  rows.forEach((row) => {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    tdName.textContent = row.activityType;

    const tdDefault = document.createElement('td');
    tdDefault.className = 'amount-cell';
    tdDefault.textContent = `${row.defaultPercent}%`;

    const tdInput = document.createElement('td');
    const wrap = document.createElement('div');
    wrap.className = 'unit-input-group discount-input-group';
    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'form-control unit-input';
    input.min = '0';
    input.max = '100';
    input.step = '0.01';
    input.inputMode = 'decimal';
    input.value = String(row.percent);
    input.setAttribute('aria-label', `State discount percentage for ${row.activityType}`);
    const badge = document.createElement('span');
    badge.className = 'unit-badge';
    badge.textContent = '%';
    wrap.append(input, badge);
    tdInput.appendChild(wrap);

    const tdActions = document.createElement('td');
    tdActions.className = 'discount-actions';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary btn-small';
    saveBtn.textContent = 'Save';
    saveBtn.addEventListener('click', () => saveDiscount(row.activityType, input.value));
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn btn-secondary btn-small';
    resetBtn.textContent = 'Reset to default';
    resetBtn.disabled = row.percent === row.defaultPercent;
    resetBtn.addEventListener('click', () => saveDiscount(row.activityType, String(row.defaultPercent)));
    tdActions.append(saveBtn, resetBtn);

    tr.append(tdName, tdDefault, tdInput, tdActions);
    tbody.appendChild(tr);
  });
}

async function init() {
  try {
    const response = await fetch('/api/discounts');
    if (!response.ok) throw new Error('bad response');
    const data = await response.json();
    authBox.classList.toggle('hidden', !data.passwordRequired);
    render(data.discounts);
  } catch {
    setStatus('Could not load the discounts from the server. Please refresh.', true);
  }
}

init();
