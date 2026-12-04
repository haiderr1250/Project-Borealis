const paths = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  git: 'M6 3v12a3 3 0 1 0 3 3H6m12-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 0a9 9 0 0 1-9 9',
  shield: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Zm-3-10 2 2 4-4',
  flask: 'M9 3h6M10 3v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8',
  pulse: 'M2 12h4l3-7 4 14 3-7h6',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-6-7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  layers: 'm12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
  refresh: 'M20 7v5h-5M4 17v-5h5M6 8a7 7 0 0 1 11-3l3 4M4 15l3 4a7 7 0 0 0 11-3',
  arrow: 'M5 12h13m-5-5 5 5-5 5',
  plus: 'M12 5v14M5 12h14',
  spark: 'M12 2l2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7L12 2Z',
  check: 'm5 12 4 4L19 6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  play: 'm8 5 12 7-12 7V5Z',
};

function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [key, value] of Object.entries({
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  })) svg.setAttribute(key, value);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined) node.append(child);
  }
  return node;
}

const view = document.querySelector('#view');
const navigation = document.querySelector('#navigation');
const breadcrumb = document.querySelector('#breadcrumb');
const connection = document.querySelector('#connection');
const notice = document.querySelector('#notice');
const refreshButton = document.querySelector('#refresh');
const sections = [
  ['overview', 'Overview', 'overview'], ['repositories', 'Repositories', 'git'],
  ['reviews', 'Code & security', 'shield'], ['tests', 'Test runs', 'flask'],
  ['monitoring', 'Monitoring', 'pulse'], ['team', 'Team', 'users'], ['plans', 'Plans', 'layers'],
];
const taskStates = ['Open', 'In progress', 'Done'];
const activityIcons = { monitor: ['pulse', 'mint'], github: ['git', 'violet'], reviews: ['shield', 'amber'], tests: ['flask', 'blue'], team: ['users', 'violet'] };
let state = null;
let page = 'overview';
let toastTimer;

const symbol = (name, tint = '') => el('span', { class: 'symbol ' + tint }, icon(name, 16));
const empty = text => el('p', { class: 'empty' }, text);
const badge = text => el('span', { class: 'badge ' + text.toLowerCase().replaceAll(' ', '-') }, text);
const timeText = value => new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const linkButton = (href, text, kind = '', image) =>
  el('a', { class: 'button ' + kind, href }, image ? icon(image, 15) : null, text);
const button = (text, onclick, kind = '', image) =>
  el('button', { class: 'button ' + kind, type: 'button', onclick }, image ? icon(image, 15) : null, text);
const external = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const rowText = (title, detail) => el('div', { class: 'row-main' }, el('strong', {}, title), detail ? el('small', {}, detail) : null);
const heading = (title, description) => el('div', { class: 'page-heading' }, el('h1', {}, title), el('p', {}, description));
const panel = (title, content, action = null, extraClass = '') => el('section', { class: 'panel ' + extraClass },
  el('div', { class: 'panel-title' }, el('h2', {}, title), action), content);
const note = text => el('p', { class: 'form-note' }, text);
const field = (label, control) => el('label', { class: 'field' }, label, control);
const input = (name, placeholder, type = 'text', max = 120) => el('input', { name, placeholder, type, maxlength: max, required: '' });

function select(name, options, value) {
  const control = el('select', { name }, options.map(([id, label]) => el('option', { value: id }, label)));
  if (value !== undefined) control.value = value;
  return control;
}

function form(fields, label, submit) {
  return el('form', { onsubmit: event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void submit(values, event.submitter ?? event.currentTarget.querySelector('button'));
  } }, fields, el('button', { class: 'button primary', type: 'submit' }, label));
}

function showNotice(message, error = false) {
  clearTimeout(toastTimer);
  notice.classList.toggle('error', error);
  notice.textContent = message;
  notice.hidden = false;
  toastTimer = setTimeout(() => { notice.hidden = true; }, error ? 8500 : 4500);
}

async function api(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}

async function reload() {
  state = await api('/api/workspace');
  connection.classList.remove('offline');
  connection.lastElementChild.textContent = 'Local server online';
}

async function change(control, url, payload, message, onSuccess) {
  if (control) control.disabled = true;
  try {
    const result = await api(url, payload);
    await reload();
    draw();
    onSuccess?.(result);
    if (message) showNotice(typeof message === 'function' ? message(result) : message);
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    if (control) control.disabled = false;
  }
}

