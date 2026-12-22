import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const loaded = { exports: {} };
  cache.set(file, loaded);
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const dependency = name => name.startsWith('.') ? load(path.resolve(path.dirname(file), name + '.ts')) : require(name);
  new Function('require', 'module', 'exports', source)(dependency, loaded, loaded.exports);
  return loaded.exports;
}

const { availableStationChoices: choices } = load('lib/available-stations.ts');
const now = Date.parse('2026-12-20T00:00:00Z'); // 07:00 in Vietnam.
const trip = (from, to, extra = {}) => ({ from, to, departAt: '2026-12-21T08:00', availableSeats: 10, ...extra });
const trips = [
  trip('Bến xe Miền Đông', 'Bến xe Đà Lạt'),
  trip('Bến xe Miền Đông', 'Bến xe Đà Lạt'), // Duplicate departures do not duplicate stations.
  trip('Bến xe Miền Đông', 'Bến xe Huế'),
  trip('Bến xe Miền Tây', 'Bến xe Cần Thơ'),
  trip('Bến xe Huế', 'Bến xe Miền Tây', { availableSeats: 0 }),
  trip('Đã đóng bán', 'Không được hiện', { departAt: '2026-12-20T07:30' }),
  trip('Đã khởi hành', 'Không được hiện', { departAt: '2026-12-20T06:00' }),
  trip('Ngày lỗi', 'Không được hiện', { departAt: 'invalid' }),
  trip('Cùng bến', 'Cùng bến'),
];
const all = choices(trips, '', '', now);
assert.deepEqual(new Set(all.origins), new Set(['Bến xe Miền Đông', 'Bến xe Miền Tây']));
assert.deepEqual(new Set(all.destinations), new Set(['Bến xe Đà Lạt', 'Bến xe Huế', 'Bến xe Cần Thơ']));
assert.equal(all.from, '');
assert.equal(all.to, '');

const east = choices(trips, 'Bến xe Miền Đông', 'Bến xe Huế', now);
assert.equal(east.from, 'Bến xe Miền Đông');
assert.equal(east.to, 'Bến xe Huế');
assert.deepEqual(new Set(east.destinations), new Set(['Bến xe Đà Lạt', 'Bến xe Huế']));
assert.equal(choices(trips, 'Bến xe Miền Tây', east.to, now).to, '', 'Changing origin clears an incompatible destination.');
assert.equal(choices(trips, 'Bến xe Huế', 'Bến xe Miền Tây', now).from, '', 'A sold-out route must not create an origin option.');
assert.equal(choices(trips, east.to, east.from, now).to, '', 'Swapping must not invent a reverse route.');
assert.equal(choices(trips, 'mien dong', 'da lat', now).to, 'Bến xe Đà Lạt', 'Unique city links retain their canonical station.');
assert.equal(choices(trips, 'Bến xe Miền Đông', 'Bến xe Huế', now + 2 * 86400000).from, '', 'A stale catalogue cannot keep departed trips selectable.');
assert.deepEqual(choices([], 'Bến xe Miền Đông', 'Bến xe Đà Lạt', now), { origins: [], destinations: [], from: '', to: '' });
console.log('Available stations passed: real directions, seats, sales cutoff, stale selections, swapping and city links.');
