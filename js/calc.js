/*
 * Calculation layer for the Corvane DACH dashboard.
 * No DOM access here, so the same code runs in the browser and in the Node tests.
 * Sources: device export (CSV), price sheet and Corvane profile (constants below).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DACH = ['Germany', 'Austria', 'Switzerland'];

  /* Corvane profile (PDF), entities with an Everphone rental. */
  var PROFILE = {
    'Corvane Group GmbH':          { brand: 'Corvane',   country: 'Germany',     location: 'Frankfurt am Main', employees: 900,  since: 2019, id: 'CG-DE-01' },
    'Corvane Antriebstechnik GmbH':{ brand: 'Corvane',   country: 'Germany',     location: 'Stuttgart',         employees: 4200, since: 2019, id: 'CA-DE-02' },
    'Halvorsen Pumpen GmbH':       { brand: 'Halvorsen', country: 'Germany',     location: 'Hanover',           employees: 3100, since: 2020, id: 'HP-DE-03' },
    'Merito Hydraulik GmbH':       { brand: 'Merito',    country: 'Germany',     location: 'Dortmund',          employees: 2600, since: 2020, id: 'MH-DE-04' },
    'Brennholt Steuerungen GmbH':  { brand: 'Brennholt', country: 'Germany',     location: 'Nuremberg',         employees: 1900, since: 2021, id: 'BS-DE-05' },
    'Corvane Austria GmbH':        { brand: 'Corvane',   country: 'Austria',     location: 'Linz',              employees: 1400, since: 2021, id: 'CA-AT-06' },
    'Tessar Fluidtechnik AG':      { brand: 'Tessar',    country: 'Switzerland', location: 'Winterthur',        employees: 1300, since: 2022, id: 'TF-CH-07' },
    'Ondra Automation B.V.':       { brand: 'Ondra',     country: 'Netherlands', location: 'Eindhoven',         employees: 2800, since: 2022, id: 'OA-NL-08' },
    'Corvane Benelux B.V.':        { brand: 'Corvane',   country: 'Netherlands', location: 'Rotterdam',         employees: 1700, since: 2022, id: 'CB-NL-09' },
    'Halvorsen Belgium NV':        { brand: 'Halvorsen', country: 'Belgium',     location: 'Antwerp',           employees: 1200, since: 2023, id: 'HB-BE-10' }
  };

  /* Price sheet: list price per device class and term (EUR per month, before discount). */
  var PRICES = {
    'Smartphone Basic':    { models: ['Galaxy A55', 'Galaxy A56'], 24: 19, 36: 15 },
    'Smartphone Standard': { models: ['iPhone 15', 'iPhone 16'], 24: 34, 36: 27 },
    'Smartphone Premium':  { models: ['iPhone 17', 'Galaxy S24', 'Galaxy S25'], 24: 42, 36: 34 },
    'Tablet Standard':     { models: ['iPad 10', 'iPad 11'], 24: 26, 36: 21 },
    'Tablet Premium':      { models: ['iPad Air 13', 'Galaxy Tab S9', 'Galaxy Tab S10'], 24: 36, 36: 29 },
    'Laptop Standard':     { models: ['ThinkPad T14', 'Latitude 5440', 'Latitude 5450'], 24: 58, 36: 47 },
    'Laptop Premium':      { models: ['MacBook Air 13'], 24: 68, 36: 55 }
  };

  /* Price sheet: volume discount by number of all rented devices in the group. */
  var TIERS = [
    { min: 0,     max: 999,      pct: 0 },
    { min: 1000,  max: 4999,     pct: 5 },
    { min: 5000,  max: 9999,     pct: 8 },
    { min: 10000, max: 19999,    pct: 12 },
    { min: 20000, max: Infinity, pct: 15 }
  ];

  /* ---------- parsing ---------- */

  function parseCSV(text) {
    var lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(function (l) { return l.length; });
    var head = lines[0].split(',');
    var out = [];
    for (var i = 1; i < lines.length; i++) {
      var p = lines[i].split(',');
      var o = {};
      for (var j = 0; j < head.length; j++) o[head[j]] = p[j];
      out.push(o);
    }
    return out;
  }

  function loadRows(text) {
    return parseCSV(text).map(function (r) {
      var rent = parseFloat(r['Monthly rent net (EUR)']);
      return {
        id: r['Device ID'],
        entity: r['Entity'],
        entityId: r['Entity ID'],
        brand: r['Brand'],
        country: r['Country'],
        bu: r['Business unit'],
        type: r['Device type'],
        maker: r['Manufacturer'],
        model: r['Model'],
        cls: r['Device class'],
        start: r['Rental start'],
        term: parseInt(r['Term (months)'], 10),
        end: r['Rental end'],
        rent: rent,
        cents: Math.round(rent * 100),
        status: r['Status']
      };
    });
  }

  /* ---------- dates (UTC, ISO strings) ---------- */

  function toDate(iso) {
    var p = iso.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }
  function toISO(d) { return d.toISOString().slice(0, 10); }
  function addMonths(iso, n) {
    var p = iso.split('-').map(Number);
    var idx = p[1] - 1 + n;
    var y = p[0] + Math.floor(idx / 12);
    var m = ((idx % 12) + 12) % 12;
    var dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return toISO(new Date(Date.UTC(y, m, Math.min(p[2], dim))));
  }
  function addDays(iso, n) {
    var d = toDate(iso);
    d.setUTCDate(d.getUTCDate() + n);
    return toISO(d);
  }
  function daysBetween(a, b) {
    return Math.round((toDate(b) - toDate(a)) / 86400000);
  }
  function isValidISO(s) {
    return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && toISO(toDate(s)) === s;
  }

  /* ---------- pricing ---------- */

  function tierPct(deviceCount) {
    for (var i = 0; i < TIERS.length; i++) {
      if (deviceCount >= TIERS[i].min && deviceCount <= TIERS[i].max) return TIERS[i].pct;
    }
    return 0;
  }
  function nextTier(deviceCount) {
    for (var i = 0; i < TIERS.length; i++) if (TIERS[i].min > deviceCount) return TIERS[i];
    return null;
  }
  function expectedCents(cls, term, pct) {
    var list = PRICES[cls] && PRICES[cls][term];
    if (list == null) return null;
    return Math.round(list * (100 - pct)); // list * 100 cents * (100 - pct) / 100
  }

  /* ---------- scope ---------- */

  function scopeRows(rows, scope) {
    var countries = scope.countries;
    var entity = scope.entity;
    return rows.filter(function (r) {
      if (countries && countries.indexOf(r.country) < 0) return false;
      if (entity && r.entity !== entity) return false;
      return true;
    });
  }

  /* ---------- aggregates ---------- */

  function sumCents(rows) {
    var s = 0;
    for (var i = 0; i < rows.length; i++) s += rows[i].cents;
    return s;
  }

  function kpis(rows) {
    var cents = sumCents(rows);
    return {
      devices: rows.length,
      cents: cents,
      monthly: cents / 100,
      annual: cents * 12 / 100,
      avg: rows.length ? cents / 100 / rows.length : 0
    };
  }

  function groupBy(rows, keyFn) {
    var m = {};
    rows.forEach(function (r) {
      var k = keyFn(r);
      var g = m[k] || (m[k] = { key: k, n: 0, cents: 0, idle: 0, idleCents: 0, swap: 0 });
      g.n++;
      g.cents += r.cents;
      if (r.status === 'Unassigned') { g.idle++; g.idleCents += r.cents; }
      if (r.status === 'In swap') g.swap++;
    });
    return Object.keys(m).map(function (k) { return m[k]; });
  }

  function entityTable(rows) {
    return groupBy(rows, function (r) { return r.entity; }).map(function (g) {
      var p = PROFILE[g.key];
      var emp = p ? p.employees : null;
      return {
        entity: g.key,
        country: p ? p.country : '',
        devices: g.n,
        cents: g.cents,
        perDevice: g.cents / 100 / g.n,
        employees: emp,
        devPerEmp: emp ? g.n / emp : null,
        perEmp: emp ? g.cents / 100 / emp : null
      };
    }).sort(function (a, b) { return b.cents - a.cents || a.entity.localeCompare(b.entity); });
  }

  function idleSummary(rows) {
    var idle = rows.filter(function (r) { return r.status === 'Unassigned'; });
    var swap = rows.filter(function (r) { return r.status === 'In swap'; });
    var cents = sumCents(idle);
    return {
      idle: idle.length,
      rate: rows.length ? idle.length / rows.length : 0,
      monthlyCents: cents,
      monthly: cents / 100,
      annual: cents * 12 / 100,
      swap: swap.length
    };
  }

  /* ---------- renewals ---------- */

  function windowEnd(refISO, months) { return addMonths(refISO, months); }

  function windowRows(rows, refISO, months) {
    var to = windowEnd(refISO, months);
    return rows.filter(function (r) { return r.end >= refISO && r.end <= to; });
  }

  function windowSummary(rows, refISO, months) {
    var w = windowRows(rows, refISO, months);
    var cents = sumCents(w);
    return {
      months: months,
      to: windowEnd(refISO, months),
      devices: w.length,
      cents: cents,
      monthly: cents / 100,
      share: rows.length ? w.length / rows.length : 0
    };
  }

  /* devices per calendar month of rental end, split by entity */
  function monthBuckets(winRows) {
    var m = {};
    winRows.forEach(function (r) {
      var k = r.end.slice(0, 7);
      var b = m[k] || (m[k] = { month: k, n: 0, cents: 0, byEntity: {} });
      b.n++;
      b.cents += r.cents;
      b.byEntity[r.entity] = (b.byEntity[r.entity] || 0) + 1;
    });
    var keys = Object.keys(m).sort();
    if (!keys.length) return [];
    var out = [];
    var cur = keys[0];
    var last = keys[keys.length - 1];
    while (cur <= last) {
      out.push(m[cur] || { month: cur, n: 0, cents: 0, byEntity: {} });
      var y = +cur.slice(0, 4), mo = +cur.slice(5, 7);
      mo++; if (mo > 12) { mo = 1; y++; }
      cur = y + '-' + (mo < 10 ? '0' + mo : mo);
    }
    return out;
  }

  function decisionList(winRows) {
    return winRows.slice().sort(function (a, b) {
      return a.end < b.end ? -1 : a.end > b.end ? 1 :
        a.entity < b.entity ? -1 : a.entity > b.entity ? 1 :
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }

  function toCSV(list, refISO) {
    var head = ['Device ID', 'Entity', 'Country', 'Business unit', 'Model', 'Device class', 'Term (months)',
      'Rental end', 'Days to end', 'Monthly rent net (EUR)', 'Status'];
    var lines = [head.join(',')];
    list.forEach(function (r) {
      lines.push([r.id, r.entity, r.country, r.bu, r.model, r.cls, r.term, r.end,
        daysBetween(refISO, r.end), r.rent.toFixed(2), r.status].join(','));
    });
    return '\uFEFF' + lines.join('\n');
  }

  /* ---------- checks ---------- */

  function check(id, label, ok, detail) { return { id: id, label: label, ok: !!ok, detail: detail }; }

  /* Checks on the whole export. They do not depend on the scope. */
  function dataChecks(allRows) {
    var out = [];
    var n = allRows.length;
    out.push(check('rows', 'Export has 18,000 devices (group total in the case brief)', n === 18000, n.toLocaleString('en-US') + ' rows'));

    var ids = {}, dup = 0;
    allRows.forEach(function (r) { if (ids[r.id]) dup++; ids[r.id] = 1; });
    out.push(check('dup', 'No duplicate device IDs', dup === 0, dup + ' duplicates'));

    var bad = allRows.filter(function (r) {
      return !isFinite(r.rent) || !isValidISO(r.start) || !isValidISO(r.end) || !(r.term === 24 || r.term === 36);
    }).length;
    out.push(check('valid', 'All rents, dates and terms are valid', bad === 0, bad + ' invalid rows'));

    var pct = tierPct(n);
    var rentBad = allRows.filter(function (r) { return r.cents !== expectedCents(r.cls, r.term, pct); }).length;
    out.push(check('rent', 'Monthly rent = list price × (1 − ' + pct + '% discount tier) for every device',
      rentBad === 0, rentBad + ' mismatches, tier from ' + n.toLocaleString('en-US') + ' group devices'));

    var endBad = allRows.filter(function (r) { return r.end !== addDays(addMonths(r.start, r.term), -1); }).length;
    out.push(check('end', 'Rental end = rental start + term − 1 day for every device', endBad === 0, endBad + ' mismatches'));

    var modelToClass = {};
    Object.keys(PRICES).forEach(function (c) { PRICES[c].models.forEach(function (m) { modelToClass[m] = c; }); });
    var clsBad = allRows.filter(function (r) { return modelToClass[r.model] !== r.cls; }).length;
    out.push(check('class', 'Every model sits in the device class the price sheet assigns', clsBad === 0, clsBad + ' mismatches'));

    var profBad = allRows.filter(function (r) {
      var p = PROFILE[r.entity];
      return !p || p.country !== r.country || p.brand !== r.brand || p.id !== r.entityId;
    }).length;
    var ents = {};
    allRows.forEach(function (r) { ents[r.entity] = 1; });
    out.push(check('profile', 'Entities in the export match the Corvane profile (brand, country, ID)',
      profBad === 0, Object.keys(ents).length + ' of 14 entities have rentals; ' + profBad + ' rows without a match'));
    return out;
  }

  /* Tie-out checks for what is currently on screen. */
  function viewChecks(allRows, rows, refISO, winMonths) {
    var out = [];
    var k = kpis(rows);
    function tie(id, label, keyFn, field) {
      var gs = groupBy(rows, keyFn);
      var s = gs.reduce(function (a, g) { return a + g[field]; }, 0);
      var total = field === 'cents' ? k.cents : field === 'n' ? k.devices : idleSummary(rows).idle;
      out.push(check(id, label, s === total, s + ' vs ' + total));
    }
    tie('t-ent', 'Rent by entity adds up to the total', function (r) { return r.entity; }, 'cents');
    tie('t-cty', 'Rent by country adds up to the total', function (r) { return r.country; }, 'cents');
    tie('t-bu', 'Rent by business unit adds up to the total', function (r) { return r.bu; }, 'cents');
    tie('t-type', 'Rent by device type adds up to the total', function (r) { return r.type; }, 'cents');
    tie('t-cls', 'Rent by device class adds up to the total', function (r) { return r.cls; }, 'cents');
    tie('t-dev', 'Devices by entity add up to the total', function (r) { return r.entity; }, 'n');
    tie('t-idle-ent', 'Idle devices by entity add up to the idle total', function (r) { return r.entity; }, 'idle');
    tie('t-idle-bu', 'Idle devices by business unit add up to the idle total', function (r) { return r.bu; }, 'idle');

    var w3 = windowSummary(rows, refISO, 3), w6 = windowSummary(rows, refISO, 6), w12 = windowSummary(rows, refISO, 12);
    out.push(check('t-win', '3-month window ≤ 6-month window ≤ 12-month window',
      w3.devices <= w6.devices && w6.devices <= w12.devices, w3.devices + ' ≤ ' + w6.devices + ' ≤ ' + w12.devices));

    var wr = windowRows(rows, refISO, 12);
    var mb = monthBuckets(wr).reduce(function (a, b) { return a + b.n; }, 0);
    out.push(check('t-month', 'Monthly renewal bars add up to the 12-month card', mb === w12.devices, mb + ' vs ' + w12.devices));

    var sel = windowSummary(rows, refISO, winMonths);
    var list = decisionList(windowRows(rows, refISO, winMonths)).length;
    out.push(check('t-list', 'Decision list rows equal the ' + winMonths + '-month card', list === sel.devices, list + ' vs ' + sel.devices));

    var ents = {};
    rows.forEach(function (r) { ents[r.entity] = 1; });
    var empTable = entityTable(rows).reduce(function (a, e) { return a + (e.employees || 0); }, 0);
    var empProfile = Object.keys(ents).reduce(function (a, e) { return a + (PROFILE[e] ? PROFILE[e].employees : 0); }, 0);
    out.push(check('t-emp', 'Employees in the comparison equal the Corvane profile', empTable === empProfile,
      empTable.toLocaleString('en-US') + ' vs ' + empProfile.toLocaleString('en-US')));
    return out;
  }

  return {
    DACH: DACH, PROFILE: PROFILE, PRICES: PRICES, TIERS: TIERS,
    parseCSV: parseCSV, loadRows: loadRows,
    addMonths: addMonths, addDays: addDays, daysBetween: daysBetween, isValidISO: isValidISO,
    tierPct: tierPct, nextTier: nextTier, expectedCents: expectedCents,
    scopeRows: scopeRows, sumCents: sumCents, kpis: kpis, groupBy: groupBy,
    entityTable: entityTable, idleSummary: idleSummary,
    windowRows: windowRows, windowSummary: windowSummary, monthBuckets: monthBuckets,
    decisionList: decisionList, toCSV: toCSV,
    dataChecks: dataChecks, viewChecks: viewChecks
  };
});
