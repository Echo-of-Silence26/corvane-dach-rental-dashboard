/* Embeds the CSV into data/export-data.js so index.html also works when opened from disk (file://).
   Run: node scripts/build-data.js */
const fs = require('fs');
const path = require('path');
const csv = fs.readFileSync(path.join(__dirname, '../data/Corvane_Device_Export.csv'), 'utf8');
fs.writeFileSync(path.join(__dirname, '../data/export-data.js'), 'window.EXPORT_CSV = ' + JSON.stringify(csv) + ';\n');
console.log('export-data.js written,', csv.split('\n').length - 1, 'lines');
