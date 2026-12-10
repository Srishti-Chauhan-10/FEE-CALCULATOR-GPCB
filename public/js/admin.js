let currentUser = null;
let activeSector = '';

const loginSection = document.getElementById('loginSection');
const dashboardSection = document.getElementById('dashboardSection');
const userBar = document.getElementById('userBar');
const currentUserBadge = document.getElementById('currentUserBadge');
const dbWarning = document.getElementById('dbWarning');
const loginError = document.getElementById('loginError');

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function showDashboard(user) {
  currentUser = user;
  loginSection.hidden = true;
  dashboardSection.hidden = false;
  userBar.hidden = false;
  currentUserBadge.textContent = `${user.fullName} (${user.role.toUpperCase()})`;

  document.querySelectorAll('.admin-only').forEach((el) => {
    el.style.display = user.role === 'admin' ? '' : 'none';
  });

  loadOverview();
}

function showLogin(dbConfigured = true) {
  currentUser = null;
  loginSection.hidden = false;
  dashboardSection.hidden = true;
  userBar.hidden = true;
  dbWarning.hidden = dbConfigured;
}

async function checkSession() {
  try {
    const data = await apiFetch('/api/auth/me');
    if (data.authenticated && data.user) {
      showDashboard(data.user);
    } else {
      showLogin(data.databaseConfigured !== false);
    }
  } catch {
    showLogin(false);
  }
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.hidden = true;
  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: document.getElementById('loginUsername').value,
        password: document.getElementById('loginPassword').value,
      }),
    });
    showDashboard(data.user);
  } catch (err) {
    loginError.textContent = err.message;
    loginError.hidden = false;
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  showLogin(true);
});

document.getElementById('adminTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');

  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));

  const tab = btn.dataset.tab;
  if (tab === 'overview') {
    document.getElementById('tab-overview').classList.add('active');
    loadOverview();
  } else if (tab === 'applications' || tab === 'sector') {
    document.getElementById('tab-applications').classList.add('active');
    activeSector = btn.dataset.sector || '';
    document.getElementById('sectorFilter').value = activeSector;
    loadApplications();
  } else if (tab === 'excel') {
    document.getElementById('tab-excel').classList.add('active');
    loadExcelStatus();
  } else if (tab === 'password') {
    document.getElementById('tab-password').classList.add('active');
  } else if (tab === 'users') {
    document.getElementById('tab-users').classList.add('active');
    loadUsers();
  } else if (tab === 'audit') {
    document.getElementById('tab-audit').classList.add('active');
    loadAuditLogs();
  }
});

async function loadOverview() {
  const stats = await apiFetch('/api/admin/stats');
  const grid = document.getElementById('statsGrid');
  const syncText = stats.excelSync?.last_synced_at
    ? new Date(stats.excelSync.last_synced_at).toLocaleString()
    : 'Never';

  grid.innerHTML = `
    <div class="stat-card"><div class="stat-label">Total Applications</div><div class="stat-value">${stats.totalApplications}</div></div>
    <div class="stat-card"><div class="stat-label">Pending Excel Sync</div><div class="stat-value">${stats.excelSync?.pending ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Failed Excel Sync</div><div class="stat-value">${stats.excelSync?.failed ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Last Excel Sync</div><div class="stat-value" style="font-size:0.95rem">${syncText}</div></div>
  `;

  const chart = document.getElementById('sectorChart');
  if (chart) {
    const sectors = stats.bySector || [];
    const maxCount = Math.max(1, ...sectors.map((s) => Number(s.count || 0)));
    chart.innerHTML = sectors.length
      ? sectors
          .map((s) => {
            const pct = Math.round((Number(s.count || 0) / maxCount) * 100);
            return `<div class="sector-bar-row">
              <span>${s.sector_name}</span>
              <div class="sector-bar-track"><div class="sector-bar-fill" style="width:${pct}%"></div></div>
              <span style="text-align:right;font-weight:600">${s.count} entries</span>
            </div>`;
          })
          .join('')
      : '<p class="muted">No applications yet.</p>';
  }

  const tbody = document.getElementById('recentAppsBody');
  tbody.innerHTML = (stats.recentApplications || [])
    .map(
      (a) => `<tr>
        <td><strong>${a.application_uid}</strong></td>
        <td>${a.sector_name}</td>
        <td>${a.consent_type}</td>
        <td>₹ ${Number(a.final_fee).toLocaleString('en-IN')}</td>
        <td>${a.status}</td>
        <td>${new Date(a.updated_at).toLocaleString()}</td>
      </tr>`
    )
    .join('');
}

