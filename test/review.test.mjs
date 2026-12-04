import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubClient, parseRepo } from '../src/github.mjs';
import { monitorUrl, probe } from '../src/monitor.mjs';
import { reviewPatch, reviewText } from '../src/review.mjs';

test('flags a likely secret without returning its value', () => {
  const value = 'fictional-test-value-123';
  const findings = reviewText('src.js', 'const password = "' + value + '";');
  assert.equal(findings[0].rule, 'credential-literal');
  assert.equal(findings[0].line, 1);
  assert.equal(JSON.stringify(findings).includes(value), false);
});

test('review counts only new patch lines and keeps their locations', () => {
  const patch = ['@@ -5,3 +7,3 @@', ' shared();', '-// TODO old', '+// TODO new', ' other();'].join('\n');
  const findings = reviewPatch('src.js', patch);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 8);
  assert.equal(findings[0].rule, 'follow-up');
});

test('GitHub validates input and reads the right paths using only GET', async () => {
  assert.throws(() => parseRepo('https://other.example/demo'), /owner\/name/);
  assert.throws(() => parseRepo('owner/..'), /owner\/name/);
  assert.equal(parseRepo('https://github.com/owner/demo/'), 'owner/demo');
  const calls = [];
  const gh = githubClient({ token: 'unit-test-token', fetchImpl: async (url, options) => {
    calls.push([url, options]);
    if (url.endsWith('per_page=100')) {
      return Response.json([{ filename: 'a.js', status: 'modified', patch: '@@ -1 +1 @@\n-// old\n+// TODO new' }],
        { headers: { link: '<https://api.github.com/example>; rel="next"' } });
    }
    if (url.endsWith('per_page=30')) {
      return Response.json([{ number: 7, title: 'First change', user: { login: 'someone' }, draft: false }]);
    }
    return Response.json({ full_name: 'owner/demo', default_branch: 'main', private: true });
  } });
  assert.equal((await gh.repository('owner/demo')).private, true);
  assert.equal((await gh.pulls('owner/demo')).items[0].number, 7);
  const result = await gh.review('owner/demo', 7);
  assert.equal(result.totalFindings, 1);
  assert.match(result.notes[1], /first page/);
  assert.deepEqual(calls.map(([url]) => url), [
    'https://api.github.com/repos/owner/demo',
    'https://api.github.com/repos/owner/demo/pulls?state=open&per_page=30',
    'https://api.github.com/repos/owner/demo/pulls/7/files?per_page=100',
  ]);
  assert.ok(calls.every(([, options]) => !options.method && options.headers.Authorization === 'Bearer unit-test-token' && options.redirect === 'error'));
});

test('a monitor can record HTTP errors and rejects secret-bearing URLs', async () => {
  assert.throws(() => monitorUrl('https://name:pass@example.org/health'), /without credentials/);
  assert.throws(() => monitorUrl('https://example.org/health?key=sample'), /without credentials/);
  assert.equal(monitorUrl('http://127.0.0.1:4380/health'), 'http://127.0.0.1:4380/health');
  const result = await probe('https://example.org', async (_, options) => {
    assert.equal(options.redirect, 'manual');
    return new Response(null, { status: 503 });
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 503);
});