function remove(event, url, id, description) {
  if (window.confirm('Remove ' + description + '?')) {
    void change(event.currentTarget, url, { id }, 'Removed ' + description + '.');
  }
}

function metric(title, value, detail, image, tint) {
  return el('article', { class: 'metric' },
    el('div', { class: 'metric-head' }, title, symbol(image, tint)),
    el('div', { class: 'metric-value' }, String(value)),
    el('div', { class: 'metric-meta' }, detail));
}

function metrics() {
  const review = state.reviews[0];
  const test = state.tests[0];
  const checked = state.monitors.filter(monitor => monitor.history.length);
  const up = checked.filter(monitor => monitor.history[0].ok).length;
  return [
    metric('Repositories', state.repos.length, 'Connected from GitHub', 'git', 'violet'),
    metric('Review findings', review?.totalFindings ?? '—', review ? 'Latest review · ' + review.source : 'Run your first review', 'shield', 'amber'),
    metric('Tests passed', test ? test.passed : '—', test ? 'Latest run · ' + test.status : 'Run the sample suite', 'flask', 'blue'),
    metric('Monitors up', checked.length ? up + '/' + checked.length : '—', checked.length ? 'Latest endpoint checks' : 'Awaiting a check', 'pulse', 'mint'),
  ];
}

function recentActivity() {
  if (!state.activity.length) return empty('Your checks and workspace changes will appear here.');
  return el('div', { class: 'rows' }, state.activity.slice(0, 5).map(item =>
    el('div', { class: 'row' }, symbol(...activityIcons[item.type]), rowText(item.title, item.detail),
      el('time', { class: 'row-time', datetime: item.at }, timeText(item.at)))));
}

function quickLink(href, title, detail, image, tint) {
  return el('a', { class: 'quick-link', href }, symbol(image, tint), rowText(title, detail), icon('arrow', 15));
}

function overview() {
  return [
    el('section', { class: 'hero' },
      el('div', { class: 'hero-content' },
        el('div', { class: 'hero-kicker' }, icon('spark', 13), 'Developer dashboard'),
        el('h1', {}, 'Project Borealis'),
        el('p', {}, 'Review code, run tests, and keep an eye on the services your team builds.'),
        el('div', { class: 'actions' },
          linkButton('#repositories', 'Connect repository', 'primary', 'plus'),
          linkButton('#reviews', 'Run a review', 'quiet', 'arrow')))),
    el('div', { class: 'dashboard-metrics', id: 'metrics' }, metrics()),
    el('div', { class: 'dashboard-grid' },
      panel('Recent activity', el('div', { id: 'activity' }, recentActivity()), el('span', { class: 'small' }, 'This workspace')),
      panel('Quick actions', el('div', { class: 'rows' },
        quickLink('#reviews', 'Review your code', 'Inspect code and security findings', 'shield', 'violet'),
        quickLink('#tests', 'Run a test suite', 'Check the sample or your local project', 'flask', 'blue'),
        quickLink('#monitoring', 'Monitor an endpoint', 'Track status and response time', 'pulse', 'mint')))),
  ];
}

