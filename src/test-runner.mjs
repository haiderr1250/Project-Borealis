import { spawn } from 'node:child_process';

export function runTests(cwd, glob) {
  const limit = 24_000;
  const started = Date.now();
  const environment = Object.fromEntries(
    ['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'LANG']
      .filter(name => process.env[name] !== undefined)
      .map(name => [name, process.env[name]])
  );
  environment.NO_COLOR = '1';
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['--test', '--test-reporter=tap', '--', glob], {
      cwd, env: environment, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let truncated = false;
    let timedOut = false;
    let launchError = false;
    const collect = chunk => {
      output += chunk;
      if (output.length > limit) {
        truncated = true;
        output = output.slice(-limit);
      }
    };
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);
    child.once('error', () => {
      launchError = true;
      collect('Could not launch the Node.js test process.\n');
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
      child.stdout.destroy();
      child.stderr.destroy();
    }, 45_000);
    child.once('close', code => {
      clearTimeout(timer);
      const result = key => Number(output.match(new RegExp('^# ' + key + ' (\\d+)$', 'm'))?.[1] ?? 0);
      resolve({
        status: timedOut ? 'timed out' : code === 0 && !launchError ? 'passed' : 'failed',
        passed: result('pass'), failed: result('fail'), skipped: result('skipped'),
        duration: Date.now() - started, output: (truncated ? '[Earlier output trimmed]\n' : '') + output,
      });
    });
  });
}
