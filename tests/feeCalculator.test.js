import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import {
  ACTIVITY_TYPES,
  CONSENT_TYPES,
} from '../src/config/calculatorConfig.js';
import { calculateConsentFee, formatINR } from '../src/services/feeCalculator.js';
import {
  AQUA_CULTURE_FEE_SLABS,
  AQUA_CULTURE_ACTIVITY,
} from '../src/config/aquaCultureConfig.js';
import { handleRequest } from '../server.js';
import { buildSummaryPdfBytes } from '../public/js/summaryPdf.js';

const BASE_ACTIVITY = 'Genset as the only source';

test('Configuration preserves exact UCAMS Activity Types and excludes Authorization', () => {
  assert.deepEqual(ACTIVITY_TYPES, [
    'Aqua Culture Activities',
    'Coffee Pulping Activities',
    'Genset as the only source',
    'Industrial Sectors',
    'Local Bodies & Infrastructure Projects',
    'Mining Projects',
  ]);

  assert.deepEqual(
    CONSENT_TYPES.map((ct) => ct.label),
    ['Consent to Establish', 'Consent to Operate']
  );
  assert.equal(
    CONSENT_TYPES.some((ct) => /authorization/i.test(ct.label)),
    false
  );
});

test('Case 1: DG rating 200 KVA, CTE, Water only', () => {
  const res = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'CTE',
    dgRatingKva: 200,
    years: 5,
    acts: { water: true, air: false },
  });

  assert.equal(res.valid, true);
  assert.equal(res.result.breakup.annualConsentFee, 0);
  assert.equal(res.result.breakup.calculatedConsentFee, 0);
  assert.equal(res.result.breakup.actMultiplier, 1);
  assert.equal(res.result.breakup.waterActFee, 0);
  assert.equal(res.result.breakup.airActFee, null);
  assert.equal(res.result.breakup.subtotal, 0);
  assert.equal(res.result.summary.finalPayableFee, 0);
  assert.equal(res.result.summary.formatted.finalPayableFee, '₹0');
});

test('Case 2: DG rating 400 KVA, CTE, Air only', () => {
  const res = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'CTE',
    dgRatingKva: 400,
    years: 3,
    acts: { water: false, air: true },
  });

  assert.equal(res.valid, true);
  assert.equal(res.result.breakup.annualConsentFee, 1000);
  assert.equal(res.result.breakup.calculatedConsentFee, 2000);
  assert.equal(res.result.breakup.actMultiplier, 1);
  assert.equal(res.result.breakup.waterActFee, null);
  assert.equal(res.result.breakup.airActFee, 2000);
  assert.equal(res.result.breakup.subtotal, 2000);
  assert.equal(res.result.summary.finalPayableFee, 2000);
  assert.equal(res.result.summary.formatted.finalPayableFee, '₹2,000');
});

test('Case 3: DG rating 600 KVA, CTO, 3 years, Water only', () => {
  const res = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'CTO',
    dgRatingKva: 600,
    years: 3,
    acts: { water: true, air: false },
  });

  assert.equal(res.valid, true);
  assert.equal(res.result.breakup.annualConsentFee, 2000);
  assert.equal(res.result.breakup.calculatedConsentFee, 6000);
  assert.equal(res.result.breakup.actMultiplier, 1);
  assert.equal(res.result.breakup.waterActFee, 6000);
  assert.equal(res.result.breakup.airActFee, null);
  assert.equal(res.result.breakup.subtotal, 6000);
  assert.equal(res.result.summary.finalPayableFee, 6000);
  assert.equal(res.result.summary.formatted.finalPayableFee, '₹6,000');
});

test('Case 4: DG rating 600 KVA, CTO, 3 years, both Acts', () => {
  const res = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'CTO',
    dgRatingKva: 600,
    years: 3,
    acts: { water: true, air: true },
  });

  assert.equal(res.valid, true);
  assert.equal(res.result.breakup.annualConsentFee, 2000);
  assert.equal(res.result.breakup.calculatedConsentFee, 6000);
  assert.equal(res.result.breakup.actMultiplier, 2);
  assert.equal(res.result.breakup.waterActFee, 6000);
  assert.equal(res.result.breakup.airActFee, 6000);
  assert.equal(res.result.breakup.subtotal, 12000);
  assert.equal(res.result.summary.finalPayableFee, 12000);
  assert.equal(res.result.summary.formatted.finalPayableFee, '₹12,000');
});

test('Case 5: DG rating 1200 KVA, CTO, 5 years, Air only', () => {
  const res = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'CTO',
    dgRatingKva: 1200,
    years: 5,
    acts: { water: false, air: true },
  });

  assert.equal(res.valid, true);
  assert.equal(res.result.breakup.annualConsentFee, 5000);
  assert.equal(res.result.breakup.calculatedConsentFee, 25000);
  assert.equal(res.result.breakup.actMultiplier, 1);
  assert.equal(res.result.breakup.waterActFee, null);
  assert.equal(res.result.breakup.airActFee, 25000);
  assert.equal(res.result.breakup.subtotal, 25000);
  assert.equal(res.result.summary.finalPayableFee, 25000);
  assert.equal(res.result.summary.formatted.finalPayableFee, '₹25,000');
});

test('Case 6: DG rating 1200 KVA, CTE, both Acts (does NOT multiply CTE by years)', () => {
  const res = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'CTE',
    dgRatingKva: 1200,
    years: 5,
    acts: { water: true, air: true },
  });

  assert.equal(res.valid, true);
  assert.equal(res.result.breakup.annualConsentFee, 5000);
  assert.equal(res.result.breakup.calculatedConsentFee, 10000);
  assert.equal(res.result.breakup.actMultiplier, 2);
  assert.equal(res.result.breakup.waterActFee, 10000);
  assert.equal(res.result.breakup.airActFee, 10000);
  assert.equal(res.result.breakup.subtotal, 20000);
  assert.equal(res.result.summary.finalPayableFee, 20000);
  assert.equal(res.result.summary.formatted.finalPayableFee, '₹20,000');
});