function repositories() {
  const connect = form([field('GitHub repository', input('repo', 'owner/repository', 'text', 160))], 'Connect repository',
    (values, control) => change(control, '/api/repositories', values, result => 'Connected ' + result.name + '.'));
  const rows = state.repos.map(repo => {
    const pulls = el('div', { class: 'pr-list', hidden: '' });
    const open = button('Pull requests', async event => {
      const control = event.currentTarget;
      if (!pulls.hidden) {
        pulls.hidden = true;
        control.setAttribute('aria-expanded', 'false');
        return;
      }
      control.setAttribute('aria-expanded', 'true');
      pulls.hidden = false;
      pulls.replaceChildren(note('Loading open pull requests…'));
      control.disabled = true;
      try {
        const result = await api('/api/pulls?repo=' + encodeURIComponent(repo.id));
        pulls.replaceChildren(
          ...(result.items.length ? result.items.map(item => el('div', { class: 'row' },
            rowText(external(item.url, '#' + item.number + ' ' + item.title), '@' + item.author + (item.draft ? ' · Draft' : '')),
            button('Review', reviewEvent => change(reviewEvent.currentTarget, '/api/reviews', {
              source: 'github', repoId: repo.id, number: item.number,
            }, 'Pull request reviewed.', () => { location.hash = 'reviews'; }), 'quiet', 'shield')))
            : [empty('This repository has no open pull requests.')]),
          ...(result.more ? [note('Showing the first 30 open pull requests.')] : [])
        );
      } catch (error) {
        pulls.replaceChildren(note(error.message));
      } finally {
        control.disabled = false;
      }
    }, 'quiet');
    open.setAttribute('aria-expanded', 'false');
    return el('div', { class: 'monitor-card' },
      el('div', { class: 'row' }, symbol('git', 'violet'),
        rowText(external(repo.url, repo.name), repo.branch + ' · ' + (repo.private ? 'Private' : 'Public')),
        el('div', { class: 'actions' }, open,
          button('Remove', event => remove(event, '/api/repositories/remove', repo.id, repo.name), 'quiet remove'))),
      repo.description ? el('p', { class: 'muted small' }, repo.description) : null, pulls);
  });
  return [heading('Repositories', 'Browse and review pull requests from a connected GitHub repository.'),
    el('div', { class: 'split' },
      panel('Connected repositories', rows.length ? rows : empty('Connect a repository to see its open pull requests.'), badge(state.repos.length + ' connected')),
      panel('Connect GitHub', [
        note(state.githubAuthenticated ? 'Using the read-only token configured on this computer.' : 'Public repositories work without a token. Set GITHUB_TOKEN in .env and restart to access permitted private repositories.'),
        connect,
      ])),
  ];
}

function reportDetails(report, index) {
  const findings = report.findings.map(item => el('div', { class: 'finding' },
    el('div', { class: 'actions' }, badge(item.severity), badge(item.category)),
    el('h3', {}, item.title), el('p', {}, el('code', {}, item.path + ':' + item.line)), el('p', {}, item.advice)));
  return el('details', index === 0 ? { open: '' } : {},
    el('summary', {}, report.source + ' · ' + report.totalFindings + ' findings · ' + timeText(report.at)),
    el('div', { class: 'detail-body' },
      el('div', { class: 'report-meta' }, badge(report.count + ' files checked'),
        badge(report.findings.filter(item => item.category === 'security').length + ' security flags shown')),
      report.notes.map(text => el('p', { class: 'inline-message small' }, text)),
      report.totalFindings > report.findings.length ? note('Showing the first ' + report.findings.length + ' findings.') : null,
      findings.length ? findings : empty('No findings from the enabled checks in these files.')));
}

function reviews() {
  return [heading('Code & security', 'Run static checks on local source files or review added lines in a GitHub pull request.'),
    el('div', { class: 'split' },
      panel('Review history', state.reviews.length ? el('div', { class: 'history' }, state.reviews.map(reportDetails)) : empty('Run a source review to see file locations and suggested fixes.')),
      el('div', {},
        panel('Review local source', [
          note('Checks flag likely credentials, risky code patterns, and unfinished work. Findings include file locations and suggested fixes.'),
          form([field('Source', select('source', state.sources.map(source => [source.id, source.label])))], 'Run review',
            (values, control) => change(control, '/api/reviews', values, report => 'Review complete · ' + report.totalFindings + ' findings.')),
        ]),
        panel('GitHub pull requests', [note('Open a connected repository and choose Review beside a pull request.'), linkButton('#repositories', 'Open repositories', '', 'arrow')], null, 'stacked'))),
  ];
}

function testDetails(run, index) {
  return el('details', index === 0 ? { open: '' } : {},
    el('summary', {}, run.source + ' · ' + run.status + ' · ' + timeText(run.at)),
    el('div', { class: 'detail-body' },
      el('div', { class: 'report-meta' }, badge(run.status), badge(run.passed + ' passed'),
        badge(run.failed + ' failed'), badge(run.skipped + ' skipped'), badge(run.duration + ' ms')),
      el('pre', {}, run.output || 'The test process returned no output.')));
}