async function loadApplications() {
  const sector = document.getElementById('sectorFilter').value;
  const dateFrom = document.getElementById('dateFromFilter')?.value || '';
  const dateTo = document.getElementById('dateToFilter')?.value || '';

  const exportBtn = document.getElementById('exportSectorBtn');
  exportBtn.href = sector
    ? `/api/admin/excel/download?sector=${encodeURIComponent(sector)}`
    : '/api/admin/excel/download';

  const params = new URLSearchParams({ sector, dateFrom, dateTo });
  const data = await apiFetch(`/api/admin/applications?${params.toString()}`);

  const thead = document.getElementById('appsTableHead');
  const tbody = document.getElementById('appsTableBody');
  const actBtn = (a) =>
    currentUser?.role === 'admin'
      ? `<button class="btn-danger-sm" onclick="deleteApp('${a.id}', '${a.application_uid}')">Delete</button>`
      : 'View';

  if (!sector) {
    thead.innerHTML = `<tr>
      <th>Application ID</th><th>Sector</th><th>Type</th><th>Final Fee (INR)</th><th>Submitted</th><th>Actions</th>
    </tr>`;
    tbody.innerHTML = data.items
      .map(
        (a) => `<tr>
          <td><strong>${a.application_uid}</strong></td>
          <td>${a.sector_name}</td>
          <td>${a.consent_type}</td>
          <td>₹ ${Number(a.final_fee).toLocaleString('en-IN')}</td>
          <td>${new Date(a.submission_date).toLocaleDateString()}</td>
          <td>${actBtn(a)}</td>
        </tr>`
      )
      .join('');
    return;
  }

  const commonHead = `<th>Application ID</th><th>Consent</th><th>Years</th><th>Water</th><th>Air</th>`;
  const commonTail = `<th>Annual CF</th><th>Final Fee (INR)</th><th>Submitted</th><th>Actions</th>`;
  const commonCells = (a) =>
    `<td><strong>${a.application_uid}</strong></td><td>${a.consent_type}</td><td>${a.years ?? '—'}</td><td>${a.water_act ? 'Yes' : 'No'}</td><td>${a.air_act ? 'Yes' : 'No'}</td>`;
  const commonEnd = (a) =>
    `<td>₹ ${Number(a.annual_cf).toLocaleString('en-IN')}</td><td>₹ ${Number(a.final_fee).toLocaleString('en-IN')}</td><td>${new Date(a.submission_date).toLocaleDateString()}</td><td>${actBtn(a)}</td>`;

  if (sector === 'genset') {
    thead.innerHTML = `<tr>${commonHead}<th>DG Rating (KVA)</th><th>Fee Slab</th>${commonTail}</tr>`;
    tbody.innerHTML = data.items
      .map((a) => `<tr>${commonCells(a)}<td>${a.dg_rating_kva ?? '—'}</td><td>${a.slab_label ?? '—'}</td>${commonEnd(a)}</tr>`)
      .join('');
  } else if (sector === 'industrial') {
    thead.innerHTML = `<tr>${commonHead}<th>Capital Investment (₹)</th><th>Category / Lakhs / Slab</th>${commonTail}</tr>`;
    tbody.innerHTML = data.items
      .map((a) => `<tr>${commonCells(a)}<td>${a.dg_rating_kva ?? '—'}</td><td>${a.slab_label ?? '—'}</td>${commonEnd(a)}</tr>`)
      .join('');
  } else if (sector === 'local_bodies') {
    thead.innerHTML = `<tr>${commonHead}<th>Sewage (KLD)</th><th>Ownership / Project / Slab</th>${commonTail}</tr>`;
    tbody.innerHTML = data.items
      .map((a) => `<tr>${commonCells(a)}<td>${a.dg_rating_kva ?? '—'}</td><td>${a.slab_label ?? '—'}</td>${commonEnd(a)}</tr>`)
      .join('');
  } else if (sector === 'aqua_culture') {
    thead.innerHTML = `<tr>${commonHead}<th>Leasehold Area (ha)</th><th>Fee Slab</th>${commonTail}</tr>`;
    tbody.innerHTML = data.items
      .map((a) => `<tr>${commonCells(a)}<td>${a.leasehold_area_ha ?? '—'}</td><td>${a.slab_label ?? '—'}</td>${commonEnd(a)}</tr>`)
      .join('');
  } else if (sector === 'coffee_pulping') {
    thead.innerHTML = `<tr>${commonHead}<th>Pulping Type</th><th>Pulping Factor</th>${commonTail}</tr>`;
    tbody.innerHTML = data.items
      .map((a) => `<tr>${commonCells(a)}<td>${a.pulping_label ?? '—'}</td><td>${a.pulping_factor ?? '—'}</td>${commonEnd(a)}</tr>`)
      .join('');
  } else if (sector === 'mining') {
    thead.innerHTML = `<tr>${commonHead}<th>Mineral</th><th>MF</th><th>Area (ha)</th><th>AF</th><th>Capacity (t/yr)</th><th>Mining Type</th><th>TMF</th>${commonTail}</tr>`;
    tbody.innerHTML = data.items
      .map(
        (a) =>
          `<tr>${commonCells(a)}<td>${a.mineral_label ?? '—'}</td><td>${a.mineral_factor ?? '—'}</td><td>${a.leasehold_area_ha ?? '—'}</td><td>${a.area_factor ?? '—'}</td><td>${a.consented_capacity ?? '—'}</td><td>${a.mining_type_label ?? '—'}</td><td>${a.mining_type_factor ?? '—'}</td>${commonEnd(a)}</tr>`
      )
      .join('');
  }
}

