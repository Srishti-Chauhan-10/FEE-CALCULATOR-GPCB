# GPCB Fee Calculator — Calculation Transfer Report

## Scope and preservation

- ZIP 1 was inspected as the calculation reference; ZIP 2 was retained as the project base.
- No public HTML, CSS, browser-side UI, logo, layout, navigation, or dashboard files were modified.
- No ZIP 1 database, database file, encryption key, credential, environment file, or Python backend file was copied into ZIP 2.
- ZIP 2's Node.js API/service architecture, authentication, application records, Excel sync, and deployment files were left in place.

## Calculation rules transferred or aligned

1. **Stand Alone DG Set** — slab boundaries now match ZIP 1: below 250 KVA = ₹0; 250 to below 500 = ₹1,000; 500 to below 1,000 = ₹2,000; 1,000 and above = ₹5,000.
2. **Aqua Culture** — up to and including 5 hectares now uses ₹0 annual fee (rather than a pending/unknown fee); higher area slabs remain ₹5,000 / ₹25,000 / ₹1,00,000.
3. **Coffee Pulping** — Wet = ₹6,250 annual CF; Dry = ₹5,000 annual CF; CTE = 2 × CF per selected Act; CTO = CF × years.
4. **Mining** — retains the ZIP 1 formula CF = CC × MF × AF × TMF; CTO minimum-fee category defaults to Orange as in ZIP 1 when no colour category is supplied.
5. **Industry** — first-slab annual fee floors are now Green ₹5,000, Orange ₹7,500, Red ₹10,000; progressive SF/PIF slab computation remains in the existing ZIP 2 industry service.
6. **Local Bodies CTO** — fee is computed from the single-Act CF per selected Act; both Acts are charged independently; sewage slab upper bounds are inclusive; the STP payable minimum is treated as a fixed floor rather than being multiplied by CTO years.
7. **Minimum fees** — CPCB and GPCB minimums are independent floors; CTO minimum amounts are fixed and are not multiplied by the requested consent duration. State discount is calculated against the original gross amount and the payable amount is independently floored.
8. **Year validation** — CTO duration is constrained to whole numbers 1–99 in the calculation services, matching ZIP 1.

## Modified files

- `src/config/calculatorConfig.js`
- `src/config/aquaCultureConfig.js`
- `src/config/minimumFeeConfig.js`
- `src/config/localBodiesConfig.js`
- `src/services/feeCalculator.js`
- `src/services/aquaCultureFeeCalculator.js`
- `src/services/coffeePulpingFeeCalculator.js`
- `src/services/industryFeeCalculator.js`
- `src/services/localBodiesFeeCalculator.js`
- `src/services/miningFeeCalculator.js`
- `src/services/minimumFeeEngine.js`
- `tests/zip1-authoritative-parity.test.js` (new focused regression suite)
- `README.md`
- `CALCULATION_TRANSFER_REPORT.md` (new)

## Focused test results

Executed with Node.js 22 using `node --test tests/zip1-authoritative-parity.test.js`:

- DG Set slab boundaries — PASS
- Aqua Culture ≤5 ha zero-fee rule — PASS
- Coffee Wet/Dry and CTE/CTO multipliers — PASS
- Mining CC × MF × AF × TMF calculation — PASS
- Industry first-slab minimums for Green/Orange/Red — PASS
- Local Bodies inclusive sewage slab boundaries — PASS
- Independent minimum-fee floors and fixed CTO minimums — PASS
- Local Bodies CTO per-Act calculation and fixed STP minimum — PASS
- CTO year validation 1–99 — PASS

JavaScript syntax checks for all modified calculation/configuration files — PASS.

## Not verified / remaining gaps (important)

1. **Local Bodies CTE is not fully ported.** ZIP 1 calculates Local Bodies CTE using the Industry progressive capital-investment formula and Green/Orange/Red category. ZIP 2's existing Local Bodies form/payload only supplies land ownership, project type, and sewage KLD; it does not expose or submit the capital-investment and sector-category inputs required by ZIP 1. Adding those inputs would require changing the existing form/UI, which was explicitly prohibited. The current Local Bodies CTE path therefore cannot be made equivalent without a product decision about the input/UI contract.
2. **Live authority minimum-fee administration is not ported.** ZIP 1 reads CPCB/GPCB minimums from its SQLite `pollution_minimum_fee_matrix` and STP minimums from `stp_minimum_fee_matrix`, both administrator-managed. ZIP 2 has a different database schema and no matching minimum-fee matrix/admin management workflow. This pass aligns the available ZIP 2 configured minimums and uses its existing STP slab values, but it does not migrate ZIP 1's live matrix tables or management endpoints. No database schema or records were altered.
3. **Industry/LBI discount administration is not fully equivalent.** ZIP 1's Industry discount matrix is editable by slab × consent × category, and Local Bodies CTO discount is editable by sewage slab × project type × category. ZIP 2 has a simpler sector-level discount store and static industry/LBI defaults. Existing ZIP 2 administration was preserved; the full ZIP 1 matrix editing/data model is not present in ZIP 2.
4. **Full project test suite could not be completed.** `npm ci` did not finish in the execution environment, leaving required packages incomplete (`dotenv/config` could not be resolved). The focused calculation regression suite and syntax checks ran successfully, but API/database/authentication/Excel end-to-end tests were not executed.
5. **External database connectivity was not tested.** No real database credentials were supplied or fabricated. Admin login, dashboard reads/writes, application persistence, and Excel synchronization therefore remain unverified in this execution.

## Acceptance status

**Partial integration — not yet full acceptance.** The targeted formula changes listed above are implemented and the focused regression suite passes. The Local Bodies CTE input mismatch, dynamic fee/discount matrix administration, and unavailable end-to-end environment prevent an honest claim that every ZIP 1 rule and all live features have been fully verified in ZIP 2.
