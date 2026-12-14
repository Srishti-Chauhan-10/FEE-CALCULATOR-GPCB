# GPCB Mini Consent Fee Calculator

Runs locally with plain Node.js. There are no npm packages to install.

## Run on localhost with VS Code

1. Install Node.js 18 or newer (https://nodejs.org). Check with `node --version`.
2. Unzip this project and open the folder in VS Code (File > Open Folder).
3. Open the terminal (Terminal > New Terminal, or Ctrl+`).
4. Start the server:

       npm start

5. Open http://localhost:3000 in your browser.
6. Stop the server with Ctrl+C.

To use a different port:

- Windows PowerShell: `$env:PORT=4000; npm start`
- macOS/Linux: `PORT=4000 npm start`

## Run the tests

    npm test

## Project layout

- `server.js` - web server and API (`/api/config`, `/api/calculate-fee`)
- `src/config/` - sectors (exactly six), fee slabs, sector colour themes
- `src/services/` - fee calculators (KVA-based, Aqua Culture, Coffee Pulping and Mining Projects)
- `public/` - website (HTML, CSS, JS, PDF generator, images)
- `tests/` - automated tests

## Sectors (Type of Activity)

1. Aqua Culture Activities (Leasehold Area in hectares; CTE = 2 x annual fee, fixed 5 years; CTO = annual fee x 0-99 years)
2. Coffee Pulping Activities
3. Genset as the only source
4. Industrial Sectors
5. Local Bodies & Infrastructure Projects
6. Mining Projects (Mineral, Leasehold Area, Consented Capacity and Type of Mining based)

Sector colours are defined in `src/config/sectorThemes.js`.

Aqua Culture "Up to 5 hectares": the annual fee is unconfirmed in the notification, so the calculator shows a pending message. Set the value in `src/config/aquaCultureConfig.js` (`AQUA_UP_TO_5_HA_ANNUAL_FEE`) once confirmed.

## Coffee Pulping, CTE and State Discount

- **CTE** (all sectors): the number of years is not asked or shown. CTE fee = 2 × CF. CTO still takes the years as input.
- **Coffee Pulping Activities**: pick *Wet* or *Dry* pulping instead of KVA / hectares. CF = BF × PF with BF = ₹5,000 per annum, PF wet = 1.25, dry = 1.00 (edit in `src/config/coffeePulpingConfig.js`).
- **State Discount**: open `/discounts.html` (link "State Discount" in the header). Defaults are 0% for every sector (`src/config/stateDiscountConfig.js`); edits are saved in `data/state-discounts.json`. The discount is applied to the subtotal.
  Set the `ADMIN_PASSWORD` environment variable to require a password for editing (open when not set).
  On Render's free plan the disk is not persistent, so saved edits are lost on redeploy; attach a persistent disk and set `DISCOUNTS_FILE` to a path on it to keep them.

## Mining Projects

- Inputs: *Mineral* (dropdown, grouped by Mineral Factor), *Leasehold Area* (ha), *Consented Capacity* (CC, tonnes per annum), *Type of Mining* (Open cast / Underground), plus Consent Type, Number of Years (CTO only) and Acts like every other sector.
- **CF = CC × MF × AF × TMF** - MF comes from the mineral, AF from the leasehold area slab, TMF from the type of mining.
- **CTE Fee = 2 × CF**; **CTO Fee = CF × Number of Years**; both Acts = 2× multiplier; State Discount applies to the subtotal.
- All factors (and the mineral list) live in `src/config/miningConfig.js`. The GPCB table's "minimum Rs. 10,000 per annum" is available as `MINING_MIN_ANNUAL_FEE` (set to 0 = not applied).

## Calculation logic transfer (ZIP 1 → ZIP 2)

The calculation services/configuration have been updated against the rules in ZIP 1 while retaining this project's existing Node.js structure and public UI files. See `CALCULATION_TRANSFER_REPORT.md` for the modified-file list, rule summary, verification results, and known integration gaps.

Important: this is a calculation-logic integration pass, not a claim that every ZIP 1 administrative/database capability has been recreated. In particular, ZIP 1's live authority minimum-fee matrix and Local Bodies CTE capital-investment workflow do not have equivalent database/admin/input support in this ZIP 2 project. Those differences are explicitly documented in the report and must be resolved before treating this package as production-ready or fully accepted.
