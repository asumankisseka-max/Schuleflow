import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensurePersistentSessionSecret } from './src/db/seed.ts';
import { assertProductionSecrets } from './src/lib/passwordAuth.ts';
import app from './src/server/app.ts';

const PORT = Number(process.env.PORT) || 3000;

function resolveRealPath(target: string): string {
  try {
    return fs.realpathSync(path.resolve(target));
  } catch {
    return path.resolve(target);
  }
}

const currentFilePath =
  typeof import.meta !== 'undefined' && import.meta.url
    ? resolveRealPath(fileURLToPath(import.meta.url))
    : '';
const entryFilePath = process.argv[1] ? resolveRealPath(process.argv[1]) : '';
const isDirectExecution = Boolean(
  currentFilePath && entryFilePath && currentFilePath === entryFilePath
);
const isServerlessRuntime = Boolean(process.env.NETLIFY || process.env.VERCEL);

function resolveFrontendDistPath(): string {
  const currentDir = currentFilePath ? path.dirname(currentFilePath) : process.cwd();
  const sameDirDist = path.resolve(currentDir, 'dist');
  if (fs.existsSync(sameDirDist)) {
    return sameDirDist;
  }
  const parentDist = path.resolve(currentDir, '..', 'dist');
  if (fs.existsSync(parentDist)) {
    return parentDist;
  }
  return path.resolve(process.cwd(), 'dist');
}

async function startServer() {
  if (isServerlessRuntime || !isDirectExecution) {
    return;
  }

  await ensurePersistentSessionSecret();
  assertProductionSecrets();

  const httpServer = http.createServer(app);
  httpServer.on('error', (err) => {
    console.error('HTTP server error:', err);
    process.exit(1);
  });

  if (process.env.NODE_ENV !== 'production' && !process.env.NETLIFY) {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(vitePkg);
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: hmrDisabled ? true : { server: httpServer },
        allowedHosts: true,
        ...(hmrDisabled ? { hmr: false, ws: false } : {}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = resolveFrontendDistPath();
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SchuleFlow multi-tenant server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!isServerlessRuntime && isDirectExecution) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}

export default app;
