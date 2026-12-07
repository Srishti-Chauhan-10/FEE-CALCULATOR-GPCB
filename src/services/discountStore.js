import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIVITY_TYPES } from '../config/calculatorConfig.js';
import { getDefaultDiscounts } from '../config/stateDiscountConfig.js';

/**
 * State Discount store. Defaults come from stateDiscountConfig.js; admin edits are saved to a
 * small JSON file (only the sectors that differ from the default are written).
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let storeFile =
  process.env.DISCOUNTS_FILE || path.join(__dirname, '..', '..', 'data', 'state-discounts.json');

/** Points the store at another file (used by tests). */
export function setDiscountsFile(file) {
  storeFile = file;
}

function readOverrides() {
  try {
    const parsed = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Parses a percentage: a number 0..100 with at most 2 decimals. Returns null when invalid. */
export function parseDiscountPercent(raw) {
  let value = NaN;
  if (typeof raw === 'number') value = Math.round(raw * 100) / 100 === raw ? raw : NaN;
  else if (typeof raw === 'string' && /^\d+(\.\d{1,2})?$/.test(raw.trim())) value = Number(raw.trim());
  if (!Number.isFinite(value) || value < 0 || value > 100) return null;
  return Math.round(value * 100) / 100;
}

/** Current discount (%) for every sector: admin override if present, else the default. */
export function getAllDiscounts() {
  const defaults = getDefaultDiscounts();
  const overrides = readOverrides();
  const result = {};
  for (const activity of ACTIVITY_TYPES) {
    const override = parseDiscountPercent(overrides[activity]);
    result[activity] = override === null ? defaults[activity] : override;
  }
  return result;
}

export function getDiscountPercent(activityType) {
  const all = getAllDiscounts();
  return Object.hasOwn(all, activityType) ? all[activityType] : 0;
}

/** Saves one sector's discount. Setting it back to the default removes the override. */
export function setDiscountPercent(activityType, percent) {
  const defaults = getDefaultDiscounts();
  if (!Object.hasOwn(defaults, activityType)) throw new Error('Unknown Type of Activity.');
  const parsed = parseDiscountPercent(percent);
  if (parsed === null) throw new Error('Discount must be a number between 0 and 100 (max 2 decimals).');
  const overrides = readOverrides();
  if (parsed === defaults[activityType]) delete overrides[activityType];
  else overrides[activityType] = parsed;
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  fs.writeFileSync(storeFile, JSON.stringify(overrides, null, 2));
  return getAllDiscounts();
}

export function getDiscountRows() {
  const defaults = getDefaultDiscounts();
  const current = getAllDiscounts();
  return ACTIVITY_TYPES.map((activityType) => ({
    activityType,
    defaultPercent: defaults[activityType],
    percent: current[activityType],
  }));
}
