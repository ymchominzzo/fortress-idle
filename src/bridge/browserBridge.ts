import type { AdPlacement, AdResult } from '@/game/types';
import type { Bridge, PurchaseOutcome, StoragePort } from './types';

const KEY = 'fortress-idle:save:v3';

/** 개발용 모의 저장소 — 사파리 프라이빗 모드 등 localStorage가 막힌 경우 메모리로 떨어진다 */
function browserStorage(): StoragePort {
  let memory: string | null = null;
  const available = (() => {
    try {
      const probe = '__fortress_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return true;
    } catch {
      return false;
    }
  })();

  return {
    async load() {
      if (!available) return memory;
      try {
        return window.localStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    async save(value) {
      memory = value;
      if (!available) return;
      try {
        window.localStorage.setItem(KEY, value);
      } catch {
        /* 용량 초과 등 — 메모리 사본으로 계속 진행 */
      }
    },
    async clear() {
      memory = null;
      if (!available) return;
      try {
        window.localStorage.removeItem(KEY);
      } catch {
        /* noop */
      }
    },
  };
}

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * 브라우저(개발·미리보기)용 브리지.
 * 광고와 결제는 "성공한 것처럼" 흉내만 낸다 — 실제 결제·광고는 토스 앱에서만 일어난다.
 */
export function createBrowserBridge(): Bridge {
  const storage = browserStorage();

  return {
    kind: 'browser',
    storage,

    async showRewardedAd(placement: AdPlacement): Promise<AdResult> {
      void placement;
      await wait(900);
      return { status: 'rewarded', message: '개발 모드 — 광고를 재생한 것으로 처리했어요.' };
    },

    async purchaseStarterPack(): Promise<PurchaseOutcome> {
      await wait(600);
      return { status: 'success', orderId: `dev-${Date.now()}`, message: '개발 모드 — 모의 결제' };
    },

    async purchaseAdFree(): Promise<PurchaseOutcome> {
      await wait(600);
      return { status: 'success', orderId: `dev-${Date.now()}`, message: '개발 모드 — 모의 결제' };
    },

    async getAnonymousKey() {
      return null;
    },

    haptic(style) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(style === 'error' ? [30, 40, 30] : 15);
        } catch {
          /* noop */
        }
      }
    },
  };
}
