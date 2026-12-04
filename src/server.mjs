import { randomUUID } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubClient, parseRepo } from './github.mjs';
import { monitorUrl, probe } from './monitor.mjs';
import { billingStatus } from './plans.mjs';
import { reviewDirectory } from './review.mjs';
import { openStore } from './store.mjs';
import { runTests } from './test-runner.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const host = '127.0.0.1';
const port = Number(process.env.PORT?.trim() || 4380);
const interval = Number(process.env.MONITOR_INTERVAL_SECONDS?.trim() || 60);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be an integer from 0 to 65535.');
if (!Number.isInteger(interval) || interval < 30 || interval > 86400) throw new Error('MONITOR_INTERVAL_SECONDS must be between 30 and 86400.');

const demo = { id: 'demo', label: 'Borealis sample', directory: resolve(root, 'demo'), glob: '*.test.mjs' };
const sources = [demo];
if (process.env.PROJECT_DIR?.trim()) {
  const directory = await realpath(resolve(root, process.env.PROJECT_DIR.trim()));
  if (!(await stat(directory)).isDirectory()) throw new Error('PROJECT_DIR must point to a folder.');
  const glob = process.env.TRUSTED_TEST_GLOB?.trim();
  if (glob && (isAbsolute(glob) || glob.split(/[\\/]/).includes('..') || glob.startsWith('-'))) {
    throw new Error('TRUSTED_TEST_GLOB must be a pattern inside PROJECT_DIR.');
  }
  sources.push({ id: 'local', label: 'Local project', directory, glob });
}

const github = githubClient({ token: process.env.GITHUB_TOKEN?.trim() });
const dataDir = resolve(root, process.env.DATA_DIR?.trim() || '.borealis');
const store = openStore(dataDir, {
  version: 1, repos: [], reviews: [], tests: [], monitors: [], members: [], tasks: [], activity: [],
});
const pending = new Set();
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/aurora.jpg', ['aurora.jpg', 'image/jpeg']],
  ['/mark.svg', ['mark.svg', 'image/svg+xml']],
]);
const roles = ['Maintainer', 'Developer', 'Reviewer'];
const taskStates = ['Open', 'In progress', 'Done'];
const now = () => new Date().toISOString();

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function lookup(list, id, label) {
  const result = list.find(item => item.id === id);
  if (!result) fail(label + ' was not found.', 404);
  return result;
}

function field(value, label, max = 120) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    fail(label + ' must contain between 1 and ' + max + ' characters.');
  }
  return value.trim();
}

function activity(state, type, title, detail) {
  state.activity.unshift({ id: randomUUID(), at: now(), type, title, detail });
  state.activity.length = Math.min(state.activity.length, 40);
}

function storeRun(key, result, detail) {
  const entry = { id: randomUUID(), at: now(), ...result };
  store.edit(state => {
    state[key].unshift(entry);
    state[key].length = Math.min(state[key].length, 20);
    activity(state, key, key === 'reviews' ? 'Review completed' : 'Test run ' + entry.status, detail);
  });
  return entry;
}

async function exclusive(key, run) {
  if (pending.has(key)) fail('This check is already running.', 409);
  pending.add(key);
  try {
    return await run();
  } finally {
    pending.delete(key);
  }
}

function currentMonitorUrl(monitor) {
  return monitor.self ? 'http://' + host + ':' + server.address().port + '/health' : monitor.url;
}

async function checkMonitor(id) {
  return exclusive('monitor:' + id, async () => {
    const monitor = lookup(store.current.monitors, id, 'Monitor');
    const result = await probe(currentMonitorUrl(monitor));
    if (!store.current.monitors.some(item => item.id === id)) return result;
    store.edit(state => {
      const row = lookup(state.monitors, id, 'Monitor');
      const previous = row.history[0];
      row.history.unshift(result);
      row.history.length = Math.min(row.history.length, 60);
      if (!previous || previous.ok !== result.ok) {
        activity(state, 'monitor', row.name + ' is ' + (result.ok ? 'up' : 'down'), result.reason || result.ms + ' ms');
      }
    });
    return result;
  });
}

