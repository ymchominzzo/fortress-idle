import { AD_GROUPS, IAP_SKUS } from '@/game/config';
import type { AdPlacement, AdResult } from '@/game/types';
import type { Bridge, HapticStyle, PurchaseOutcome, StoragePort } from './types';

type Sdk = typeof import('@apps-in-toss/web-framework');

/** 네이티브가 주입하는 전역 표식. 없으면 일반 브라우저로 판단한다. */
export function isTossEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return '__appsInToss' in w || '__appsInTossConstants' in w;
}

let sdkPromise: Promise<Sdk | null> | null = null;

/**
 * SDK는 동적 import로만 불러온다.
 * 정적 import는 브리지가 없는 브라우저에서 모듈 평가 단계에 화면 전체를 죽일 수 있다.
 */
export function loadTossSdk(): Promise<Sdk | null> {
  if (!sdkPromise) {
    sdkPromise = import('@apps-in-toss/web-framework').catch(() => null);
  }
  return sdkPromise;
}

function safeIsSupported(fn: (() => boolean) | undefined): boolean {
  try {
    return typeof fn === 'function' ? fn() : false;
  } catch {
    return false;
  }
}

function isPlaceholderAdGroup(id: string): boolean {
  return id.includes('REPLACE');
}

function isPlaceholderSku(sku: string): boolean {
  return sku.includes('REPLACE');
}

/** 토스 로컬 저장소 어댑터 — 값이 없으면 SDK가 null을 준다 */
function tossStorage(sdk: Sdk): StoragePort {
  return {
    async load() {
      try {
        return await sdk.Storage.getItem('fortress-idle:save:v3');
      } catch {
        return null;
      }
    },
    async save(value) {
      try {
        await sdk.Storage.setItem('fortress-idle:save:v3', value);
      } catch {
        /* 저장 실패는 다음 주기(5초)에 재시도된다 */
      }
    },
    async clear() {
      try {
        await sdk.Storage.removeItem('fortress-idle:save:v3');
      } catch {
        /* noop */
      }
    },
  };
}

/**
 * 보상형 광고: 미리 로드(loadFullScreenAd) → 노출(showFullScreenAd) → `userEarnedReward` 확인.
 * 광고 지면 ID는 콘솔에서 발급한다(AD_GROUPS). 미등록 상태에서는 unsupported로 돌려 화면이
 * "광고 준비 중" 안내만 띄우게 한다.
 */
function showRewardedAd(sdk: Sdk, placement: AdPlacement): Promise<AdResult> {
  const adGroupId = AD_GROUPS.rewarded;
  if (isPlaceholderAdGroup(adGroupId)) {
    return Promise.resolve({
      status: 'unsupported',
      message: '광고 지면 미등록 — 콘솔에서 ad group ID를 발급해 AD_GROUPS에 넣어주세요.',
    });
  }
  if (!safeIsSupported(sdk.Ads.loadFullScreenAd.isSupported) || !safeIsSupported(sdk.Ads.showFullScreenAd.isSupported)) {
    return Promise.resolve({ status: 'unsupported', message: '이 토스 앱 버전에서는 광고를 지원하지 않아요.' });
  }

  return new Promise<AdResult>((resolve) => {
    let settled = false;
    let unsubLoad: (() => void) | null = null;
    let unsubShow: (() => void) | null = null;

    const finish = (result: AdResult) => {
      if (settled) return;
      settled = true;
      try {
        unsubLoad?.();
      } catch {
        /* noop */
      }
      try {
        unsubShow?.();
      } catch {
        /* noop */
      }
      resolve(result);
    };

    try {
      unsubLoad = sdk.Ads.loadFullScreenAd({
        options: { adGroupId },
        onEvent: (event) => {
          if (event.type !== 'loaded') return;
          try {
            unsubShow = sdk.Ads.showFullScreenAd({
              options: { adGroupId },
              onEvent: (showEvent) => {
                if (showEvent.type === 'userEarnedReward') {
                  // 지면별 보상은 App이 결정한다 — 여기서는 "보상 획득" 사실만 전달
                  void placement;
                  finish({ status: 'rewarded' });
                  return;
                }
                if (showEvent.type === 'dismissed') finish({ status: 'skipped', message: '광고를 끝까지 봐야 보상받을 수 있어요.' });
                if (showEvent.type === 'failedToShow') finish({ status: 'failed', message: '광고를 표시하지 못했어요.' });
              },
              onError: () => finish({ status: 'failed', message: '광고 재생에 실패했어요.' }),
            });
          } catch {
            finish({ status: 'failed', message: '광고를 열 수 없어요.' });
          }
        },
        onError: () => finish({ status: 'failed', message: '광고를 불러오지 못했어요.' }),
      });
      // 로드가 오래 걸리면 화면이 멈춘 듯 보이므로 8초 컷
      window.setTimeout(() => finish({ status: 'failed', message: '광고 로딩 시간이 초과됐어요.' }), 8000);
    } catch {
      finish({ status: 'failed', message: '광고를 시작할 수 없어요.' });
    }
  });
}

