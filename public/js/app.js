import { triggerSummaryDownload } from './summaryPdf.js';
import { applySectorTheme, buildThemeColors, mixHex, FALLBACK_THEME, DEFAULT_THEME_DEF } from './theme.js';

const elements = {
  form: document.getElementById('fee-calculator-form'),
  activityType: document.getElementById('activityType'),
  consentType: document.getElementById('consentType'),
  dgRatingKva: document.getElementById('dgRatingKva'),
  leaseholdArea: document.getElementById('leaseholdArea'),
  dgGroup: document.querySelector('[data-field="dgRatingKva"]'),
  areaGroup: document.querySelector('[data-field="leaseholdArea"]'),
  pulpingType: document.getElementById('pulpingType'),
  pulpingGroup: document.querySelector('[data-field="pulpingType"]'),
  mineral: document.getElementById('mineral'),
  mineralGroup: document.querySelector('[data-field="mineral"]'),
  consentedCapacity: document.getElementById('consentedCapacity'),
  capacityGroup: document.querySelector('[data-field="consentedCapacity"]'),
  miningType: document.getElementById('miningType'),
  miningTypeGroup: document.querySelector('[data-field="miningType"]'),
  slabThValue: document.getElementById('slab-th-value'),
  sumMining: document.getElementById('sum-mining'),
  sumMiningItem: document.getElementById('sum-mining-item'),
  slabNote: document.getElementById('slab-note'),
  sectorBadgeText: document.getElementById('sector-badge-text'),
  formDescription: document.getElementById('form-description'),
  slabSummaryText: document.getElementById('slab-summary-text'),
  slabThLabel: document.getElementById('slab-th-label'),
  sumDgLabel: document.getElementById('sum-dg-label'),
  vizSlabTitle: document.getElementById('viz-slab-title'),
  years: document.getElementById('years'),
  waterAct: document.getElementById('act-water'),
  airAct: document.getElementById('act-air'),
  calculateBtn: document.getElementById('calculate-btn'),
  formResetBtn: document.getElementById('form-reset-btn'),
  downloadSummaryBtn: document.getElementById('download-summary-btn'),
  recalculateBtn: document.getElementById('recalculate-btn'),
  summaryResetBtn: document.getElementById('summary-reset-btn'),
  dirtyNotice: document.getElementById('dirty-notice'),
  slabReferenceBody: document.getElementById('slab-reference-body'),
  breakupStatusPill: document.getElementById('breakup-status-pill'),
  breakupEmptyState: document.getElementById('breakup-empty-state'),
  breakupTableContainer: document.getElementById('breakup-table-container'),
  breakupTbody: document.getElementById('breakup-tbody'),
  summarySection: document.getElementById('fee-summary-section'),
  visualizationSection: document.getElementById('fee-visualization-section'),
  vizBadge: document.getElementById('viz-badge'),
  vizCompSubtitle: document.getElementById('viz-comp-subtitle'),
  vizCompositionChart: document.getElementById('viz-composition-chart'),
  vizSlabChart: document.getElementById('viz-slab-chart'),
  sumActivity: document.getElementById('sum-activity'),
  sumConsentType: document.getElementById('sum-consent-type'),
  sumDgRating: document.getElementById('sum-dg-rating'),
  sumAnnualCf: document.getElementById('sum-annual-cf'),
  yearsGroup: document.querySelector('[data-field="years"]'),
  sumYears: document.getElementById('sum-years'),
  sumYearsItem: document.getElementById('sum-years-item'),
  sumActsItem: document.getElementById('sum-acts-item'),
  sumActs: document.getElementById('sum-acts'),
  sumCalculation: document.getElementById('sum-calculation'),
  sumSubtotal: document.getElementById('sum-subtotal'),
  sumExplanation: document.getElementById('sum-explanation'),
  sumFinalAmount: document.getElementById('sum-final-amount'),
  sumStateDiscount: document.getElementById('sum-state-discount'),
  sumDiscountAmount: document.getElementById('sum-discount-amount'),
  sumAfterDiscount: document.getElementById('sum-after-discount'),
};

const state = {
  hasCalculated: false,
  isDirtyAfterCalc: false,
  slabs: [],
  consentTypes: [],
  aqua: null,
  coffee: null,
  mining: null,
  themes: null,
  lastResult: null,
};

