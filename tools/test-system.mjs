import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const [input, ...options] = process.argv.slice(2);
const system = input?.replace(/^@/, '');
if (!system || !/^[a-z][a-z0-9-]*$/.test(system)) {
  console.error('Usage: npm run test:system -- <system> [Playwright options]');
  process.exitCode = 2;
} else {
  const require = createRequire(import.meta.url);
  const result = spawnSync(process.execPath, [
    require.resolve('@playwright/test/cli'),
    'test',
    '--grep',
    `@${system}(?![\\w-])`,
    ...options,
  ], { stdio: 'inherit' });
  if (result.error) console.error('Could not start Playwright:', result.error);
  if (result.signal) console.error(`Playwright was interrupted by ${result.signal}`);
  process.exitCode = result.status ?? 1;
}
