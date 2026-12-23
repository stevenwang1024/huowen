import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function scanPublicDir(relDir, ext) {
  const full = path.resolve(process.cwd(), 'public', relDir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((f) => f.toLowerCase().endsWith(ext))
    .map((f) => f.slice(0, -ext.length));
}

function assetManifestPlugin() {
  const virtualId = 'virtual:asset-manifest';
  const resolvedId = '\0' + virtualId;
  return {
    name: 'huowen-asset-manifest',
    resolveId(id) {
      if (id === virtualId) return resolvedId;
    },
    load(id) {
      if (id !== resolvedId) return;
      const manifest = {
        images: scanPublicDir('assets/img', '.webp'),
        unitModels: scanPublicDir('assets/models/units', '.glb'),
        propModels: scanPublicDir('assets/models/props', '.glb'),
        weaponModels: scanPublicDir('assets/models/weapons', '.glb'),
        portraits: scanPublicDir('assets/img/portraits', '.webp'),
        cgs: scanPublicDir('assets/img/cg', '.webp'),
      };
      return `export default ${JSON.stringify(manifest)};`;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [assetManifestPlugin()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets-bundle',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  server: {
    port: 5173,
    open: false,
  },
});