window.deleteApp = async (id, uid) => {
  if (!confirm(`Delete application ${uid}? This will remove it from the database and Excel report (audit history is preserved).`)) {
    return;
  }
  await apiFetch(`/api/admin/applications/${id}`, { method: 'DELETE' });
  loadApplications();
};

document.getElementById('refreshAppsBtn').addEventListener('click', loadApplications);
document.getElementById('sectorFilter').addEventListener('change', loadApplications);
document.getElementById('dateFromFilter')?.addEventListener('change', loadApplications);
document.getElementById('dateToFilter')?.addEventListener('change', loadApplications);

async function loadExcelStatus() {
  const s = await apiFetch('/api/admin/excel/status');
  document.getElementById('excelStatusBox').innerHTML = `
    <div class="stat-card"><div class="stat-label">Workbook</div><div class="stat-value" style="font-size:1rem">${s.workbookName}</div></div>
    <div class="stat-card"><div class="stat-label">Pending</div><div class="stat-value">${s.pending}</div></div>
    <div class="stat-card"><div class="stat-label">Synced</div><div class="stat-value">${s.success}</div></div>
    <div class="stat-card"><div class="stat-label">Failed</div><div class="stat-value">${s.failed}</div></div>
  `;
  document.getElementById('excelErrorsBox').textContent =
    s.recentErrors?.length > 0 ? JSON.stringify(s.recentErrors, null, 2) : 'No sync errors.';
}

document.getElementById('triggerSyncBtn').addEventListener('click', async () => {
  await apiFetch('/api/admin/excel/sync', { method: 'POST' });
  loadExcelStatus();
});

async function loadUsers() {
  const data = await apiFetch('/api/admin/users');
  document.getElementById('usersTableBody').innerHTML = data.items
    .map(
      (u) => `<tr>
        <td>${u.username}</td>
        <td>${u.full_name}</td>
        <td>${u.email}</td>
        <td>${u.role}</td>
        <td>${u.is_active ? 'Active' : 'Inactive'}</td>
        <td>
          <button class="btn-secondary-sm" onclick="toggleUser('${u.id}', ${!u.is_active})">
            ${u.is_active ? 'Deactivate' : 'Activate'}
          </button>
        </td>
      </tr>`
    )
    .join('');
}

window.toggleUser = async (id, isActive) => {
  await apiFetch(`/api/admin/users/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ isActive }),
  });
  loadUsers();
};

document.getElementById('createUserForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await apiFetch('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      username: document.getElementById('newUsername').value,
      email: document.getElementById('newEmail').value,
      fullName: document.getElementById('newFullName').value,
      password: document.getElementById('newPassword').value,
      role: document.getElementById('newRole').value,
    }),
  });
  e.target.reset();
  loadUsers();
});

async function loadAuditLogs() {
  const data = await apiFetch('/api/admin/audit-logs');
  document.getElementById('auditTableBody').innerHTML = data.items
    .map(
      (l) => `<tr>
        <td>${new Date(l.performed_at).toLocaleString()}</td>
        <td>${l.application_uid || '—'}</td>
        <td>${l.action}</td>
        <td>${l.performed_by_name || 'System'}</td>
      </tr>`
    )
    .join('');
}

checkSession();

window.updateAppStatus = async (id, status) => {
  await apiFetch(`/api/admin/applications/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  loadApplications();
};

document.getElementById('changePasswordForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById('changePasswordStatus');
  statusEl.hidden = true;
  try {
    await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword: document.getElementById('currentPassword').value,
        newPassword: document.getElementById('newAdminPassword').value,
      }),
    });
    statusEl.textContent = 'Password updated successfully!';
    statusEl.style.color = '#15803d';
    statusEl.hidden = false;
    e.target.reset();
  } catch (err) {
    statusEl.textContent = err.message;
    statusEl.style.color = '#dc2626';
    statusEl.hidden = false;
  }
});
