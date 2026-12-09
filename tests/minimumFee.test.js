import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateConsentFee } from '../src/services/feeCalculator.js';

test('Industry CTE below CPCB minimum enforces CPCB minimum and skips discount', () => {
  const res = calculateConsentFee({
    activityType: 'Industrial Sectors',
    consentType: 'CTE',
    capitalInvestmentRs: 1000000, // 10 Lakhs -> CF = 1000, CTE = 2000 (< 20000 Green min)
    industryCategory: 'green',
    acts: { water: true, air: false },
  });
  assert.equal(res.valid, true);
  assert.equal(res.result.summary.minimumCpcbApplied, true);
  assert.equal(res.result.summary.discountSkipped, true);
  assert.equal(res.result.summary.enforcedCpcbFee, 20000);
  assert.equal(res.result.summary.effectiveDiscountAmount, 0);
  assert.equal(res.result.summary.finalPayableFee, 20000);
});

test('Industry CTE above CPCB minimum but discounted below GPCB minimum enforces 2500', () => {
  const res = calculateConsentFee({
    activityType: 'Industrial Sectors',
    consentType: 'CTE',
    capitalInvestmentRs: 9000000, // 90 Lakhs -> CF = 9000*1.5 = 13500, CTE = 27000 (< 30000 Orange min)
    industryCategory: 'orange',
    acts: { water: true, air: true }, // subtotal = 54000 (> 30000), 68.4% discount -> 17064 (> 2500)
  });
  assert.equal(res.valid, true);
  assert.equal(res.result.summary.minimumCpcbApplied, false);
  assert.equal(res.result.summary.enforcedCpcbFee, 54000);
  assert.ok(res.result.summary.finalPayableFee >= 2500);
});

test('Local Bodies (STP) applies minimum fee for CTE only, NOT CTO', () => {
  const cte = calculateConsentFee({
    activityType: 'Local Bodies & Infrastructure Projects',
    consentType: 'CTE',
    landOwnership: 'owned',
    projectType: 'local_body_residential',
    sewageKld: 5, // 5000 * 2 = 10000 (< 20000 CPCB min)
    acts: { water: true, air: false },
  });
  assert.equal(cte.valid, true);
  assert.equal(cte.result.summary.minimumCpcbApplied, true);
  assert.equal(cte.result.summary.finalPayableFee, 20000);

  const cto = calculateConsentFee({
    activityType: 'Local Bodies & Infrastructure Projects',
    consentType: 'CTO',
    years: 1,
    landOwnership: 'owned',
    projectType: 'local_body_residential',
    sewageKld: 5, // 5000 * 1 = 5000, 30% discount -> 3500 (no CTO min!)
    acts: { water: true, air: false },
  });
  assert.equal(cto.valid, true);
  assert.equal(cto.result.summary.applicable, false);
  assert.equal(cto.result.summary.finalPayableFee, 3500);
});
