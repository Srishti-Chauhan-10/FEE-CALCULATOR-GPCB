import {
  MINERALS,
  MINING_TYPES,
  AREA_FACTORS,
  MINING_MIN_ANNUAL_FEE,
} from '../config/miningConfig.js';
import {
  roundToTwoDecimals,
  formatINR,
  resolveConsentType,
  formatYearsCount,
} from './feeUtils.js';
import { applyStateDiscount, discountSummaryFields, discountFormatted } from './discountUtils.js';
import { enforceMinimumFees } from './minimumFeeEngine.js';

/**
 * Mining Projects fee calculator (Mineral / Area / Capacity / Type of Mining based).
 * Independent of the DG Set, Aqua Culture and Coffee Pulping calculators; the result has the
 * same shape so the breakup, charts, summary and PDF can be reused.
 *
 *   CF = CC x MF x AF x TMF
 *   CTE Fee = 2 x CF (years not applicable)
 *   CTO Fee = CF x Number of Years Applied For
 */

function parseCtoYears(raw) {
  let years = NaN;
  if (typeof raw === 'number') years = raw;
  else if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) years = Number(raw.trim());
  return Number.isInteger(years) && years >= 1 && years <= 99 ? years : null;
}

/** Positive decimal number (no signs / exponents), used for both area and capacity. */
function parsePositiveNumber(raw) {
  let value = NaN;
  if (typeof raw === 'number') {
    value = raw;
  } else if (typeof raw === 'string' && /^(\d+\.?\d*|\.\d+)$/.test(raw.trim())) {
    value = Number(raw.trim());
  }
  return Number.isFinite(value) && value > 0 ? value : null;
}

function formatNumber(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 }).format(value);
}

export function getMineral(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return MINERALS.find((m) => m.id === key || m.label.toLowerCase() === key) ?? null;
}

export function getMiningType(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return MINING_TYPES.find((t) => t.id === key || t.label.toLowerCase() === key) ?? null;
}

export function getAreaFactor(hectares) {
  const entry = AREA_FACTORS.find((a) => a.matches(hectares));
  if (!entry) throw new Error(`Invalid lease hold area: ${hectares}`);
  return { id: entry.id, label: entry.label, factor: entry.factor };
}

export function validateMiningInput(input = {}) {
  const errors = {};

  const consentTypeObj = resolveConsentType(input.consentType);
  if (!consentTypeObj) {
    errors.consentType =
      'Please select Consent Type (Consent to Establish or Consent to Operate).';
  }

  const mineral = getMineral(input.mineral);
  if (!mineral) errors.mineral = 'Please select the Mineral.';

  const area = parsePositiveNumber(input.leaseholdArea);
  if (area === null) {
    errors.leaseholdArea =
      'Please enter a valid positive Leasehold Area in hectares (greater than 0).';
  }

  const capacity = parsePositiveNumber(input.consentedCapacity);
  if (capacity === null) {
    errors.consentedCapacity =
      'Please enter a valid positive Consented Capacity in tonnes per annum (greater than 0).';
  }

  const miningType = getMiningType(input.miningType);
  if (!miningType) {
    errors.miningType = 'Please select the Type of Mining (Open cast mining or Underground mining).';
  }

  // CTE: no years. CTO (or not yet chosen): whole number > 0.
  const yearsRequired = consentTypeObj ? consentTypeObj.requiresYears : true;
  let years = null;
  if (yearsRequired) {
    years = parseCtoYears(input.years);
    if (years === null) {
      errors.years =
        'Please enter the Number of Years Applied For as a whole number between 1 and 99.';
    }
  }

  const waterAct = Boolean(input.acts?.water);
  const airAct = Boolean(input.acts?.air);
  if (!waterAct && !airAct) {
    errors.acts = 'Please select at least one Act (Water Act, Air Act, or both).';
  }

  if (Object.keys(errors).length > 0) return { valid: false, errors };

  return {
    valid: true,
    errors: {},
    normalized: {
      activityType: input.activityType.trim(),
      consentType: consentTypeObj,
      mineral,
      leaseholdArea: area,
      consentedCapacity: capacity,
      miningType,
      years,
      acts: { water: waterAct, air: airAct },
    },
  };
}

