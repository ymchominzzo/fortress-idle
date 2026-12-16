import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 앱인토스 WebView는 정적 호스팅된 CSR 번들만 로드한다.
 * - SSR/SSG 금지, iframe 금지 → 일반 SPA 빌드
 * - 번들 압축 해제 100MB 이하 → 청크 경고선만 넉넉히 둔다
 * - 게임 에셋은 public/assets/ 에 두고 런타임에 상대경로('./assets/...')로 읽는다
 */
export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    // 에셋(스프라이트 시트·사운드)은 압축 대상이 아니라 그대로 복사된다.
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5174,
  },
});
