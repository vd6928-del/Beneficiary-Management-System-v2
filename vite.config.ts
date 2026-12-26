import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function readPackageVersion(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as {version?: unknown};
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim()
      : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function versionManifestPlugin(buildId: string, builtAt: string, appVersion: string): Plugin {
  const payload = JSON.stringify(
    {
      buildId,
      builtAt,
      appVersion,
    },
    null,
    2
  );

  return {
    name: 'portal-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end(payload);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      });
    },
  };
}

export default defineConfig(({command}) => {
  const appVersion = readPackageVersion();
  const builtAt = new Date().toISOString();
  const buildId =
    process.env.APP_BUILD_ID ||
    (command === 'serve' ? 'dev-local' : `${appVersion}-${Date.now().toString(36)}`);

  return {
    plugins: [
      react(),
      tailwindcss(),
      versionManifestPlugin(buildId, builtAt, appVersion),
    ],
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_BUILD_TIME__: JSON.stringify(builtAt),
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify — file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
