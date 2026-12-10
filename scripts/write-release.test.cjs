const assert = require('node:assert/strict');
const { test } = require('node:test');
const { versionFor } = require('./write-release.cjs');

test('successive first-parent commits increment the patch once', () => {
  const baseline = '8832d197620c7402778fbc948db6362db1ffcde5';
  assert.equal(versionFor(['first', baseline]), '1.0.1');
  assert.equal(versionFor(['second', 'first', baseline]), '1.0.2');
  assert.equal(versionFor(['third', 'second', 'first', baseline]), '1.0.3');
});

test('a rebuild yields the same version and archive builds use the package version', () => {
  const history = [
    'second',
    'first',
    'e4c25d3d15ba0d27375e56e1536ab62f3072a1d9',
  ];
  assert.equal(versionFor(history), '1.0.2');
  assert.equal(versionFor(history), '1.0.2');
  assert.equal(versionFor([]), '1.0.1');
});
