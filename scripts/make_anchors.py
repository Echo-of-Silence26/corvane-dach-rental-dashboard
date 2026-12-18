"""Independent reference calculation (Python, no shared code with the dashboard).
Writes tests/anchors.json, which tests/verify.js compares the dashboard logic against."""
import csv, json, datetime as dt
from collections import defaultdict
from decimal import Decimal

SRC = 'data/Corvane_Device_Export.csv'
REF = dt.date(2026, 12, 18)
DACH = {'Germany', 'Austria', 'Switzerland'}
rows = list(csv.DictReader(open(SRC, encoding='utf-8')))

def cents(r): return int((Decimal(r['Monthly rent net (EUR)']) * 100).to_integral_value())
def add_months(d, n):
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year; m += 1
    import calendar
    return dt.date(y, m, min(d.day, calendar.monthrange(y, m)[1]))

def agg(rs, key):
    out = defaultdict(lambda: {'n': 0, 'cents': 0, 'idle': 0, 'idleCents': 0})
    for r in rs:
        o = out[key(r)]
        o['n'] += 1; o['cents'] += cents(r)
        if r['Status'] == 'Unassigned':
            o['idle'] += 1; o['idleCents'] += cents(r)
    return dict(out)

def window(rs, months):
    to = add_months(REF, months)
    w = [r for r in rs if REF <= dt.date.fromisoformat(r['Rental end']) <= to]
    return {'devices': len(w), 'cents': sum(cents(r) for r in w), 'to': to.isoformat()}

def block(rs):
    idle = [r for r in rs if r['Status'] == 'Unassigned']
    swap = [r for r in rs if r['Status'] == 'In swap']
    w12 = [r for r in rs if REF <= dt.date.fromisoformat(r['Rental end']) <= add_months(REF, 12)]
    months = defaultdict(int)
    for r in w12: months[r['Rental end'][:7]] += 1
    ent12 = defaultdict(int)
    for r in w12: ent12[r['Entity']] += 1
    return {
        'devices': len(rs), 'cents': sum(cents(r) for r in rs),
        'idle': len(idle), 'idleCents': sum(cents(r) for r in idle), 'swap': len(swap),
        'byEntity': agg(rs, lambda r: r['Entity']),
        'byCountry': agg(rs, lambda r: r['Country']),
        'byBU': agg(rs, lambda r: r['Business unit']),
        'byType': agg(rs, lambda r: r['Device type']),
        'byClass': agg(rs, lambda r: r['Device class']),
        'win3': window(rs, 3), 'win6': window(rs, 6), 'win12': window(rs, 12),
        'months12': dict(sorted(months.items())), 'entity12': dict(ent12),
    }

dach = [r for r in rows if r['Country'] in DACH]
anchors = {'refDate': REF.isoformat(), 'groupDevices': len(rows),
           'groupCents': sum(cents(r) for r in rows), 'dach': block(dach), 'group': block(rows),
           'germany': block([r for r in rows if r['Country'] == 'Germany'])}
json.dump(anchors, open('tests/anchors.json', 'w'), indent=1, sort_keys=True)
print('anchors written', anchors['dach']['devices'], anchors['dach']['cents'])
