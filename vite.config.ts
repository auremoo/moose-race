import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// base relative : le site fonctionne dans un sous-dossier (/moose-race/) sur GitHub Pages.
// Identifiant de build : versionne le cache du service worker.
const buildId = Date.now().toString(36);

/**
 * Liste des fichiers du build inscrite dans le service worker : ils sont mis en cache dès l'installation.
 * Sans elle, seule la page était en cache après une première visite (les scripts, chargés avant que le
 * service worker ne prenne la main, n'y étaient pas) : le jeu ne démarrait pas hors ligne avant la deuxième visite.
 * Les polices .woff (repli pour de très vieux navigateurs) restent chargées à la demande.
 */
function precacheManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'panache-precache',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle(_options, bundle) {
      const files = Object.keys(bundle)
        .filter((f) => f !== 'index.html' && !f.endsWith('.woff') && !f.endsWith('.map'))
        .map((f) => `./${f}`)
        .sort();
      const path = resolve(outDir, 'sw.js');
      const src = readFileSync(path, 'utf8');
      const marker = '/*__PRECACHE__*/ []';
      if (!src.includes(marker)) throw new Error('sw.js : repère de la liste de préchargement introuvable');
      writeFileSync(path, src.replace(marker, JSON.stringify(files)));
    },
  };
}

export default defineConfig({
  plugins: [precacheManifest()],
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 800,
    // Three.js dans un fichier à part : il change rarement, le navigateur le garde en cache
    // quand seul le code du jeu est mis à jour.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: (id: string) => (/node_modules[\\/]three[\\/](build|src)[\\/]/.test(id) ? 'three' : null) }],
        },
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
