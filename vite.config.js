import { defineConfig } from 'vite';
import { writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// PWA: 빌드가 끝나면 미리 담을 파일 목록을 넣은 서비스 워커(sw.js)를 만든다
function serviceWorker() {
  let outDir = 'dist';
  return {
    name: 'nanal-sw',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      // 처음 화면에 꼭 필요한 것만 미리 담고(첫 화면 JS·CSS·아이콘), 나머지(AI·PDF 등)는 처음 쓸 때 담는다
      const html = readFileSync(join(outDir, 'index.html'), 'utf8');
      const entry = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)].map((m) => m[1]);
      const icons = readdirSync(outDir).filter((n) => /^(icon[^/]*\.(png|svg)|manifest\.webmanifest)$/.test(n));
      const files = [...new Set([...entry, ...icons])];
      const version = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
      const src = readFileSync('src/sw-template.js', 'utf8')
        .replace('__VERSION__', version)
        .replace('__FILES__', JSON.stringify(['./', ...files]));
      writeFileSync(join(outDir, 'sw.js'), src);
    },
  };
}

export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1500 }, plugins: [serviceWorker()] });
