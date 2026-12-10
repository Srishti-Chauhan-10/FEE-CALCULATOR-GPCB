import {
  LOCAL_BODIES_ACTIVITY,
  LAND_OWNERSHIP_TYPES,
  LOCAL_BODY_PROJECT_TYPES,
  STP_KLD_SLABS,
} from '../config/localBodiesConfig.js';
import {
  roundToTwoDecimals,
  formatINR,
  resolveConsentType,
  formatYearsCount,
} from './feeUtils.js';
import { applyStateDiscount, discountSummaryFields, discountFormatted } from './discountUtils.js';
import { enforceMinimumFees } from './minimumFeeEngine.js';
import { INDUSTRY_SLABS } from '../config/industryConfig.js';

export function calculateLocalBodiesFee(input = {}, options = {}) {
  const errors = {};
  const consentTypeObj = resolveConsentType(input.consentType);
  if (!consentTypeObj) {
    errors.consentType = 'Please select Consent Type (Consent to Establish or Consent to Operate).';
  }

  const landId = typeof input.landOwnership === 'string' ? input.landOwnership.trim().toLowerCase() : '';
  const landObj = LAND_OWNERSHIP_TYPES.find((l) => l.id === landId);
  if (!landObj) {
    errors.landOwnership = 'Please select Land Ownership Type (Owned or Leased).';
  }

  const projId = typeof input.projectType === 'string' ? input.projectType.trim().toLowerCase() : '';
  const projObj = LOCAL_BODY_PROJECT_TYPES.find((p) => p.id === projId);
  if (!projObj) {
    errors.projectType = 'Please select Type of Project.';
  }

  const rawKld = input.sewageKld;
  const sewageKld = typeof rawKld === 'number' ? rawKld : Number(String(rawKld ?? '').trim());
  if (!Number.isFinite(sewageKld) || sewageKld <= 0) {
    errors.sewageKld = 'Please enter a valid positive Sewage Generated / Handled (in KLD).';
  }

  const yearsRequired = consentTypeObj ? consentTypeObj.requiresYears : true;
  let parsedYears = null;
  if (yearsRequired) {
    const rawY = input.years;
    const y = typeof rawY === 'number' ? rawY : Number(String(rawY ?? '').trim());
    if (!Number.isInteger(y) || y <= 0) {
      errors.years = 'Please enter the Number of Years Applied For as a whole number greater than 0.';
    } else {
      parsedYears = y;
    }
  }

  const waterAct = Boolean(input.acts?.water);
  const airAct = Boolean(input.acts?.air);
  if (!waterAct && !airAct) {
    errors.acts = 'Please select at least one Act (Water Act, Air Act, or both).';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const slab = STP_KLD_SLABS.find((s) => s.matches(sewageKld));
  const bothActs = waterAct && airAct;
  const annualConsentFee = bothActs
    ? slab.bothActs[projObj.id]
    : slab.singleAct[projObj.id];

  const isCte = consentTypeObj.shortCode === 'CTE';
  const rawSubtotal = isCte
    ? roundToTwoDecimals(2 * annualConsentFee)
    : roundToTwoDecimals(annualConsentFee * parsedYears);

  const defaultDiscount = isCte
    ? (INDUSTRY_SLABS[0]?.cteDiscount?.green ?? 52.6)
    : slab.discount[projObj.id];
  const discountPercent = Number.isFinite(options.discountPercent)
    ? options.discountPercent
    : defaultDiscount;

  const minResult = enforceMinimumFees({
    activityType: LOCAL_BODIES_ACTIVITY,
    consentTypeCode: consentTypeObj.shortCode,
    category: 'green',
    years: parsedYears || 1,
    originalCpcbFee: rawSubtotal,
    configuredDiscountPercentage: discountPercent,
  });

  const subtotal = minResult.enforcedCpcbFee;
  const discount = {
    percent: minResult.discountSkipped ? 0 : minResult.configuredDiscountPercentage,
    percentLabel: minResult.discountSkipped ? '0% (Skipped)' : `${minResult.configuredDiscountPercentage}%`,
    discountAmount: minResult.effectiveDiscountAmount,
    finalPayableFee: minResult.finalPayableFee,
  };

  const selectedActsLabel = bothActs ? 'Water Act & Air Act' : waterAct ? 'Water Act' : 'Air Act';
  const yearsText = isCte ? null : formatYearsCount(parsedYears);
  const consentCalculationText = isCte
    ? `2 × ${formatINR(annualConsentFee)} (Annual CF) = ${formatINR(subtotal)}`
    : `${formatINR(annualConsentFee)} (Annual CF) × ${yearsText} = ${formatINR(subtotal)}`;

  return {
    valid: true,
    result: {
      inputs: {
        sector: 'local_bodies',
        activityType: LOCAL_BODIES_ACTIVITY,
        consentTypeCode: consentTypeObj.shortCode,
        consentTypeLabel: consentTypeObj.label,
        landOwnershipId: landObj.id,
        landOwnershipLabel: landObj.label,
        projectTypeId: projObj.id,
        projectTypeLabel: projObj.label,
        sewageKld,
        yearsApplicable: !isCte,
        years: isCte ? null : parsedYears,
        yearsLabel: yearsText,
        acts: { water: waterAct, air: airAct },
        selectedActsLabel,
      },
      slab: {
        id: slab.id,
        label: slab.label,
        annualConsentFee,
      },
      breakup: {
        annualConsentFee,
        consentTypeLabel: `${consentTypeObj.label} (${consentTypeObj.shortCode})`,
        calculatedConsentFee: subtotal,
        waterActSelected: waterAct,
        waterActFee: waterAct ? (bothActs ? subtotal / 2 : subtotal) : null,
        airActSelected: airAct,
        airActFee: airAct ? (bothActs ? subtotal / 2 : subtotal) : null,
        actMultiplier: bothActs ? 2 : 1,
        subtotal,
      },
      summary: {
        consentCalculationText,
        fullFormulaExplanation: `${consentTypeObj.shortCode} Fee (${consentCalculationText}) [${selectedActsLabel}] = ${formatINR(subtotal)}`,
        subtotal,
        ...minResult,
        minCpcbFee: minResult.cpcbMinimumFee,
        minGpcbFee: minResult.gpcbMinimumFee,
        ...discountSummaryFields(
          subtotal,
          `${consentTypeObj.shortCode} Fee (${consentCalculationText}) [${selectedActsLabel}] = ${formatINR(subtotal)}`,
          discount
        ),
        formatted: {
          annualConsentFee: formatINR(annualConsentFee),
          calculatedConsentFee: formatINR(subtotal),
          waterActFee: waterAct ? formatINR(bothActs ? subtotal / 2 : subtotal) : null,
          airActFee: airAct ? formatINR(bothActs ? subtotal / 2 : subtotal) : null,
          subtotal: formatINR(subtotal),
          ...discountFormatted(discount),
        },
      },
    },
  };
}
