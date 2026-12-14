import {
  ACTIVITY_TYPES,
  DG_SET_FEE_SLABS,
} from '../config/calculatorConfig.js';
import { AQUA_CULTURE_ACTIVITY } from '../config/aquaCultureConfig.js';
import {
  roundToTwoDecimals,
  formatINR,
  resolveConsentType,
  formatYearsCount,
} from './feeUtils.js';
import { calculateAquaCultureFee } from './aquaCultureFeeCalculator.js';
import { calculateCoffeePulpingFee } from './coffeePulpingFeeCalculator.js';
import { COFFEE_PULPING_ACTIVITY } from '../config/coffeePulpingConfig.js';
import { calculateMiningFee } from './miningFeeCalculator.js';
import { MINING_ACTIVITY } from '../config/miningConfig.js';
import { calculateIndustryFee } from './industryFeeCalculator.js';
import { INDUSTRY_ACTIVITY } from '../config/industryConfig.js';
import { calculateLocalBodiesFee } from './localBodiesFeeCalculator.js';
import { LOCAL_BODIES_ACTIVITY } from '../config/localBodiesConfig.js';
import { applyStateDiscount, discountSummaryFields, discountFormatted } from './discountUtils.js';

// Re-exported so existing imports from this module keep working.
export { roundToTwoDecimals, formatINR, resolveConsentType };

/**
 * Parses "Number of Years Applied For": a whole number between 1 and 99.
 * Accepts integer numbers or plain digit strings; rejects decimals, signs, exponents, blanks.
 * @param {unknown} rawYears
 * @returns {number | null} the whole number of years, or null when invalid
 */
export function parseWholeYears(rawYears) {
  let parsed = NaN;
  if (typeof rawYears === 'number') {
    parsed = rawYears;
  } else if (typeof rawYears === 'string' && /^\d+$/.test(rawYears.trim())) {
    parsed = Number(rawYears.trim());
  }
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 99 ? parsed : null;
}

/**
 * Determines the Annual Consent Fee (CF) slab for a given DG set rating in KVA.
 * @param {number} ratingKva
 * @returns {{ id: string, label: string, annualFee: number }}
 */
export function getDgSetAnnualFeeSlab(ratingKva) {
  const slab = DG_SET_FEE_SLABS.find((entry) => entry.matches(ratingKva));
  if (!slab) {
    throw new Error(`Invalid DG set rating: ${ratingKva}`);
  }
  return {
    id: slab.id,
    label: slab.label,
    annualFee: slab.annualFee,
  };
}

/**
 * Validates raw calculator inputs and returns normalized values or field-specific errors.
 * @param {object} input
 * @returns {{ valid: boolean, errors: Record<string, string>, normalized?: object }}
 */
export function validateCalculatorInput(input = {}) {
  const errors = {};

  // 1. Type of Activity
  const activityType =
    typeof input.activityType === 'string' ? input.activityType.trim() : '';
  if (!activityType || !ACTIVITY_TYPES.includes(activityType)) {
    errors.activityType = 'Please select a valid Type of Activity.';
  }

  // 2. Consent Type
  const consentTypeObj = resolveConsentType(input.consentType);
  if (!consentTypeObj) {
    errors.consentType =
      'Please select Consent Type (Consent to Establish or Consent to Operate).';
  }

  // 3. Rating of D.G. Set (KVA)
  const rawRating = input.dgRatingKva;
  let parsedRating = NaN;
  if (typeof rawRating === 'number') {
    parsedRating = rawRating;
  } else if (typeof rawRating === 'string' && rawRating.trim() !== '') {
    const cleaned = rawRating.trim();
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
      parsedRating = Number(cleaned);
    }
  }

  if (!Number.isFinite(parsedRating) || parsedRating <= 0) {
    errors.dgRatingKva =
      'Please enter a valid positive numeric DG Set rating in KVA (greater than 0).';
  }

  // 4. Number of Years Applied For
  // Mandatory only for consent types that use it (CTO). CTE ignores the field entirely.
  // While no valid consent type is chosen the field is still treated as required.
  const yearsRequired = consentTypeObj ? consentTypeObj.requiresYears : true;
  let parsedYears = null;
  if (yearsRequired) {
    parsedYears = parseWholeYears(input.years);
    if (parsedYears === null) {
      errors.years =
        'Please enter the Number of Years Applied For as a whole number between 1 and 99.';
    }
  }

  // 5. Consent Required Under (Acts)
  const waterAct = Boolean(input.acts?.water);
  const airAct = Boolean(input.acts?.air);
  if (!waterAct && !airAct) {
    errors.acts =
      'Please select at least one Act (Water Act, Air Act, or both).';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    normalized: {
      activityType,
      consentType: consentTypeObj,
      dgRatingKva: roundToTwoDecimals(parsedRating),
      years: parsedYears,
      acts: {
        water: waterAct,
        air: airAct,
      },
    },
  };
}

