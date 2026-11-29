import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function collectDistFiles(rootDir: string, currentDir = rootDir): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(currentDir)) {
    const fullPath = path.join(currentDir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      results.push(...collectDistFiles(rootDir, fullPath));
    } else {
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      if (rel === 'sw.js' || rel.endsWith('.map')) continue;
      results.push(rel);
    }
  }
  return results;
}

function gambitForgeServiceWorkerPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'gambitforge-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const distPath = path.resolve(outDir);
      const swPath = path.join(distPath, 'sw.js');
      if (!existsSync(swPath)) return;

      const files = collectDistFiles(distPath).sort();
      const precacheUrls = ['./', ...files.map((rel) => `./${rel}`)];

      const hash = createHash('sha256');
      for (const rel of files) {
        hash.update(rel);
        hash.update(readFileSync(path.join(distPath, rel)));
      }
      const version = hash.digest('hex').slice(0, 12);

      const template = readFileSync(swPath, 'utf8');
      const output = template
        .replace('__GAMBITFORGE_SW_VERSION__', version)
        .replace(
          '/*__GAMBITFORGE_PRECACHE_URLS__*/ []',
          JSON.stringify(precacheUrls, null, 2)
        );
      writeFileSync(swPath, output, 'utf8');
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), gambitForgeServiceWorkerPlugin()],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3003',
        changeOrigin: true,
      },
    },
  },
});
