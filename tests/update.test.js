// An open tab notices a new version of Pluger.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { versionOf, isNewer, canAutoReload } from '../src/update.js';

test('reads the list of file versions from a page', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const v = versionOf(page);
  assert.ok(v.includes('./src/app.js?v='));
  assert.equal(versionOf('<html>no map</html>'), '');
});

test('a changed file version counts as newer; same or missing does not', () => {
  const a = versionOf('<script type="importmap">{"imports":{"./a.js":"./a.js?v=1"}}</script>');
  const b = versionOf('<script type="importmap">\n{ "imports": {"./a.js":"./a.js?v=2"} }\n</script>');
  assert.equal(isNewer(a, b), true);
  assert.equal(isNewer(a, a), false);
  assert.equal(isNewer(a, ''), false);
});

test('never reloads by itself during a live run share', () => {
  assert.equal(canAutoReload('#/run/route'), true);
  assert.equal(canAutoReload('#/run/live'), false);
  assert.equal(canAutoReload('#/live/abc123'), false);
});
