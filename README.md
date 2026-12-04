# Project Borealis

Project Borealis is a local-first developer workspace. Use it to review source code, run trusted Node.js tests, watch HTTP endpoints, and assign work on a local issue board. The core is MIT-licensed and runs with zero third-party dependencies.

## Get started

### Portable Windows app (64-bit x86)

Extract the entire Windows app ZIP and double-click **Start Borealis.cmd**. It starts Project Borealis and opens the dashboard in your browser. Leave the console window open while working. If the browser does not open automatically, visit [the local dashboard](http://127.0.0.1:4380).

The portable package includes the full app source, sample project, and the official Windows x64 executable from [Node.js 24.23.0 LTS](https://nodejs.org/en/blog/release/v24.23.0). You do not need to install Node.js for this package. The Node.js license and its bundled third-party notices are in `runtime/LICENSE`. Project Borealis source is separately covered by the root MIT license.

### Run from source on any supported platform

1. Install **Node.js 24 or newer**.
2. Extract the project ZIP and open a terminal in the folder containing `package.json`.
3. Run this command:

   ```sh
   node --env-file-if-exists=.env src/server.mjs
   ```

4. Open [the local dashboard](http://127.0.0.1:4380). Leave the terminal open while you use it and press Ctrl+C to stop it. `npm start` is equivalent if npm is installed.

The Windows launcher selects the bundled runtime when present and can also use a compatible Node.js installation. To check which Node.js version it can run, execute `"Start Borealis.cmd" --check` in Command Prompt.

The bundled **Borealis sample** works offline. Open **Code & security**, select the sample, and run a review. It reports a TODO with its file and line number. Open **Test runs** and run the sample suite to see two actual tests. **Monitoring** starts with a real check of the local Borealis health endpoint. Add a name in **Team**, then create and assign an issue.

## Connect your own work

### Local files and tests

Copy `.env.example` to `.env` beside `package.json`. Edit the settings and restart the server.

| Setting | What it does |
| --- | --- |
| `PORT` | Local port. Defaults to `4380`. |
| `PROJECT_DIR` | Optional local checkout or source directory. Absolute paths and paths relative to this project are supported. |
| `TRUSTED_TEST_GLOB` | Optional path or glob for Node.js tests under `PROJECT_DIR`. Leave it empty to enable reviews without running project code. |
| `GITHUB_TOKEN` | Optional GitHub fine-grained personal access token. Keep it in the server-side `.env` file. |
| `DATA_DIR` | Directory for the workspace JSON. Defaults to `.borealis/`. Use a dedicated directory for each server instance. |
| `MONITOR_INTERVAL_SECONDS` | Background checks repeat at this interval. Defaults to 60 seconds. Allowed range is 30 to 86,400 seconds. |

Example for a Node.js checkout on Windows:

```dotenv
PROJECT_DIR="C:/Users/YourName/Documents/my-project"
TRUSTED_TEST_GLOB="test/**/*.test.mjs"
```

The test runner calls Node's built-in test runner under your OS account, with a 45-second limit and a 24,000-character output cap. Configure only local test code you trust. Install the target project's dependencies separately if its tests need them. Remote pull request code is never executed.

### GitHub

- Open **Repositories** and enter `owner/name` or a GitHub repository URL.
- Browse open pull requests and choose **Review** to scan the additions in a pull request.
- Public GitHub.com repositories can be read anonymously, subject to GitHub's rate limits. For private repositories, set a fine-grained `GITHUB_TOKEN` scoped to your selected repositories with **Pull requests: Read-only** and the required **Metadata: Read-only**. Organization policy may require approval. See [GitHub's permission reference](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens).
- The adapter reads repository metadata and pull request patches. It stores repository details and findings locally. It does not store the token, post comments, change branches, or install a GitHub App.

### Monitoring and team

- Use **Monitoring** to add an HTTP(S) health URL or probe it on demand. Checks use GET, count 2xx responses as up, record response time to headers, and keep the latest 60 readings per endpoint. A redirect is recorded as a failed check. Use endpoints you operate or are authorized to monitor. URLs with credentials, query strings, or fragments are rejected.
- **Team** supports a local roster, issue assignment, and Open, In progress, and Done columns. Roster roles are labels. Every person with access to the machine and app can edit the shared local workspace.
- Workspace data is in `.borealis/workspace.json` by default. It can contain repository names, file paths, issue notes, test output, and endpoint URLs. Back up that directory while the app is stopped before moving or upgrading it. Keep it out of version control.

## Plans

**Core (£0)** includes all the features in this release. **Pro (£9.99/month)** and **Business (£29.99/month)** are proposed tiers with example features. `src/plans.mjs` defines stable plan identifiers, prices in pence, and availability. The dashboard reads this catalog from the server. Checkout is disabled and no payment provider, subscriptions, accounts, or cloud services are configured.

## Current limits

- **Single-user, loopback-only application.** There is no account system, multi-user authorization, remote hosting, or cross-device sync. Do not put this server behind a public proxy or tunnel.
- **Heuristic review.** Checks can miss defects or flag safe code. Review every result in context. This release does not use Claude or another AI provider, check dependency advisories, trace data flow, or provide a security certification. Secret flags omit the matching line and credential value.
- **Bounded scans.** Local reviews check supported text formats, skip common generated directories and symlinks, and stop at 250 files, 4,000 directory entries, or 128 KiB per file. Reports retain the 300 highest-priority findings. GitHub shows the first 30 open PRs and checks returned added lines in patches for at most 100 changed files. Large patches or binary changes can be absent.
- **Node.js test runner.** Local test code runs with your permissions and is not isolated. Other language runners, CI dispatch, and automatic test runs on GitHub events are outside the MVP.
- **Local uptime sampling.** Checks pause when the app stops. Uptime percentages describe retained samples. There are no external alerts, always-on workers, or incident escalations.
- **Single-process file storage.** The app keeps the latest 20 reviews and 20 test runs, supports up to 20 repositories and 15 monitors, and has no database synchronization.

## Development

```sh
node --test test/*.test.mjs
```

The tests cover local analysis, GitHub request handling with fixtures, and a real local server exercising checks, monitoring, storage, and team triage. Node's own standard library powers the server and tests. The browser UI uses HTML, CSS, JavaScript, and bundled artwork.

- `public/` contains the dashboard.
- `src/` contains the local HTTP server, storage, review rules, test runner, monitoring, GitHub adapter, and plan catalog.
- `demo/` contains the runnable sample.
- `test/` contains the project test suite.

The code is released under the [MIT License](LICENSE).