function tests() {
  const enabled = state.sources.filter(source => source.tests);
  return [heading('Test runs', 'Execute trusted Node.js tests and inspect their output and run history.'),
    el('div', { class: 'split' },
      panel('Test history', state.tests.length ? el('div', { class: 'history' }, state.tests.map(testDetails)) : empty('Run the bundled sample suite to generate your first test result.')),
      panel('Run a test suite', [
        note(enabled.length > 1 ? 'Project tests run on this computer with your user permissions.' : 'The bundled sample is ready. Set PROJECT_DIR and TRUSTED_TEST_GLOB in .env to add your own trusted Node.js tests.'),
        form([field('Test suite', select('source', enabled.map(source => [source.id, source.label])))], 'Run tests',
          (values, control) => change(control, '/api/tests', values, run => 'Test run ' + run.status + ' · ' + run.passed + ' passed.')),
      ])),
  ];
}

function monitorReadings(monitor) {
  const latest = monitor.history[0];
  if (!latest) return empty('Waiting for the first check.');
  const up = monitor.history.filter(check => check.ok).length;
  const percent = Math.round(up / monitor.history.length * 100);
  const history = monitor.history.slice(0, 30).reverse();
  return [
    el('div', { class: 'report-meta' }, badge(latest.ok ? 'Up' : 'Down'),
      badge(latest.ms + ' ms'), badge(percent + '% uptime · ' + monitor.history.length + ' checks'),
      el('span', { class: 'small muted' }, (latest.reason ? latest.reason + ' · ' : '') + 'Checked ' + timeText(latest.at))),
    el('div', { class: 'monitor-track', role: 'img', 'aria-label': 'Last ' + history.length + ' checks, oldest to newest: ' + history.map(check => check.ok ? 'up' : 'down').join(', ') },
      history.map(check => el('span', { class: 'monitor-segment' + (check.ok ? '' : ' down'), title: timeText(check.at) + ' · ' + (check.ok ? 'Up' : check.reason) + ' · ' + check.ms + ' ms' }))),
  ];
}

function monitoring() {
  const cards = state.monitors.map(item => el('article', { class: 'monitor-card' },
    el('div', { class: 'row' }, symbol('pulse', 'mint'), rowText(item.name, item.url),
      el('div', { class: 'actions' },
        button('Check now', event => change(event.currentTarget, '/api/monitors/check', { id: item.id }, result => item.name + (result.ok ? ' is up.' : ' is down.')), 'quiet'),
        button('Remove', event => remove(event, '/api/monitors/remove', item.id, item.name), 'quiet remove'))),
    el('div', { 'data-monitor': item.id }, monitorReadings(item))));
  return [heading('Monitoring', 'Check HTTP endpoints and view response time, uptime, and recent status.'),
    el('div', { class: 'split' },
      panel('Endpoints', cards.length ? cards : empty('Add a monitor to start tracking an endpoint.'), el('span', { class: 'small' }, 'Every ' + state.monitorInterval + 's')),
      panel('Add a monitor', [
        note('Borealis checks endpoints while the local server is running. Use a health endpoint that returns a successful HTTP status.'),
        form([field('Name', input('name', 'Production API', 'text', 70)), field('Endpoint URL', input('url', 'https://example.com/health', 'url', 500))], 'Add monitor',
          (values, control) => change(control, '/api/monitors', values, 'Monitor added.')),
        state.monitors.some(item => item.self) ? null : el('div', { class: 'group' },
          button('Monitor Borealis itself', event => change(event.currentTarget, '/api/monitors', { self: true }, 'Borealis monitor added.'), 'quiet', 'plus')),
      ])),
  ];
}

function memberOptions() {
  return [['', 'Unassigned'], ...state.members.map(member => [member.id, member.name])];
}

function issue(task) {
  function update(event) {
    const control = event.currentTarget;
    void change(control, '/api/tasks/update', { id: task.id, [control.name]: control.value }, 'Issue updated.');
  }
  const owner = select('owner', memberOptions(), task.owner);
  const status = select('status', taskStates.map(value => [value, value]), task.status);
  owner.addEventListener('change', update);
  status.addEventListener('change', update);
  return el('article', { class: 'issue' }, el('h3', {}, task.title), field('Assignee', owner), field('Status', status),
    button('Remove', event => remove(event, '/api/tasks/remove', task.id, task.title), 'quiet remove'));
}

