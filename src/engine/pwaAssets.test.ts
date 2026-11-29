import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app.js';
import { SITE_THEME_META_COLORS } from './siteTheme';

const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface WebManifest {
  name: string;
  short_name: string;
  lang: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
}

describe('PWA manifest, PNG icons, theme meta colors, and server headers', () => {
  const tempDirs: string[] = [];
  const servers: Array<import('node:http').Server> = [];

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (srv) =>
          new Promise<void>((resolve) => {
            srv.close(() => resolve());
          })
      )
    );
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
    );
  });

  it('validates public/manifest.webmanifest and real PNG icons on disk', () => {
    const publicDir = path.resolve('public');
    const manifestPath = path.join(publicDir, 'manifest.webmanifest');
    expect(existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as WebManifest;
    expect(manifest.short_name).toBe('GambitForge');
    expect(manifest.lang).toBe('ru');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#131210');

    expect(manifest.icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(
      manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any')
    ).toBe(true);
    expect(
      manifest.icons.some(
        (i) => i.sizes === '512x512' && i.purpose === 'maskable'
      )
    ).toBe(true);

    const checkPng = (relFromPublic: string, expectedSize: number) => {
      const filePath = path.join(publicDir, relFromPublic.replace(/^\.\//, ''));
      expect(existsSync(filePath)).toBe(true);
      const buf = readFileSync(filePath);
      expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
      expect(buf.readUInt32BE(16)).toBe(expectedSize);
      expect(buf.readUInt32BE(20)).toBe(expectedSize);
    };

    for (const icon of manifest.icons) {
      const dim = Number(icon.sizes.split('x')[0]);
      checkPng(icon.src, dim);
    }
    checkPng('icons/apple-touch-icon.png', 180);

    // Verify icon-maskable-512.png corners are 100% opaque #131210 obsidian (no white ring)
    const maskableBuf = readFileSync(
      path.join(publicDir, 'icons/icon-maskable-512.png')
    );
    const idatParts: Buffer[] = [];
    let offset = 8;
    while (offset < maskableBuf.length) {
      const len = maskableBuf.readUInt32BE(offset);
      const type = maskableBuf.subarray(offset + 4, offset + 8).toString('ascii');
      if (type === 'IDAT') {
        idatParts.push(maskableBuf.subarray(offset + 8, offset + 8 + len));
      }
      offset += 12 + len;
    }
    const rawPixels = inflateSync(Buffer.concat(idatParts));
    const stride = 512 * 4 + 1;
    for (const [px, py] of [
      [0, 0],
      [511, 0],
      [0, 511],
      [511, 511],
    ]) {
      const idx = py * stride + 1 + px * 4;
      expect([
        rawPixels[idx],
        rawPixels[idx + 1],
        rawPixels[idx + 2],
        rawPixels[idx + 3],
      ]).toEqual([19, 18, 16, 255]);
    }
  });

  it('maps each site theme to the exact Android status bar color', () => {
    expect(SITE_THEME_META_COLORS).toEqual({
      atelier: '#131210',
      oxford: '#E4DED3',
      'oxford-dark': '#0B192C',
    });
  });

  it('serves webmanifest, wasm MIME types, and no-cache headers on sw.js', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'gambitforge-pwa-'));
    tempDirs.push(dir);
    const fakeDist = path.join(dir, 'dist');
    const dataPath = path.join(dir, 'db.json');

    mkdirSync(fakeDist, { recursive: true });
    await writeFile(path.join(fakeDist, 'sw.js'), '// sw', 'utf8');
    await writeFile(
      path.join(fakeDist, 'manifest.webmanifest'),
      '{"name":"GambitForge"}',
      'utf8'
    );
    await writeFile(
      path.join(fakeDist, 'engine.wasm'),
      Buffer.from([0x00, 0x61, 0x73, 0x6d])
    );

    const { app } = createApp({ dataPath, distDir: fakeDist });
    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    servers.push(server);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const swRes = await fetch(`${baseUrl}/sw.js`);
    expect(swRes.status).toBe(200);
    expect(swRes.headers.get('cache-control')).toContain('no-cache');

    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.headers.get('content-type')).toContain(
      'application/manifest+json'
    );

    const wasmRes = await fetch(`${baseUrl}/engine.wasm`);
    expect(wasmRes.status).toBe(200);
    expect(wasmRes.headers.get('content-type')).toContain('application/wasm');
  });
});
