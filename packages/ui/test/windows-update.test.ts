import { expect, it, vi } from 'vitest';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { windowsSwapScript } from '../../../apps/desktop/src/windows-update';

// Test the real waiting and restart helper without changing an installed application.
it.runIf(process.platform === 'win32').each(['ok', 'modified', 'failed'])(
  'runs a Windows handoff fixture: %s',
  async (outcome) => {
    const root = await mkdtemp(join(tmpdir(), 'Mirage test '));
    const installer = join(root, 'Setup fixture.cmd'),
      old = join(root, 'Previous.cmd'),
      log = join(root, 'calls.txt');
    const body =
      '@echo off\r\necho %*>>"%MIRAGE_LOG%"\r\nexit /b ' + (outcome === 'failed' ? '1' : '0') + '\r\n';
    const parent = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { windowsHide: true });
    try {
      await writeFile(installer, body);
      await writeFile(old, '@echo off\r\necho %*>>"%MIRAGE_LOG%"\r\n');
      const child = spawn(
        'powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', windowsSwapScript],
        {
          windowsHide: true,
          cwd: root,
          env: {
            ...process.env,
            MIRAGE_PARENT: String(parent.pid),
            MIRAGE_INSTALLER: installer,
            MIRAGE_DIGEST: createHash('sha256').update(body).digest('hex'),
            MIRAGE_ORIGINAL: old,
            MIRAGE_LOG: log,
          },
        },
      );
      const closed = once(child, 'exit');
      const ready = await Promise.race([
        once(child.stdout, 'data').then(([data]) => String(data)),
        closed.then(() => 'exited'),
      ]);
      expect(ready).toContain('READY');
      await expect(readFile(log)).rejects.toMatchObject({ code: 'ENOENT' });
      if (outcome === 'modified') await writeFile(installer, body + 'rem changed');
      parent.kill();
      expect((await closed)[0]).toBe(outcome === 'ok' ? 0 : 4);
      const args = '/S --updated --force-run';
      const expected =
        outcome === 'ok'
          ? [args]
          : outcome === 'failed'
            ? [args, '--mirage-install-failed']
            : ['--mirage-install-failed'];
      await vi.waitFor(async () =>
        expect((await readFile(log, 'utf8')).trim().split(/\r?\n/)).toEqual(expected),
      );
    } finally {
      if (!parent.killed) parent.kill();
      await rm(root, { recursive: true, force: true, maxRetries: 5 });
    }
  },
  30000,
);
