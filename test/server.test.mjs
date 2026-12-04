import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function start(directory) {
  const child = spawn(process.execPath, ['src/server.mjs'], {
    cwd: root, windowsHide: true,
    env: { ...process.env, PORT: '0', DATA_DIR: directory, PROJECT_DIR: '', TRUSTED_TEST_GLOB: '', GITHUB_TOKEN: '', MONITOR_INTERVAL_SECONDS: '30' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stopped = once(child, 'exit');
  let output = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { output += chunk; });
  for (let i = 0; i < 100; i += 1) {
    const address = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (address) return { address, stop: async () => { child.kill(); await stopped; } };
    if (child.exitCode !== null) break;
    await wait(30);
  }
  child.kill();
  await stopped;
  throw new Error('Borealis server did not start: ' + output);
}

test('local dashboard runs real checks and survives a restart', { timeout: 20_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'borealis-test-'));
  let server;
  try {
    server = await start(directory);
    const request = (path, options) => fetch(server.address + path, options);
    const get = async path => {
      const response = await request(path);
      assert.equal(response.status, 200);
      return response.json();
    };
    const post = async (path, payload) => {
      const response = await request('/api/' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const body = await response.json();
      assert.equal(response.status, 200, body.error);
      return body;
    };
    const html = await request('/');
    assert.equal(html.status, 200);
    assert.match(await html.text(), /Project Borealis/);
    assert.equal((await request('/aurora.jpg')).status, 200);
    assert.equal((await request('/.env')).status, 404);
    assert.equal((await request('/api/workspace', { headers: { Origin: 'https://example.org' } })).status, 403);
    assert.equal((await get('/health')).status, 'ok');

    const review = await post('reviews', { source: 'demo' });
    assert.equal(review.totalFindings, 1);
    assert.equal(review.findings[0].path, 'health.mjs');
    const result = await post('tests', { source: 'demo' });
    assert.equal(result.status, 'passed', result.output);
    assert.equal(result.passed, 2);
    const member = await post('members', { name: 'Dana', role: 'Maintainer' });
    const issue = await post('tasks', { title: 'Follow up on review', owner: member.id });
    await post('tasks/update', { id: issue.id, status: 'Done' });
    await post('members/remove', { id: member.id });

    const workspace = await get('/api/workspace');
    assert.equal(workspace.monitors[0].history[0].code, 200);
    const checked = await post('monitors/check', { id: workspace.monitors[0].id });
    assert.equal(checked.ok, true);
    assert.equal(workspace.tasks[0].status, 'Done');
    assert.equal(workspace.tasks[0].owner, '');
    assert.equal(workspace.billing.checkoutEnabled, false);
    assert.equal(workspace.billing.activePlan, 'core');

    await server.stop();
    server = null;
    server = await start(directory);
    const restored = await get('/api/workspace');
    assert.equal(restored.reviews[0].id, review.id);
    assert.equal(restored.tests[0].id, result.id);
    assert.equal(restored.tasks[0].id, issue.id);
    assert.equal(restored.monitors[0].url, server.address + '/health');
  } finally {
    await server?.stop();
    await rm(directory, { recursive: true, force: true });
  }
});
