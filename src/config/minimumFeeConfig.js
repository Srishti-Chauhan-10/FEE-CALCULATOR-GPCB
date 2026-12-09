/**
 * Centralized Minimum Fee Configuration (CPCB New Notification & GPCB Proposed).
 *
 * Applicability:
 *   - Mining Projects:                      CTE & CTO (CCA)
 *   - Industrial Sectors:                   CTE & CTO (CCA)
 *   - Local Bodies & Infrastructure (STP):  CTE only (CTO minimum NOT applicable)
 *   - Aqua Culture, Coffee Pulping, Genset: Not applicable
 */

export const MINIMUM_FEE_APPLICABILITY = {
  'Mining Projects': { cte: true, cto: true },
  'Industrial Sectors': { cte: true, cto: true },
  'Local Bodies & Infrastructure Projects': { cte: true, cto: false },
  'Aqua Culture Activities': { cte: false, cto: false },
  'Coffee Pulping Activities': { cte: false, cto: false },
  'Genset as the only source': { cte: false, cto: false },
};

export const CTE_MINIMUM_FEES = {
  cpcb: { green: 20000, orange: 30000, red: 40000 },
  gpcb: { green: 2500, orange: 2500, red: 2500 },
};

/** CTO (CCA) minimum fees are PER YEAR. */
export const CTO_ANNUAL_MINIMUM_FEES = {
  cpcb: { green: 10000, orange: 15000, red: 20000 },
  gpcb: { green: 6875, orange: 9750, red: 12500 },
};

export function getMinimumFeesForSector({ activityType, consentTypeCode, category = 'green', years = 1 }) {
  const rules = MINIMUM_FEE_APPLICABILITY[activityType];
  if (!rules) return { applicable: false, cpcbMinimumFee: null, gpcbMinimumFee: null };

  const isCte = consentTypeCode === 'CTE';
  const isCto = consentTypeCode === 'CTO';
  if ((isCte && !rules.cte) || (isCto && !rules.cto) || (!isCte && !isCto)) {
    return { applicable: false, cpcbMinimumFee: null, gpcbMinimumFee: null };
  }

  const cat = ['green', 'orange', 'red'].includes(String(category).toLowerCase())
    ? String(category).toLowerCase()
    : 'green';

  if (isCte) {
    return {
      applicable: true,
      cpcbMinimumFee: CTE_MINIMUM_FEES.cpcb[cat],
      gpcbMinimumFee: CTE_MINIMUM_FEES.gpcb[cat],
    };
  }

  const yrs = Number.isInteger(years) && years > 0 ? years : 1;
  return {
    applicable: true,
    cpcbMinimumFee: CTO_ANNUAL_MINIMUM_FEES.cpcb[cat] * yrs,
    gpcbMinimumFee: CTO_ANNUAL_MINIMUM_FEES.gpcb[cat] * yrs,
  };
}
