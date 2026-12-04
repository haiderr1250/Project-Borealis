import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarize } from './health.mjs';

test('reports a failed check', () => {
  assert.deepEqual(summarize([{ ok: true }, { ok: false }]), {
    passing: 1, total: 2, healthy: false,
  });
});

test('reports a healthy service', () => {
  assert.equal(summarize([{ ok: true }]).healthy, true);
});
