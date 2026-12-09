/**
 * Local Bodies & Infrastructure Projects configuration (Sewage Treatment Plants).
 * Source: GPCB New Notification - STP Annual Fee & State Discount tables.
 */

export const LOCAL_BODIES_ACTIVITY = 'Local Bodies & Infrastructure Projects';

export const LAND_OWNERSHIP_TYPES = [
  { id: 'owned', label: 'Owned' },
  { id: 'leased', label: 'Leased' },
];

export const LOCAL_BODY_PROJECT_TYPES = [
  { id: 'local_body_residential', label: 'Local body and Residential' },
  { id: 'other_than_residential', label: 'Other than Residential' },
];

/**
 * 1 MLD = 1,000 KLD.
 * Each slab has:
 *  - singleAct: { local_body_residential, other_than_residential } (Under WA/AA)
 *  - bothActs:  { local_body_residential, other_than_residential } (Under WA & AA)
 *  - discount:  { local_body_residential, other_than_residential } (State Discount %)
 */
export const STP_KLD_SLABS = [
  {
    id: 'lt_10_kld',
    label: '< 10 KLD',
    matches: (kld) => kld > 0 && kld < 10,
    singleAct: { local_body_residential: 5000, other_than_residential: 7500 },
    bothActs: { local_body_residential: 10000, other_than_residential: 15000 },
    discount: { local_body_residential: 30, other_than_residential: 45 },
  },
  {
    id: '10_to_50_kld',
    label: '10 KLD to < 50 KLD',
    matches: (kld) => kld >= 10 && kld < 50,
    singleAct: { local_body_residential: 15000, other_than_residential: 22500 },
    bothActs: { local_body_residential: 30000, other_than_residential: 45000 },
    discount: { local_body_residential: 73, other_than_residential: 75 },
  },
  {
    id: '50_to_100_kld',
    label: '50 KLD to < 100 KLD',
    matches: (kld) => kld >= 50 && kld < 100,
    singleAct: { local_body_residential: 25000, other_than_residential: 37500 },
    bothActs: { local_body_residential: 50000, other_than_residential: 75000 },
    discount: { local_body_residential: 83, other_than_residential: 84 },
  },
  {
    id: '100_to_300_kld',
    label: '100 KLD to < 300 KLD',
    matches: (kld) => kld >= 100 && kld < 300,
    singleAct: { local_body_residential: 35000, other_than_residential: 52500 },
    bothActs: { local_body_residential: 70000, other_than_residential: 105000 },
    discount: { local_body_residential: 85, other_than_residential: 88 },
  },
  {
    id: '300_to_500_kld',
    label: '300 KLD to < 500 KLD',
    matches: (kld) => kld >= 300 && kld < 500,
    singleAct: { local_body_residential: 55000, other_than_residential: 82500 },
    bothActs: { local_body_residential: 110000, other_than_residential: 165000 },
    discount: { local_body_residential: 90, other_than_residential: 92 },
  },
  {
    id: '500_kld_to_1_mld',
    label: '500 KLD to < 1 MLD',
    matches: (kld) => kld >= 500 && kld < 1000,
    singleAct: { local_body_residential: 65000, other_than_residential: 97500 },
    bothActs: { local_body_residential: 130000, other_than_residential: 195000 },
    discount: { local_body_residential: 91, other_than_residential: 92 },
  },
  {
    id: '1_to_5_mld',
    label: '1 MLD to < 5 MLD',
    matches: (kld) => kld >= 1000 && kld < 5000,
    singleAct: { local_body_residential: 75000, other_than_residential: 112500 },
    bothActs: { local_body_residential: 150000, other_than_residential: 225000 },
    discount: { local_body_residential: 92, other_than_residential: 93 },
  },
  {
    id: '5_to_10_mld',
    label: '5 MLD to < 10 MLD',
    matches: (kld) => kld >= 5000 && kld < 10000,
    singleAct: { local_body_residential: 100000, other_than_residential: 150000 },
    bothActs: { local_body_residential: 200000, other_than_residential: 300000 },
    discount: { local_body_residential: 92, other_than_residential: 89 },
  },
  {
    id: '10_to_25_mld',
    label: '10 MLD to < 25 MLD',
    matches: (kld) => kld >= 10000 && kld < 25000,
    singleAct: { local_body_residential: 200000, other_than_residential: 300000 },
    bothActs: { local_body_residential: 400000, other_than_residential: 600000 },
    discount: { local_body_residential: 92, other_than_residential: 92 },
  },
  {
    id: 'gte_25_mld',
    label: '> 25 MLD',
    matches: (kld) => kld >= 25000,
    singleAct: { local_body_residential: 400000, other_than_residential: 600000 },
    bothActs: { local_body_residential: 800000, other_than_residential: 1200000 },
    discount: { local_body_residential: 94, other_than_residential: 96 },
  },
];

export function getPublicLocalBodiesConfig() {
  return {
    activityType: LOCAL_BODIES_ACTIVITY,
    landOwnershipTypes: LAND_OWNERSHIP_TYPES,
    projectTypes: LOCAL_BODY_PROJECT_TYPES,
    slabs: STP_KLD_SLABS.map(({ id, label }) => ({ id, label })),
  };
}