test('Case 7: Missing mandatory dropdown selections return field errors', () => {
  const res = calculateConsentFee({
    activityType: '',
    consentType: '',
    dgRatingKva: 500,
    years: '',
    acts: { water: true, air: false },
  });

  assert.equal(res.valid, false);
  assert.ok(res.errors.activityType);
  assert.ok(res.errors.consentType);
  assert.ok(res.errors.years);
  assert.equal(res.errors.dgRatingKva, undefined);
  assert.equal(res.errors.acts, undefined);
});

test('Case 8: No Act selected returns validation error', () => {
  const res = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'CTO',
    dgRatingKva: 600,
    years: 2,
    acts: { water: false, air: false },
  });

  assert.equal(res.valid, false);
  assert.ok(res.errors.acts);
});

test('Case 9: Invalid, zero, negative, or non-numeric DG rating is rejected', () => {
  for (const invalidRating of [0, -100, '-50', 'abc', '', null, '100abc']) {
    const res = calculateConsentFee({
      activityType: BASE_ACTIVITY,
      consentType: 'CTE',
      dgRatingKva: invalidRating,
      years: 1,
      acts: { water: true, air: false },
    });

    assert.equal(res.valid, false, `Expected ${String(invalidRating)} to fail`);
    assert.ok(res.errors.dgRatingKva);
  }
});

test('Slab boundary values (250, 250.5, 499.99, 500, 1000, 1000.01) and Authorization rejection', () => {
  const expectedSlabs = [
    [250, 0],
    [250.5, 1000],
    [499.99, 1000],
    [500, 2000],
    [1000, 2000],
    [1000.01, 5000],
  ];

  for (const [kva, expectedCf] of expectedSlabs) {
    const res = calculateConsentFee({
      activityType: BASE_ACTIVITY,
      consentType: 'CTO',
      dgRatingKva: kva,
      years: 1,
      acts: { water: true, air: false },
    });
    assert.equal(res.valid, true);
    assert.equal(res.result.breakup.annualConsentFee, expectedCf);
  }

  const authRejected = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'Authorization',
    dgRatingKva: 500,
    years: 1,
    acts: { water: true, air: false },
  });
  assert.equal(authRejected.valid, false);
  assert.ok(authRejected.errors.consentType);
  assert.equal(formatINR(125000), '₹1,25,000');
});

const cfe = (over) =>
  calculateConsentFee({
    activityType: BASE_ACTIVITY,
    dgRatingKva: 600,
    acts: { water: true, air: false },
    ...over,
  });

test('CTE: years field is not required, ignored and not reported', () => {
  for (const years of [undefined, '', null, 7, '999', 'garbage', -3, 2.5]) {
    const res = cfe({ consentType: 'CTE', years });
    assert.equal(res.valid, true, `CTE must ignore years=${String(years)}`);
    assert.equal(res.result.breakup.calculatedConsentFee, 4000); // 2 x 2000
    assert.equal(res.result.summary.finalPayableFee, 4000);
    assert.equal(res.result.inputs.yearsApplicable, false);
    assert.equal(res.result.inputs.years, null);
    assert.equal(res.result.inputs.yearsLabel, null);
    assert.equal(res.result.summary.consentCalculationText, '2 × ₹2,000 (Annual CF) = ₹4,000');
  }
  // Omitting the key altogether
  assert.equal(cfe({ consentType: 'CTE' }).valid, true);
});

test('CTO: years is mandatory and must be a positive whole number', () => {
  for (const years of [undefined, '', null, 0, '0', -1, '-1', 1.5, '1.5', '2e3', 'abc', ' ', '1 0', NaN, Infinity]) {
    const res = cfe({ consentType: 'CTO', years });
    assert.equal(res.valid, false, `CTO must reject years=${String(years)}`);
    assert.ok(res.errors.years);
  }
  assert.equal(cfe({ consentType: 'CTO', years: ' 4 ' }).result.breakup.calculatedConsentFee, 8000);
});

test('CTO: no maximum years limit (values above 10 and very large values)', () => {
  const expectations = [
    [11, 22000],
    ['12', 24000],
    [25, 50000],
    [100, 200000],
    [1000, 2000000],
    [123456, 246912000],
    [1000000, 2000000000],
  ];
  for (const [years, fee] of expectations) {
    const res = cfe({ consentType: 'CTO', years });
    assert.equal(res.valid, true, `years=${years}`);
    assert.equal(res.result.breakup.annualConsentFee, 2000);
    assert.equal(res.result.breakup.calculatedConsentFee, fee);
    assert.equal(res.result.summary.finalPayableFee, fee);
    assert.equal(res.result.inputs.years, Number(years));
  }
  const both = cfe({ consentType: 'CTO', years: 50, acts: { water: true, air: true } });
  assert.equal(both.result.breakup.subtotal, 200000); // 2000 x 50 x 2
  assert.equal(both.result.summary.formatted.finalPayableFee, '₹2,00,000');
  assert.match(cfe({ consentType: 'CTO', years: 1000000 }).result.inputs.yearsLabel, /^10,00,000 Years$/);
  assert.equal(cfe({ consentType: 'CTO', years: 1 }).result.inputs.yearsLabel, '1 Year');
  // Free slab stays free regardless of years
  assert.equal(cfe({ consentType: 'CTO', dgRatingKva: 100, years: 500 }).result.summary.finalPayableFee, 0);
});

test('Switching consent type with the same payload applies the right rule each time', () => {
  const payload = { dgRatingKva: 1200, years: 12, acts: { water: true, air: true } };
  const cto = cfe({ ...payload, consentType: 'CTO' });
  const cte = cfe({ ...payload, consentType: 'CTE' });
  const cto2 = cfe({ ...payload, consentType: 'CTO', years: '' });
  assert.equal(cto.result.summary.finalPayableFee, 5000 * 12 * 2);
  assert.equal(cte.result.summary.finalPayableFee, 5000 * 2 * 2);
  assert.equal(cto2.valid, false);
});

