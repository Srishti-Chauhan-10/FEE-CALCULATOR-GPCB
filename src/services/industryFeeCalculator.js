import {
  INDUSTRY_ACTIVITY,
  INDUSTRY_CATEGORIES,
  INDUSTRY_SLABS,
} from '../config/industryConfig.js';
import {
  roundToTwoDecimals,
  formatINR,
  resolveConsentType,
  formatYearsCount,
} from './feeUtils.js';
import { applyStateDiscount, discountSummaryFields, discountFormatted } from './discountUtils.js';
import { enforceMinimumFees } from './minimumFeeEngine.js';

export function calculateIndustryProgressiveCF(ciRs, pif, categoryId = 'green') {
  let baseFee = 0;
  for (const slab of INDUSTRY_SLABS) {
    if (ciRs < slab.maxRs || slab.maxRs === Infinity) {
      const diff = ciRs - slab.minRs;
      let cf = roundToTwoDecimals(baseFee + diff * slab.sf * pif);
      // ZIP 1 authoritative first-slab annual fee floor by industry category.
      if (slab.id === 'lt_1_cr') {
        const minimumAnnual = { green: 5000, orange: 7500, red: 10000 }[categoryId];
        cf = Math.max(cf, minimumAnnual);
      }
      return { cf, slab, baseFee };
    }
    baseFee += (slab.maxRs - slab.minRs) * slab.sf * pif;
  }
  const last = INDUSTRY_SLABS[INDUSTRY_SLABS.length - 1];
  return { cf: roundToTwoDecimals(baseFee), slab: last, baseFee };
}

export function calculateIndustryFee(input = {}, options = {}) {
  const errors = {};
  const consentTypeObj = resolveConsentType(input.consentType);
  if (!consentTypeObj) {
    errors.consentType = 'Please select Consent Type (Consent to Establish or Consent to Operate).';
  }

  const rawCi = input.capitalInvestmentRs;
  const ciRs = typeof rawCi === 'number' ? rawCi : Number(String(rawCi ?? '').trim());
  if (!Number.isFinite(ciRs) || ciRs <= 0) {
    errors.capitalInvestmentRs = 'Please enter a valid positive Capital Investment in Rs.';
  }

  const catId = typeof input.industryCategory === 'string' ? input.industryCategory.trim().toLowerCase() : '';
  const category = INDUSTRY_CATEGORIES.find((c) => c.id === catId);
  if (!category) {
    errors.industryCategory = 'Please select Category of Industry (Green, Orange, or Red).';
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

  const { cf: annualConsentFee, slab } = calculateIndustryProgressiveCF(ciRs, category.pif, category.id);
  const ciLakhs = roundToTwoDecimals(ciRs / 100000);

  const isCte = consentTypeObj.shortCode === 'CTE';
  const calculatedConsentFee = isCte
    ? roundToTwoDecimals(2 * annualConsentFee)
    : roundToTwoDecimals(annualConsentFee * parsedYears);

  const actMultiplier = (waterAct ? 1 : 0) + (airAct ? 1 : 0);
  const waterActFee = waterAct ? calculatedConsentFee : null;
  const airActFee = airAct ? calculatedConsentFee : null;
  const rawSubtotal = roundToTwoDecimals(calculatedConsentFee * actMultiplier);
  const pdfDiscountPercent = isCte ? slab.cteDiscount[category.id] : slab.ccaDiscount[category.id];
  const discountPercent = Number.isFinite(options.discountPercent)
    ? options.discountPercent
    : pdfDiscountPercent;

  const minResult = enforceMinimumFees({
    activityType: INDUSTRY_ACTIVITY,
    consentTypeCode: consentTypeObj.shortCode,
    category: category.id,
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

  const selectedActsLabel = waterAct && airAct ? 'Water Act & Air Act' : waterAct ? 'Water Act' : 'Air Act';
  const yearsText = isCte ? null : formatYearsCount(parsedYears);

  const consentCalculationText = isCte
    ? `2 × ${formatINR(annualConsentFee)} (Annual CF) = ${formatINR(calculatedConsentFee)}`
    : `${formatINR(annualConsentFee)} (Annual CF) × ${yearsText} = ${formatINR(calculatedConsentFee)}`;

  return {
    valid: true,
    result: {
      inputs: {
        sector: 'industry',
        activityType: INDUSTRY_ACTIVITY,
        consentTypeCode: consentTypeObj.shortCode,
        consentTypeLabel: consentTypeObj.label,
        capitalInvestmentRs: ciRs,
        capitalInvestmentLakhs: ciLakhs,
        industryCategoryId: category.id,
        industryCategoryLabel: category.label,
        pif: category.pif,
        yearsApplicable: !isCte,
        years: isCte ? null : parsedYears,
        yearsLabel: yearsText,
        acts: { water: waterAct, air: airAct },
        selectedActsLabel,
      },
      slab: {
        id: slab.id,
        label: slab.label,
        sf: slab.sf,
        annualConsentFee,
      },
      breakup: {
        annualConsentFee,
        consentTypeLabel: `${consentTypeObj.label} (${consentTypeObj.shortCode})`,
        calculatedConsentFee,
        waterActSelected: waterAct,
        waterActFee,
        airActSelected: airAct,
        airActFee,
        actMultiplier,
        subtotal,
      },
      summary: {
        consentCalculationText,
        fullFormulaExplanation: `${consentTypeObj.shortCode} Fee (${consentCalculationText}) × ${actMultiplier} (${selectedActsLabel}) = ${formatINR(subtotal)}`,
        subtotal,
        ...minResult,
        minCpcbFee: minResult.cpcbMinimumFee,
        minGpcbFee: minResult.gpcbMinimumFee,
        ...discountSummaryFields(
          subtotal,
          `${consentTypeObj.shortCode} Fee (${consentCalculationText}) × ${actMultiplier} (${selectedActsLabel}) = ${formatINR(subtotal)}`,
          discount
        ),
        formatted: {
          annualConsentFee: formatINR(annualConsentFee),
          calculatedConsentFee: formatINR(calculatedConsentFee),
          waterActFee: waterActFee !== null ? formatINR(waterActFee) : null,
          airActFee: airActFee !== null ? formatINR(airActFee) : null,
          subtotal: formatINR(subtotal),
          ...discountFormatted(discount),
        },
      },
    },
  };
}
