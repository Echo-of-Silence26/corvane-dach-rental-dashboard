# Corvane DACH device rental dashboard (Option A)

A static dashboard for the IT Director DACH of Corvane Group, built from three sources only:
the device export (`data/Corvane_Device_Export.csv`), the Everphone price sheet and the Corvane profile.
The price sheet and profile values live as constants at the top of `js/calc.js`.

## Open it
Double-click `index.html`. There is no server, build step or internet connection needed.

Pages
- **Spend**: rent by entity, country, business unit, device type and class. Entity comparison (€ per device, per employee). Idle devices.
- **Renewals**: devices reaching rental end within 3, 6 and 12 months, monthly timeline by entity, decision list with CSV download.
- A footer panel runs 19 checks live (rent against price sheet, dates, every breakdown adds up).

## Verify the numbers
```bash
python3 -I scripts/make_anchors.py   # independent reference calculation -> tests/anchors.json
node tests/verify.js                 # compares the dashboard logic with that reference
```
`tests/verify.js` also contains a negative control: a corrupted rent must be caught by the checks.

## If the export changes
```bash
node scripts/build-data.js           # re-embeds the CSV into data/export-data.js
python3 -I scripts/make_anchors.py && node tests/verify.js
```

## Deploy
Static site, no build. On Vercel: import the repository and set the root directory to this folder; framework preset "Other".

## Limits
The export is a snapshot: no history, no invoices, no holder names. The dashboard shows no forecasts or savings estimates.
The reference date defaults to the day the page is opened; windows (3/6/12 months) run from it.