test('Config exposes requiresYears per consent type and no fixed year list', async () => {
  assert.deepEqual(
    CONSENT_TYPES.map((ct) => [ct.value, ct.requiresYears]),
    [['CTE', false], ['CTO', true]]
  );
  const cfg = (await invokeHandler({ method: 'GET', url: '/api/config' })).json();
  assert.equal(cfg.yearOptions, undefined);
  assert.deepEqual(cfg.consentTypes.map((c) => c.requiresYears), [false, true]);
});

test('API: CTE without years succeeds, CTO without years fails, CTO years > 10 succeeds', async () => {
  const post = (body) =>
    invokeHandler({ method: 'POST', url: '/api/calculate-fee', body });
  const base = { activityType: 'Industrial Sectors', dgRatingKva: 600, acts: { water: true, air: false } };

  const cte = await post({ ...base, consentType: 'CTE' });
  assert.equal(cte.status, 200);
  assert.equal(cte.json().result.summary.finalPayableFee, 4000);

  const ctoMissing = await post({ ...base, consentType: 'CTO' });
  assert.equal(ctoMissing.status, 400);
  assert.ok(ctoMissing.json().errors.years);

  const cto = await post({ ...base, consentType: 'CTO', years: '37' });
  assert.equal(cto.status, 200);
  assert.equal(cto.json().result.summary.finalPayableFee, 74000);
});

test('Logo asset is served and header carries the full board name', async () => {
  const img = await invokeHandler({ method: 'GET', url: '/assets/gpcb-logo-mask.png' });
  assert.equal(img.status, 200);
  assert.equal(img.headers['content-type'], 'image/png');
  assert.ok(img.buffer.length > 1000);
  const html = (await invokeHandler({ method: 'GET', url: '/' })).text();
  assert.match(html, /GUJARAT POLLUTION CONTROL BOARD/);
  assert.match(html, /class="brand-logo"/);
  assert.doesNotMatch(html, /<select id="years"/);
  assert.match(html, /<input[^>]*id="years"[^>]*type="number"|<input[^>]*type="number"[^>]*id="years"/);
});

test('PDF: CTE omits the years row, CTO (years > 10) includes it', () => {
  const cte = new TextDecoder().decode(
    buildSummaryPdfBytes(cfe({ consentType: 'CTE', acts: { water: true, air: true } }).result)
  );
  assert.doesNotMatch(cte, /Number of Years Applied For/);
  assert.match(cte, /Rs\. 8,000/);

  const cto = new TextDecoder().decode(
    buildSummaryPdfBytes(cfe({ consentType: 'CTO', years: 25 }).result)
  );
  assert.match(cto, /Number of Years Applied For/);
  assert.match(cto, /25 Years/);
  assert.match(cto, /Rs\. 50,000/);
});

async function invokeHandler({ method, url, body, headers: extraHeaders = {} }) {
  const chunks = body !== undefined ? [Buffer.from(JSON.stringify(body))] : [];
  const req = Readable.from(chunks);
  req.method = method;
  req.url = url;
  req.headers = { host: 'localhost:3000', ...extraHeaders };

  let statusCode = 200;
  let headers = {};
  const responseChunks = [];

  const res = {
    writeHead(code, hdrs = {}) {
      statusCode = code;
      headers = Object.fromEntries(
        Object.entries(hdrs).map(([k, v]) => [k.toLowerCase(), v])
      );
    },
    end(chunk) {
      if (chunk !== undefined) {
        responseChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
    },
  };

  await handleRequest(req, res);
  const buffer = Buffer.concat(responseChunks);
  return {
    status: statusCode,
    headers,
    text: () => buffer.toString('utf8'),
    json: () => JSON.parse(buffer.toString('utf8')),
    buffer,
  };
}

test('HTTP Server API (/api/config, /api/calculate-fee, static assets)', async () => {
  // Config endpoint
  const cfgRes = await invokeHandler({ method: 'GET', url: '/api/config' });
  assert.equal(cfgRes.status, 200);
  const cfg = cfgRes.json();
  assert.equal(cfg.activityTypes.length, 6);
  assert.equal(cfg.consentTypes.length, 2);

  // Valid calculation endpoint
  const calcRes = await invokeHandler({
    method: 'POST',
    url: '/api/calculate-fee',
    body: {
      activityType: 'Industrial Sectors',
      consentType: 'CTO',
      dgRatingKva: 600,
      years: 3,
      acts: { water: true, air: true },
    },
  });
  assert.equal(calcRes.status, 200);
  const calcBody = calcRes.json();
  assert.equal(calcBody.valid, true);
  assert.equal(calcBody.result.summary.finalPayableFee, 12000);

  // Invalid calculation endpoint
  const badRes = await invokeHandler({
    method: 'POST',
    url: '/api/calculate-fee',
    body: {
      activityType: '',
      consentType: 'CTO', // years is mandatory for CTO (not for CTE)
      dgRatingKva: -10,
      years: '',
      acts: { water: false, air: false },
    },
  });
  assert.equal(badRes.status, 400);
  const badBody = badRes.json();
  assert.equal(badBody.valid, false);
  assert.ok(badBody.errors.activityType);
  assert.ok(badBody.errors.dgRatingKva);
  assert.ok(badBody.errors.years);
  assert.ok(badBody.errors.acts);

  // Static page & GPCB building image
  const htmlRes = await invokeHandler({ method: 'GET', url: '/' });
  assert.equal(htmlRes.status, 200);
  assert.match(htmlRes.text(), /Consent Fee Calculator/);

  const imgRes = await invokeHandler({
    method: 'GET',
    url: '/assets/gpcb-building.jpg',
  });
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.headers['content-type'], 'image/jpeg');
  assert.ok(imgRes.buffer.length > 1000);

  const pdfModRes = await invokeHandler({
    method: 'GET',
    url: '/js/summaryPdf.js',
  });
  assert.equal(pdfModRes.status, 200);
  assert.match(pdfModRes.headers['content-type'], /application\/javascript/);
});