function formatCurrency(amount) {
  const rounded = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
  const hasDecimals = Math.abs(rounded % 1) > 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

function populateSelect(selectEl, items, getOption) {
  items.forEach((item) => {
    const { value, label } = getOption(item);
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = label;
    selectEl.appendChild(option);
  });
}

function renderSlabReference(slabs) {
  elements.slabReferenceBody.innerHTML = '';
  slabs.forEach((slab) => {
    const tr = document.createElement('tr');
    const tdLabel = document.createElement('td');
    tdLabel.textContent = slab.label;

    const tdFee = document.createElement('td');
    tdFee.textContent =
      slab.displayValue !== undefined
        ? String(slab.displayValue)
        : slab.annualFee === null
          ? '– (to be confirmed)'
          : slab.annualFee === 0
            ? '₹0 / No fee'
            : formatCurrency(slab.annualFee);

    tr.append(tdLabel, tdFee);
    elements.slabReferenceBody.appendChild(tr);
  });
}

async function loadCalculatorConfig() {
  const response = await fetch('/api/config');
  if (!response.ok) {
    throw new Error('Failed to load calculator configuration.');
  }
  const config = await response.json();
  state.slabs = config.dgSetSlabs || [];
  state.consentTypes = config.consentTypes || [];
  state.aqua = config.aquaCulture || null;
  state.coffee = config.coffeePulping || null;
  state.mining = config.mining || null;
  state.industry = config.industry || null;
  state.localBodies = config.localBodies || null;
  state.themes = config.sectorThemes || null;

  const preferredOrder = [
    'Industrial Sectors',
    'Local Bodies & Infrastructure Projects',
    'Mining Projects',
  ];
  const orderedActivities = [...config.activityTypes].sort((a, b) => {
    const ia = preferredOrder.indexOf(a.value);
    const ib = preferredOrder.indexOf(b.value);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return 0;
  });
  populateSelect(elements.activityType, orderedActivities, (item) => ({
    value: item,
    label: item,
  }));

  if (state.coffee) {
    populateSelect(elements.pulpingType, state.coffee.pulpingTypes, (item) => ({
      value: item.id,
      label: item.label,
    }));
  }

  if (state.mining) {
    // Minerals grouped by Mineral Factor (MF); the MF is decided by the mineral chosen.
    state.mining.mineralGroups.forEach((group) => {
      const optgroup = document.createElement('optgroup');
      optgroup.label = `Mineral Factor (MF) ${group.factor}`;
      group.minerals.forEach((mineral) => {
        const option = document.createElement('option');
        option.value = mineral.id;
        option.textContent = mineral.label;
        optgroup.appendChild(option);
      });
      elements.mineral.appendChild(optgroup);
    });
    populateSelect(elements.miningType, state.mining.miningTypes, (item) => ({
      value: item.id,
      label: item.label,
    }));
  }

  populateSelect(elements.consentType, config.consentTypes, (item) => ({
    value: item.value,
    label: item.label,
  }));

  applyFormContext();
}

/**
 * Years are mandatory for every consent type that needs them (CTO) and hidden
 * only for CTE. Until a consent type is chosen, the field stays visible.
 */
function isYearsApplicable(consentTypeValue) {
  const consent = state.consentTypes.find((ct) => ct.value === consentTypeValue);
  return consent ? consent.requiresYears : true;
}

/** Theme definition for an activity (neutral white theme before a sector is chosen). */
function getThemeDefinition(activityValue) {
  if (!activityValue) return state.themes?.defaultTheme || DEFAULT_THEME_DEF;
  return (state.themes && state.themes.themes[activityValue]) || state.themes?.defaultTheme || DEFAULT_THEME_DEF;
}

/** Derived colours for the sector of a calculated result (charts + PDF use the result's own sector). */
function getResultThemeColors(result) {
  const def = getThemeDefinition(result?.inputs?.activityType);
  return def ? buildThemeColors(def) : FALLBACK_THEME;
}

function applyActivityTheme() {
  const def = getThemeDefinition(elements.activityType.value);
  if (def) applySectorTheme(def);
}

function isAquaSelected(activityValue = elements.activityType.value) {
  return Boolean(state.aqua) && activityValue === state.aqua.activityType;
}

function isCoffeeSelected(activityValue = elements.activityType.value) {
  return Boolean(state.coffee) && activityValue === state.coffee.activityType;
}

function isMiningSelected(activityValue = elements.activityType.value) {
  return Boolean(state.mining) && activityValue === state.mining.activityType;
}

/** 'aqua' | 'coffee' | 'mining' | 'dg' - which calculation the chosen activity uses. */
function sectorKind(activityValue = elements.activityType.value) {
  if (isAquaSelected(activityValue)) return 'aqua';
  if (isCoffeeSelected(activityValue)) return 'coffee';
  if (isMiningSelected(activityValue)) return 'mining';
  if (activityValue === 'Industrial Sectors') return 'industry';
  if (activityValue === 'Local Bodies & Infrastructure Projects') return 'local_bodies';
  return 'dg';
}

const DG_NOTE_HTML = elements.slabNote ? elements.slabNote.innerHTML : '';

const SECTOR_TEXT = {
  dg: {
    badge: 'UCAMS DG-Set Schedule',
    form: 'Enter your DG Set capacity, consent type, validity duration, and applicable environmental acts.',
    slabSummary: 'View Annual Consent Fee (CF) Schedule for D.G. Set',
    slabLabel: 'DG Set Rating',
    basis: 'DG Set rating',
    viz: 'Visual breakdown of calculated fee components and DG Set KVA rating tier comparison.',
    summary: 'Verified fee summary for your selected DG Set application parameters.',
  },
  aqua: {
    badge: 'UCAMS Aqua Culture Schedule',
    form: 'Enter your leasehold area, consent type, validity duration, and applicable environmental acts.',
    slabSummary: 'View Annual Consent Fee (CF) Schedule for Aqua Culture',
    slabLabel: 'Leasehold Area',
    basis: 'leasehold area',
    viz: 'Visual breakdown of calculated fee components and Leasehold Area tier comparison.',
    summary: 'Verified fee summary for your selected Aqua Culture application parameters.',
  },
  coffee: {
    badge: 'UCAMS Coffee Pulping Schedule',
    form: 'Select the type of pulping, consent type, validity duration (for CTO), and applicable environmental acts.',
    slabSummary: 'View Annual Consent Fee (CF) Schedule for Coffee Pulping',
    slabLabel: 'Type of Pulping',
    basis: 'type of pulping',
    viz: 'Visual breakdown of calculated fee components and Type of Pulping comparison.',
    summary: 'Verified fee summary for your selected Coffee Pulping application parameters.',
  },
  mining: {
    badge: 'UCAMS Mining Schedule',
    form: 'Select the mineral and type of mining, enter the leasehold area and consented capacity, consent type, validity duration (for CTO), and applicable environmental acts.',
    slabSummary: 'View Annual Consent Fee (CF) Factors for Mining Projects',
    slabLabel: 'Factor Table',
    basis: 'mineral, leasehold area, consented capacity, type of mining',
    viz: 'Visual breakdown of calculated fee components and Mineral Factor (MF) comparison.',
    summary: 'Verified fee summary for your selected Mining Projects application parameters.',
  },
  industry: {
    badge: 'UCAMS Industrial Sectors Schedule',
    form: 'Enter your capital investment, industry category, consent type, validity duration (for CTO), and applicable environmental acts.',
    slabSummary: 'View Annual Consent Fee (CF) Schedule for Industrial Sectors',
    slabLabel: 'Capital Investment',
    basis: 'capital investment and industry category',
    viz: 'Visual breakdown of calculated fee components and Industrial Sector comparison.',
    summary: 'Verified fee summary for your selected Industrial Sector application parameters.',
  },
  local_bodies: {
    badge: 'UCAMS Local Bodies & Infrastructure Schedule',
    form: 'Select land ownership, project type, sewage/capacity details, consent type, validity duration (for CTO), and applicable environmental acts.',
    slabSummary: 'View Annual Consent Fee (CF) Schedule for Local Bodies & Infrastructure',
    slabLabel: 'Project Category',
    basis: 'land ownership, project type, and capacity',
    viz: 'Visual breakdown of calculated fee components and Local Bodies comparison.',
    summary: 'Verified fee summary for your selected Local Bodies & Infrastructure parameters.',
  },
};

/** Fee schedule for Mining Projects: the MF, AF and TMF tables (section rows + factor rows). */
function renderMiningReference() {
  const body = elements.slabReferenceBody;
  body.innerHTML = '';
  const addSection = (title) => {
    const tr = document.createElement('tr');
    tr.className = 'slab-section-row';
    const td = document.createElement('td');
    td.colSpan = 2;
    td.textContent = title;
    tr.appendChild(td);
    body.appendChild(tr);
  };
  const addRow = (label, value) => {
    const tr = document.createElement('tr');
    const tdLabel = document.createElement('td');
    tdLabel.textContent = label;
    const tdValue = document.createElement('td');
    tdValue.textContent = String(value);
    tr.append(tdLabel, tdValue);
    body.appendChild(tr);
  };

  addSection('Mineral Factor (MF) – by mineral');
  state.mining.mineralGroups.forEach((group) =>
    addRow(group.minerals.map((m) => m.label).join(', '), group.factor)
  );
  addSection('Area Factor (AF) – by leasehold area');
  state.mining.areaFactors.forEach((a) => addRow(a.label, a.factor));
  addSection('Type of Mining Factor (TMF)');
  state.mining.miningTypes.forEach((t) => addRow(t.label, t.factor));
}

/**
 * Shows exactly the inputs that apply to the chosen sector and consent type:
 *  - DG Set (any non-Aqua activity): KVA input; Leasehold Area hidden.
 *  - Aqua Culture Activities: Leasehold Area input; KVA hidden (kept in the DOM, not removed).
 *  - Years: DG CTE fixed read-only 5 Years | DG CTO numeric (>=1, no max) | Aqua CTE fixed read-only | Aqua CTO numeric 0-99.
 */
function applyFormContext() {
  applyActivityTheme();
  const kind = sectorKind();
  const aqua = kind === 'aqua';
  const coffee = kind === 'coffee';
  const mining = kind === 'mining';
  const industry = kind === 'industry';
  const localBodies = kind === 'local_bodies';
  const isCte = Boolean(elements.consentType.value) && !isYearsApplicable(elements.consentType.value);
  const localBodiesCte = localBodies && isCte;
  const localBodiesCto = localBodies && !isCte;
  const useCapitalInputs = industry || localBodiesCte;
  const noSectorSelected = !elements.activityType.value;
  document.querySelector('[data-field="consentType"]')?.classList.toggle('hidden', noSectorSelected);
  if (elements.consentType) {
    elements.consentType.required = !noSectorSelected;
  }
  document.querySelector('.slab-reference')?.classList.toggle('hidden', noSectorSelected);
  elements.dgGroup.classList.toggle('hidden', noSectorSelected || aqua || coffee || mining || industry || localBodies);
  elements.areaGroup.classList.toggle('hidden', !(aqua || mining));
  elements.pulpingGroup.classList.toggle('hidden', !coffee);
  elements.mineralGroup.classList.toggle('hidden', !mining);
  elements.capacityGroup.classList.toggle('hidden', !mining);
  elements.miningTypeGroup.classList.toggle('hidden', !mining);
  document.querySelector('[data-field="capitalInvestmentRs"]')?.classList.toggle('hidden', !useCapitalInputs);
  document.querySelector('[data-field="capitalInvestmentLakhs"]')?.classList.toggle('hidden', !useCapitalInputs);
  document.querySelector('[data-field="industryCategory"]')?.classList.toggle('hidden', !useCapitalInputs);
  document.querySelector('[data-field="landOwnership"]')?.classList.toggle('hidden', !localBodiesCto);
  document.querySelector('[data-field="projectType"]')?.classList.toggle('hidden', !localBodiesCto);
  document.querySelector('[data-field="sewageKld"]')?.classList.toggle('hidden', !localBodiesCto);
  elements.dgRatingKva.required = kind === 'dg';
  elements.leaseholdArea.required = aqua || mining;
  elements.pulpingType.required = coffee;
  elements.mineral.required = mining;
  elements.consentedCapacity.required = mining;
  elements.miningType.required = mining;
  [
    'dgRatingKva',
    'leaseholdArea',
    'pulpingType',
    'mineral',
    'consentedCapacity',
    'miningType',
    'capitalInvestmentRs',
    'industryCategory',
    'landOwnership',
    'projectType',
    'sewageKld',
  ].forEach(clearFieldError);

  // CTE: the number of years is not applicable (hidden). CTO: years is the input.
  // Also hide years when no activity is selected yet.
  const showYears = !noSectorSelected && isYearsApplicable(elements.consentType.value);
  elements.yearsGroup.classList.toggle('hidden', !showYears);
  elements.years.required = showYears;
  if (aqua) {
    elements.years.min = String(state.aqua.ctoMinYears);
    elements.years.max = String(state.aqua.ctoMaxYears);
    elements.years.placeholder = `Enter number of years (${state.aqua.ctoMinYears}–${state.aqua.ctoMaxYears})`;
  } else {
    elements.years.min = '1';
    elements.years.removeAttribute('max');
    elements.years.placeholder = 'Enter number of years (e.g. 5)';
  }
  if (!showYears) clearFieldError('years');

  // Sector-specific wording and fee schedule
  const text = SECTOR_TEXT[kind];
  elements.sectorBadgeText.textContent = text.badge;
  elements.formDescription.textContent = localBodiesCte
    ? 'Enter your capital investment, industry category, consent type (CTE), and applicable environmental acts.'
    : text.form;
  elements.slabSummaryText.textContent = text.slabSummary;
  elements.slabThLabel.textContent = localBodiesCte ? 'Capital Investment' : text.slabLabel;
  if (elements.slabThValue) {
    elements.slabThValue.textContent = mining
      ? 'Factor'
      : useCapitalInputs
        ? 'Scale Factor'
        : localBodiesCto
          ? 'Schedule'
          : 'Annual CF';
  }
  if (mining && state.mining) {
    renderMiningReference();
  } else if (aqua && state.aqua) {
    renderSlabReference(state.aqua.slabs);
  } else if (coffee && state.coffee) {
    renderSlabReference(
      state.coffee.pulpingTypes.map((t) => ({
        label: `${t.label} (PF ${t.factor.toFixed(2)})`,
        annualFee: t.annualFee,
      }))
    );
  } else if (useCapitalInputs && state.industry) {
    renderSlabReference(
      state.industry.slabs.map((s) => ({
        label: s.label,
        displayValue: `${(s.sf * 100).toFixed(3)}%`,
      }))
    );
  } else if (localBodiesCto && state.localBodies) {
    renderSlabReference(
      state.localBodies.slabs.map((s) => ({
        label: s.label,
        displayValue: 'STP Matrix',
      }))
    );
  } else {
    renderSlabReference(state.slabs);
  }
  if (elements.slabNote) {
    elements.slabNote.innerHTML = mining
      ? '<strong>Formulas:</strong> CF = CC × MF × AF × TMF (CC = Consented Capacity in tonnes per annum) • CTE Fee = 2 × CF (not multiplied by years) • CTO Fee = CF × Number of Years Applied For • Both Acts = 2× Multiplier.'
      : coffee
      ? `<strong>Formulas:</strong> CF = BF × PF (BF = ${formatCurrency(state.coffee?.basicFee ?? 5000)} per annum) • CTE Fee = 2 × CF (not multiplied by years) • CTO Fee = CF × Number of Years Applied For • Both Acts = 2× Multiplier.`
      : DG_NOTE_HTML;
  }
  document.querySelector('#fee-breakup-section .card-description').textContent =
    `Itemized calculation breakdown based on ${text.basis}, consent type, and selected Acts.`;
  document.querySelector('#fee-visualization-section .card-description').textContent = text.viz;
  document.querySelector('#fee-summary-section .card-description').textContent = text.summary;
}

function clearFieldError(fieldKey) {
  const container = document.querySelector(`[data-field="${fieldKey}"]`);
  const errorEl = document.getElementById(`error-${fieldKey}`);
  if (container) container.classList.remove('has-error');
  if (errorEl) errorEl.textContent = '';
}

function clearAllErrors() {
  [
    'activityType',
    'consentType',
    'dgRatingKva',
    'leaseholdArea',
    'pulpingType',
    'mineral',
    'consentedCapacity',
    'miningType',
    'capitalInvestmentRs',
    'industryCategory',
    'landOwnership',
    'projectType',
    'sewageKld',
    'years',
    'acts',
  ].forEach(clearFieldError);
}

function showErrors(errors) {
  clearAllErrors();
  let firstInvalidField = null;

  Object.entries(errors).forEach(([fieldKey, message]) => {
    const container = document.querySelector(`[data-field="${fieldKey}"]`);
    const errorEl = document.getElementById(`error-${fieldKey}`);
    if (container) {
      container.classList.add('has-error');
      if (!firstInvalidField) firstInvalidField = container;
    }
    if (errorEl) {
      errorEl.textContent = message;
    }
  });

  if (firstInvalidField) {
    firstInvalidField.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function collectPayload() {
  const kind = sectorKind();
  const isCte = Boolean(elements.consentType.value) && !isYearsApplicable(elements.consentType.value);
  const useCapitalInputs = kind === 'industry' || (kind === 'local_bodies' && isCte);
  const useLocalBodiesCto = kind === 'local_bodies' && !isCte;
  return {
    activityType: elements.activityType.value,
    consentType: elements.consentType.value,
    // Only the sector's own capacity / area / pulping field is sent.
    dgRatingKva: kind === 'dg' ? elements.dgRatingKva.value : undefined,
    leaseholdArea: kind === 'aqua' || kind === 'mining' ? elements.leaseholdArea.value : undefined,
    pulpingType: kind === 'coffee' ? elements.pulpingType.value : undefined,
    mineral: kind === 'mining' ? elements.mineral.value : undefined,
    consentedCapacity: kind === 'mining' ? elements.consentedCapacity.value : undefined,
    miningType: kind === 'mining' ? elements.miningType.value : undefined,
    capitalInvestmentRs: useCapitalInputs ? document.getElementById('capitalInvestmentRs')?.value : undefined,
    industryCategory: useCapitalInputs ? document.getElementById('industryCategory')?.value : undefined,
    landOwnership: useLocalBodiesCto ? document.getElementById('landOwnership')?.value : undefined,
    projectType: useLocalBodiesCto ? document.getElementById('projectType')?.value : undefined,
    sewageKld: useLocalBodiesCto ? document.getElementById('sewageKld')?.value : undefined,
    // CTE: years not applicable -> not sent at all.
    years: isYearsApplicable(elements.consentType.value) ? elements.years.value : undefined,
    acts: {
      water: elements.waterAct.checked,
      air: elements.airAct.checked,
    },
  };
}

function validateClientInputs(payload) {
  const errors = {};

  if (!payload.activityType) {
    errors.activityType = 'Please select a Type of Activity.';
  }
  if (!payload.consentType) {
    errors.consentType =
      'Please select Consent Type (Consent to Establish or Consent to Operate).';
  }

  const kind = sectorKind(payload.activityType);
  const aqua = kind === 'aqua';
  const isCte = Boolean(payload.consentType) && !isYearsApplicable(payload.consentType);

  if (kind === 'industry' || (kind === 'local_bodies' && isCte)) {
    const ci = Number(payload.capitalInvestmentRs);
    if (!Number.isFinite(ci) || ci <= 0) {
      errors.capitalInvestmentRs = 'Please enter a valid positive Capital Investment in Rs.';
    }
    if (!payload.industryCategory) {
      errors.industryCategory = 'Please select Category of Industry.';
    }
  } else if (kind === 'local_bodies') {
    if (!payload.landOwnership) errors.landOwnership = 'Please select Land Ownership Type.';
    if (!payload.projectType) errors.projectType = 'Please select Type of Project.';
    const kld = Number(payload.sewageKld);
    if (!Number.isFinite(kld) || kld <= 0) {
      errors.sewageKld = 'Please enter a valid positive Sewage Generated / Handled (in KLD).';
    }
  } else if (kind === 'mining') {
    if (!payload.mineral) errors.mineral = 'Please select the Mineral.';
    const rawArea = String(payload.leaseholdArea ?? '').trim();
    if (!/^(\d+\.?\d*|\.\d+)$/.test(rawArea) || !(Number(rawArea) > 0)) {
      errors.leaseholdArea =
        'Please enter a valid positive Leasehold Area in hectares (greater than 0).';
    }
    const rawCapacity = String(payload.consentedCapacity ?? '').trim();
    if (!/^(\d+\.?\d*|\.\d+)$/.test(rawCapacity) || !(Number(rawCapacity) > 0)) {
      errors.consentedCapacity =
        'Please enter a valid positive Consented Capacity in tonnes per annum (greater than 0).';
    }
    if (!payload.miningType) {
      errors.miningType =
        'Please select the Type of Mining (Open cast mining or Underground mining).';
    }
    if (isYearsApplicable(payload.consentType)) {
      const rawYears = String(payload.years ?? '').trim();
      if (!/^\d+$/.test(rawYears) || Number(rawYears) <= 0) {
        errors.years =
          'Please enter the Number of Years Applied For as a whole number greater than 0.';
      }
    }
  } else if (kind === 'coffee') {
    if (!payload.pulpingType) {
      errors.pulpingType = 'Please select the Type of Pulping (Wet pulping or Dry pulping).';
    }
    if (isYearsApplicable(payload.consentType)) {
      const rawYears = String(payload.years ?? '').trim();
      if (!/^\d+$/.test(rawYears) || Number(rawYears) <= 0) {
        errors.years =
          'Please enter the Number of Years Applied For as a whole number greater than 0.';
      }
    }
  } else if (aqua) {
    const rawArea = String(payload.leaseholdArea ?? '').trim();
    if (!/^(\d+\.?\d*|\.\d+)$/.test(rawArea) || !(Number(rawArea) > 0)) {
      errors.leaseholdArea =
        'Please enter a valid positive Leasehold Area in hectares (greater than 0).';
    }
    if (isYearsApplicable(payload.consentType)) {
      const rawYears = String(payload.years ?? '').trim();
      if (
        !/^\d+$/.test(rawYears) ||
        Number(rawYears) < state.aqua.ctoMinYears ||
        Number(rawYears) > state.aqua.ctoMaxYears
      ) {
        errors.years = `Please enter the Number of Years as a whole number between ${state.aqua.ctoMinYears} and ${state.aqua.ctoMaxYears}.`;
      }
    }
  } else {
    const rawRating = String(payload.dgRatingKva ?? '').trim();
    const parsedRating = Number(rawRating);
    if (
      !rawRating ||
      !/^(\d+\.?\d*|\.\d+)$/.test(rawRating) ||
      !Number.isFinite(parsedRating) ||
      parsedRating <= 0
    ) {
      errors.dgRatingKva =
        'Please enter a valid positive numeric DG Set rating in KVA (greater than 0).';
    }

    if (isYearsApplicable(payload.consentType)) {
      const rawYears = String(payload.years ?? '').trim();
      if (!/^\d+$/.test(rawYears) || Number(rawYears) <= 0) {
        errors.years =
          'Please enter the Number of Years Applied For as a whole number greater than 0.';
      }
    }
  }

  if (!payload.acts.water && !payload.acts.air) {
    errors.acts =
      'Please select at least one Act (Water Act, Air Act, or both).';
  }

  return errors;
}

function createBreakupRow(componentName, formattedAmount, isSubtotal = false) {
  const tr = document.createElement('tr');
  if (isSubtotal) {
    tr.className = 'subtotal-row';
  }

  const tdName = document.createElement('td');
  tdName.textContent = componentName;

  const tdAmount = document.createElement('td');
  tdAmount.className = 'amount-cell';
  tdAmount.textContent = formattedAmount;

  tr.append(tdName, tdAmount);
  return tr;
}

function renderFeeBreakup(result) {
  const { breakup, summary } = result;
  elements.breakupTbody.innerHTML = '';

  const rows = [createBreakupRow('Annual Consent Fee (CF)', summary.formatted.annualConsentFee)];
  if (breakup.pulpingTypeLabel) {
    rows.push(createBreakupRow('Type of Pulping', breakup.pulpingTypeLabel));
  }
  (breakup.detailRows || []).forEach(([label, value]) => rows.push(createBreakupRow(label, value)));
  rows.push(createBreakupRow('Consent Type', breakup.consentTypeLabel));

  if (breakup.waterActSelected) {
    rows.push(createBreakupRow('Water Act Fee', summary.formatted.waterActFee));
  }

  if (breakup.airActSelected) {
    rows.push(createBreakupRow('Air Act Fee', summary.formatted.airActFee));
  }

  const cpcbLabel = summary.minimumCpcbApplied
    ? 'Total Fees Before Discount (CPCB Fees — Minimum CPCB Fee Applied)'
    : 'Total Fees Before Discount (CPCB Fees)';
  const cpcbRow = createBreakupRow(cpcbLabel, summary.formatted.subtotal, true);
  if (summary.minimumCpcbApplied) {
    cpcbRow.classList.add('breakup-row-highlight-cpcb');
  }
  rows.push(cpcbRow);

  if (!summary.discountSkipped) {
    rows.push(createBreakupRow('State Discount', summary.formatted.stateDiscount));
    rows.push(createBreakupRow('Discounted Amount', summary.formatted.discountAmount));
  }

  const gpcbLabel = summary.minimumGpcbApplied
    ? 'Total Payable GPCB Fees (Minimum GPCB Fee Applied)'
    : 'Amount After State Discount (GPCB Fees)';
  rows.push(createBreakupRow(gpcbLabel, summary.formatted.finalPayableFee, true));

  rows.forEach((row) => elements.breakupTbody.appendChild(row));

  elements.breakupEmptyState.classList.add('hidden');
  elements.breakupTableContainer.classList.remove('hidden');
  elements.breakupStatusPill.textContent = 'Calculated';
  elements.breakupStatusPill.className = 'status-pill calculated';
}

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([key, value]) => {
    el.setAttribute(key, String(value));
  });
  return el;
}

function renderCompositionChart(result) {
  const { inputs, breakup, summary } = result;
  const theme = getResultThemeColors(result);
  const container = elements.vizCompositionChart;
  container.innerHTML = '';

  const series = [
    {
      label: 'Annual CF',
      value: breakup.annualConsentFee,
      color: mixHex(theme.secondary, theme.primary, 0.45),
    },
  ];
  if (breakup.waterActSelected) {
    series.push({
      label: 'Water Act',
      value: breakup.waterActFee,
      color: theme.primary,
    });
  }
  if (breakup.airActSelected) {
    series.push({
      label: 'Air Act',
      value: breakup.airActFee,
      color: theme.dark,
    });
  }
  series.push({
    label: 'Subtotal',
    value: breakup.subtotal,
    color: theme.deep,
    bold: true,
  });
  // State discount: percentage (own 0-100% scale), amount reduced, and final payable
  series.push({
    label: 'State Discount',
    value: summary.stateDiscountPercent,
    text: summary.formatted.stateDiscount,
    percent: true,
    color: mixHex(theme.secondary, theme.primary, 0.2),
  });
  series.push({
    label: 'Discounted Amount',
    value: summary.discountAmount,
    color: mixHex(theme.secondary, theme.primary, 0.6),
  });
  series.push({
    label: 'After State Discount',
    value: summary.finalPayableFee,
    color: theme.deep,
    bold: true,
  });

  const maxVal = Math.max(...series.filter((s) => !s.percent).map((s) => s.value), 1);
  const svgWidth = 420;
  const rowHeight = 36;
  const topPad = 14;
  const labelWidth = 134;
  const rightPad = 84;
  const maxBarWidth = svgWidth - labelWidth - rightPad;
  const svgHeight = topPad + series.length * rowHeight + 10;

  const svg = createSvgElement('svg', {
    viewBox: `0 0 ${svgWidth} ${svgHeight}`,
    class: 'viz-svg',
    role: 'img',
    'aria-label':
      'Horizontal bar chart showing fee component amounts, the state discount and the final payable fee',
  });

  series.forEach((item, idx) => {
    const y = topPad + idx * rowHeight;
    const scaleMax = item.percent ? 100 : maxVal;
    const barWidth = item.value > 0 ? Math.max((item.value / scaleMax) * maxBarWidth, 6) : 4;

    const label = createSvgElement('text', {
      x: labelWidth - 10,
      y: y + 17,
      'text-anchor': 'end',
      fill: item.bold ? theme.deep : '#4a5c53',
      'font-size': '11.5',
      'font-weight': item.bold ? '700' : '600',
      'font-family': 'Inter, sans-serif',
    });
    label.textContent = item.label;

    const track = createSvgElement('rect', {
      x: labelWidth,
      y: y + 4,
      width: maxBarWidth,
      height: 18,
      rx: 5,
      fill: theme.track,
    });

    const bar = createSvgElement('rect', {
      x: labelWidth,
      y: y + 4,
      width: barWidth,
      height: 18,
      rx: 5,
      fill: item.color,
    });

    const valueText = createSvgElement('text', {
      x: labelWidth + barWidth + 8,
      y: y + 17,
      fill: item.bold ? theme.deep : '#18221d',
      'font-size': '11.5',
      'font-weight': item.bold ? '800' : '600',
      'font-family': 'Inter, sans-serif',
    });
    valueText.textContent = item.text ?? formatCurrency(item.value);

    svg.append(label, track, bar, valueText);
  });

  elements.vizCompSubtitle.textContent = `${inputs.consentTypeCode} • ${inputs.selectedActsLabel}`;
  container.appendChild(svg);
}

function renderSlabChart(result) {
  const { inputs, slab } = result;
  const theme = getResultThemeColors(result);
  const container = elements.vizSlabChart;
  container.innerHTML = '';
  const isAquaResult = inputs.sector === 'aquaculture';
  const isCoffeeResult = inputs.sector === 'coffee';
  const isMiningResult = inputs.sector === 'mining';

  const shortLabels = isMiningResult
    ? { mf_1: 'MF 1', mf_0_8: 'MF 0.8', mf_0_6: 'MF 0.6', mf_0_4: 'MF 0.4' }
    : isCoffeeResult
    ? { wet: 'Wet pulping', dry: 'Dry pulping' }
    : isAquaResult
    ? {
        upto_5_ha: '≤ 5 ha',
        above_5_to_25_ha: '5–25',
        above_25_to_100_ha: '25–100',
        above_100_ha: '> 100 ha',
      }
    : {
        upto_250: '≤ 250',
        above_250_below_500: '250–500',
        '500_to_1_mva': '500–1K',
        above_1_mva: '> 1K KVA',
      };
  elements.vizSlabTitle.textContent = isMiningResult
    ? 'Mineral Factor (MF) by Mineral Group'
    : isCoffeeResult
    ? 'Annual CF by Type of Pulping'
    : isAquaResult
    ? 'Annual CF by Leasehold Area Tier'
    : 'Annual CF by DG Set Rating Tier';

  // Mining: the tiers are the four Mineral Factor groups (bar height = MF, not rupees)
  const slabs = isMiningResult
    ? state.mining.mineralGroups.map((g) => ({ id: g.id, annualFee: g.factor }))
    : isCoffeeResult
    ? state.coffee.pulpingTypes
    : isAquaResult
    ? state.aqua.slabs
    : state.slabs.length
    ? state.slabs
    : [
        { id: 'upto_250', label: 'Up to 250 KVA', annualFee: 0 },
        { id: 'above_250_below_500', label: 'Above 250 and below 500 KVA', annualFee: 1000 },
        { id: '500_to_1_mva', label: '500 KVA to 1 MVA (inclusive)', annualFee: 2000 },
        { id: 'above_1_mva', label: 'Above 1 MVA', annualFee: 5000 },
      ];

  const maxFee = Math.max(...slabs.map((s) => s.annualFee ?? 0), isMiningResult ? 1 : 5000);
  const svgWidth = 420;
  const svgHeight = 210;
  const chartTop = 34;
  const chartBottom = 172;
  const chartHeight = chartBottom - chartTop;
  const colWidth = 60;
  const gap = 32;
  const startX = (svgWidth - (slabs.length * colWidth + (slabs.length - 1) * gap)) / 2;

  const svg = createSvgElement('svg', {
    viewBox: `0 0 ${svgWidth} ${svgHeight}`,
    class: 'viz-svg',
    role: 'img',
    'aria-label': 'Column chart comparing Annual Consent Fee across the fee tiers',
  });

  // Baseline axis
  svg.appendChild(
    createSvgElement('line', {
      x1: 24,
      y1: chartBottom,
      x2: svgWidth - 20,
      y2: chartBottom,
      stroke: theme.soft,
      'stroke-width': '1.5',
    })
  );

  slabs.forEach((entry, idx) => {
    const isActive = entry.id === slab.id;
    const x = startX + idx * (colWidth + gap);
    const barH = (entry.annualFee ?? 0) > 0 ? Math.max((entry.annualFee / maxFee) * chartHeight, 12) : 6;
    const y = chartBottom - barH;

    const bar = createSvgElement('rect', {
      x,
      y,
      width: colWidth,
      height: barH,
      rx: 6,
      fill: isActive ? theme.primary : theme.soft,
    });

    const feeLabel = createSvgElement('text', {
      x: x + colWidth / 2,
      y: y - 8,
      'text-anchor': 'middle',
      fill: isActive ? theme.deep : '#4a5c53',
      'font-size': '11.5',
      'font-weight': isActive ? '800' : '600',
      'font-family': 'Inter, sans-serif',
    });
    feeLabel.textContent =
      entry.annualFee === null
        ? '–'
        : isMiningResult
        ? String(entry.annualFee)
        : formatCurrency(entry.annualFee);

    const tierLabel = createSvgElement('text', {
      x: x + colWidth / 2,
      y: chartBottom + 18,
      'text-anchor': 'middle',
      fill: isActive ? theme.deep : '#6c7e74',
      'font-size': '11',
      'font-weight': isActive ? '700' : '600',
      'font-family': 'Inter, sans-serif',
    });
    tierLabel.textContent = shortLabels[entry.id] || entry.label;

    svg.append(bar, feeLabel, tierLabel);

    if (isActive) {
      const badge = createSvgElement('text', {
        x: x + colWidth / 2,
        y: Math.max(y - 22, 13),
        'text-anchor': 'middle',
        fill: theme.primary,
        'font-size': '10',
        'font-weight': '800',
        'font-family': 'Inter, sans-serif',
      });
      badge.textContent = isMiningResult
        ? `▲ ${inputs.mineralLabel}`
        : isCoffeeResult
        ? `▲ PF ${inputs.pulpingFactor.toFixed(2)}`
        : isAquaResult
        ? `▲ ${inputs.areaLabel}`
        : `▲ ${inputs.dgRatingKva} KVA`;
      svg.appendChild(badge);
    }
  });

  container.appendChild(svg);
}

function renderFeeVisualization(result) {
  renderCompositionChart(result);
  renderSlabChart(result);
  elements.vizBadge.textContent = 'Live Chart';
  elements.vizBadge.className = 'status-pill calculated';
  elements.visualizationSection.classList.remove('hidden');
}

function renderSummary(result) {
  const { inputs, summary } = result;

  elements.sumActivity.textContent = inputs.activityType;
  elements.sumConsentType.textContent = `${inputs.consentTypeLabel} (${inputs.consentTypeCode})`;
  const isAquaResult = inputs.sector === 'aquaculture';
  const isCoffeeResult = inputs.sector === 'coffee';
  const isMiningResult = inputs.sector === 'mining';
  elements.sumDgLabel.textContent = isMiningResult
    ? 'Mineral'
    : isCoffeeResult
    ? 'Type of Pulping'
    : isAquaResult
    ? 'Leasehold Area'
    : 'DG Set Rating';
  elements.sumDgRating.textContent = isMiningResult
    ? `${inputs.mineralLabel} (MF ${inputs.mineralFactor.toFixed(2)})`
    : isCoffeeResult
    ? `${inputs.pulpingTypeLabel} (PF ${inputs.pulpingFactor.toFixed(2)})`
    : isAquaResult
    ? inputs.areaLabel
    : inputs.dgRatingKva !== undefined && inputs.dgRatingKva !== null
      ? `${inputs.dgRatingKva} KVA`
      : '—';
  const dgSummaryItem = elements.sumDgRating?.closest('.summary-item');
  if (dgSummaryItem) {
    dgSummaryItem.classList.toggle('hidden', !(inputs.dgRatingKva !== undefined && inputs.dgRatingKva !== null));
  }
  elements.sumMiningItem.classList.toggle('hidden', !isMiningResult);
  if (isMiningResult) {
    elements.sumMining.textContent = `Leasehold Area: ${inputs.areaLabel} (AF ${inputs.areaFactor.toFixed(2)}) • Consented Capacity: ${inputs.capacityLabel} • Type of Mining: ${inputs.miningTypeLabel} (TMF ${inputs.miningTypeFactor.toFixed(2)})`;
  }
  elements.sumAnnualCf.textContent = summary.formatted.annualConsentFee;
  elements.sumYears.textContent = inputs.yearsApplicable ? inputs.yearsLabel : '—';
  // CTE has no years: hide that item and let Selected Acts span the row.
  elements.sumYearsItem.classList.toggle('hidden', !inputs.yearsApplicable);
  elements.sumActsItem.classList.toggle('summary-item-wide', !inputs.yearsApplicable);
  elements.sumActs.textContent = inputs.selectedActsLabel;
  elements.sumCalculation.textContent = summary.annualFeeFormulaText
    ? `CF: ${summary.annualFeeFormulaText}; ${summary.consentCalculationText}`
    : summary.consentCalculationText;
  elements.sumSubtotal.textContent = summary.formatted.subtotal;
  const breakupEl = document.getElementById('breakup-list');
  if (breakupEl) {
    breakupEl.querySelectorAll('.min-fee-breakup-row').forEach((el) => el.remove());
    if (summary.minCpcbFee) {
      const li = document.createElement('li');
      li.className = 'breakup-row min-fee-breakup-row';
      li.innerHTML = `<span class="breakup-label">Minimum CPCB Fee</span><span class="breakup-value">₹${Number(summary.minCpcbFee).toLocaleString('en-IN')}</span>`;
      breakupEl.appendChild(li);
    }
    if (summary.minGpcbFee) {
      const li = document.createElement('li');
      li.className = 'breakup-row min-fee-breakup-row';
      li.innerHTML = `<span class="breakup-label">Minimum GPCB Fee</span><span class="breakup-value">₹${Number(summary.minGpcbFee).toLocaleString('en-IN')}</span>`;
      breakupEl.appendChild(li);
    }
  }
  const minCpcbItem = document.getElementById('sum-min-cpcb-item');
  const minGpcbItem = document.getElementById('sum-min-gpcb-item');
  if (minCpcbItem && minGpcbItem) {
    if (summary.minCpcbFee) {
      document.getElementById('sum-min-cpcb').textContent = `₹${Number(summary.minCpcbFee).toLocaleString('en-IN')}`;
      minCpcbItem.style.display = '';
    } else {
      minCpcbItem.style.display = 'none';
    }
    if (summary.minGpcbFee) {
      document.getElementById('sum-min-gpcb').textContent = `₹${Number(summary.minGpcbFee).toLocaleString('en-IN')}`;
      minGpcbItem.style.display = '';
    } else {
      minGpcbItem.style.display = 'none';
    }
  }
  const skippedNote = document.getElementById('sum-discount-skipped-note');
  if (skippedNote) {
    skippedNote.style.display = summary.discountSkipped ? 'block' : 'none';
  }
  elements.sumStateDiscount.textContent = summary.formatted.stateDiscount;
  elements.sumDiscountAmount.textContent = summary.formatted.discountAmount;
  elements.sumAfterDiscount.textContent = summary.formatted.finalPayableFee;
  elements.sumExplanation.textContent = summary.finalExplanation;
  elements.sumFinalAmount.textContent = summary.formatted.finalPayableFee;

  elements.summarySection.classList.remove('hidden');
}

async function runFeeCalculation({ scrollToResult = true } = {}) {
  const payload = collectPayload();
  const clientErrors = validateClientInputs(payload);

  if (Object.keys(clientErrors).length > 0) {
    showErrors(clientErrors);
    return;
  }

  clearAllErrors();
  elements.calculateBtn.disabled = true;

  try {
    const response = await fetch('/api/calculate-fee', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (response.ok) {
      fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }

    const data = await response.json();
    if (!response.ok || !data.valid) {
      showErrors(data.errors || { activityType: 'Unable to calculate fee.' });
      return;
    }

    state.hasCalculated = true;
    state.isDirtyAfterCalc = false;
    state.lastResult = data.result;
    elements.dirtyNotice.classList.add('hidden');

    renderFeeBreakup(data.result);
    renderFeeVisualization(data.result);
    renderSummary(data.result);

    if (scrollToResult) {
      elements.breakupTableContainer.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  } catch (err) {
    showErrors({
      activityType: 'Network error while calculating fee. Please try again.',
    });
  } finally {
    elements.calculateBtn.disabled = false;
  }
}

function resetCalculator() {
  elements.form.reset();
  applyFormContext();
  clearAllErrors();
  state.hasCalculated = false;
  state.isDirtyAfterCalc = false;
  state.lastResult = null;
  elements.dirtyNotice.classList.add('hidden');

  elements.breakupTbody.innerHTML = '';
  elements.breakupTableContainer.classList.add('hidden');
  elements.breakupEmptyState.classList.remove('hidden');
  elements.breakupStatusPill.textContent = 'Awaiting Calculation';
  elements.breakupStatusPill.className = 'status-pill pending';

  elements.vizCompositionChart.innerHTML = '';
  elements.vizSlabChart.innerHTML = '';
  elements.visualizationSection.classList.add('hidden');

  elements.summarySection.classList.add('hidden');
  elements.activityType.focus();
}

function markInputsModified(fieldKey) {
  clearFieldError(fieldKey);
  if (state.hasCalculated) {
    state.isDirtyAfterCalc = true;
    elements.dirtyNotice.classList.remove('hidden');
    elements.breakupStatusPill.textContent = 'Inputs Modified';
    elements.breakupStatusPill.className = 'status-pill stale';
    elements.vizBadge.textContent = 'Inputs Modified';
    elements.vizBadge.className = 'status-pill stale';
  }
}

function bindEvents() {
  elements.form.addEventListener('submit', (event) => {
    event.preventDefault();
    runFeeCalculation({ scrollToResult: true });
  });

  // Years must be a whole number: also block decimal points and separators
  elements.years.addEventListener('keydown', (event) => {
    if (['-', '+', 'e', 'E', '.', ','].includes(event.key)) {
      event.preventDefault();
    }
  });

  elements.leaseholdArea.addEventListener('keydown', (event) => {
    if (['-', '+', 'e', 'E'].includes(event.key)) {
      event.preventDefault();
    }
  });
  elements.leaseholdArea.addEventListener('input', () =>
    markInputsModified('leaseholdArea')
  );

  elements.consentedCapacity.addEventListener('keydown', (event) => {
    if (['-', '+', 'e', 'E'].includes(event.key)) {
      event.preventDefault();
    }
  });
  elements.consentedCapacity.addEventListener('input', () => markInputsModified('consentedCapacity'));
  elements.mineral.addEventListener('change', () => markInputsModified('mineral'));
  elements.miningType.addEventListener('change', () => markInputsModified('miningType'));

  // Prevent invalid characters (-, +, e, E) in numeric DG rating field
  elements.dgRatingKva.addEventListener('keydown', (event) => {
    if (['-', '+', 'e', 'E'].includes(event.key)) {
      event.preventDefault();
    }
  });

  elements.activityType.addEventListener('change', () => {
    applyFormContext();
    markInputsModified('activityType');
  });
  elements.consentType.addEventListener('change', () => {
    applyFormContext();
    markInputsModified('consentType');
  });
  elements.dgRatingKva.addEventListener('input', () =>
    markInputsModified('dgRatingKva')
  );
  elements.pulpingType.addEventListener('change', () => markInputsModified('pulpingType'));
  elements.years.addEventListener('input', () => markInputsModified('years'));
  elements.waterAct.addEventListener('change', () => markInputsModified('acts'));
  elements.airAct.addEventListener('change', () => markInputsModified('acts'));

  elements.formResetBtn.addEventListener('click', resetCalculator);
  elements.summaryResetBtn.addEventListener('click', resetCalculator);

  elements.downloadSummaryBtn.addEventListener('click', () => {
    if (state.lastResult) {
      triggerSummaryDownload(state.lastResult, getResultThemeColors(state.lastResult));
    }
  });

  elements.recalculateBtn.addEventListener('click', () => {
    if (state.isDirtyAfterCalc) {
      runFeeCalculation({ scrollToResult: true });
    } else {
      document
        .getElementById('calculator-section')
        .scrollIntoView({ behavior: 'smooth', block: 'start' });
      elements.activityType.focus({ preventScroll: true });
    }
  });
}

async function init() {
  bindEvents();
  try {
    await loadCalculatorConfig();
  } catch {
    showErrors({
      activityType:
        'Could not load calculator configuration from server. Please refresh.',
    });
  }
}

init();









if (new URLSearchParams(window.location.search).get('from') === 'admin') {
  sessionStorage.setItem('gpcb_from_admin', '1');
}
if (sessionStorage.getItem('gpcb_from_admin') === '1') {
  const backLink = document.getElementById('back-to-admin-link');
  if (backLink) backLink.style.display = 'inline-flex';
}

document.getElementById('copy-summary-btn')?.addEventListener('click', async () => {
  const btn = document.getElementById('copy-summary-btn');
  const amount = document.getElementById('sum-final-amount')?.textContent || '';
  const formula = document.getElementById('sum-formula')?.textContent || '';
  const text = `GPCB Consent Fee Summary\nFinal Payable: ${amount}\n${formula}`.trim();
  try {
    await navigator.clipboard.writeText(text);
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = orig; }, 1800);
  } catch {}
});

document.getElementById('capitalInvestmentRs')?.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  const lakhsEl = document.getElementById('capitalInvestmentLakhs');
  if (lakhsEl) {
    lakhsEl.value = Number.isFinite(val) && val > 0 ? `${(val / 100000).toFixed(2)} Lakhs` : '';
  }
});
