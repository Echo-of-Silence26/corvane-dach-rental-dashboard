/* UI layer. All numbers come from Calc (js/calc.js); this file only formats and draws them. */
(function () {
  'use strict';
  var C = window.Calc;
  var ALL = C.loadRows(window.EXPORT_CSV);
  var DATA_CHECKS = C.dataChecks(ALL);
  var GROUP_TIER = C.tierPct(ALL.length);

  var SCOPES = {
    'DACH': { label: 'DACH', countries: C.DACH },
    'Germany': { label: 'Germany', countries: ['Germany'] },
    'Austria': { label: 'Austria', countries: ['Austria'] },
    'Switzerland': { label: 'Switzerland', countries: ['Switzerland'] },
    'Group': { label: 'Whole group (benchmark)', countries: null }
  };
  var COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647', '#7c8b8a', '#b5c0bf'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function todayISO() {
    var d = new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  var state = {
    scope: 'DACH', entity: '', ref: todayISO(), tab: 'spend',
    breakdown: 'entity', typeView: 'type', idleView: 'entity', win: 12, listLimit: 50, refInvalid: false
  };

  /* ---------- formatting ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function int(n) { return Math.round(n).toLocaleString('en-US'); }
  function eur(n, dec) {
    dec = dec == null ? 0 : dec;
    return '€' + n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function eurK(n) { return n >= 10000 ? '€' + (n / 1000).toFixed(1) + 'k' : eur(n); }
  function pct(x, d) { return (x * 100).toFixed(d == null ? 0 : d) + '%'; }
  function monthLabel(k) { return MONTHS[+k.slice(5, 7) - 1] + ' ' + k.slice(2, 4); }
  function dateLabel(iso) { return iso.slice(8, 10) + ' ' + MONTHS[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4); }

  /* ---------- state helpers ---------- */
  function scopeRows() {
    return C.scopeRows(ALL, { countries: SCOPES[state.scope].countries, entity: state.entity });
  }
  function entitiesInScope() {
    var rs = C.scopeRows(ALL, { countries: SCOPES[state.scope].countries });
    var seen = {};
    rs.forEach(function (r) { seen[r.entity] = 1; });
    return Object.keys(seen).sort();
  }
  function entityColors(rows) {
    var order = C.entityTable(rows).map(function (e) { return e.entity; });
    var m = {};
    order.forEach(function (e, i) { m[e] = COLORS[i % COLORS.length]; });
    return { order: order, color: m };
  }

  /* ---------- building blocks ---------- */
  function bars(items, color, narrow) {
    var max = items.reduce(function (a, i) { return Math.max(a, i.value); }, 0) || 1;
    return '<div class="bars' + (narrow ? ' narrow' : '') + '">' + items.map(function (i) {
      return '<div class="row"><span class="n" title="' + esc(i.name) + '">' + esc(i.name) + '</span>' +
        '<span class="b"><i style="width:' + (i.value / max * 100).toFixed(1) + '%;background:' + color + '"></i></span>' +
        '<span class="v">' + i.label + '</span></div>';
    }).join('') + '</div>';
  }
  function seg(name, options, current) {
    return '<span class="seg" role="group" aria-label="' + esc(name) + '">' + options.map(function (o) {
      return '<button data-act="' + name + '" data-val="' + o[0] + '" aria-pressed="' + (o[0] === current) + '">' + o[1] + '</button>';
    }).join('') + '</span>';
  }
  function kpi(l, v, s) {
    return '<div class="kpi"><div class="l">' + l + '</div><div class="v">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  }

  /* ---------- header ---------- */
  function renderControls() {
    var ents = entitiesInScope();
    var el = document.getElementById('controls');
    el.innerHTML =
      '<label>Scope<select id="sel-scope">' + Object.keys(SCOPES).map(function (k) {
        return '<option value="' + k + '"' + (k === state.scope ? ' selected' : '') + '>' + SCOPES[k].label + '</option>';
      }).join('') + '</select></label>' +
      '<label>Entity<select id="sel-entity"><option value="">All entities</option>' + ents.map(function (e) {
        return '<option value="' + esc(e) + '"' + (e === state.entity ? ' selected' : '') + '>' + esc(e) + '</option>';
      }).join('') + '</select></label>' +
      '<label>Reference date<input type="date" id="inp-ref" value="' + state.ref + '"' + (state.refInvalid ? ' class="invalid"' : '') + '></label>';
  }

  function renderKpis(rows) {
    var k = C.kpis(rows);
    var next = C.nextTier(ALL.length);
    document.getElementById('kpis').innerHTML =
      kpi('Devices', int(k.devices), pct(k.devices / ALL.length, 0) + ' of group (' + int(ALL.length) + ')') +
      kpi('Monthly rent', eur(k.monthly), 'net, after volume discount') +
      kpi('Annualised', '€' + (k.annual / 1e6).toFixed(2) + 'M', 'monthly rent × 12') +
      kpi('Discount tier', GROUP_TIER + '%', 'group: ' + int(ALL.length) + ' devices' + (next ? ', next tier from ' + int(next.min) : ''));
  }

  function renderTabs() {
    var tabs = [['spend', 'Spend'], ['renewals', 'Renewals']];
    document.getElementById('tabs').innerHTML = tabs.map(function (t) {
      return '<button class="tab" data-act="tab" data-val="' + t[0] + '"' + (state.tab === t[0] ? ' aria-current="page"' : '') + '>' + t[1] + '</button>';
    }).join('');
  }

  /* ---------- page 1: spend ---------- */
  function spendPage(rows) {
    if (!rows.length) return '<p class="empty">No devices in this scope.</p>';
    var k = C.kpis(rows);
    var table = C.entityTable(rows);
    var emp = table.reduce(function (a, e) { return a + (e.employees || 0); }, 0);
    var idle = C.idleSummary(rows);

    var sentences = [];
    if (table.length >= 5) {
      var top4 = table.slice(0, 4).reduce(function (a, e) { return a + e.cents; }, 0);
      sentences.push('Four entities carry ' + pct(top4 / k.cents, 0) + ' of monthly rent.');
    }
    if (emp) sentences.push('Rent per employee is ' + eur(k.monthly / emp, 2) + ' per month.');
    sentences.push('Idle devices cost ' + eur(idle.annual) + ' per year.');

    /* breakdown by entity / country / business unit */
    var keyFn = { entity: function (r) { return r.entity; }, country: function (r) { return r.country; }, bu: function (r) { return r.bu; } }[state.breakdown];
    var g1 = C.groupBy(rows, keyFn).sort(function (a, b) { return b.cents - a.cents || a.key.localeCompare(b.key); });
    var bd = bars(g1.map(function (g) {
      return { name: g.key, value: g.cents, label: eurK(g.cents / 100) + ' · ' + pct(g.cents / k.cents, 0) };
    }), '#257de0');

    /* by type / class */
    var keyFn2 = state.typeView === 'type' ? function (r) { return r.type; } : function (r) { return r.cls; };
    var g2 = C.groupBy(rows, keyFn2).sort(function (a, b) { return b.cents - a.cents || a.key.localeCompare(b.key); });
    var tv = bars(g2.map(function (g) {
      return { name: g.key, value: g.cents, label: pct(g.cents / k.cents, 0) + ' · ' + eur(g.cents / 100 / g.n, 2) + '/dev' };
    }), '#f47230', true);

    var cmp = '<div class="tbl-wrap"><table class="t"><thead><tr><th>Entity</th><th>Country</th><th>Devices</th><th>Rent / month</th><th>€ per device</th><th>Employees</th><th>Devices / employee</th><th>€ / employee</th></tr></thead><tbody>' +
      table.map(function (e) {
        return '<tr><td>' + esc(e.entity) + '</td><td class="l">' + esc(e.country) + '</td><td>' + int(e.devices) + '</td><td>' + eur(e.cents / 100) + '</td><td>' + e.perDevice.toFixed(2) +
          '</td><td>' + (e.employees ? int(e.employees) : '–') + '</td><td>' + (e.devPerEmp != null ? e.devPerEmp.toFixed(2) : '–') + '</td><td>' + (e.perEmp != null ? e.perEmp.toFixed(2) : '–') + '</td></tr>';
      }).join('') +
      '<tr class="total"><td>' + (table.length > 1 ? 'Total in scope' : 'Total') + '</td><td></td><td>' + int(k.devices) + '</td><td>' + eur(k.monthly) + '</td><td>' + k.avg.toFixed(2) +
      '</td><td>' + (emp ? int(emp) : '–') + '</td><td>' + (emp ? (k.devices / emp).toFixed(2) : '–') + '</td><td>' + (emp ? (k.monthly / emp).toFixed(2) : '–') + '</td></tr>' +
      '</tbody></table></div>';

    /* idle */
    var gi = C.groupBy(rows, state.idleView === 'entity' ? function (r) { return r.entity; } : function (r) { return r.bu; })
      .sort(function (a, b) { return b.idle - a.idle || a.key.localeCompare(b.key); });
    var idleBars = bars(gi.map(function (g) {
      return {
        name: g.key, value: g.idle,
        label: state.idleView === 'entity' ? g.idle + ' · ' + pct(g.idle / g.n, 2) : g.idle + ' of ' + int(g.n) + ' · ' + pct(g.idle / g.n, 2)
      };
    }), '#f47230');

    return '<p class="sowhat">' + sentences.join(' ') + '</p>' +
      '<div class="grid two">' +
        '<section class="card"><div class="card-head"><div><h2>Monthly rent</h2><p class="q">Share of the rent in scope</p></div>' +
          seg('breakdown', [['entity', 'Entity'], ['country', 'Country'], ['bu', 'Business unit']], state.breakdown) + '</div>' + bd + '</section>' +
        '<section class="card"><div class="card-head"><div><h2>By device</h2><p class="q">Share of rent · rent per device</p></div>' +
          seg('typeView', [['type', 'Type'], ['cls', 'Class']], state.typeView) + '</div>' + tv + '</section>' +
      '</div>' +
      '<section class="card"><h2>Entity comparison</h2><p class="q">Same measures for every entity. Employees come from the Corvane profile.</p>' + cmp + '</section>' +
      '<section class="card"><div class="card-head"><div><h2>Idle devices</h2><p class="q">Rented but not assigned to anyone</p></div>' +
        seg('idleView', [['entity', 'By entity'], ['bu', 'By business unit']], state.idleView) + '</div>' +
        '<div class="grid four" style="margin-bottom:14px">' +
          kpi('Unassigned', int(idle.idle), pct(idle.rate, 2) + ' of devices') +
          kpi('Idle cost / month', eur(idle.monthly, 2)) +
          kpi('Idle cost / year', eur(idle.annual, 2)) +
          kpi('In swap', int(idle.swap), 'replacement on its way') +
        '</div>' + idleBars +
        '<p class="muted" style="margin-top:8px">Each row shows idle devices, and the idle rate against all devices of that ' + (state.idleView === 'entity' ? 'entity' : 'business unit') + '.</p></section>';
  }

  /* ---------- page 2: renewals ---------- */
  function renewalsPage(rows) {
    if (!rows.length) return '<p class="empty">No devices in this scope.</p>';
    var ref = state.ref;
    var ws = [3, 6, 12].map(function (m) { return C.windowSummary(rows, ref, m); });
    var w12rows = C.windowRows(rows, ref, 12);
    var buckets = C.monthBuckets(w12rows);
    var peak = buckets.reduce(function (a, b) { return !a || b.n > a.n ? b : a; }, null);

    var so = ws[2].devices
      ? int(ws[2].devices) + ' devices (' + pct(ws[2].share, 1) + ' of the scope) reach rental end within 12 months, with ' + eur(ws[2].monthly) + ' monthly rent. Peak month: ' + monthLabel(peak.month) + ' with ' + int(peak.n) + ' devices.'
      : 'No rentals end within the next 12 months.';

    var cards = '<div class="grid three">' + ws.map(function (w) {
      return kpi('Within ' + w.months + ' months', int(w.devices), eur(w.monthly) + ' / month · ' + pct(w.share, 1) + ' of devices<br>until ' + dateLabel(w.to));
    }).join('') + '</div>';

    var ec = entityColors(rows);
    var maxN = buckets.reduce(function (a, b) { return Math.max(a, b.n); }, 0) || 1;
    var H = 140;
    var chart = '<div class="chart">' + buckets.map(function (b) {
      var segs = ec.order.filter(function (e) { return b.byEntity[e]; }).map(function (e) {
        var h = Math.max(1, Math.round(b.byEntity[e] / maxN * H));
        return '<div class="seg-bar" title="' + esc(e) + ': ' + b.byEntity[e] + '" style="height:' + h + 'px;background:' + ec.color[e] + '"></div>';
      }).join('');
      return '<div class="col"><div class="num">' + int(b.n) + '</div><div class="stack">' + segs + '</div></div>';
    }).join('') + '</div>' +
      '<div class="axis">' + buckets.map(function (b) { return '<span>' + monthLabel(b.month) + '</span>'; }).join('') + '</div>' +
      '<div class="legend">' + ec.order.map(function (e) { return '<span><i style="background:' + ec.color[e] + '"></i>' + esc(e) + '</span>'; }).join('') + '</div>';

    var byEnt = {};
    w12rows.forEach(function (r) { byEnt[r.entity] = (byEnt[r.entity] || 0) + 1; });
    var conc = bars(Object.keys(byEnt).map(function (e) { return { name: e, n: byEnt[e] }; })
      .sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); })
      .map(function (x) { return { name: x.name, value: x.n, label: int(x.n) + ' · ' + pct(x.n / w12rows.length, 0) }; }), '#257de0');

    var sel = C.windowSummary(rows, ref, state.win);
    var list = C.decisionList(C.windowRows(rows, ref, state.win));
    var shown = list.slice(0, state.listLimit);
    var tbl = '<div class="tbl-wrap"><table class="t"><thead><tr><th>Device ID</th><th class="l">Entity</th><th class="l">Business unit</th><th class="l">Model</th><th class="l">Class</th><th>Term</th><th>Rental end</th><th>Days</th><th>Rent</th><th class="l">Status</th></tr></thead><tbody>' +
      shown.map(function (r) {
        return '<tr><td>' + esc(r.id) + '</td><td class="l">' + esc(r.entity) + '</td><td class="l">' + esc(r.bu) + '</td><td class="l">' + esc(r.model) + '</td><td class="l">' + esc(r.cls) +
          '</td><td>' + r.term + '</td><td>' + r.end + '</td><td>' + C.daysBetween(ref, r.end) + '</td><td>' + eur(r.rent, 2) + '</td><td class="l">' + esc(r.status) + '</td></tr>';
      }).join('') + '</tbody></table></div>';

    return '<p class="sowhat">' + so + '</p>' + cards +
      '<section class="card"><h2>Devices reaching rental end, by month</h2><p class="q">Next 12 months, from ' + dateLabel(ref) + ' to ' + dateLabel(ws[2].to) + '. Bars are split by entity.</p>' +
        (buckets.length ? chart : '<p class="empty">No rentals end in this window.</p>') + '</section>' +
      '<section class="card"><h2>Where the next 12 months of expiries sit</h2><p class="q">Devices per entity and share of the ' + int(w12rows.length) + ' devices</p>' +
        (w12rows.length ? conc : '<p class="empty">No rentals end in this window.</p>') + '</section>' +
      '<section class="card"><div class="card-head"><div><h2>Decision list</h2><p class="q">Devices reaching rental end in the selected window, sorted by date. For each, the customer chooses to return, swap or keep renting.</p></div>' +
        '<div style="display:flex;gap:8px;align-items:center">' + seg('win', [[3, '3 months'], [6, '6 months'], [12, '12 months']], state.win) +
        '<button class="btn" data-act="csv">Download CSV</button></div></div>' +
        (list.length ? tbl : '<p class="empty">No devices in this window.</p>') +
        '<p class="muted" style="margin-top:8px">Showing ' + int(shown.length) + ' of ' + int(list.length) + ' devices (' + state.win + '-month card: ' + int(sel.devices) + '). ' +
        (shown.length < list.length ? '<button class="btn" data-act="more">Show 100 more</button>' : '') + '</p></section>';
  }

  /* ---------- checks ---------- */
  function renderChecks(rows) {
    var all = DATA_CHECKS.concat(C.viewChecks(ALL, rows, state.ref, state.win));
    var bad = all.filter(function (c) { return !c.ok; });
    var ok = !bad.length;
    document.getElementById('checks').innerHTML =
      '<details class="checks"><summary><span class="dot ' + (ok ? 'ok' : 'bad') + '"></span>' +
      '<b>' + (ok ? 'All ' + all.length + ' checks passed' : bad.length + ' of ' + all.length + ' checks failed') + '</b>' +
      '<span class="muted">Rent matches the price sheet, dates are consistent and every breakdown adds up to its total. Show details</span></summary><ul>' +
      all.map(function (c) {
        return '<li><span class="st ' + (c.ok ? 'ok' : 'bad') + '">' + (c.ok ? 'Pass' : 'Fail') + '</span><span>' + esc(c.label) + '</span><span class="dt">' + esc(c.detail) + '</span></li>';
      }).join('') + '</ul></details>';
  }

  /* ---------- render ---------- */
  function render(keepControls) {
    var rows = scopeRows();
    if (!keepControls) renderControls();
    renderKpis(rows);
    renderTabs();
    document.getElementById('page').innerHTML = state.tab === 'spend' ? spendPage(rows) : renewalsPage(rows);
    renderChecks(rows);
  }

  /* ---------- events ---------- */
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'sel-scope') { state.scope = t.value; state.entity = ''; state.listLimit = 50; render(); }
    else if (t.id === 'sel-entity') { state.entity = t.value; state.listLimit = 50; render(true); }
    else if (t.id === 'inp-ref') {
      if (C.isValidISO(t.value)) { state.ref = t.value; state.refInvalid = false; t.classList.remove('invalid'); state.listLimit = 50; render(true); }
      else { state.refInvalid = true; t.classList.add('invalid'); }
    }
  });

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act'), val = b.getAttribute('data-val');
    if (act === 'tab') { state.tab = val; window.scrollTo(0, 0); }
    else if (act === 'breakdown') state.breakdown = val;
    else if (act === 'typeView') state.typeView = val;
    else if (act === 'idleView') state.idleView = val;
    else if (act === 'win') { state.win = +val; state.listLimit = 50; }
    else if (act === 'more') state.listLimit += 100;
    else if (act === 'csv') { downloadCSV(); return; }
    render(true);
  });

  function downloadCSV() {
    var list = C.decisionList(C.windowRows(scopeRows(), state.ref, state.win));
    var blob = new Blob([C.toCSV(list, state.ref)], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'corvane_renewals_' + state.win + 'm_from_' + state.ref + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  render();
})();
