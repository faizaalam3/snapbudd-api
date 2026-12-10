const { spawnSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { version: baseVersion } = require('../package.json');

const root = resolve(__dirname, '..');

// The last releases before health began reporting build versions.
const baselines = new Set([
  '8832d197620c7402778fbc948db6362db1ffcde5',
  'e4c25d3d15ba0d27375e56e1536ab62f3072a1d9',
]);
const sha = /^[a-f0-9]{40}$/;

function git(...args) {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 4 * 1024 * 1024,
  });
  return result.status === 0 ? result.stdout.trim() : '';
}

function versionFor(history) {
  const baseline = history.findIndex((commit) => baselines.has(commit));
  if (baseline < 0) return baseVersion;
  const [major, minor, patch] = baseVersion.split('.').map(Number);
  return `${major}.${minor}.${patch + Math.max(0, baseline - 1)}`;
}

function writeRelease() {
  const renderCommit = process.env.RENDER_GIT_COMMIT;
  const head = git('rev-parse', 'HEAD');
  const revision = sha.test(renderCommit ?? '') ? renderCommit : head;
  if (head && sha.test(renderCommit ?? '') && revision !== head) {
    throw new Error('Render revision does not match the checked-out source.');
  }
  let history = sha.test(revision)
    ? git('rev-list', '--first-parent', revision).split('\n')
    : [];

  if (
    renderCommit &&
    !history.some((commit) => baselines.has(commit)) &&
    git('rev-parse', '--is-shallow-repository') === 'true'
  ) {
    git('fetch', '--unshallow', '--no-tags', 'origin');
    history = git('rev-list', '--first-parent', revision).split('\n');
  }
  if (renderCommit && !history.some((commit) => baselines.has(commit))) {
    console.warn(
      'Release baseline unavailable. Using package version and Render revision.',
    );
  }

  writeFileSync(
    resolve(root, 'dist', 'release.json'),
    JSON.stringify({
      version: versionFor(history),
      revision: sha.test(revision) ? revision : null,
    }) + '\n',
    'utf8',
  );
}

if (require.main === module) writeRelease();
module.exports = { versionFor };
