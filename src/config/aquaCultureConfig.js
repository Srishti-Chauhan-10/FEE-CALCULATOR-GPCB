/**
 * Aqua Culture sector configuration (Leasehold Area based).
 * Kept completely separate from the DG Set (KVA based) configuration.
 * Source: GPCB notification - Aqua Culture annual consent fee structure.
 */

/**
 * The Aqua Culture sector is NOT a separate dropdown entry: it is the existing
 * "Aqua Culture Activities" option (one of the six sectors). This is the single
 * source of truth for that exact name.
 */
export const AQUA_CULTURE_ACTIVITY = 'Aqua Culture Activities';

/**
 * UNCONFIRMED: the notification shows a dash ("–") for "Up to 5 hectares".
 * It is deliberately NOT treated as zero. While this is `null`, any leasehold area
 * up to 5 ha returns a "pending confirmation" response and no fee is calculated.
 * Once GPCB confirms the amount, set it here (e.g. 0 or an amount) and nothing else changes.
 */
export const AQUA_UP_TO_5_HA_ANNUAL_FEE = null;

/** CTO "Number of Years" accepts whole numbers in this inclusive range. */
export const AQUA_CTO_MIN_YEARS = 0;
export const AQUA_CTO_MAX_YEARS = 99;

/**
 * Annual Consent Fee by Leasehold Area (hectares). The slab is chosen automatically.
 * Boundaries: upper limits are inclusive (5 ha is "Up to 5", 25 ha is in "Above 5 to 25",
 * 100 ha is in "Above 25 to 100"; "More than 100" starts strictly above 100).
 */
export const AQUA_CULTURE_FEE_SLABS = [
  {
    id: 'upto_5_ha',
    label: 'Up to 5 hectares',
    annualFee: AQUA_UP_TO_5_HA_ANNUAL_FEE,
    matches: (ha) => ha > 0 && ha <= 5,
  },
  {
    id: 'above_5_to_25_ha',
    label: 'Above 5 to 25 hectares',
    annualFee: 5000,
    matches: (ha) => ha > 5 && ha <= 25,
  },
  {
    id: 'above_25_to_100_ha',
    label: 'Above 25 to 100 hectares',
    annualFee: 25000,
    matches: (ha) => ha > 25 && ha <= 100,
  },
  {
    id: 'above_100_ha',
    label: 'More than 100 hectares',
    annualFee: 100000,
    matches: (ha) => ha > 100,
  },
];

export function getPublicAquaCultureConfig() {
  return {
    activityType: AQUA_CULTURE_ACTIVITY,
    ctoMinYears: AQUA_CTO_MIN_YEARS,
    ctoMaxYears: AQUA_CTO_MAX_YEARS,
    slabs: AQUA_CULTURE_FEE_SLABS.map(({ id, label, annualFee }) => ({
      id,
      label,
      annualFee, // null = not confirmed in the notification
    })),
  };
}
