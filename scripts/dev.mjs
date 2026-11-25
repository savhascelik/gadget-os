import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const children = [
  spawn(npmCmd, ['run', 'dev', '--workspace=backend'], {
    stdio: 'inherit',
    shell: isWin,
  }),
  spawn(npmCmd, ['run', 'dev', '--workspace=frontend'], {
    stdio: 'inherit',
    shell: isWin,
  }),
];

function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const child of children) {
  child.on('exit', (code) => {
    if (code && code !== 0) {
      shutdown(code);
    }
  });
}
