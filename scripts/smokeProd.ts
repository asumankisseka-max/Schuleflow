import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Could not allocate ephemeral port.')));
        return;
      }
      const { port } = addr;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function run(): Promise<void> {
  const rootDir = process.cwd();
  const distHtml = path.join(rootDir, 'dist', 'index.html');
  const distServer = path.join(rootDir, 'dist-server', 'server.mjs');

  if (!fs.existsSync(distHtml) || !fs.existsSync(distServer)) {
    throw new Error(
      'Missing compiled production artifacts (dist/index.html or dist-server/server.mjs). Run `npm run build` first.'
    );
  }

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  delete childEnv.TEST_MODE;
  delete childEnv.DISABLE_RATE_LIMIT;
  childEnv.NODE_ENV = 'production';
  childEnv.PORT = String(port);
  if (!childEnv.SESSION_SECRET || childEnv.SESSION_SECRET.trim().length < 32) {
    childEnv.SESSION_SECRET = 'smoke-test-session-secret-key-at-least-32-chars';
  }

  let stderrBuffer = '';
  let stdoutBuffer = '';
  let exitedEarly = false;
  let exitCode: number | null = null;

  const child = spawn(process.execPath, [distServer], {
    cwd: rootDir,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuffer += chunk.toString('utf8');
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrBuffer += chunk.toString('utf8');
  });
  child.on('exit', (code) => {
    exitedEarly = true;
    exitCode = code;
  });

  try {
    const deadline = Date.now() + 15_000;
    let healthOk = false;
    let lastHealthError = '';

    while (Date.now() < deadline) {
      if (exitedEarly) {
        throw new Error(
          `Production server exited prematurely with code ${String(exitCode)}.\nSTDOUT:\n${stdoutBuffer}\nSTDERR:\n${stderrBuffer}`
        );
      }
      try {
        const res = await fetch(`${baseUrl}/api/v1/health`);
        if (res.status === 200) {
          const payload = (await res.json()) as { ok?: boolean; database?: string };
          if (payload.ok === true && payload.database === 'connected') {
            healthOk = true;
            break;
          }
          lastHealthError = `Unexpected /health payload: ${JSON.stringify(payload)}`;
        } else {
          lastHealthError = `HTTP ${res.status}`;
        }
      } catch (err) {
        lastHealthError = err instanceof Error ? err.message : String(err);
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    if (!healthOk) {
      throw new Error(
        `Timed out waiting for ${baseUrl}/api/v1/health (${lastHealthError}).\nSTDOUT:\n${stdoutBuffer}\nSTDERR:\n${stderrBuffer}`
      );
    }

    const htmlRes = await fetch(`${baseUrl}/`);
    if (htmlRes.status !== 200) {
      throw new Error(`Expected GET / to return 200, got ${htmlRes.status}`);
    }
    const html = await htmlRes.text();
    if (!html.includes('<div id="root">')) {
      throw new Error('Compiled frontend HTML missing <div id="root"> mount.');
    }

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SchuleFlow-Client',
      },
      body: JSON.stringify({
        identifier: 'smoke-nonexistent@schuleflow.ac.ug',
        password: 'WrongPassword123',
      }),
    });
    if (loginRes.status !== 401) {
      throw new Error(`Expected invalid login smoke check to return 401, got ${loginRes.status}`);
    }

    console.log(
      `[smoke:prod] Production bundle verified on ${baseUrl} (/api/v1/health 200 connected, / 200 SPA, /api/v1/auth/login 401).`
    );
  } finally {
    if (!exitedEarly) {
      child.kill('SIGTERM');
      await Promise.race([
        new Promise<void>((resolve) => child.once('exit', () => resolve())),
        new Promise<void>((resolve) =>
          setTimeout(() => {
            child.kill('SIGKILL');
            resolve();
          }, 3000)
        ),
      ]);
    }
  }
}

run().catch((err) => {
  console.error('[smoke:prod] Failed:', err);
  process.exit(1);
});
