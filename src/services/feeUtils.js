import { CONSENT_TYPES } from '../config/calculatorConfig.js';

/** Sector-neutral helpers shared by the DG Set and Aqua Culture calculators. */

/**
 * Rounds a number to at most two decimal places using half-away-from-zero precision.
 * @param {number} value
 * @returns {number}
 */
export function roundToTwoDecimals(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Formats a numeric amount in Indian Rupees (INR) with proper Indian digit grouping.
 * Displays decimals only when non-zero, rounded to two decimal places.
 * @param {number} amount
 * @returns {string}
 */
export function formatINR(amount) {
  const rounded = roundToTwoDecimals(Number(amount) || 0);
  const hasDecimals = Math.abs(rounded % 1) > 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

/**
 * Resolves a consent type input (short code or exact label) to its canonical config entry.
 * @param {string} rawConsentType
 * @returns {{ value: string, label: string, shortCode: string } | null}
 */
export function resolveConsentType(rawConsentType) {
  if (typeof rawConsentType !== 'string') return null;
  const trimmed = rawConsentType.trim();
  return (
    CONSENT_TYPES.find(
      (ct) => ct.value === trimmed || ct.label === trimmed
    ) ?? null
  );
}

/**
 * Formats a whole number of years with Indian digit grouping (exact digits, no exponent).
 * @param {number} years
 * @returns {string}
 */
export function formatYearsCount(years) {
  return new Intl.NumberFormat('en-IN').format(BigInt(years));
}
