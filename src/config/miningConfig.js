/**
 * Mining Projects sector configuration (Mineral / Area / Capacity / Type of Mining based).
 * Kept separate from the DG Set (KVA), Aqua Culture (hectare) and Coffee Pulping configurations.
 *
 * CF = CC x MF x AF x TMF   (annual consent fee, in Rs.)
 *   CC  : Consented Capacity of mineral to be mined (tonnes / annum)
 *   MF  : Mineral Factor        (decided by the mineral, see MINERAL_GROUPS)
 *   AF  : Area Factor           (decided by the lease hold area in ha, see AREA_FACTORS)
 *   TMF : Type of Mining Factor (see MINING_TYPES)
 * CTE Fee = 2 x CF      (years not applicable)
 * CTO Fee = CF x Number of Years Applied For
 *
 * Edit the factors here when the GPCB table changes; nothing else needs to change.
 */
export const MINING_ACTIVITY = 'Mining Projects';

/**
 * The GPCB table notes "Minimum fees: Rs. 10,000 per annum (under WA&AA)".
 * It is NOT applied by default (the requested formula is CF = CC x MF x AF x TMF exactly).
 * Set this to 10000 to make CF at least that amount.
 */
export const MINING_MIN_ANNUAL_FEE = 0;

/** Mineral Factor (MF) by mineral group. Minerals are listed in the order of the GPCB table. */
export const MINERAL_GROUPS = [
  {
    id: 'mf_1',
    factor: 1,
    minerals: [
      'Manganese',
      'Chromite',
      'Steatite',
      'Barites',
      'Mica',
      'Gold',
      'Uranium',
      'Silver',
      'Copper',
      'Lead',
      'Zinc',
    ],
  },
  {
    id: 'mf_0_8',
    factor: 0.8,
    minerals: ['Iron', 'Bauxite', 'Coal'],
  },
  {
    id: 'mf_0_6',
    factor: 0.6,
    minerals: [
      'Dolomite',
      'Limestone',
      'Gypsum',
      'Feldspar',
      'Garnet',
      'Quartz',
      'Silica Stone',
      'Bentonite',
      'Pyropylite',
      'Graphite',
      'Phosphorite',
      'Clay – China',
      'Clay – White',
      'Clay – Fire',
      'Clay – Ball',
    ],
  },
  {
    id: 'mf_0_4',
    factor: 0.4,
    minerals: [
      'Stone quarry',
      'Granite',
      'Marble',
      'River Sand / River bed material',
      'Other minerals',
    ],
  },
];

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Flat list of every mineral: { id, label, factor, groupId }. */
export const MINERALS = MINERAL_GROUPS.flatMap((group) =>
  group.minerals.map((label) => ({
    id: slugify(label),
    label,
    factor: group.factor,
    groupId: group.id,
  }))
);

/**
 * Area Factor (AF) by lease hold area in hectares. Upper limits are inclusive
 * (5 ha is "Up to 5", 25 ha is "Above 5 to 25", ...; "Above 500" starts strictly above 500).
 */
export const AREA_FACTORS = [
  { id: 'upto_5_ha', label: 'Up to 5 ha', factor: 1, matches: (ha) => ha > 0 && ha <= 5 },
  { id: 'above_5_to_25_ha', label: 'Above 5 to 25 ha', factor: 1.2, matches: (ha) => ha > 5 && ha <= 25 },
  { id: 'above_25_to_100_ha', label: 'Above 25 to 100 ha', factor: 1.4, matches: (ha) => ha > 25 && ha <= 100 },
  { id: 'above_100_to_500_ha', label: 'Above 100 to 500 ha', factor: 1.6, matches: (ha) => ha > 100 && ha <= 500 },
  { id: 'above_500_ha', label: 'Above 500 ha', factor: 1.7, matches: (ha) => ha > 500 },
];

/** Type of Mining Factor (TMF). */
export const MINING_TYPES = [
  { id: 'open_cast', label: 'Open cast mining', factor: 1.25 },
  { id: 'underground', label: 'Underground mining', factor: 1 },
];

export function getPublicMiningConfig() {
  return {
    activityType: MINING_ACTIVITY,
    mineralGroups: MINERAL_GROUPS.map((group) => ({
      id: group.id,
      factor: group.factor,
      minerals: MINERALS.filter((m) => m.groupId === group.id).map(({ id, label }) => ({
        id,
        label,
      })),
    })),
    areaFactors: AREA_FACTORS.map(({ id, label, factor }) => ({ id, label, factor })),
    miningTypes: MINING_TYPES.map(({ id, label, factor }) => ({ id, label, factor })),
  };
}