function team() {
  const roles = ['Maintainer', 'Developer', 'Reviewer'];
  const roster = state.members.map(member => el('div', { class: 'row' }, symbol('users', 'violet'), rowText(member.name, member.role),
    button('Remove', event => remove(event, '/api/members/remove', member.id, member.name), 'quiet remove')));
  const board = el('div', { class: 'issues' }, taskStates.map(status => {
    const tasks = state.tasks.filter(task => task.status === status);
    return el('section', { class: 'issue-column' }, el('h3', {}, status + ' · ' + tasks.length),
      tasks.length ? tasks.map(issue) : empty('No issues.'));
  }));
  return [heading('Team workspace', 'Keep a local roster, assign issues, and track progress across the team.'),
    el('div', { class: 'split' },
      panel('Team roster', [
        note('Roster entries and roles are labels for local triage.'),
        roster.length ? roster : empty('Add a team member to start assigning issues.'),
        el('div', { class: 'group' },
          form([field('Name', input('name', 'Team member', 'text', 70)), field('Role', select('role', roles.map(role => [role, role])))], 'Add member',
            (values, control) => change(control, '/api/members', values, 'Team member added.'))),
      ]),
      panel('Create an issue',
        form([field('Title', input('title', 'Investigate a failed check')), field('Assignee', select('owner', memberOptions()))], 'Add issue',
          (values, control) => change(control, '/api/tasks', values, 'Issue added.')))),
    el('div', { class: 'group' }, panel('Issue board', board)),
  ];
}

function plans() {
  const billing = state.billing;
  const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: billing.currency, minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return [
    heading('Plans', 'The self-hosted Core is available today. Paid plans are proposed for future hosted services.'),
    el('div', { class: 'plan-grid' }, billing.plans.map(plan =>
      el('article', { class: 'plan' + (plan.id === billing.activePlan ? ' active' : '') },
        badge(plan.available ? 'Available' : 'Planned'), el('h2', {}, plan.name),
        el('p', { class: 'price' }, money.format(plan.pricePence / 100), el('small', {}, '/ month')),
        el('p', { class: 'muted small' }, plan.description),
        el('ul', {}, plan.features.map(text => el('li', {}, icon('check', 15), text))),
        plan.available ? linkButton('#overview', 'Open workspace', 'primary', 'arrow') : el('p', { class: 'inline-message small' }, 'Checkout unavailable')))),
  ];
}

const pages = { overview, repositories, reviews, tests, monitoring, team, plans };

function draw() {
  if (!state) return;
  view.replaceChildren(...pages[page]());
}

function route() {
  const requested = location.hash.slice(1);
  if (requested === 'view') return;
  page = sections.some(([key]) => key === requested) ? requested : 'overview';
  const current = sections.find(([key]) => key === page);
  breadcrumb.textContent = current[1];
  document.title = current[1] + ' · Project Borealis';
  for (const link of navigation.querySelectorAll('a')) {
    if (link.hash === '#' + page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  draw();
}

async function refresh() {
  refreshButton.disabled = true;
  try {
    await reload();
    draw();
  } catch (error) {
    connection.classList.add('offline');
    connection.lastElementChild.textContent = 'Server unavailable';
    if (!state) view.replaceChildren(empty('Could not reach the local server. Start Project Borealis and use Refresh workspace.'));
    showNotice(error.message, true);
  } finally {
    refreshButton.disabled = false;
  }
}

for (const [key, label, image] of sections) {
  if (key === 'overview' || key === 'plans') navigation.append(el('p', { class: 'nav-label' }, key === 'overview' ? 'Workspace' : 'Project'));
  navigation.append(el('a', { class: 'nav-link', href: '#' + key }, icon(image), label));
}
refreshButton.append(icon('refresh', 17));
refreshButton.addEventListener('click', refresh);
window.addEventListener('hashchange', () => {
  if (location.hash !== '#view') {
    route();
    view.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
});
route();
void refresh();

setInterval(async () => {
  if (!state || document.hidden || !['overview', 'monitoring'].includes(page)) return;
  try {
    await reload();
    document.querySelector('#metrics')?.replaceChildren(...metrics());
    document.querySelector('#activity')?.replaceChildren(recentActivity());
    for (const monitor of state.monitors) {
      document.querySelector('[data-monitor="' + monitor.id + '"]')?.replaceChildren(...monitorReadings(monitor));
    }
  } catch {
    connection.classList.add('offline');
    connection.lastElementChild.textContent = 'Server unavailable';
  }
}, 7000);
