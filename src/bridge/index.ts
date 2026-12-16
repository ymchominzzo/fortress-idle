import type { Bridge } from './types';
import { createBrowserBridge } from './browserBridge';
import { createTossBridge, isTossEnvironment, loadTossSdk } from './tossBridge';

let bridgePromise: Promise<Bridge> | null = null;

/**
 * 실행 환경에 맞는 브리지를 한 번만 결정한다.
 * 1) 토스 앱(네이티브 표식 존재) → SDK 동적 import → tossBridge
 * 2) 그 외 / SDK 로드 실패 → browserBridge (화면은 그대로, 저장·광고·결제만 모의)
 */
export function getBridge(): Promise<Bridge> {
  if (!bridgePromise) {
    bridgePromise = (async () => {
      if (isTossEnvironment()) {
        const sdk = await loadTossSdk();
        if (sdk) {
          try {
            return createTossBridge(sdk);
          } catch {
            /* 브리지 생성 실패 → fallback */
          }
        }
      }
      return createBrowserBridge();
    })();
  }
  return bridgePromise;
}

export type { Bridge, HapticStyle, PurchaseOutcome, StoragePort } from './types';
export { isTossEnvironment } from './tossBridge';
