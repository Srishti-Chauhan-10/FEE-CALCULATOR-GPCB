/**
 * Coffee Pulping sector configuration (Pulping Type based).
 * Kept separate from the DG Set (KVA) and Aqua Culture (hectare) configurations.
 *
 * CF = BF x PF          (annual consent fee, irrespective of capacity of operation)
 * CTE Fee = 2 x CF      (years not applicable)
 * CTO Fee = CF x Number of Years Applied For
 */
export const COFFEE_PULPING_ACTIVITY = 'Coffee Pulping Activities';

/** BF: Basic Fee in Rs. per annum (under Water Act & Air Act). */
export const COFFEE_BASIC_FEE = 5000;

/** PF: Pulping Factor per type of pulping. Edit the factors here when the table changes. */
export const COFFEE_PULPING_TYPES = [
  { id: 'wet', label: 'Wet pulping', factor: 1.25 },
  { id: 'dry', label: 'Dry pulping', factor: 1.0 },
];

export function getPublicCoffeePulpingConfig() {
  return {
    activityType: COFFEE_PULPING_ACTIVITY,
    basicFee: COFFEE_BASIC_FEE,
    pulpingTypes: COFFEE_PULPING_TYPES.map(({ id, label, factor }) => ({
      id,
      label,
      factor,
      annualFee: COFFEE_BASIC_FEE * factor,
    })),
  };
}
