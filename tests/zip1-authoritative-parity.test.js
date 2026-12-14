import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateConsentFee, getDgSetAnnualFeeSlab } from '../src/services/feeCalculator.js';
import { getAquaCultureAnnualFeeSlab } from '../src/services/aquaCultureFeeCalculator.js';
import { calculateIndustryProgressiveCF } from '../src/services/industryFeeCalculator.js';
import { STP_KLD_SLABS } from '../src/config/localBodiesConfig.js';
import { enforceMinimumFees } from '../src/services/minimumFeeEngine.js';

const oneAct = { water: true, air: false };

test('ZIP 1 DG Set slab boundaries', () => {
  assert.equal(getDgSetAnnualFeeSlab(249.99).annualFee, 0);
  assert.equal(getDgSetAnnualFeeSlab(250).annualFee, 1000);
  assert.equal(getDgSetAnnualFeeSlab(499.99).annualFee, 1000);
  assert.equal(getDgSetAnnualFeeSlab(500).annualFee, 2000);
  assert.equal(getDgSetAnnualFeeSlab(999.99).annualFee, 2000);
  assert.equal(getDgSetAnnualFeeSlab(1000).annualFee, 5000);
});

test('ZIP 1 Aqua Culture up-to-5-ha annual fee is zero', () => {
  assert.equal(getAquaCultureAnnualFeeSlab(5).annualFee, 0);
  const result = calculateConsentFee({
    activityType: 'Aqua Culture Activities', consentType: 'CTO',
    leaseholdArea: 5, years: 1, acts: oneAct,
  });
  assert.equal(result.valid, true);
  assert.equal(result.result.summary.finalPayableFee, 0);
});

test('ZIP 1 Coffee Pulping formula and CTE/CTO multipliers', () => {
  const wet = calculateConsentFee({ activityType: 'Coffee Pulping Activities', consentType: 'CTO', pulpingType: 'wet', years: 2, acts: oneAct });
  const dry = calculateConsentFee({ activityType: 'Coffee Pulping Activities', consentType: 'CTE', pulpingType: 'dry', acts: oneAct });
  assert.equal(wet.result.breakup.annualConsentFee, 6250);
  assert.equal(wet.result.summary.subtotal, 12500);
  assert.equal(dry.result.breakup.annualConsentFee, 5000);
  assert.equal(dry.result.summary.subtotal, 10000);
});

test('ZIP 1 Mining CF = CC × MF × AF × TMF', () => {
  const result = calculateConsentFee({
    activityType: 'Mining Projects', consentType: 'CTO', mineral: 'iron',
    leaseholdArea: 12, consentedCapacity: 50000, miningType: 'open_cast',
    years: 5, acts: oneAct,
  }, { discountPercent: 0 });
  assert.equal(result.result.breakup.annualConsentFee, 60000);
  assert.equal(result.result.summary.subtotal, 300000);
});

test('ZIP 1 Industry first-slab annual fee floors by Green/Orange/Red', () => {
  assert.equal(calculateIndustryProgressiveCF(1000, 1, 'green').cf, 5000);
  assert.equal(calculateIndustryProgressiveCF(1000, 1.5, 'orange').cf, 7500);
  assert.equal(calculateIndustryProgressiveCF(1000, 2, 'red').cf, 10000);
});

test('ZIP 1 Local Bodies capacity slabs use inclusive upper boundaries', () => {
  const slab = (kld) => STP_KLD_SLABS.find((entry) => entry.matches(kld))?.id;
  assert.equal(slab(10), 'lt_10_kld');
  assert.equal(slab(10.01), '10_to_50_kld');
  assert.equal(slab(50), '10_to_50_kld');
  assert.equal(slab(100), '50_to_100_kld');
  assert.equal(slab(300), '100_to_300_kld');
  assert.equal(slab(500), '300_to_500_kld');
  assert.equal(slab(1000), '500_kld_to_1_mld');
  assert.equal(slab(5000), '1_to_5_mld');
  assert.equal(slab(10000), '5_to_10_mld');
  assert.equal(slab(25000), '10_to_25_mld');
  assert.equal(slab(25000.01), 'gte_25_mld');
});

test('ZIP 1 minimum fee floors are independent and CTO minimums are fixed', () => {
  const result = enforceMinimumFees({
    activityType: 'Industrial Sectors', consentTypeCode: 'CTO', category: 'green',
    years: 5, originalCpcbFee: 5000, configuredDiscountPercentage: 10,
  });
  assert.equal(result.cpcbMinimumFee, 10000);
  assert.equal(result.gpcbMinimumFee, 6875);
  assert.equal(result.enforcedCpcbFee, 10000);
  assert.equal(result.finalPayableFee, 6875);
  assert.equal(result.discountSkipped, false);
});

test('ZIP 1 Local Bodies CTO applies one CF per selected Act and the fixed STP floor', () => {
  const result = calculateConsentFee({
    activityType: 'Local Bodies & Infrastructure Projects', consentType: 'CTO',
    landOwnership: 'owned', projectType: 'local_body_residential', sewageKld: 10,
    years: 1, acts: oneAct,
  });
  assert.equal(result.valid, true);
  assert.equal(result.result.breakup.annualConsentFee, 5000);
  assert.equal(result.result.summary.discountAmount, 1500);
  assert.equal(result.result.summary.finalPayableFee, 5000);
  assert.equal(result.result.summary.stpMinimumFee, 5000);
});

test('ZIP 1 Local Bodies CTE uses Capital Investment and Industry Category without sewage/ownership fields', () => {
  const result = calculateConsentFee({
    activityType: 'Local Bodies & Infrastructure Projects',
    consentType: 'CTE',
    capitalInvestmentRs: 5000000,
    industryCategory: 'green',
    acts: oneAct,
  });
  assert.equal(result.valid, true);
  assert.equal(result.result.inputs.sector, 'local_bodies');
  assert.equal(result.result.inputs.activityType, 'Local Bodies & Infrastructure Projects');
  assert.equal(result.result.breakup.annualConsentFee, 5000);
  assert.equal(result.result.summary.subtotal, 10000);
});

test('ZIP 1 CTO years are limited to 1 through 99', () => {
  const base = { activityType: 'Coffee Pulping Activities', consentType: 'CTO', pulpingType: 'dry', acts: oneAct };
  assert.equal(calculateConsentFee({ ...base, years: 99 }).valid, true);
  assert.equal(calculateConsentFee({ ...base, years: 100 }).valid, false);
  assert.equal(calculateConsentFee({ ...base, years: 0 }).valid, false);
});