/**
 * Calculates the GPCB DG-Set Consent Fee and produces a complete Fee Breakup & Summary.
 * @param {object} input
 * @returns {{
 *   valid: boolean,
 *   errors?: Record<string, string>,
 *   result?: object
 * }}
 */
export function calculateDgSetConsentFee(input, options = {}) {
  const validation = validateCalculatorInput(input);
  if (!validation.valid) {
    return {
      valid: false,
      errors: validation.errors,
    };
  }

  const { activityType, consentType, dgRatingKva, years, acts } =
    validation.normalized;
  const yearsApplicable = consentType.requiresYears;

  const slab = getDgSetAnnualFeeSlab(dgRatingKva);
  const annualConsentFee = roundToTwoDecimals(slab.annualFee);

  // CTE: 2 × CF (years not applicable); CTO: CF × Number of Years Applied For
  const isCte = consentType.value === 'CTE';
  const calculatedConsentFee = roundToTwoDecimals(
    isCte ? 2 * annualConsentFee : annualConsentFee * years
  );
  if (!Number.isFinite(calculatedConsentFee)) {
    return {
      valid: false,
      errors: {
        years: 'The Number of Years Applied For is too large to calculate a fee.',
      },
    };
  }

  // Act multiplier: 1 for single act, 2 for both Water & Air Acts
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
    : `${formatINR(annualConsentFee)} (Annual CF) × ${formatYearsCount(years)} ${years === 1 ? 'Year' : 'Years'} = ${formatINR(calculatedConsentFee)}`;

  const fullFormulaExplanation =
    actMultiplier === 2
      ? `${consentType.shortCode} Fee (${consentFormulaText}) × 2 (Both Water & Air Acts) = ${formatINR(subtotal)}`
      : `${consentType.shortCode} Fee (${consentFormulaText}) × 1 (${selectedActsLabel}) = ${formatINR(subtotal)}`;

  return {
    valid: true,
    result: {
      inputs: {
        activityType,
        consentTypeCode: consentType.shortCode,
        consentTypeLabel: consentType.label,
        dgRatingKva,
        yearsApplicable,
        years: yearsApplicable ? years : null,
        yearsLabel: yearsApplicable
          ? years === 1
            ? '1 Year'
            : `${formatYearsCount(years)} Years`
          : null,
        acts: {
          water: acts.water,
          air: acts.air,
        },
        selectedActsLabel,
      },
      slab: {
        id: slab.id,
        label: slab.label,
        annualConsentFee,
      },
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

/**
 * Entry point used by the API. Routes by sector (Type of Activity):
 *  - "Aqua Culture Activities" -> Leasehold Area based calculator (aquaCultureFeeCalculator.js)
 *  - "Coffee Pulping Activities" -> Pulping Type based calculator (coffeePulpingFeeCalculator.js)
 *  - "Mining Projects"        -> Mineral x Area x Capacity x Type of Mining calculator (miningFeeCalculator.js)
 *  - every other activity    -> existing KVA based DG Set calculator (unchanged)
 * @param {object} input
 */
export function calculateConsentFee(input, options = {}) {
  const activity = typeof input?.activityType === 'string' ? input.activityType.trim() : '';
  if (activity === AQUA_CULTURE_ACTIVITY) {
    return calculateAquaCultureFee(input, options);
  }
  if (activity === COFFEE_PULPING_ACTIVITY) {
    return calculateCoffeePulpingFee(input, options);
  }
  if (activity === MINING_ACTIVITY) {
    return calculateMiningFee(input, options);
  }
  if (activity === INDUSTRY_ACTIVITY) {
    return calculateIndustryFee(input, options);
  }
  if (activity === LOCAL_BODIES_ACTIVITY) {
    return calculateLocalBodiesFee(input, options);
  }
  return calculateDgSetConsentFee(input, options);
}
