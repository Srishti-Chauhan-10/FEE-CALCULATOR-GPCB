import { getMinimumFeesForSector } from '../config/minimumFeeConfig.js';
import { roundToTwoDecimals } from './feeUtils.js';

/**
 * ZIP 1 authoritative minimum-fee rule.
 * CPCB minimum is an independent floor on the gross amount; GPCB minimum is an
 * independent floor on the amount after State Discount. Neither floor is added
 * to the other, and CTO duration does not multiply either configured minimum.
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
  const original = roundToTwoDecimals(originalCpcbFee);
  const pct = Number.isFinite(configuredDiscountPercentage) ? configuredDiscountPercentage : 0;
  // ZIP 1 rounds State Discount to whole rupees using half-up rounding.
  const configuredDiscountAmount = Math.floor((original * pct) / 100 + 0.5);
  const calculatedGpcbFee = roundToTwoDecimals(original - configuredDiscountAmount);

  if (!minInfo.applicable) {
    return {
      applicable: false,
      originalCpcbFee: original,
      cpcbMinimumFee: null,
      enforcedCpcbFee: original,
      configuredDiscountPercentage: pct,
      configuredDiscountAmount,
      effectiveDiscountAmount: configuredDiscountAmount,
      calculatedGpcbFee,
      gpcbMinimumFee: null,
      finalPayableFee: calculatedGpcbFee,
      minimumCpcbApplied: false,
      minimumGpcbApplied: false,
      discountSkipped: false,
    };
  }

  const { cpcbMinimumFee, gpcbMinimumFee } = minInfo;
  const minimumCpcbApplied = original < cpcbMinimumFee;
  const minimumGpcbApplied = calculatedGpcbFee < gpcbMinimumFee;

  return {
    applicable: true,
    originalCpcbFee: original,
    cpcbMinimumFee,
    enforcedCpcbFee: Math.max(original, cpcbMinimumFee),
    configuredDiscountPercentage: pct,
    configuredDiscountAmount,
    effectiveDiscountAmount: configuredDiscountAmount,
    calculatedGpcbFee,
    gpcbMinimumFee,
    finalPayableFee: Math.max(calculatedGpcbFee, gpcbMinimumFee),
    minimumCpcbApplied,
    minimumGpcbApplied,
    discountSkipped: false,
  };
}
