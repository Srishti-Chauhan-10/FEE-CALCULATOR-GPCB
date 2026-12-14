import { COFFEE_BASIC_FEE, COFFEE_PULPING_TYPES } from '../config/coffeePulpingConfig.js';
import {
  roundToTwoDecimals,
  formatINR,
  resolveConsentType,
  formatYearsCount,
} from './feeUtils.js';
import { applyStateDiscount, discountSummaryFields, discountFormatted } from './discountUtils.js';

/**
 * Coffee Pulping fee calculator (Pulping Type based). Independent of the DG Set and Aqua
 * calculators; the result has the same shape so charts, summary and PDF can be reused.
 *
 *   CF = BF x PF     (BF = Rs. 5,000 per annum, PF by type of pulping)
 *   CTE Fee = 2 x CF (years not applicable)
 *   CTO Fee = CF x Number of Years Applied For
 */

function parseCtoYears(raw) {
  let years = NaN;
  if (typeof raw === 'number') years = raw;
  else if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) years = Number(raw.trim());
  return Number.isInteger(years) && years >= 1 && years <= 99 ? years : null;
}

export function getPulpingType(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return COFFEE_PULPING_TYPES.find((t) => t.id === key || t.label.toLowerCase() === key) ?? null;
}

export function validateCoffeePulpingInput(input = {}) {
  const errors = {};

  const consentTypeObj = resolveConsentType(input.consentType);
  if (!consentTypeObj) {
    errors.consentType =
      'Please select Consent Type (Consent to Establish or Consent to Operate).';
  }

  const pulpingType = getPulpingType(input.pulpingType);
  if (!pulpingType) {
    errors.pulpingType = 'Please select the Type of Pulping (Wet pulping or Dry pulping).';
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
      pulpingType,
      years,
      acts: { water: waterAct, air: airAct },
    },
  };
}

export function calculateCoffeePulpingFee(input, options = {}) {
  const validation = validateCoffeePulpingInput(input);
  if (!validation.valid) return { valid: false, errors: validation.errors };

  const { activityType, consentType, pulpingType, years, acts } = validation.normalized;

  // CF = BF x PF
  const annualConsentFee = roundToTwoDecimals(COFFEE_BASIC_FEE * pulpingType.factor);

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
  const subtotal = roundToTwoDecimals(calculatedConsentFee * actMultiplier);
  const discount = applyStateDiscount(subtotal, activityType, options);

  const selectedActsList = [];
  if (acts.water) selectedActsList.push('Water Act');
  if (acts.air) selectedActsList.push('Air Act');
  const selectedActsLabel = selectedActsList.join(' & ');

  const cfFormulaText = `${formatINR(COFFEE_BASIC_FEE)} (BF) × ${pulpingType.factor.toFixed(2)} (PF) = ${formatINR(annualConsentFee)}`;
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
        sector: 'coffee',
        activityType,
        consentTypeCode: consentType.shortCode,
        consentTypeLabel: consentType.label,
        pulpingTypeId: pulpingType.id,
        pulpingTypeLabel: pulpingType.label,
        pulpingFactor: pulpingType.factor,
        yearsApplicable: !isCte,
        years: isCte ? null : years,
        yearsLabel: isCte ? null : years === 1 ? '1 Year' : `${formatYearsCount(years)} Years`,
        acts: { water: acts.water, air: acts.air },
        selectedActsLabel,
      },
      slab: { id: pulpingType.id, label: pulpingType.label, annualConsentFee },
      breakup: {
        annualConsentFee,
        pulpingTypeLabel: `${pulpingType.label} (PF ${pulpingType.factor.toFixed(2)})`,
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
        annualFeeFormulaText: cfFormulaText,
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