test('PDF summary generator produces a valid PDF document with calculated fee details', () => {
  const calc = calculateConsentFee({
    activityType: BASE_ACTIVITY,
    consentType: 'CTO',
    dgRatingKva: 600,
    years: 3,
    acts: { water: true, air: true },
  });
  assert.equal(calc.valid, true);

  const pdfBytes = buildSummaryPdfBytes(calc.result);
  assert.ok(pdfBytes instanceof Uint8Array);
  const pdfText = new TextDecoder().decode(pdfBytes);

  assert.match(pdfText, /^%PDF-1\.4/);
  assert.match(pdfText, /xref/);
  assert.match(pdfText, /%%EOF\s*$/);
  assert.match(pdfText, /GPCB MINI CONSENT FEE CALCULATOR/);
  assert.match(pdfText, /Rs\. 12,000/);
  assert.match(pdfText, /600 KVA/);
});

// ---------------------------------------------------------------------------
// Aqua Culture sector
// ---------------------------------------------------------------------------
const AQUA = 'Aqua Culture Activities';
const COFFEE = 'Coffee Pulping Activities';
const DG_SECTORS = [
  'Genset as the only source',
  'Industrial Sectors',
  'Local Bodies & Infrastructure Projects',
];
const aq = (over) =>
  calculateConsentFee({
    activityType: AQUA,
    consentType: 'CTO',
    leaseholdArea: 10,
    years: 5,
    acts: { water: true, air: false },
    ...over,
  });

test('Aqua: activity option exists and routes to the leaseholdArea calculator', () => {
  assert.equal(AQUA_CULTURE_ACTIVITY, 'Aqua Culture Activities');
  assert.ok(ACTIVITY_TYPES.includes('Aqua Culture Activities'));
  const r = aq({});
  assert.equal(r.valid, true);
  assert.equal(r.result.inputs.sector, 'aquaculture');
  assert.equal(r.result.inputs.leaseholdAreaHectares, 10);
  assert.equal(r.result.inputs.dgRatingKva, undefined);
});

test('Aqua: exact slab boundaries 5 / 25 / 100 ha (upper limits inclusive)', () => {
  const fee = (ha) => aq({ consentType: 'CTE', leaseholdArea: ha }).result?.breakup.annualConsentFee;
  assert.equal(fee(5.0001), 5000);
  assert.equal(fee(5.01), 5000);
  assert.equal(fee(10), 5000);
  assert.equal(fee(25), 5000);
  assert.equal(fee(25.0001), 25000);
  assert.equal(fee(50), 25000);
  assert.equal(fee(100), 25000);
  assert.equal(fee(100.0001), 100000);
  assert.equal(fee(101), 100000);
  assert.equal(fee('12.5'), 5000); // decimals as strings
});

test('Aqua: up to 5 ha is NOT silently zero - flagged as pending confirmation', () => {
  for (const ha of [4, 5, 0.5, '4.99', 0.0001]) {
    const r = aq({ leaseholdArea: ha });
    assert.equal(r.valid, false, `area ${ha}`);
    assert.equal(r.pendingConfirmation, true);
    assert.match(r.errors.leaseholdArea, /not been confirmed/);
    assert.equal(r.result, undefined);
  }
  // Configurable: once GPCB confirms, a single value change enables the slab.
  const slab = AQUA_CULTURE_FEE_SLABS[0];
  const saved = slab.annualFee;
  try {
    slab.annualFee = 0;
    const r = aq({ consentType: 'CTE', leaseholdArea: 4 });
    assert.equal(r.valid, true);
    assert.equal(r.result.summary.finalPayableFee, 0);
  } finally {
    slab.annualFee = saved;
  }
  assert.equal(aq({ leaseholdArea: 4 }).valid, false);
});

test('Aqua CTE: no years at all, fee = 2 x annual CF, user years ignored', () => {
  for (const years of [undefined, '', 0, 99, 100, 'abc']) {
    const r = aq({ consentType: 'CTE', leaseholdArea: 30, years });
    assert.equal(r.valid, true, `years=${String(years)}`);
    assert.equal(r.result.inputs.years, null);
    assert.equal(r.result.inputs.yearsApplicable, false);
    assert.equal(r.result.inputs.yearsLabel, null);
    assert.equal(r.result.breakup.annualConsentFee, 25000);
    assert.equal(r.result.breakup.calculatedConsentFee, 50000);
    assert.equal(r.result.summary.consentCalculationText, '2 × ₹25,000 (Annual CF) = ₹50,000');
  }
});

test('Aqua CTO: years 0..99 inclusive, fee = annual CF x years', () => {
  assert.equal(aq({ years: 0 }).result.summary.finalPayableFee, 0);
  assert.equal(aq({ years: '0' }).result.inputs.yearsLabel, '0 Years');
  const cases = [[1, 5000], [5, 25000], [10, 50000], [50, 250000], [99, 495000]];
  for (const [y, fee] of cases) {
    const r = aq({ years: y });
    assert.equal(r.result.breakup.calculatedConsentFee, fee, `years ${y}`);
    assert.equal(r.result.summary.finalPayableFee, fee);
  }
  assert.equal(aq({ years: 99, leaseholdArea: 150 }).result.summary.finalPayableFee, 9900000);
  assert.equal(aq({ years: 99, acts: { water: true, air: true } }).result.summary.finalPayableFee, 990000);
});

test('Aqua CTO: 100 years and other invalid year values are rejected', () => {
  for (const years of [100, '100', 150, 1000, -1, '-1', 1.5, '2.5', '', undefined, null, 'abc', '1e1', NaN]) {
    const r = aq({ years });
    assert.equal(r.valid, false, `years=${String(years)}`);
    assert.match(r.errors.years, /between 0 and 99/);
  }
});

