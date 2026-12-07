import { ACTIVITY_TYPES } from './calculatorConfig.js';

/**
 * Default State Discount (%) for every sector (Type of Activity).
 * These are the defaults; an admin can override any of them from the State Discount page
 * (stored by src/services/discountStore.js). Every sector currently defaults to 0%.
 */
export const DEFAULT_STATE_DISCOUNT_PERCENT = 0;

export const SECTOR_DEFAULT_DISCOUNTS = {
  'Mining Projects': 95,
};

export function getDefaultDiscounts() {
  return Object.fromEntries(
    ACTIVITY_TYPES.map((activity) => [
      activity,
      Object.hasOwn(SECTOR_DEFAULT_DISCOUNTS, activity)
        ? SECTOR_DEFAULT_DISCOUNTS[activity]
        : DEFAULT_STATE_DISCOUNT_PERCENT,
    ])
  );
}