function purchase(sdk: Sdk, sku: string, label: string): Promise<PurchaseOutcome> {
  if (isPlaceholderSku(sku)) {
    return Promise.resolve({ status: 'unsupported', message: `${label} 상품 ID 미등록 — 콘솔에서 상품을 만든 뒤 IAP_SKUS에 넣어주세요.` });
  }
  if (!safeIsSupported(sdk.IAP.createOneTimePurchaseOrder.isSupported)) {
    return Promise.resolve({ status: 'unsupported', message: '이 토스 앱 버전에서는 결제를 쓸 수 없어요.' });
  }

  return new Promise<PurchaseOutcome>((resolve) => {
    let settled = false;
    let cleanup: (() => void) | null = null;

    const finish = (outcome: PurchaseOutcome) => {
      if (settled) return;
      settled = true;
      try {
        cleanup?.();
      } catch {
        /* noop */
      }
      resolve(outcome);
    };

    try {
      cleanup = sdk.IAP.createOneTimePurchaseOrder({
        options: {
          sku,
          processProductGrant: async () => {
            // 서버 원장이 없는 단일 기기 게임 — 지급 기록은 로컬 세이브가 담당한다.
            // 환불 대사가 필요해지면 여기서 서버 검증 후 true를 돌려준다.
            return true;
          },
        },
        onEvent: (event) => {
          if (event.type === 'success') finish({ status: 'success', orderId: event.data.orderId });
        },
        onError: (error: unknown) => {
          const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
          if (/CANCELED|canceled|cancelled/i.test(text)) {
            finish({ status: 'canceled', message: '결제를 취소했어요.' });
            return;
          }
          finish({ status: 'failed', message: '결제에 실패했어요. 잠시 후 다시 시도해 주세요.' });
        },
      });
    } catch {
      finish({ status: 'failed', message: '결제를 시작할 수 없어요.' });
    }
  });
}

export function createTossBridge(sdk: Sdk): Bridge {
  return {
    kind: 'toss',
    storage: tossStorage(sdk),
    showRewardedAd: (placement) => showRewardedAd(sdk, placement),
    purchaseStarterPack: () => purchase(sdk, IAP_SKUS.starter, '스타터팩'),
    purchaseAdFree: () => purchase(sdk, IAP_SKUS.adFree, '광고 제거'),
    async getAnonymousKey() {
      try {
        const result = await sdk.User.getAnonymousKey();
        return result?.type === 'HASH' ? result.hash : null;
      } catch {
        return null;
      }
    },
    haptic(style: HapticStyle) {
      const map: Record<HapticStyle, string> = {
        light: 'tickWeak',
        medium: 'basicMedium',
        success: 'success',
        error: 'error',
      };
      const type = map[style] as 'tickWeak' | 'basicMedium' | 'success' | 'error';
      try {
        void sdk.Device.triggerHaptic({ type });
      } catch {
        /* 햅틱 미지원 기기는 무시 */
      }
    },
  };
}
