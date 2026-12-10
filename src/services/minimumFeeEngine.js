import { getMinimumFeesForSector } from '../config/minimumFeeConfig.js';
import { roundToTwoDecimals } from './feeUtils.js';

/**
 * Centralized CPCB & GPCB Minimum Fee Enforcement Engine.
 *
 * Priority Rules:
 * 1. If originalCpcbFee < cpcbMinimumFee:
 *    - enforcedCpcbFee = cpcbMinimumFee
 *    - discountSkipped = true, effectiveDiscountAmount = 0
 *    - finalPayableFee = cpcbMinimumFee
 *    - minimumCpcbApplied = true, minimumGpcbApplied = false
 * 2. Else (originalCpcbFee >= cpcbMinimumFee):
 *    - enforcedCpcbFee = originalCpcbFee
 *    - Apply configuredDiscountPercentage -> calculatedGpcbFee
 *    - If calculatedGpcbFee < gpcbMinimumFee:
 *        finalPayableFee = gpcbMinimumFee
 *        effectiveDiscountAmount = roundToTwoDecimals(enforcedCpcbFee - gpcbMinimumFee)
 *        minimumGpcbApplied = true
 *      Else:
 *        finalPayableFee = calculatedGpcbFee
 *        effectiveDiscountAmount = configuredDiscountAmount
 */
export function enforceMinimumFees({
  activityType,
  consentTypeCode,
  category = 'green',
  years = 1,
  originalCpcbFee,
  configuredDiscountPercentage = 0,
}) {
  const minInfo = getMinimumFeesForSector({ activityType, consentTypeCode, category, years });
  const origCpcb = roundToTwoDecimals(originalCpcbFee);
  const pct = Number.isFinite(configuredDiscountPercentage) ? configuredDiscountPercentage : 0;

  if (!minInfo.applicable) {
    const configuredDiscountAmount = roundToTwoDecimals((origCpcb * pct) / 100);
    const finalPayableFee = roundToTwoDecimals(origCpcb - configuredDiscountAmount);
    return {
      applicable: false,
      originalCpcbFee: origCpcb,
      cpcbMinimumFee: null,
      enforcedCpcbFee: origCpcb,
      configuredDiscountPercentage: pct,
      configuredDiscountAmount,
      effectiveDiscountAmount: configuredDiscountAmount,
      calculatedGpcbFee: finalPayableFee,
      gpcbMinimumFee: null,
      finalPayableFee,
      minimumCpcbApplied: false,
      minimumGpcbApplied: false,
      discountSkipped: false,
    };
  }

  const { cpcbMinimumFee, gpcbMinimumFee } = minInfo;

  // Total Payable CPCB Fees: max(originalCpcbFee, cpcbMinimumFee)
  const minimumCpcbApplied = origCpcb < cpcbMinimumFee;
  const enforcedCpcbFee = minimumCpcbApplied ? cpcbMinimumFee : origCpcb;

  // Discount % is applied on Total Fees Before Discount (enforcedCpcbFee)
  const configuredDiscountAmount = roundToTwoDecimals((enforcedCpcbFee * pct) / 100);
  const calculatedGpcbFee = roundToTwoDecimals(enforcedCpcbFee - configuredDiscountAmount);

  // Total Payable GPCB Fees: max(calculatedGpcbFee, gpcbMinimumFee)
  const minimumGpcbApplied = calculatedGpcbFee < gpcbMinimumFee;
  const finalPayableFee = minimumGpcbApplied ? gpcbMinimumFee : calculatedGpcbFee;

  return {
    applicable: true,
    originalCpcbFee: origCpcb,
    cpcbMinimumFee,
    enforcedCpcbFee,
    configuredDiscountPercentage: pct,
    configuredDiscountAmount,
    effectiveDiscountAmount: configuredDiscountAmount,
    calculatedGpcbFee,
    gpcbMinimumFee,
    finalPayableFee,
    minimumCpcbApplied,
    minimumGpcbApplied,
    discountSkipped: false,
  };
}
