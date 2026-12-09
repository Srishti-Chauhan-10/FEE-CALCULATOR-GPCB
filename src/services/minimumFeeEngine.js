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

  // STEP A: CPCB Minimum Check -> Total Fees Before Discount = cpcbMinimumFee, Final Payable = gpcbMinimumFee
  if (origCpcb < cpcbMinimumFee) {
    return {
      applicable: true,
      originalCpcbFee: origCpcb,
      cpcbMinimumFee,
      enforcedCpcbFee: cpcbMinimumFee,
      configuredDiscountPercentage: pct,
      configuredDiscountAmount: 0,
      effectiveDiscountAmount: 0,
      calculatedGpcbFee: gpcbMinimumFee,
      gpcbMinimumFee,
      finalPayableFee: gpcbMinimumFee,
      minimumCpcbApplied: true,
      minimumGpcbApplied: true,
      discountSkipped: true,
    };
  }

  // STEP B: Apply State Discount & Check GPCB Minimum
  const configuredDiscountAmount = roundToTwoDecimals((origCpcb * pct) / 100);
  const calculatedGpcbFee = roundToTwoDecimals(origCpcb - configuredDiscountAmount);

  if (calculatedGpcbFee < gpcbMinimumFee) {
    const effectiveDiscountAmount = roundToTwoDecimals(origCpcb - gpcbMinimumFee);
    return {
      applicable: true,
      originalCpcbFee: origCpcb,
      cpcbMinimumFee,
      enforcedCpcbFee: origCpcb,
      configuredDiscountPercentage: pct,
      configuredDiscountAmount,
      effectiveDiscountAmount,
      calculatedGpcbFee,
      gpcbMinimumFee,
      finalPayableFee: gpcbMinimumFee,
      minimumCpcbApplied: false,
      minimumGpcbApplied: true,
      discountSkipped: false,
    };
  }

  return {
    applicable: true,
    originalCpcbFee: origCpcb,
    cpcbMinimumFee,
    enforcedCpcbFee: origCpcb,
    configuredDiscountPercentage: pct,
    configuredDiscountAmount,
    effectiveDiscountAmount: configuredDiscountAmount,
    calculatedGpcbFee,
    gpcbMinimumFee,
    finalPayableFee: calculatedGpcbFee,
    minimumCpcbApplied: false,
    minimumGpcbApplied: false,
    discountSkipped: false,
  };
}