test('Aqua: invalid leasehold area rejected; KVA is not used', () => {
  for (const ha of [0, -5, '-5', 'abc', '', null, undefined, '12abc', NaN]) {
    const r = aq({ leaseholdArea: ha });
    assert.equal(r.valid, false, `area=${String(ha)}`);
    assert.ok(r.errors.leaseholdArea);
  }
  // A KVA value must not influence an Aqua calculation
  const withKva = aq({ leaseholdArea: 10, dgRatingKva: 1200, consentType: 'CTE' });
  assert.equal(withKva.result.breakup.annualConsentFee, 5000);
  // 600 means 600 hectares here (Rs 1,00,000 slab), not the DG 600 KVA slab (Rs 2,000)
  assert.equal(aq({ leaseholdArea: 600, consentType: 'CTE' }).result.breakup.annualConsentFee, 100000);
  // Missing KVA is fine for Aqua
  assert.equal(aq({ dgRatingKva: undefined }).valid, true);
  // No acts / no consent type
  assert.ok(aq({ acts: { water: false, air: false } }).errors.acts);
  assert.ok(aq({ consentType: '' }).errors.consentType);
});

test('DG Set sectors are unaffected by the Aqua sector (same results as before)', () => {
  const dg = (activityType, over) =>
    calculateConsentFee({
      activityType,
      consentType: 'CTO',
      dgRatingKva: 600,
      years: 3,
      acts: { water: true, air: true },
      ...over,
    });
  for (const act of DG_SECTORS) {
    assert.equal(dg(act).result.summary.finalPayableFee, 12000);
    assert.equal(dg(act).result.inputs.sector, undefined);
    assert.equal(dg(act, { consentType: 'CTE', years: undefined }).result.summary.finalPayableFee, 8000);
    assert.equal(dg(act, { years: 25 }).result.summary.finalPayableFee, 2000 * 25 * 2);
    // DG still ignores leaseholdArea and requires KVA
    assert.equal(dg(act, { dgRatingKva: '' }).valid, false);
  }
});

test('Aqua via API + config + PDF + chart data', async () => {
  const cfg = (await invokeHandler({ method: 'GET', url: '/api/config' })).json();
  assert.equal(cfg.aquaCulture.activityType, 'Aqua Culture Activities');
  assert.equal(cfg.aquaCulture.fixedCteYears, undefined);
  assert.equal(cfg.aquaCulture.ctoMaxYears, 99);
  assert.deepEqual(cfg.aquaCulture.slabs.map((x) => x.annualFee), [null, 5000, 25000, 100000]);
  assert.equal(cfg.dgSetSlabs.length, 4);

  const post = (body) => invokeHandler({ method: 'POST', url: '/api/calculate-fee', body });
  const ok = await post({ activityType: AQUA, consentType: 'CTO', leaseholdArea: '40.5', years: '20', acts: { water: true, air: true } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json().result.summary.finalPayableFee, 25000 * 20 * 2);
  assert.equal(ok.json().result.slab.id, 'above_25_to_100_ha');

  const pending = await post({ activityType: AQUA, consentType: 'CTE', leaseholdArea: 5, acts: { water: true, air: false } });
  assert.equal(pending.status, 400);
  assert.equal(pending.json().pendingConfirmation, true);

  const tooMany = await post({ activityType: AQUA, consentType: 'CTO', leaseholdArea: 40, years: 100, acts: { water: true, air: false } });
  assert.equal(tooMany.status, 400);
  assert.ok(tooMany.json().errors.years);

  const cte = buildSummaryPdfBytes(aq({ consentType: 'CTE', leaseholdArea: 30 }).result);
  const t = new TextDecoder().decode(cte);
  assert.match(t, /Leasehold Area/);
  assert.match(t, /30 ha/);
  assert.doesNotMatch(t, /Number of Years/);
  assert.doesNotMatch(t, /Fixed/);
  assert.match(t, /Rs\. 50,000/);
  assert.doesNotMatch(t, /KVA/);
  const cto = new TextDecoder().decode(buildSummaryPdfBytes(aq({ years: 99 }).result));
  assert.match(cto, /99 Years/);
  assert.match(cto, /Rs\. 4,95,000/);
});

// ---------------------------------------------------------------------------
// Six-sector integrity + sector themes
// ---------------------------------------------------------------------------
test('Dropdown has EXACTLY six sectors; Aqua Culture Activities appears once; no duplicate', async () => {
  assert.equal(ACTIVITY_TYPES.length, 6);
  assert.equal(new Set(ACTIVITY_TYPES).size, 6);
  assert.equal(ACTIVITY_TYPES.filter((a) => a === 'Aqua Culture Activities').length, 1);
  assert.equal(ACTIVITY_TYPES.filter((a) => /aqua/i.test(a)).length, 1);
  assert.equal(ACTIVITY_TYPES.includes('Aqua culture Activity'), false);

  const cfg = (await invokeHandler({ method: 'GET', url: '/api/config' })).json();
  assert.deepEqual(cfg.activityTypes, ACTIVITY_TYPES);
  // The old duplicate name is rejected by the API
  const bad = await invokeHandler({
    method: 'POST',
    url: '/api/calculate-fee',
    body: { activityType: 'Aqua culture Activity', consentType: 'CTO', leaseholdArea: 10, years: 1, acts: { water: true, air: false } },
  });
  assert.equal(bad.status, 400);
  assert.ok(bad.json().errors.activityType);
});

test('All six sectors calculate; Aqua uses Leasehold Area, Coffee uses Pulping Type, Mining uses Mineral/Area/Capacity/Type, the rest use KVA', () => {
  for (const act of DG_SECTORS) {
    const r = calculateConsentFee({ activityType: act, consentType: 'CTO', dgRatingKva: 300, years: 2, acts: { water: true, air: false } });
    assert.equal(r.valid, true, act);
    assert.equal(r.result.inputs.sector, undefined, act);
    assert.equal(r.result.summary.finalPayableFee, 2000, act); // 300 KVA -> Rs 1,000 x 2 yrs
    // KVA is mandatory for the five DG-based sectors, leasehold area is ignored
    assert.equal(calculateConsentFee({ activityType: act, consentType: 'CTE', leaseholdArea: 10, acts: { water: true, air: false } }).valid, false, act);
  }
  const coffee = calculateConsentFee({ activityType: COFFEE, consentType: 'CTO', pulpingType: 'dry', years: 2, acts: { water: true, air: false } });
  assert.equal(coffee.result.inputs.sector, 'coffee');
  assert.equal(coffee.result.summary.finalPayableFee, 10000);
  const aqua = calculateConsentFee({ activityType: AQUA, consentType: 'CTE', leaseholdArea: 10, acts: { water: true, air: false } });
  assert.equal(aqua.result.inputs.sector, 'aquaculture');
  assert.equal(aqua.result.summary.finalPayableFee, 10000);
  // Aqua does not accept KVA alone
  assert.equal(calculateConsentFee({ activityType: AQUA, consentType: 'CTE', dgRatingKva: 600, acts: { water: true, air: false } }).valid, false);
});

test('Six sector colour themes match the specified palettes exactly', async () => {
  const expected = {
    'Genset as the only source': ['#287A50', '#A8CBB4', '#EAF3EC'],
    'Aqua Culture Activities': ['#147D83', '#75C9C2', '#E5F5F2'],
    'Coffee Pulping Activities': ['#895638', '#C58B60', '#F5EDE3'],
    'Mining Projects': ['#596575', '#D19A45', '#ECEFF2'],
    'Industrial Sectors': ['#345B78', '#9EAFBD', '#EAF0F4'],
    'Local Bodies & Infrastructure Projects': ['#A15D49', '#D9BD98', '#EDE9DD'],
  };
  const cfg = (await invokeHandler({ method: 'GET', url: '/api/config' })).json();
  const themes = cfg.sectorThemes.themes;
  assert.deepEqual(Object.keys(themes).sort(), [...ACTIVITY_TYPES].sort());
  for (const [name, [primary, secondary, accent]] of Object.entries(expected)) {
    assert.deepEqual([themes[name].primary, themes[name].secondary, themes[name].accent], [primary, secondary, accent], name);
  }
  assert.equal(new Set(Object.values(themes).map((t) => t.id)).size, 6);
});

test('PDF is generated for every sector theme', async () => {
  const { buildThemeColors } = await import('../public/js/theme.js');
  const cfg = (await invokeHandler({ method: 'GET', url: '/api/config' })).json();
  for (const act of ACTIVITY_TYPES) {
    const input = act === AQUA
      ? { activityType: act, consentType: 'CTO', leaseholdArea: 12, years: 3, acts: { water: true, air: true } }
      : act === COFFEE
      ? { activityType: act, consentType: 'CTO', pulpingType: 'wet', years: 3, acts: { water: true, air: true } }
      : act === 'Mining Projects'
      ? { activityType: act, consentType: 'CTO', mineral: 'iron', leaseholdArea: 30, consentedCapacity: 25000, miningType: 'open_cast', years: 3, acts: { water: true, air: true } }
      : { activityType: act, consentType: 'CTO', dgRatingKva: 600, years: 3, acts: { water: true, air: true } };
    const r = calculateConsentFee(input);
    const pdf = new TextDecoder().decode(buildSummaryPdfBytes(r.result, buildThemeColors(cfg.sectorThemes.themes[act])));
    assert.match(pdf, /^%PDF-1\.4/);
    assert.match(pdf, /%%EOF\s*$/);
    assert.doesNotMatch(pdf, /NaN/);
  }
});

// ---------------------------------------------------------------------------
// Coffee Pulping, CTE (no years), State Discount
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setDiscountsFile, getAllDiscounts, setDiscountPercent } from '../src/services/discountStore.js';

const tmpDiscountFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gpcb-')), 'discounts.json');
setDiscountsFile(tmpDiscountFile);

const coffee = (over) =>
  calculateConsentFee({
    activityType: COFFEE,
    consentType: 'CTO',
    pulpingType: 'wet',
    years: 1,
    acts: { water: true, air: false },
    ...over,
  });

test('Coffee: CF = BF x PF (wet 1.25 -> 6,250, dry 1.00 -> 5,000)', () => {
  assert.equal(coffee({ pulpingType: 'wet' }).result.breakup.annualConsentFee, 6250);
  assert.equal(coffee({ pulpingType: 'dry' }).result.breakup.annualConsentFee, 5000);
  assert.equal(coffee({ pulpingType: 'Wet pulping' }).valid, true);
});

test('Coffee: CTE = 2 x CF with no years; CTO = CF x years; both Acts x2', () => {
  const cte = coffee({ consentType: 'CTE', years: undefined, acts: { water: true, air: true } });
  assert.equal(cte.valid, true);
  assert.equal(cte.result.inputs.yearsApplicable, false);
  assert.equal(cte.result.breakup.calculatedConsentFee, 12500);
  assert.equal(cte.result.summary.finalPayableFee, 25000);
  const cto = coffee({ pulpingType: 'dry', years: 7, acts: { water: true, air: true } });
  assert.equal(cto.result.breakup.calculatedConsentFee, 35000);
  assert.equal(cto.result.summary.finalPayableFee, 70000);
});

test('Coffee: pulping type is mandatory, years mandatory for CTO only, KVA ignored', () => {
  assert.ok(coffee({ pulpingType: '' }).errors.pulpingType);
  assert.ok(coffee({ pulpingType: 'steam' }).errors.pulpingType);
  assert.ok(coffee({ years: undefined }).errors.years);
  assert.ok(coffee({ years: 0 }).errors.years);
  assert.equal(coffee({ dgRatingKva: 900, years: 2 }).result.breakup.calculatedConsentFee, 12500);
  assert.equal(coffee({ dgRatingKva: undefined }).valid, true);
});

test('Coffee: breakup shows the pulping type and has no Calculated Consent Fee row in the UI list', () => {
  const r = coffee({ pulpingType: 'wet' });
  assert.equal(r.result.inputs.pulpingTypeLabel, 'Wet pulping');
  assert.equal(r.result.breakup.pulpingTypeLabel, 'Wet pulping (PF 1.25)');
  assert.match(r.result.summary.annualFeeFormulaText, /BF.*1\.25 \(PF\).*₹6,250/);
  const pdf = new TextDecoder().decode(buildSummaryPdfBytes(r.result));
  assert.match(pdf, /Type of Pulping/);
  assert.match(pdf, /Wet pulping/);
  assert.doesNotMatch(pdf, /Calculated Consent Fee/);
});

