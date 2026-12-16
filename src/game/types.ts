/**
 * 「무한 포트리스」 게임 타입 계약.
 *
 * 설계 원칙
 * - 스테이지에 상한이 없다(엔딩 없음). 난이도는 지수 곡선, 성장은 업그레이드·초월로 계속 열린다.
 * - 저장 상태(GameState)는 직렬화 가능한 순수 데이터만 담는다. 캔버스/객체 참조 금지.
 * - 화면(HUD)은 스냅샷(HudSnapshot)만 읽는다. 엔진 내부 상태를 React로 직접 넘기지 않는다.
 */

export type AmmoId = 'standard' | 'salvo' | 'guided' | 'nuke';

export interface AmmoSpec {
  id: AmmoId;
  name: string;
  /** 상점/툴팁 문구 */
  description: string;
  /** 탱크 공격력에 곱하는 피해 계수 */
  damageScale: number;
  /** 기본 폭발 반경에 곱하는 계수 */
  blastScale: number;
  /** 기본 탄속에 곱하는 계수 */
  speedScale: number;
  /** 한 번에 발사되는 탄 수 */
  projectiles: number;
  /** 다연장 발사 각도 간격(rad) */
  spread: number;
  /** 이 스테이지에 도달하면 해금 */
  unlockStage: number;
  /** 발사할 때마다 드는 골드 */
  goldPerShot: number;
  color: string;
}

export type UpgradeId = 'damage' | 'fireRate' | 'blast' | 'crit' | 'hp' | 'speed';

/** 초월해도 유지되는 영구 강화 종류 */
export type PermanentId = 'power' | 'greed';

export interface UpgradeSpec {
  id: UpgradeId;
  name: string;
  description: string;
  /** 효과 단위 표기 */
  unit: string;
  /** 0레벨 → 1레벨 비용 */
  baseCost: number;
  /** 레벨마다 비용 배수 */
  growth: number;
  /** 레벨당 효과 증가량 */
  perLevel: number;
  maxLevel: number;
}

export interface TankStats {
  /** 1발 기본 피해 */
  damage: number;
  /** 발사 간격(초) */
  fireInterval: number;
  /** 포탄 초기 속도(px/s) */
  speed: number;
  /** 폭발 반경(px) */
  blastRadius: number;
  /** 수동 조준 명중 시 피해 배율(치명타) */
  critMultiplier: number;
  hp: number;
  hpMax: number;
  /** 초당 체력 회복 */
  hpRegen: number;
}

export interface AmmoSlot {
  id: AmmoId;
  unlocked: boolean;
}

export type GameMode = 'push' | 'farm';

export interface GameState {
  /** 세이브 스키마 버전. 구조가 바뀌면 올리고 마이그레이션한다. */
  version: number;
  /** 현재 도전 스테이지 — 무한(상한 없음) */
  stage: number;
  /** 스테이지 내 웨이브 (1부터) */
  wave: number;
  /** 이번 웨이브에서 처치한 수 */
  waveKills: number;
  /** 이번 런 화폐 — 초월하면 0으로 돌아간다 */
  gold: number;
  /** 영구 부품 — 초월해도 유지, 영구 강화에 쓴다 */
  parts: number;
  /** 초월(환생) 횟수 */
  prestigeCount: number;
  /** 마지막 저장 시각(epoch ms). 오프라인 보상 계산 기준 */
  offlineTimestamp: number;
  tankStats: TankStats;
  ammoSlots: AmmoSlot[];
  selectedAmmo: AmmoId;
  upgrades: Record<UpgradeId, number>;
  /** 영구 강화 레벨 — 부품(parts)으로 산다 */
  permanent: Record<PermanentId, number>;
  /** 역대 최고 스테이지(영구) — 탄종 해금·기록용 */
  bestStage: number;
  /** 이번 런의 최고 스테이지 — 초월 보상 계산용 */
  runBestStage: number;
  totalKills: number;
  totalPlayMs: number;
  /** IAP: 광고 제거 */
  adFree: boolean;
  /** IAP: 스타터팩(영구 공격력 보너스 포함) */
  starterPack: boolean;
  /** 막히면 자동 파밍 루프를 돌릴지 (기본 on) */
  autoFarm: boolean;
  soundOn: boolean;
}

/** 오프라인 정산 결과 */
export interface OfflineReward {
  elapsedMs: number;
  gold: number;
  parts: number;
}

/** 화면이 읽는 읽기 전용 스냅샷 */
export interface HudSnapshot {
  stage: number;
  wave: number;
  wavesPerStage: number;
  waveKills: number;
  enemiesPerWave: number;
  gold: number;
  parts: number;
  prestigeCount: number;
  bestStage: number;
  runBestStage: number;
  prestigeGain: number;
  dps: number;
  hp: number;
  hpMax: number;
  wind: number;
  mode: GameMode;
  stuckSeconds: number;
  enemyCount: number;
  selectedAmmo: AmmoId;
  upgrades: Record<UpgradeId, number>;
  aiming: boolean;
  aimAngleDeg: number;
  aimPower: number;
  autoFarm: boolean;
  /** IAP 보유 여부 */
  starterPack: boolean;
  adFree: boolean;
}

export interface UpgradeQuote {
  id: UpgradeId;
  level: number;
  cost: number;
  affordable: boolean;
  maxed: boolean;
  display: string;
}

export type AdPlacement = 'offline_double' | 'gold_burst' | 'boss_retry' | 'revive';

export interface AdResult {
  status: 'rewarded' | 'skipped' | 'unsupported' | 'failed';
  message?: string;
}

/** 엔진 → 화면 알림 */
export type EngineEvent =
  | { type: 'toast'; text: string }
  | { type: 'prestige'; gained: number }
  | { type: 'offline'; reward: OfflineReward }
  | { type: 'purchase'; kind: 'starter' | 'adfree'; ok: boolean; message?: string };
