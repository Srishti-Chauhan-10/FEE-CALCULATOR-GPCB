import {
  AQUA_CULTURE_FEE_SLABS,
  AQUA_CTO_MIN_YEARS,
  AQUA_CTO_MAX_YEARS,
} from '../config/aquaCultureConfig.js';
import { roundToTwoDecimals, formatINR, resolveConsentType } from './feeUtils.js';
import { applyStateDiscount, discountSummaryFields, discountFormatted } from './discountUtils.js';

/**
 * Aqua Culture fee calculator (Leasehold Area based). Independent of the DG Set
 * calculator: it never reads KVA or the DG Set slabs. The result has the same shape
 * as the DG Set result so charts, summary and PDF can be reused.
 */

export const AQUA_UP_TO_5_HA_PENDING_MESSAGE =
  'The annual consent fee for a leasehold area up to 5 hectares is shown as "–" in the GPCB notification and has not been confirmed, so no fee has been calculated. Please confirm the applicable fee with GPCB.';

const YEARS_ERROR = `Please enter the Number of Years as a whole number between ${AQUA_CTO_MIN_YEARS} and ${AQUA_CTO_MAX_YEARS}.`;

function formatArea(hectares) {
  return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 }).format(hectares)} ha`;
}

function parseLeaseholdArea(raw) {
  let area = NaN;
  if (typeof raw === 'number') {
    area = raw;
  } else if (typeof raw === 'string' && /^(\d+\.?\d*|\.\d+)$/.test(raw.trim())) {
    area = Number(raw.trim());
  }
  return Number.isFinite(area) && area > 0 ? area : null;
}

/** CTO years: whole number, AQUA_CTO_MIN_YEARS..AQUA_CTO_MAX_YEARS inclusive. */
function parseAquaYears(raw) {
  let years = NaN;
  if (typeof raw === 'number') {
    years = raw;
  } else if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    years = Number(raw.trim());
  }
  return Number.isInteger(years) && years >= AQUA_CTO_MIN_YEARS && years <= AQUA_CTO_MAX_YEARS
    ? years
    : null;
}

export function getAquaCultureAnnualFeeSlab(hectares) {
  const slab = AQUA_CULTURE_FEE_SLABS.find((entry) => entry.matches(hectares));
  if (!slab) throw new Error(`Invalid leasehold area: ${hectares}`);
  return { id: slab.id, label: slab.label, annualFee: slab.annualFee };
}

export function validateAquaCultureInput(input = {}) {
  const errors = {};

  const consentTypeObj = resolveConsentType(input.consentType);
  if (!consentTypeObj) {
    errors.consentType =
      'Please select Consent Type (Consent to Establish or Consent to Operate).';
  }

  const area = parseLeaseholdArea(input.leaseholdArea);
  if (area === null) {
    errors.leaseholdArea =
      'Please enter a valid positive Leasehold Area in hectares (greater than 0).';
  }

  // CTE: no years at all (ignored). CTO (or not yet chosen): editable years 0-99.
  const yearsEditable = consentTypeObj ? consentTypeObj.requiresYears : true;
  let years = null;
  if (yearsEditable) {
    years = parseAquaYears(input.years);
    if (years === null) errors.years = YEARS_ERROR;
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
      leaseholdArea: area,
      years,
      acts: { water: waterAct, air: airAct },
    },
  };
}

export function calculateAquaCultureFee(input, options = {}) {
  const validation = validateAquaCultureInput(input);
  if (!validation.valid) return { valid: false, errors: validation.errors };

  const { activityType, consentType, leaseholdArea, years, acts } = validation.normalized;
  const slab = getAquaCultureAnnualFeeSlab(leaseholdArea);

  // Fee for this slab is not confirmed in the notification: never guess it.
  if (slab.annualFee === null || slab.annualFee === undefined) {
    return {
      valid: false,
      pendingConfirmation: true,
      errors: { leaseholdArea: AQUA_UP_TO_5_HA_PENDING_MESSAGE },
    };
  }

  const annualConsentFee = roundToTwoDecimals(slab.annualFee);

  // Same formulas as DG Set: CTE = 2 x CF (fixed 5-year duration, not multiplied); CTO = CF x years
  const isCte = consentType.value === 'CTE';
  const calculatedConsentFee = roundToTwoDecimals(
    isCte ? 2 * annualConsentFee : annualConsentFee * years
  );

  const actCount = (acts.water ? 1 : 0) + (acts.air ? 1 : 0);
  const actMultiplier = actCount === 2 ? 2 : 1;
  const waterActFee = acts.water ? calculatedConsentFee : 0;
  const airActFee = acts.air ? calculatedConsentFee : 0;
  const subtotal = roundToTwoDecimals(calculatedConsentFee * actMultiplier);
  const discount = applyStateDiscount(subtotal, activityType, options);

  const selectedActsList = [];
  if (acts.water) selectedActsList.push('Water Act');
  if (acts.air) selectedActsList.push('Air Act');
  const selectedActsLabel = selectedActsList.join(' & ');

  const consentFormulaText = isCte
    ? `2 × ${formatINR(annualConsentFee)} (Annual CF) = ${formatINR(calculatedConsentFee)}`
    : `${formatINR(annualConsentFee)} (Annual CF) × ${years} ${years === 1 ? 'Year' : 'Years'} = ${formatINR(calculatedConsentFee)}`;

  const fullFormulaExplanation =
    actMultiplier === 2
      ? `${consentType.shortCode} Fee (${consentFormulaText}) × 2 (Both Water & Air Acts) = ${formatINR(subtotal)}`
      : `${consentType.shortCode} Fee (${consentFormulaText}) × 1 (${selectedActsLabel}) = ${formatINR(subtotal)}`;

  return {
    valid: true,
    result: {
      inputs: {
        sector: 'aquaculture',
        activityType,
        consentTypeCode: consentType.shortCode,
        consentTypeLabel: consentType.label,
        leaseholdAreaHectares: leaseholdArea,
        areaLabel: formatArea(leaseholdArea),
        yearsApplicable: !isCte,
        years: isCte ? null : years,
        yearsLabel: isCte ? null : years === 1 ? '1 Year' : `${years} Years`,
        acts: { water: acts.water, air: acts.air },
        selectedActsLabel,
      },
      slab: { id: slab.id, label: slab.label, annualConsentFee },
      breakup: {
        annualConsentFee,
        consentTypeLabel: `${consentType.label} (${consentType.shortCode})`,
        calculatedConsentFee,
        waterActSelected: acts.water,
        waterActFee: acts.water ? waterActFee : null,
        airActSelected: acts.air,
        airActFee: acts.air ? airActFee : null,
        actMultiplier,
        subtotal,
      },
      summary: {
        consentCalculationText: consentFormulaText,
        fullFormulaExplanation,
        subtotal,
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