test('CTE has no years in any sector (nothing fixed, nothing shown)', () => {
  const inputs = [
    { activityType: BASE_ACTIVITY, dgRatingKva: 600 },
    { activityType: AQUA, leaseholdArea: 30 },
    { activityType: COFFEE, pulpingType: 'dry' },
  ];
  for (const base of inputs) {
    const r = calculateConsentFee({ ...base, consentType: 'CTE', years: 5, acts: { water: true, air: false } });
    assert.equal(r.valid, true, base.activityType);
    assert.equal(r.result.inputs.yearsApplicable, false);
    assert.equal(r.result.inputs.years, null);
    const pdf = new TextDecoder().decode(buildSummaryPdfBytes(r.result));
    assert.doesNotMatch(pdf, /Number of Years/);
    assert.doesNotMatch(pdf, /Fixed/);
  }
});

test('State Discount: defaults to 0% for every sector and leaves the fee unchanged', () => {
  const all = getAllDiscounts();
  assert.deepEqual(Object.keys(all), ACTIVITY_TYPES);
  assert.ok(Object.values(all).every((v) => v === 0));
  const s = coffee({ pulpingType: 'wet', years: 2 }).result.summary;
  assert.equal(s.stateDiscountPercent, 0);
  assert.equal(s.discountAmount, 0);
  assert.equal(s.subtotal, 12500);
  assert.equal(s.finalPayableFee, 12500);
  assert.equal(s.formatted.stateDiscount, '0%');
  assert.match(s.finalExplanation, /^Payable Fees ₹12,500 − Deducted Price after State Discount \(0%\) ₹0 = ₹12,500$/);
});

test('State Discount: applied to the subtotal, per sector, and editable', () => {
  setDiscountPercent(COFFEE, 10);
  const c = coffee({ pulpingType: 'wet', years: 2, acts: { water: true, air: true } }).result.summary;
  assert.equal(c.subtotal, 25000);
  assert.equal(c.discountAmount, 2500);
  assert.equal(c.finalPayableFee, 22500);
  assert.equal(c.formatted.discountAmount, '₹2,500');
  assert.equal(c.formatted.finalPayableFee, '₹22,500');
  // other sectors are not affected
  assert.equal(aq({ years: 1 }).result.summary.discountAmount, 0);
  setDiscountPercent(AQUA, 12.5);
  const a = aq({ leaseholdArea: 10, years: 1, acts: { water: true, air: false } }).result.summary;
  assert.equal(a.discountAmount, 625);
  assert.equal(a.finalPayableFee, 4375);
  setDiscountPercent(BASE_ACTIVITY, 100);
  assert.equal(cfe({ consentType: 'CTO', years: 2 }).result.summary.finalPayableFee, 0);
  // reset to default (0) removes the overrides
  [COFFEE, AQUA, BASE_ACTIVITY].forEach((act) => setDiscountPercent(act, 0));
  assert.deepEqual(JSON.parse(fs.readFileSync(tmpDiscountFile, 'utf8')), {});
});

test('State Discount API: list, edit, validation, optional admin password', async () => {
  const list = (await invokeHandler({ method: 'GET', url: '/api/discounts' })).json();
  assert.equal(list.passwordRequired, false);
  assert.equal(list.discounts.length, 6);
  assert.ok(list.discounts.every((d) => d.defaultPercent === 0 && d.percent === 0));

  const put = (body, headers) =>
    invokeHandler({ method: 'PUT', url: '/api/discounts', body, headers });
  const ok = await put({ activityType: COFFEE, percent: 15 });
  assert.equal(ok.status, 200);
  assert.equal(ok.json().discounts.find((d) => d.activityType === COFFEE).percent, 15);
  const calc = await invokeHandler({
    method: 'POST',
    url: '/api/calculate-fee',
    body: { activityType: COFFEE, consentType: 'CTE', pulpingType: 'dry', acts: { water: true, air: false } },
  });
  assert.equal(calc.json().result.summary.finalPayableFee, 8500); // 10,000 - 15%

  for (const bad of [-1, 101, 'abc', 1.234, null]) {
    assert.equal((await put({ activityType: COFFEE, percent: bad })).status, 400, String(bad));
  }
  assert.equal((await put({ activityType: 'Nope', percent: 5 })).status, 400);

  process.env.ADMIN_PASSWORD = 'secret';
  try {
    assert.equal((await invokeHandler({ method: 'GET', url: '/api/discounts' })).json().passwordRequired, true);
    assert.equal((await put({ activityType: COFFEE, percent: 5 })).status, 401);
    assert.equal((await put({ activityType: COFFEE, percent: 5 }, { 'x-admin-password': 'wrong' })).status, 401);
    assert.equal((await put({ activityType: COFFEE, percent: 5 }, { 'x-admin-password': 'secret' })).status, 200);
  } finally {
    delete process.env.ADMIN_PASSWORD;
  }
  setDiscountPercent(COFFEE, 0);
});

test('PDF: shows discount rows and the renamed final banner', () => {
  setDiscountPercent(COFFEE, 20);
  const r = coffee({ pulpingType: 'dry', years: 1 });
  setDiscountPercent(COFFEE, 0);
  const pdf = new TextDecoder().decode(buildSummaryPdfBytes(r.result));
  assert.match(pdf, /FINAL PAYABLE CONSENT FEES AFTER STATE DISCOUNT/);
  assert.match(pdf, /State Discount/);
  assert.match(pdf, /Rs\. 4,000/);
  assert.doesNotMatch(pdf, /NaN/);
});

test('State Discount page and config are served', async () => {
  const page = await invokeHandler({ method: 'GET', url: '/discounts.html' });
  assert.equal(page.status, 200);
  assert.match(page.text(), /State Discount/);
  const cfg = (await invokeHandler({ method: 'GET', url: '/api/config' })).json();
  assert.equal(cfg.coffeePulping.basicFee, 5000);
  assert.deepEqual(cfg.coffeePulping.pulpingTypes.map((p) => [p.id, p.factor, p.annualFee]), [['wet', 1.25, 6250], ['dry', 1, 5000]]);
});

