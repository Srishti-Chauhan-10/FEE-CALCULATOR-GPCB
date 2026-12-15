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
import { calculateIndustryFee } from './industryFeeCalculator.js';

export function calculateLocalBodiesFee(input = {}, options = {}) {
  const consentTypeObj = resolveConsentType(input.consentType);
  if (consentTypeObj && consentTypeObj.shortCode === 'CTE') {
    const cteResult = calculateIndustryFee(input, options);
    if (!cteResult.valid) return cteResult;
    cteResult.result.inputs.sector = 'local_bodies';
    cteResult.result.inputs.activityType = LOCAL_BODIES_ACTIVITY;
    return cteResult;
  }

  const errors = {};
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
    if (!Number.isInteger(y) || y < 1 || y > 99) {
      errors.years = 'Please enter the Number of Years Applied For as a whole number between 1 and 99.';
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
  // ZIP 1 treats the table value as the CF for ONE selected Act.
  // Water and Air are then calculated independently; both selected means 2 × CF.
  const bothActs = waterAct && airAct;
  const annualConsentFee = slab.singleAct[projObj.id];
  const stpMinimumFee = bothActs ? slab.bothActs[projObj.id] : slab.singleAct[projObj.id];

  const isCte = consentTypeObj.shortCode === 'CTE';
  const perActFee = isCte ? roundToTwoDecimals(2 * annualConsentFee) : roundToTwoDecimals(annualConsentFee * parsedYears);
  const rawSubtotal = roundToTwoDecimals(perActFee * ((waterAct ? 1 : 0) + (airAct ? 1 : 0)));

  const cat = String(input.industryCategory || 'green').toLowerCase();
  const defaultDiscount = isCte
    ? (INDUSTRY_SLABS[0]?.cteDiscount?.[cat] ?? INDUSTRY_SLABS[0]?.cteDiscount?.green ?? 52.6)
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
    // ZIP 1's STP matrix is a fixed GPCB payable floor, independent of CTO years.
    finalPayableFee: Math.max(minResult.finalPayableFee, stpMinimumFee),
  };

  const selectedActsLabel = bothActs ? 'Water Act & Air Act' : waterAct ? 'Water Act' : 'Air Act';
  const yearsText = isCte ? null : formatYearsCount(parsedYears);
  const consentCalculationText = isCte
    ? `2 × ${formatINR(annualConsentFee)} (Annual CF) = ${formatINR(perActFee)}`
    : `${formatINR(annualConsentFee)} (Annual CF) × ${yearsText} = ${formatINR(perActFee)}`;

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
        waterActFee: waterAct ? perActFee : null,
        airActSelected: airAct,
        airActFee: airAct ? perActFee : null,
        actMultiplier: (waterAct ? 1 : 0) + (airAct ? 1 : 0),
        subtotal,
      },
      summary: {
        consentCalculationText,
        fullFormulaExplanation: `${consentTypeObj.shortCode} Fee (${consentCalculationText}) [${selectedActsLabel}] = ${formatINR(subtotal)}`,
        subtotal,
        ...minResult,
        minCpcbFee: minResult.cpcbMinimumFee,
        minGpcbFee: minResult.gpcbMinimumFee,
        stpMinimumFee,
        ...discountSummaryFields(
          subtotal,
          `${consentTypeObj.shortCode} Fee (${consentCalculationText}) [${selectedActsLabel}] = ${formatINR(subtotal)}`,
          discount
        ),
        formatted: {
          annualConsentFee: formatINR(annualConsentFee),
          calculatedConsentFee: formatINR(subtotal),
          waterActFee: waterAct ? formatINR(perActFee) : null,
          airActFee: airAct ? formatINR(perActFee) : null,
          subtotal: formatINR(subtotal),
          ...discountFormatted(discount),
        },
      },
    },
  };
}