function snapshot() {
  const { version, ...state } = store.current;
  return {
    ...state,
    monitors: state.monitors.map(monitor => ({ ...monitor, url: currentMonitorUrl(monitor) })),
    sources: sources.map(({ id, label, glob }) => ({ id, label, tests: Boolean(glob) })),
    githubAuthenticated: Boolean(process.env.GITHUB_TOKEN?.trim()),
    monitorInterval: interval,
    billing: billingStatus(),
  };
}

async function actions(path, input) {
  switch (path) {
    case '/api/repositories': {
      const repo = parseRepo(input.repo);
      return exclusive('connect', async () => {
        const item = await github.repository(repo);
        if (store.current.repos.some(row => row.name.toLowerCase() === item.name.toLowerCase())) fail('That repository is already connected.', 409);
        if (store.current.repos.length >= 20) fail('This workspace supports up to 20 repositories.');
        item.id = randomUUID();
        store.edit(state => {
          state.repos.push(item);
          activity(state, 'github', 'Repository connected', item.name);
        });
        return item;
      });
    }
    case '/api/repositories/remove': {
      lookup(store.current.repos, input.id, 'Repository');
      store.edit(state => { state.repos = state.repos.filter(item => item.id !== input.id); });
      return { ok: true };
    }
    case '/api/reviews':
      return exclusive('review', async () => {
        let result;
        if (input.source === 'github') {
          const repo = lookup(store.current.repos, input.repoId, 'Repository');
          result = await github.review(repo.name, input.number);
        } else {
          const source = lookup(sources, input.source, 'Source');
          result = await reviewDirectory(source.directory, source.label);
        }
        return storeRun('reviews', result, result.source + ' · ' + result.totalFindings + ' findings');
      });
    case '/api/tests':
      return exclusive('tests', async () => {
        const source = lookup(sources, input.source, 'Source');
        if (!source.glob) fail('Set TRUSTED_TEST_GLOB to enable tests for the local project.');
        const result = await runTests(source.directory, source.glob);
        return storeRun('tests', { ...result, source: source.label }, source.label);
      });
    case '/api/monitors': {
      if (store.current.monitors.length >= 15) fail('This workspace supports up to 15 monitors.');
      const self = input.self === true;
      const item = {
        id: randomUUID(),
        name: self ? 'Borealis API' : field(input.name, 'Monitor name', 70),
        self, url: self ? '' : monitorUrl(field(input.url, 'Endpoint', 500)),
        history: [],
      };
      if (store.current.monitors.some(row => currentMonitorUrl(row) === currentMonitorUrl(item))) fail('That endpoint already has a monitor.', 409);
      store.edit(state => { state.monitors.push(item); });
      await checkMonitor(item.id);
      return item;
    }
    case '/api/monitors/check':
      return checkMonitor(input.id);
    case '/api/monitors/remove':
      lookup(store.current.monitors, input.id, 'Monitor');
      store.edit(state => { state.monitors = state.monitors.filter(item => item.id !== input.id); });
      return { ok: true };
    case '/api/members': {
      const name = field(input.name, 'Name', 70);
      if (!roles.includes(input.role)) fail('Choose a workspace role.');
      if (store.current.members.length >= 50) fail('This workspace supports up to 50 team members.');
      if (store.current.members.some(item => item.name.toLowerCase() === name.toLowerCase())) fail('That member is already on the roster.', 409);
      const item = { id: randomUUID(), name, role: input.role };
      store.edit(state => {
        state.members.push(item);
        activity(state, 'team', 'Team member added', item.name);
      });
      return item;
    }
    case '/api/members/remove':
      lookup(store.current.members, input.id, 'Member');
      store.edit(state => {
        state.members = state.members.filter(item => item.id !== input.id);
        state.tasks.forEach(task => { if (task.owner === input.id) task.owner = ''; });
      });
      return { ok: true };
    case '/api/tasks': {
      const title = field(input.title, 'Issue title');
      const owner = input.owner || '';
      if (owner) lookup(store.current.members, owner, 'Member');
      if (store.current.tasks.length >= 150) fail('This workspace supports up to 150 issues.');
      const item = { id: randomUUID(), title, owner, status: 'Open' };
      store.edit(state => {
        state.tasks.unshift(item);
        activity(state, 'team', 'Issue added', item.title);
      });
      return item;
    }
    case '/api/tasks/update': {
      const task = lookup(store.current.tasks, input.id, 'Issue');
      const owner = input.owner ?? task.owner;
      const status = input.status ?? task.status;
      if (owner) lookup(store.current.members, owner, 'Member');
      if (!taskStates.includes(status)) fail('Choose a valid issue status.');
      store.edit(state => {
        const item = lookup(state.tasks, input.id, 'Issue');
        Object.assign(item, { owner, status });
      });
      return { ok: true };
    }
    case '/api/tasks/remove':
      lookup(store.current.tasks, input.id, 'Issue');
      store.edit(state => { state.tasks = state.tasks.filter(item => item.id !== input.id); });
      return { ok: true };
    default:
      fail('That action was not found.', 404);
  }
}