// ---------------------------------------------------------------------------
// Mining Projects sector: CF = CC x MF x AF x TMF
// ---------------------------------------------------------------------------
const MINING = 'Mining Projects';
const mining = (over) =>
  calculateConsentFee({
    activityType: MINING,
    consentType: 'CTO',
    mineral: 'iron',
    leaseholdArea: 12,
    consentedCapacity: 50000,
    miningType: 'open_cast',
    years: 5,
    acts: { water: true, air: false },
    ...over,
  });

test('Mining: CF = CC x MF x AF x TMF, CTE = 2 x CF, CTO = CF x years', () => {
  // Iron MF 0.8, 12 ha AF 1.2, open cast TMF 1.25 -> 50,000 x 0.8 x 1.2 x 1.25 = 60,000
  const cte = mining({ consentType: 'CTE', years: undefined });
  assert.equal(cte.valid, true);
  assert.equal(cte.result.inputs.sector, 'mining');
  assert.equal(cte.result.breakup.annualConsentFee, 60000);
  assert.equal(cte.result.breakup.calculatedConsentFee, 120000);
  assert.equal(cte.result.inputs.yearsApplicable, false);
  const cto = mining({});
  assert.equal(cto.result.breakup.calculatedConsentFee, 300000);
  assert.equal(cto.result.summary.finalPayableFee, 300000);
  assert.match(cto.result.summary.annualFeeFormulaText, /\(CC\).*0\.80 \(MF\).*1\.20 \(AF\).*1\.25 \(TMF\).*₹60,000/);
  // Both Acts doubles the fee
  assert.equal(mining({ acts: { water: true, air: true } }).result.summary.finalPayableFee, 600000);
});

test('Mining: Mineral Factor comes from the table for every mineral group', () => {
  const mf = (mineral) => mining({ mineral, leaseholdArea: 1, consentedCapacity: 1000, miningType: 'underground', consentType: 'CTE' }).result.inputs.mineralFactor;
  for (const m of ['manganese', 'chromite', 'steatite', 'barites', 'mica', 'gold', 'uranium', 'silver', 'copper', 'lead', 'zinc']) assert.equal(mf(m), 1, m);
  for (const m of ['iron', 'bauxite', 'coal']) assert.equal(mf(m), 0.8, m);
  for (const m of ['dolomite', 'limestone', 'gypsum', 'feldspar', 'garnet', 'quartz', 'silica_stone', 'bentonite', 'pyropylite', 'graphite', 'phosphorite', 'clay_china', 'clay_white', 'clay_fire', 'clay_ball']) assert.equal(mf(m), 0.6, m);
  for (const m of ['stone_quarry', 'granite', 'marble', 'river_sand_river_bed_material', 'other_minerals']) assert.equal(mf(m), 0.4, m);
  // Label (as shown in the dropdown) is accepted too
  assert.equal(mf('Clay – Ball'), 0.6);
  assert.equal(mining({ mineral: 'unobtainium' }).valid, false);
});

test('Mining: Area Factor boundaries (upper limits inclusive) and Type of Mining Factor', () => {
  const af = (ha) => mining({ leaseholdArea: ha, consentType: 'CTE' }).result.inputs.areaFactor;
  assert.deepEqual([0.5, 5, 5.01, 25, 25.01, 100, 100.01, 500, 500.01, 5000].map(af), [1, 1, 1.2, 1.2, 1.4, 1.4, 1.6, 1.6, 1.7, 1.7]);
  const tmf = (t) => mining({ miningType: t, consentType: 'CTE' }).result.inputs.miningTypeFactor;
  assert.equal(tmf('open_cast'), 1.25);
  assert.equal(tmf('underground'), 1);
  assert.equal(tmf('Open cast mining'), 1.25);
});

test('Mining: validation (mineral, area, capacity, type of mining, years, acts)', () => {
  const bad = mining({ mineral: '', leaseholdArea: '-1', consentedCapacity: 0, miningType: '', years: 0, acts: {} });
  assert.equal(bad.valid, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['acts', 'consentedCapacity', 'leaseholdArea', 'mineral', 'miningType', 'years']);
  // CTE ignores years entirely
  assert.equal(mining({ consentType: 'CTE', years: 'abc' }).valid, true);
  // KVA is not accepted instead of the mining inputs
  assert.equal(calculateConsentFee({ activityType: MINING, consentType: 'CTE', dgRatingKva: 600, acts: { water: true, air: false } }).valid, false);
  assert.equal(mining({ consentedCapacity: '1e5' }).valid, false);
});

test('Mining: config, State Discount and PDF', async () => {
  const cfg = (await invokeHandler({ method: 'GET', url: '/api/config' })).json();
  assert.equal(cfg.mining.activityType, MINING);
  assert.deepEqual(cfg.mining.mineralGroups.map((g) => [g.factor, g.minerals.length]), [[1, 11], [0.8, 3], [0.6, 15], [0.4, 5]]);
  assert.deepEqual(cfg.mining.areaFactors.map((a) => a.factor), [1, 1.2, 1.4, 1.6, 1.7]);
  assert.deepEqual(cfg.mining.miningTypes.map((t) => [t.id, t.factor]), [['open_cast', 1.25], ['underground', 1]]);

  const withDiscount = mining({}, undefined);
  assert.equal(withDiscount.result.summary.stateDiscountPercent, 0);
  assert.equal(calculateConsentFee({ activityType: MINING, consentType: 'CTO', mineral: 'iron', leaseholdArea: 12, consentedCapacity: 50000, miningType: 'open_cast', years: 5, acts: { water: true, air: false } }, { discountPercent: 10 }).result.summary.finalPayableFee, 270000);

  const pdf = new TextDecoder().decode(buildSummaryPdfBytes(mining({}).result));
  assert.match(pdf, /Mineral/);
  assert.match(pdf, /Iron \\\(MF 0\.80\\\)/);
  assert.match(pdf, /Consented Capacity/);
  assert.match(pdf, /Open cast mining \\\(TMF 1\.25\\\)/);
  assert.match(pdf, /Rs\. 3,00,000/);
  assert.doesNotMatch(pdf, /KVA|NaN/);
});
