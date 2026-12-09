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
  const ordered = [
    'Mining Projects',
    'Aqua Culture Activities',
    'Genset as the only source',
    'Coffee Pulping Activities',
  ];
  rows
    .filter((r) => ordered.includes(r.activityType))
    .sort((a, b) => ordered.indexOf(a.activityType) - ordered.indexOf(b.activityType))
    .forEach((row) => {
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

async function renderSectorDiscountTables() {
  const res = await fetch('/api/config');
  const cfg = await res.json();
  const stpTbody = document.getElementById('stp-discount-tbody');
  if (stpTbody && cfg.localBodies?.slabs) {
    const defaults = [
      [30, 45], [73, 75], [83, 84], [85, 88], [90, 92],
      [91, 92], [92, 93], [92, 89], [92, 92], [94, 96],
    ];
    stpTbody.innerHTML = cfg.localBodies.slabs
      .map((s, i) => `<tr>
        <td>${s.label}</td>
        <td><input type="number" step="0.1" min="0" max="100" value="${defaults[i]?.[0] ?? 0}" style="width:80px;padding:4px;" />%</td>
        <td><input type="number" step="0.1" min="0" max="100" value="${defaults[i]?.[1] ?? 0}" style="width:80px;padding:4px;" />%</td>
      </tr>`)
      .join('');
  }

  const ccaTbody = document.getElementById('ind-cca-tbody');
  const cteTbody = document.getElementById('ind-cte-tbody');
  if (ccaTbody && cteTbody && cfg.industry?.slabs) {
    const ccaDef = [
      [60.5, 63.0, 65.0], [94.6, 94.1, 93.0], [96.1, 95.9, 94.1],
      [98.4, 97.6, 96.7], [98.7, 97.9, 97.8], [99.0, 98.5, 97.7], [99.0, 98.8, 97.8],
    ];
    const cteDef = [
      [52.6, 68.4, 76.3], [74.9, 83.3, 87.4], [85.2, 90.1, 92.6],
      [91.5, 94.3, 95.7], [91.5, 94.3, 95.7], [92.3, 94.8, 96.1], [91.8, 94.5, 95.9],
    ];
    const makeRows = (defs) => cfg.industry.slabs.map((s, i) => `<tr>
      <td>${s.label}</td>
      <td><input type="number" step="0.1" min="0" max="100" value="${defs[i]?.[0] ?? 0}" style="width:75px;padding:4px;" />%</td>
      <td><input type="number" step="0.1" min="0" max="100" value="${defs[i]?.[1] ?? 0}" style="width:75px;padding:4px;" />%</td>
      <td><input type="number" step="0.1" min="0" max="100" value="${defs[i]?.[2] ?? 0}" style="width:75px;padding:4px;" />%</td>
    </tr>`).join('');
    ccaTbody.innerHTML = makeRows(ccaDef);
    cteTbody.innerHTML = makeRows(cteDef);
  }
}

renderSectorDiscountTables();
