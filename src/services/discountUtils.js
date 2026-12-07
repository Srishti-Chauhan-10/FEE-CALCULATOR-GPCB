import { roundToTwoDecimals, formatINR } from './feeUtils.js';
import { getDiscountPercent } from './discountStore.js';

/** "0%", "12.5%" - at most two decimals, no trailing zeros. */
export function formatPercent(percent) {
  return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(percent)}%`;
}

/**
 * Applies the sector's State Discount to a subtotal.
 * options.discountPercent overrides the stored value (used by tests / callers that already know it).
 */
export function applyStateDiscount(subtotal, activityType, options = {}) {
  const percent =
    typeof options.discountPercent === 'number'
      ? options.discountPercent
      : getDiscountPercent(activityType);
  const discountAmount = roundToTwoDecimals((subtotal * percent) / 100);
  const finalPayableFee = roundToTwoDecimals(subtotal - discountAmount);
  return { percent, percentLabel: formatPercent(percent), discountAmount, finalPayableFee };
}

/** Fields every calculator adds to `summary` for the State Discount. */
export function discountSummaryFields(subtotal, fullFormulaExplanation, discount) {
  return {
    stateDiscountPercent: discount.percent,
    stateDiscountLabel: discount.percentLabel,
    discountAmount: discount.discountAmount,
    finalPayableFee: discount.finalPayableFee,
    // Final Payable After State Discount = Payable Fees - Deducted Price
    finalExplanation: `Payable Fees ${formatINR(subtotal)} − Deducted Price after State Discount (${discount.percentLabel}) ${formatINR(discount.discountAmount)} = ${formatINR(discount.finalPayableFee)}`,
  };
}

/** Display strings for the `summary.formatted` object. */
export function discountFormatted(discount) {
  return {
    stateDiscount: discount.percentLabel,
    discountAmount: formatINR(discount.discountAmount),
    finalPayableFee: formatINR(discount.finalPayableFee),
  };
}
