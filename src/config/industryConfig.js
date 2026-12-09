/**
 * Industrial Sectors configuration (Capital Investment & Category based).
 * Source: GPCB New Notification - Consent Fee for Industry & State Discount tables.
 */

export const INDUSTRY_ACTIVITY = 'Industrial Sectors';

export const INDUSTRY_CATEGORIES = [
  { id: 'green', label: 'Green', pif: 1 },
  { id: 'orange', label: 'Orange', pif: 1.5 },
  { id: 'red', label: 'Red', pif: 2 },
];

const CRORE = 10000000;

/**
 * Capital Investment (CI) slabs in Rs. with Scale Factor (SF) and State Discount (%).
 * Progressive formula:
 *   Annual Fee (CF) = Max. fee of preceding slab + ((CI - slabMin) * SF * PIF)
 */
export const INDUSTRY_SLABS = [
  {
    id: 'lt_1_cr',
    label: '< Rs. 1 Cr.',
    minRs: 0,
    maxRs: 1 * CRORE,
    sf: 0.001, // 0.100%
    ccaDiscount: { green: 60.5, orange: 63.0, red: 65.0 },
    cteDiscount: { green: 52.6, orange: 68.4, red: 76.3 },
  },
  {
    id: '1_to_10_cr',
    label: 'Rs. 1 Cr. to < Rs. 10 Cr.',
    minRs: 1 * CRORE,
    maxRs: 10 * CRORE,
    sf: 0.0008, // 0.080%
    ccaDiscount: { green: 94.6, orange: 94.1, red: 93.0 },
    cteDiscount: { green: 74.9, orange: 83.3, red: 87.4 },
  },
  {
    id: '10_to_50_cr',
    label: 'Rs. 10 Cr. to < Rs. 50 Cr.',
    minRs: 10 * CRORE,
    maxRs: 50 * CRORE,
    sf: 0.0006, // 0.060%
    ccaDiscount: { green: 96.1, orange: 95.9, red: 94.1 },
    cteDiscount: { green: 85.2, orange: 90.1, red: 92.6 },
  },
  {
    id: '50_to_250_cr',
    label: 'Rs. 50 Cr. to < Rs. 250 Cr.',
    minRs: 50 * CRORE,
    maxRs: 250 * CRORE,
    sf: 0.0004, // 0.040%
    ccaDiscount: { green: 98.4, orange: 97.6, red: 96.7 },
    cteDiscount: { green: 91.5, orange: 94.3, red: 95.7 },
  },
  {
    id: '250_to_500_cr',
    label: 'Rs. 250 Cr. to < Rs. 500 Cr.',
    minRs: 250 * CRORE,
    maxRs: 500 * CRORE,
    sf: 0.0003, // 0.030%
    ccaDiscount: { green: 98.7, orange: 97.9, red: 97.8 },
    cteDiscount: { green: 91.5, orange: 94.3, red: 95.7 },
  },
  {
    id: '500_to_1000_cr',
    label: 'Rs. 500 Cr. to < Rs. 1000 Cr.',
    minRs: 500 * CRORE,
    maxRs: 1000 * CRORE,
    sf: 0.0002, // 0.020%
    ccaDiscount: { green: 99.0, orange: 98.5, red: 97.7 },
    cteDiscount: { green: 92.3, orange: 94.8, red: 96.1 },
  },
  {
    id: 'gt_1000_cr',
    label: '> Rs. 1000 Cr.',
    minRs: 1000 * CRORE,
    maxRs: Infinity,
    sf: 0.0001, // 0.010%
    ccaDiscount: { green: 99.0, orange: 98.8, red: 97.8 },
    cteDiscount: { green: 91.8, orange: 94.5, red: 95.9 },
  },
];

export function getPublicIndustryConfig() {
  return {
    activityType: INDUSTRY_ACTIVITY,
    categories: INDUSTRY_CATEGORIES,
    slabs: INDUSTRY_SLABS.map(({ id, label, sf }) => ({ id, label, sf })),
  };
}