function json(response, data, status = 200) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

async function body(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') fail('This action requires JSON.', 415);
  if (Number(request.headers['content-length']) > 8192) fail('Request is too large.', 413);
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 8192) {
      // Discard excess data without retaining it.
      continue;
    }
    chunks.push(chunk);
  }
  if (size > 8192) fail('Request is too large.', 413);
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Send a JSON object.');
    return value;
  } catch {
    fail('Send a valid JSON object.');
  }
}

const server = createServer({ requestTimeout: 55_000 }, async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  try {
    const address = host + ':' + server.address().port;
    if (request.headers.host !== address && request.headers.host !== 'localhost:' + server.address().port) fail('Use the local Borealis address.', 403);
    if (request.headers['sec-fetch-site'] === 'cross-site') fail('Cross-site requests are disabled.', 403);
    if (request.headers.origin && request.headers.origin !== 'http://' + request.headers.host) fail('This workspace only accepts same-origin requests.', 403);
    if (!request.url.startsWith('/') || request.url.startsWith('//')) fail('Invalid request path.');
    const url = new URL(request.url, 'http://' + address);
    if (request.method === 'POST') return json(response, await actions(url.pathname, await body(request)));
    if (request.method !== 'GET') fail('This method is unavailable.', 405);
    if (url.pathname === '/health') return json(response, { status: 'ok' });
    if (url.pathname === '/api/workspace') return json(response, snapshot());
    if (url.pathname === '/api/pulls') {
      const repo = lookup(store.current.repos, url.searchParams.get('repo'), 'Repository');
      return json(response, await github.pulls(repo.name));
    }
    const file = files.get(url.pathname);
    if (!file) fail('Page not found.', 404);
    const content = await readFile(resolve(root, 'public', file[0]));
    response.writeHead(200, { 'Content-Type': file[1] });
    response.end(content);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!response.headersSent && !response.destroyed) json(response, { error: error.status ? error.message : 'Borealis could not complete that request. Check the server console.' }, error.status || 500);
  }
});

let monitorTimer;
server.on('close', () => clearInterval(monitorTimer));
server.listen(port, host, () => {
  const url = 'http://' + host + ':' + server.address().port;
  console.log('Project Borealis is ready at ' + url);
  if (!store.current.monitors.length && !store.current.activity.length) {
    const sample = { id: randomUUID(), name: 'Borealis API', self: true, url: '', history: [] };
    store.edit(state => { state.monitors.push(sample); });
  }
  const checkAll = () => {
    for (const { id } of store.current.monitors) {
      if (!pending.has('monitor:' + id)) void checkMonitor(id).catch(error => console.error('Monitor check failed:', error.message));
    }
  };
  checkAll();
  monitorTimer = setInterval(checkAll, interval * 1000);
  monitorTimer.unref();
});
