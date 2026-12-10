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

  // Condition 1: Calculated Fees < Minimum CPCB Fees
  if (origCpcb < cpcbMinimumFee) {
    const enforcedCpcbFee = cpcbMinimumFee;

    // Independently check Calculated Fees < Minimum GPCB Fees
    if (origCpcb < gpcbMinimumFee) {
      return {
        applicable: true,
        originalCpcbFee: origCpcb,
        cpcbMinimumFee,
        enforcedCpcbFee,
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

    // Calculated Fees >= Minimum GPCB Fees: apply state discount to Calculated Fees
    const configuredDiscountAmount = roundToTwoDecimals((origCpcb * pct) / 100);
    const calculatedGpcbFee = roundToTwoDecimals(origCpcb - configuredDiscountAmount);
    const minimumGpcbApplied = calculatedGpcbFee < gpcbMinimumFee;
    const finalPayableFee = minimumGpcbApplied ? gpcbMinimumFee : calculatedGpcbFee;
    const effectiveDiscountAmount = minimumGpcbApplied
      ? roundToTwoDecimals(origCpcb - gpcbMinimumFee)
      : configuredDiscountAmount;

    return {
      applicable: true,
      originalCpcbFee: origCpcb,
      cpcbMinimumFee,
      enforcedCpcbFee,
      configuredDiscountPercentage: pct,
      configuredDiscountAmount,
      effectiveDiscountAmount,
      calculatedGpcbFee,
      gpcbMinimumFee,
      finalPayableFee,
      minimumCpcbApplied: true,
      minimumGpcbApplied,
      discountSkipped: false,
    };
  }

  // Condition 2: Calculated Fees >= Minimum CPCB Fees
  const configuredDiscountAmount = roundToTwoDecimals((origCpcb * pct) / 100);
  const calculatedGpcbFee = roundToTwoDecimals(origCpcb - configuredDiscountAmount);
  const minimumGpcbApplied = calculatedGpcbFee < gpcbMinimumFee;
  const finalPayableFee = minimumGpcbApplied ? gpcbMinimumFee : calculatedGpcbFee;
  const effectiveDiscountAmount = minimumGpcbApplied
    ? roundToTwoDecimals(origCpcb - gpcbMinimumFee)
    : configuredDiscountAmount;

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
    finalPayableFee,
    minimumCpcbApplied: false,
    minimumGpcbApplied,
    discountSkipped: false,
  };
}
