import { report, reviewPatch } from './review.mjs';

export function parseRepo(input) {
  const value = String(input ?? '').trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(value) || /\/\.{1,2}$/.test(value)) {
    throw Object.assign(new Error('Enter a GitHub repository as owner/name or https://github.com/owner/name.'), { status: 400 });
  }
  return value;
}

export function githubClient({ token, fetchImpl = fetch } = {}) {
  async function request(path) {
    let response;
    try {
      response = await fetchImpl('https://api.github.com' + path, {
        redirect: 'error',
        signal: AbortSignal.timeout(9000),
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'project-borealis-local',
          'X-GitHub-Api-Version': '2026-03-10',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
      });
      if (response.ok) return { data: await response.json(), links: response.headers.get('link') ?? '' };
    } catch {
      throw Object.assign(new Error('Could not read GitHub. Check your connection or confirm the repository still uses this name.'), { status: 502 });
    }
    let message = 'GitHub returned HTTP ' + response.status + '.';
    if (response.status === 404) message = 'GitHub could not find that item. Check its name and your repository permissions.';
    if (response.status === 401) message = 'GitHub rejected the configured token.';
    if ([403, 429].includes(response.status)) message = 'GitHub denied this request or its rate limit was reached.';
    await response.body?.cancel();
    throw Object.assign(new Error(message), { status: response.status === 404 ? 404 : 502 });
  }

  return {
    async repository(input) {
      const repo = parseRepo(input);
      const { data } = await request('/repos/' + repo);
      return {
        name: data.full_name, branch: data.default_branch, private: data.private,
        description: data.description ?? '', url: 'https://github.com/' + data.full_name,
      };
    },
    async pulls(repo) {
      const { data, links } = await request('/repos/' + parseRepo(repo) + '/pulls?state=open&per_page=30');
      return {
        items: data.map(item => ({
          number: item.number, title: item.title, author: item.user?.login ?? 'Unknown',
          draft: item.draft, url: 'https://github.com/' + repo + '/pull/' + item.number,
        })),
        more: links.includes('rel="next"'),
      };
    },
    async review(repo, number) {
      if (!Number.isSafeInteger(number) || number < 1) {
        throw Object.assign(new Error('Choose a valid pull request number.'), { status: 400 });
      }
      const { data, links } = await request('/repos/' + parseRepo(repo) + '/pulls/' + number + '/files?per_page=100');
      const files = data.filter(file => file.status !== 'removed' && file.patch);
      const notes = ['Only added lines in the patches returned by GitHub are checked.'];
      if (links.includes('rel="next"')) notes.push('The pull request has more than 100 changed files. Only the first page was reviewed.');
      if (files.length < data.length) notes.push((data.length - files.length) + ' removed files or files without patches were skipped.');
      return report(repo + ' #' + number, files.length, files.flatMap(file => reviewPatch(file.filename, file.patch)), notes);
    },
  };
}
