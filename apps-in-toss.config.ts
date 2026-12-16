import { defineConfig } from '@apps-in-toss/web-framework/config';

/**
 * 앱인토스 미니앱 설정 — 「무한 포트리스」 (fortress-idle)
 *
 * ⚠️ `appName`은 콘솔 등록 후 변경할 수 없다(intoss:// 스킴 ID).
 *    1) developers-apps-in-toss 콘솔 → 앱 만들기 → 이름 중복 확인
 *    2) 확정한 appName을 여기에 반영
 *    3) `npm run build` → `npx ait build` → dist/*.ait 업로드
 */
export default defineConfig({
  appName: 'fortress-idle',
  // 게임은 기기 권한을 쓰지 않는다(카메라·위치·연락처 없음).
  permissions: [],
  navigationBar: {
    // 몰입형 게임: 타이틀 없이 뒤로가기만, 배경은 캔버스가 그린다.
    withBackButton: true,
    withTitle: false,
    transparentBackground: true,
    theme: 'dark',
  },
  webView: {
    pullToRefreshEnabled: false,
    overScrollMode: 'never',
    bounces: false,
    // 효과음·BGM: 사용자 제스처 없이도 재생 가능하게 (게임 자동사냥 특성)
    allowsInlineMediaPlayback: true,
    mediaPlaybackRequiresUserAction: false,
  },
  webBundleDir: 'dist',
});
