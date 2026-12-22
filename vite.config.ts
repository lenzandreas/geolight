import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';

/** Files copied from public/ that the game needs offline. */
const PUBLIC_FILES = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

/**
 * Emits sw.js with a precache list of every built file, so the game works offline after the first visit.
 * Its version is a hash of the files' names and contents: any change makes browsers install the new build.
 */
function serviceWorker(): Plugin {
  return {
    name: 'geolight-sw',
    apply: 'build',
    // After Vite's own plugins, so that index.html is in the bundle.
    enforce: 'post',
    generateBundle(_, bundle) {
      const files = ['./', ...[...Object.keys(bundle), ...PUBLIC_FILES].map((f) => `./${f}`)];
      const hash = createHash('sha256').update(files.join('|'));
      for (const f of Object.values(bundle)) hash.update(f.type === 'chunk' ? f.code : f.source);
      for (const f of PUBLIC_FILES) hash.update(readFileSync(`public/${f}`));
      const source = readFileSync('src/platform/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 10)).replace('__PRECACHE__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** The commit the build is made from and its date, shown in Settings; `dev` without git. */
function buildInfo(): { id: string; date: string } {
  try {
    const [id, date] = execSync('git log -1 --format=%h%n%cs', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n');
    const dirty = execSync('git status --porcelain --untracked-files=no', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== '';
    return { id: dirty ? `${id}+` : id, date };
  } catch {
    return { id: 'dev', date: '' };
  }
}

export default defineConfig({
  define: { __BUILD__: JSON.stringify(buildInfo()) },
  // Relative base so the build runs from any sub-path (GitHub Pages, itch.io, plain file servers).
  base: './',
  plugins: [serviceWorker()],
  build: {
    target: 'es2020',
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
