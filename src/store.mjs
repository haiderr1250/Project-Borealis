import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function openStore(directory, initial) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const location = join(directory, 'workspace.json');
  let state;
  try {
    state = JSON.parse(readFileSync(location, 'utf8'));
    if (state.version !== 1) throw new Error('Unsupported Borealis workspace version.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    state = initial;
  }

  return {
    get current() { return state; },
    edit(update) {
      const next = structuredClone(state);
      update(next);
      const temporary = location + '.tmp';
      writeFileSync(temporary, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
      renameSync(temporary, location);
      state = next;
    },
  };
}
