#!/usr/bin/env node
// TempleDB v1 live monitor for Node.js 22+ on Linux. Read only.
// node watch-templedb.cjs [path/to/TempleDB.TXT]
// Compare snapshots by record ID. Several rapid saves can appear as one.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { homedir } = require('node:os');
const file = path.resolve(process.argv[2] || path.join(homedir(), 'TempleOS', 'TempleDB.TXT'));
const folder = path.dirname(file);
const { O_RDONLY, O_NONBLOCK, O_NOFOLLOW } = fs.constants;
const categories = ['', 'Apps', 'Games', 'Demos', 'Docs', 'Music'];
const decode = s => JSON.parse('"' + s + '"');
const quote = s => JSON.stringify(s).replace(/[\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
  c => '\\u' + c.charCodeAt(0).toString(16).padStart(4,'0'));
function log(message) {
  const time = new Date();
  console.log(time.toTimeString().slice(0, 8) + '.' + String(time.getMilliseconds()).padStart(3, '0') + '  ' + message);
}

function readFile() {
  const fd = fs.openSync(file, O_RDONLY | O_NONBLOCK | O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > 262144) throw Error('Expected a TempleDB v1 file');
    const data = Buffer.alloc(stat.size);
    if (fs.readSync(fd, data) !== data.length) throw Error('Incomplete read');
    return data.toString('latin1');
  } finally {
    fs.closeSync(fd);
  }
}

function parse(data) {
  if (!data.endsWith('\n') || /[^\t\n -~]/.test(data)) throw Error('Incomplete database');
  const lines = data.slice(0, -1).split('\n');
  const header = /^TDB1\t(\d{6})$/.exec(lines.shift());
  if (!header || !Number(header[1]) || lines.length > 300) throw Error('Invalid header');
  const rows = new Map();
  for (const line of lines) {
    const parts = line.split('\t');
    const [id, cat, star, icon, date, title, src, summary] = parts;
    if (parts.length !== 8 || !/^\d{6}$/.test(id) || +id < 1 || +id >= +header[1] ||
        rows.has(+id) || !/^[1-5]$/.test(cat) || !/^[01]$/.test(star) ||
        !/^(0\d|1[01])$/.test(icon) || !/^\d{4}-\d\d-\d\d$/.test(date))
      throw Error('Invalid row');
    const row = {title: decode(title), category: categories[+cat], saved: star === '1',
      icon: +icon, path: decode(src), summary: decode(summary), date};
    if (!row.title.trim() || row.title.length > 80 || /[\r\n\t]/.test(row.title + row.path) ||
        row.path.length > 145 || row.summary.length > 1200) throw Error('Invalid fields');
    rows.set(+id, row);
  }
  return rows;
}

function changes(before, after) {
  for (const [id, row] of after) {
    const old = before.get(id);
    if (!old) {
      log('INSERT  #' + id + '  ' + quote(row.title));
      continue;
    }
    const diff = Object.keys(row).filter(k => row[k] !== old[k]);
    if (!diff.length) continue;
    const fields = diff.map(k => k + ' ' + quote(old[k]) + ' → ' + quote(row[k]));
    const label = diff.includes('title') ? '' : quote(row.title) + '  ';
    log('UPDATE  #' + id + '  ' + label + fields.join('  |  '));
  }
  for (const [id, row] of before) {
    if (!after.has(id)) log('DELETE  #' + id + '  ' + quote(row.title));
  }
}

let previous, lastText, warning, watcher;
function refresh() {
  try {
    const text = readFile();
    if (text === lastText && !warning) return;
    const rows = parse(text);
    if (!previous || warning) log('READY   ' + rows.size + ' records');
    if (previous) changes(previous, rows);
    lastText = text;
    previous = rows;
    warning = null;
  } catch (error) {
    const reason = error.code === 'ENOENT' ? 'Waiting for the database file' :
      error.code ? 'Cannot read the database (' + error.code + ')' :
      'Waiting for a complete, valid TempleDB v1 file';
    if (warning !== reason) log('WAIT    ' + reason);
    warning = reason;
  }
}

// TempleDB renames a fresh file onto the old one. Follow the directory
// to catch subsequent saves. Periodic checks also cover missed events.
function connect() {
  if (!watcher) {
    try {
      watcher = fs.watch(folder, (event, name) => {
        if (!name || name === path.basename(file)) refresh();
        if (event === 'rename' && name === path.basename(folder)) disconnect();
      });
      watcher.on('error', disconnect);
    } catch { /* Retry if the directory has not been created yet. */ }
  }
  refresh();
}
function disconnect() {
  watcher?.close();
  watcher = null;
}
console.log('Watching ' + quote(file) + '  •  Ctrl+C to stop');
connect();
setInterval(connect, 1000);
