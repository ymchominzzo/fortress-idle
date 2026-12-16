import type { AdPlacement, AdResult } from '@/game/types';

/** 저장소 포트 — 토스 Storage API와 localStorage를 같은 계약으로 감싼다 */
export interface StoragePort {
  load(): Promise<string | null>;
  save(value: string): Promise<void>;
  clear(): Promise<void>;
}

export type PurchaseOutcome = {
  status: 'success' | 'canceled' | 'failed' | 'unsupported';
  orderId?: string;
  message?: string;
};

export type HapticStyle = 'light' | 'medium' | 'success' | 'error';

/**
 * 화면이 쓰는 브리지 계약.
 * - 게임 로직은 브리지를 직접 부르지 않는다(엔진은 순수 시뮬레이션). App이 조율한다.
 * - 토스 환경과 일반 브라우저에서 화면이 똑같이 동작하도록 모든 메서드는 실패해도 던지지 않고 결과로 돌려준다.
 */
export interface Bridge {
  kind: 'toss' | 'browser';
  storage: StoragePort;
  /** 보상형 광고 — 보상 지급 판단은 호출자(App)가 result.status로 한다 */
  showRewardedAd(placement: AdPlacement): Promise<AdResult>;
  purchaseStarterPack(): Promise<PurchaseOutcome>;
  purchaseAdFree(): Promise<PurchaseOutcome>;
  /** 토스 로그인 익명 키(서버 원장을 붙일 때 사용). 없으면 null */
  getAnonymousKey(): Promise<string | null>;
  haptic(style: HapticStyle): void;
}
