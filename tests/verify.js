/* Compares the dashboard's calculation layer with the independent Python reference (tests/anchors.json).
   Run: node tests/verify.js */
const fs = require('fs');
const path = require('path');
const Calc = require('../js/calc.js');
const A = JSON.parse(fs.readFileSync(path.join(__dirname, 'anchors.json'), 'utf8'));
const rows = Calc.loadRows(fs.readFileSync(path.join(__dirname, '../data/Corvane_Device_Export.csv'), 'utf8'));

let pass = 0, fail = 0;
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.keys(v).sort().reduce((o, k) => (o[k] = canon(v[k]), o), {});
  return v;
}
function eq(label, got, want) {
  const ok = JSON.stringify(canon(got)) === JSON.stringify(canon(want));
  ok ? pass++ : fail++;
  if (!ok) console.log('FAIL', label, '\n   got ', JSON.stringify(got), '\n   want', JSON.stringify(want));
}

const REF = A.refDate;
eq('group devices', rows.length, A.groupDevices);
eq('group cents', Calc.sumCents(rows), A.groupCents);
eq('tier', Calc.tierPct(rows.length), 12);

function compare(name, scope, want) {
  const rs = Calc.scopeRows(rows, scope);
  const k = Calc.kpis(rs);
  eq(name + ' devices', k.devices, want.devices);
  eq(name + ' cents', k.cents, want.cents);
  eq(name + ' annual', k.annual, want.cents * 12 / 100);
  const idle = Calc.idleSummary(rs);
  eq(name + ' idle', idle.idle, want.idle);
  eq(name + ' idle cents', idle.monthlyCents, want.idleCents);
  eq(name + ' swap', idle.swap, want.swap);
  [['byEntity', r => r.entity], ['byCountry', r => r.country], ['byBU', r => r.bu],
   ['byType', r => r.type], ['byClass', r => r.cls]].forEach(([key, fn]) => {
    const got = {};
    Calc.groupBy(rs, fn).forEach(g => { got[g.key] = { n: g.n, cents: g.cents, idle: g.idle, idleCents: g.idleCents }; });
    eq(name + ' ' + key, got, want[key]);
  });
  [[3, 'win3'], [6, 'win6'], [12, 'win12']].forEach(([m, key]) => {
    const w = Calc.windowSummary(rs, REF, m);
    eq(name + ' ' + key, { devices: w.devices, cents: w.cents, to: w.to }, want[key]);
  });
  const mb = {};
  Calc.monthBuckets(Calc.windowRows(rs, REF, 12)).forEach(b => { if (b.n) mb[b.month] = b.n; });
  eq(name + ' months12', mb, want.months12);
  const e12 = {};
  Calc.windowRows(rs, REF, 12).forEach(r => { e12[r.entity] = (e12[r.entity] || 0) + 1; });
  eq(name + ' entity12', e12, want.entity12);
  eq(name + ' list size', Calc.decisionList(Calc.windowRows(rs, REF, 12)).length, want.win12.devices);
}

compare('DACH', { countries: Calc.DACH }, A.dach);
compare('Germany', { countries: ['Germany'] }, A.germany);
compare('Group', {}, A.group);

/* spot checks named in the metric definitions */
const dach = Calc.scopeRows(rows, { countries: Calc.DACH });
eq('DACH devices = 13,360', dach.length, 13360);
eq('DACH rent = 436,164.96', Calc.kpis(dach).monthly, 436164.96);
const emp = Calc.entityTable(dach).reduce((a, e) => a + e.employees, 0);
eq('DACH employees = 15,400', emp, 15400);
eq('DACH EUR per employee = 28.32', Math.round(Calc.kpis(dach).monthly / emp * 100) / 100, 28.32);
eq('DACH idle 242 / 8,299.28', [Calc.idleSummary(dach).idle, Calc.idleSummary(dach).monthly], [242, 8299.28]);
eq('DACH idle per year 99,591.36', Math.round(Calc.idleSummary(dach).annual * 100) / 100, 99591.36);
eq('DACH 12-month window 5,185', Calc.windowSummary(dach, REF, 12).devices, 5185);
eq('3-month window ends 2027-03-18', Calc.windowSummary(dach, REF, 3).to, '2027-03-18');

/* date helpers */
eq('addMonths end of month', Calc.addMonths('2026-08-31', 6), '2027-02-28');
eq('addMonths year roll', Calc.addMonths('2026-12-18', 12), '2027-12-18');
eq('addDays', Calc.addDays('2027-01-01', -1), '2026-12-31');

/* built-in checks must all pass on the real export */
Calc.dataChecks(rows).forEach(c => eq('dataCheck ' + c.id, c.ok, true));
[Calc.DACH, ['Germany'], ['Austria'], ['Switzerland'], null].forEach(cs => {
  const rs = Calc.scopeRows(rows, { countries: cs });
  [3, 6, 12].forEach(m => Calc.viewChecks(rows, rs, REF, m).forEach(c => eq('viewCheck ' + c.id + ' ' + (cs || 'group') + ' ' + m, c.ok, true)));
});

/* negative control: a corrupted rent must be caught */
const broken = rows.map(r => Object.assign({}, r));
broken[10].cents += 1;
eq('corrupted rent is detected', Calc.dataChecks(broken).find(c => c.id === 'rent').ok, false);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