export function calculateMiningFee(input, options = {}) {
  const validation = validateMiningInput(input);
  if (!validation.valid) return { valid: false, errors: validation.errors };

  const {
    activityType,
    consentType,
    mineral,
    leaseholdArea,
    consentedCapacity,
    miningType,
    years,
    acts,
  } = validation.normalized;

  const area = getAreaFactor(leaseholdArea);
  const mf = mineral.factor;
  const af = area.factor;
  const tmf = miningType.factor;

  // CF = CC x MF x AF x TMF
  const rawAnnualFee = consentedCapacity * mf * af * tmf;
  if (!Number.isFinite(rawAnnualFee)) {
    return {
      valid: false,
      errors: { consentedCapacity: 'The Consented Capacity is too large to calculate a fee.' },
    };
  }
  const annualConsentFee = roundToTwoDecimals(Math.max(rawAnnualFee, MINING_MIN_ANNUAL_FEE));

  const isCte = consentType.value === 'CTE';
  const calculatedConsentFee = roundToTwoDecimals(
    isCte ? 2 * annualConsentFee : annualConsentFee * years
  );
  if (!Number.isFinite(calculatedConsentFee)) {
    return {
      valid: false,
      errors: { years: 'The Number of Years Applied For is too large to calculate a fee.' },
    };
  }

  const actCount = (acts.water ? 1 : 0) + (acts.air ? 1 : 0);
  const actMultiplier = actCount === 2 ? 2 : 1;
  const waterActFee = acts.water ? calculatedConsentFee : 0;
  const airActFee = acts.air ? calculatedConsentFee : 0;
  const rawSubtotal = roundToTwoDecimals(calculatedConsentFee * actMultiplier);
  const rawDiscount = applyStateDiscount(rawSubtotal, activityType, options);
  const minResult = enforceMinimumFees({
    activityType,
    consentTypeCode: consentType.shortCode,
    category: 'orange',
    years: years || 1,
    originalCpcbFee: rawSubtotal,
    configuredDiscountPercentage: rawDiscount.percent,
  });
  const subtotal = minResult.enforcedCpcbFee;
  const discount = {
    percent: minResult.discountSkipped ? 0 : minResult.configuredDiscountPercentage,
    percentLabel: minResult.discountSkipped ? '0% (Skipped)' : `${minResult.configuredDiscountPercentage}%`,
    discountAmount: minResult.effectiveDiscountAmount,
    finalPayableFee: minResult.finalPayableFee,
  };

  const selectedActsList = [];
  if (acts.water) selectedActsList.push('Water Act');
  if (acts.air) selectedActsList.push('Air Act');
  const selectedActsLabel = selectedActsList.join(' & ');

  const capacityLabel = `${formatNumber(consentedCapacity)} tonnes/annum`;
  const areaLabel = `${formatNumber(leaseholdArea)} ha`;

  const cfFormulaText = `${formatNumber(consentedCapacity)} (CC) × ${mf.toFixed(2)} (MF) × ${af.toFixed(2)} (AF) × ${tmf.toFixed(2)} (TMF) = ${formatINR(annualConsentFee)}`;
  const consentFormulaText = isCte
    ? `2 × ${formatINR(annualConsentFee)} (Annual CF) = ${formatINR(calculatedConsentFee)}`
    : `${formatINR(annualConsentFee)} (Annual CF) × ${formatYearsCount(years)} ${years === 1 ? 'Year' : 'Years'} = ${formatINR(calculatedConsentFee)}`;

  const fullFormulaExplanation =
    actMultiplier === 2
      ? `${consentType.shortCode} Fee (${consentFormulaText}) × 2 (Both Water & Air Acts) = ${formatINR(subtotal)}`
      : `${consentType.shortCode} Fee (${consentFormulaText}) × 1 (${selectedActsLabel}) = ${formatINR(subtotal)}`;

  return {
    valid: true,
    result: {
      inputs: {
        sector: 'mining',
        activityType,
        consentTypeCode: consentType.shortCode,
        consentTypeLabel: consentType.label,
        mineralId: mineral.id,
        mineralLabel: mineral.label,
        mineralFactor: mf,
        leaseholdAreaHectares: leaseholdArea,
        areaLabel,
        areaTierLabel: area.label,
        areaFactor: af,
        consentedCapacity,
        capacityLabel,
        miningTypeId: miningType.id,
        miningTypeLabel: miningType.label,
        miningTypeFactor: tmf,
        yearsApplicable: !isCte,
        years: isCte ? null : years,
        yearsLabel: isCte ? null : years === 1 ? '1 Year' : `${formatYearsCount(years)} Years`,
        acts: { water: acts.water, air: acts.air },
        selectedActsLabel,
      },
      // `id` is the mineral group (MF tier) used by the tier chart
      slab: { id: mineral.groupId, label: `MF ${mf.toFixed(2)}`, annualConsentFee },
      breakup: {
        annualConsentFee,
        // Extra "input" rows shown in the in-app Fee Breakup table
        detailRows: [
          ['Mineral', `${mineral.label} (MF ${mf.toFixed(2)})`],
          ['Leasehold Area', `${areaLabel} (AF ${af.toFixed(2)})`],
          ['Consented Capacity (CC)', capacityLabel],
          ['Type of Mining', `${miningType.label} (TMF ${tmf.toFixed(2)})`],
        ],
        consentTypeLabel: `${consentType.label} (${consentType.shortCode})`,
        calculatedConsentFee,
        waterActSelected: acts.water,
        waterActFee: acts.water ? waterActFee : null,
        airActSelected: acts.air,
        airActFee: acts.air ? airActFee : null,
        actMultiplier,
        subtotal,
        ...minResult,
        minCpcbFee: minResult.cpcbMinimumFee,
        minGpcbFee: minResult.gpcbMinimumFee,
      },
      summary: {
        annualFeeFormulaText: cfFormulaText,
        consentCalculationText: consentFormulaText,
        fullFormulaExplanation,
        subtotal,
        ...minResult,
        minCpcbFee: minResult.cpcbMinimumFee,
        minGpcbFee: minResult.gpcbMinimumFee,
        ...discountSummaryFields(subtotal, fullFormulaExplanation, discount),
        formatted: {
          annualConsentFee: formatINR(annualConsentFee),
          calculatedConsentFee: formatINR(calculatedConsentFee),
          waterActFee: acts.water ? formatINR(waterActFee) : null,
          airActFee: acts.air ? formatINR(airActFee) : null,
          subtotal: formatINR(subtotal),
          ...discountFormatted(discount),
        },
      },
    },
  };
}
