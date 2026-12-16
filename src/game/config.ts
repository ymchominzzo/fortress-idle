import type { AmmoId, AmmoSpec, PermanentId, UpgradeId, UpgradeSpec } from './types';

/** 디자인 기준 뷰포트 폭 — 모든 거리/속도 값의 기준(엔진이 실제 폭에 맞춰 k배 한다) */
export const DESIGN_WIDTH = 390;

/** 고정 스텝 시뮬레이션 (60fps 기준) */
export const FIXED_STEP = 1 / 60;

/** 중력(px/s², 디자인 기준) — 화면 아래로 양수 */
export const GRAVITY = 620;

/** 바람 세기 상한(px/s²) */
export const WIND_MAX = 58;

/** 바람이 바뀌는 주기(초) */
export const WIND_PERIOD = 14;

/** 자동 파밍으로 판단하는 정체 시간(초) */
export const STUCK_SECONDS = 22;

/** 오프라인 보상 상한(시간) */
export const OFFLINE_CAP_HOURS = 8;

/** 세이브 스키마 버전 */
export const SAVE_VERSION = 3;

export const AMMO: Record<AmmoId, AmmoSpec> = {
  standard: {
    id: 'standard',
    name: '일반탄',
    description: '무난한 한 발. 탄속·피해 균형형',
    damageScale: 1,
    blastScale: 1,
    speedScale: 1,
    projectiles: 1,
    spread: 0,
    unlockStage: 1,
    goldPerShot: 0,
    color: '#ffd166',
  },
  salvo: {
    id: 'salvo',
    name: '다연장',
    description: '3발 산개. 근접 적이 몰릴 때 강하다',
    damageScale: 0.6,
    blastScale: 0.8,
    speedScale: 1.05,
    projectiles: 3,
    spread: 0.075,
    unlockStage: 8,
    goldPerShot: 6,
    color: '#8ecae6',
  },
  guided: {
    id: 'guided',
    name: '유도탄',
    description: '바람을 무시하고 목표를 추적한다',
    damageScale: 1.7,
    blastScale: 0.9,
    speedScale: 0.72,
    projectiles: 1,
    spread: 0,
    unlockStage: 18,
    goldPerShot: 18,
    color: '#b5179e',
  },
  nuke: {
    id: 'nuke',
    name: '핵탄',
    description: '광범위 폭발. 지형을 크게 깎는다',
    damageScale: 3.4,
    blastScale: 2.1,
    speedScale: 0.62,
    projectiles: 1,
    spread: 0,
    unlockStage: 35,
    goldPerShot: 60,
    color: '#ff6b35',
  },
};

export const AMMO_ORDER: AmmoId[] = ['standard', 'salvo', 'guided', 'nuke'];

export const UPGRADES: Record<UpgradeId, UpgradeSpec> = {
  damage: {
    id: 'damage',
    name: '주포 위력',
    description: '포탄 피해량 +3',
    unit: '피해',
    baseCost: 25,
    growth: 1.32,
    perLevel: 3,
    maxLevel: 999,
  },
  fireRate: {
    id: 'fireRate',
    name: '장전 속도',
    description: '발사 간격 -0.012초',
    unit: '초',
    baseCost: 40,
    growth: 1.38,
    perLevel: 0.012,
    maxLevel: 120,
  },
  blast: {
    id: 'blast',
    name: '폭발 반경',
    description: '폭발 반경 +6px',
    unit: 'px',
    baseCost: 60,
    growth: 1.45,
    perLevel: 6,
    maxLevel: 120,
  },
  crit: {
    id: 'crit',
    name: '치명타 배율',
    description: '수동 조준 명중 배율 +0.1배',
    unit: '배',
    baseCost: 120,
    growth: 1.6,
    perLevel: 0.1,
    maxLevel: 60,
  },
  hp: {
    id: 'hp',
    name: '장갑',
    description: '최대 체력 +25',
    unit: '체력',
    baseCost: 35,
    growth: 1.3,
    perLevel: 25,
    maxLevel: 200,
  },
  speed: {
    id: 'speed',
    name: '포구 속도',
    description: '탄속 +12px/s',
    unit: 'px/s',
    baseCost: 30,
    growth: 1.35,
    perLevel: 12,
    maxLevel: 120,
  },
};

export const UPGRADE_ORDER: UpgradeId[] = ['damage', 'fireRate', 'blast', 'crit', 'hp', 'speed'];

export interface PermanentSpec {
  id: PermanentId;
  name: string;
  description: string;
  baseCost: number;
  growth: number;
  perLevel: number;
  maxLevel: number;
}

/** 초월해도 남는 영구 강화 — 부품(parts)으로 산다 */
export const PERMANENTS: Record<PermanentId, PermanentSpec> = {
  power: {
    id: 'power',
    name: '영구 화력',
    description: '모든 피해 +8%',
    baseCost: 3,
    growth: 1.55,
    perLevel: 0.08,
    maxLevel: 400,
  },
  greed: {
    id: 'greed',
    name: '영구 탐욕',
    description: '골드 획득 +10%',
    baseCost: 3,
    growth: 1.5,
    perLevel: 0.1,
    maxLevel: 400,
  },
};

export const PERMANENT_ORDER: PermanentId[] = ['power', 'greed'];

/** 기본 탱크 스펙 (업그레이드·초월 배율을 곱하기 전 값) */
export const BASE_TANK = {
  damage: 15,
  fireInterval: 0.9,
  speed: 560,
  blastRadius: 34,
  critMultiplier: 2,
  hp: 100,
  hpRegen: 2.5,
} as const;

export const ENEMY = {
  hpBase: 26,
  hpGrowth: 1.12,
  waveBonus: 0.075,
  goldBase: 5,
  goldGrowth: 1.085,
  radius: 15,
  turretRadius: 17,
  bossRadius: 30,
} as const;

/** 초월 배율: 초월 1회당 피해·골드 +15% */
export const PRESTIGE_BONUS = 0.15;

/** 스테이지별 웨이브 수 */
export function wavesPerStage(stage: number): number {
  return 3 + Math.min(3, Math.floor(stage / 8));
}

/** 웨이브별 적 수 */
export function enemiesPerWave(stage: number): number {
  return 4 + Math.min(4, Math.floor(stage / 4));
}

/** 스테이지별 적 체력 */
export function enemyMaxHp(stage: number, wave: number): number {
  return ENEMY.hpBase * Math.pow(ENEMY.hpGrowth, stage - 1) * (1 + ENEMY.waveBonus * (wave - 1));
}

/** 처치 골드 */
export function killGold(stage: number): number {
  return Math.max(1, Math.round(ENEMY.goldBase * Math.pow(ENEMY.goldGrowth, stage - 1)));
}

/** 처치 부품 */
export function killParts(stage: number): number {
  return 1 + Math.floor(stage / 6);
}

/** 업그레이드 비용 */
export function upgradeCost(id: UpgradeId, level: number): number {
  const spec = UPGRADES[id];
  return Math.round(spec.baseCost * Math.pow(spec.growth, level));
}

/** 영구 강화 비용 */
export function permanentCost(id: PermanentId, level: number): number {
  const spec = PERMANENTS[id];
  return Math.round(spec.baseCost * Math.pow(spec.growth, level));
}

/** 초월로 얻는 부품 수 — 이번 런 최고 스테이지 기반 */
export function prestigeGain(runBestStage: number): number {
  if (runBestStage < 10) return 0;
  return Math.floor(Math.sqrt(runBestStage - 8) * 2);
}

/** 광고 지면 ID — 콘솔에서 발급한 값을 넣는다(미등록이면 브리지가 목업으로 떨어진다) */
export const AD_GROUPS = {
  rewarded: 'ait-adgroup-REPLACE_ME',
} as const;

/** IAP 상품 — 콘솔 등록 후 발급되는 ID로 교체한다 */
export const IAP_SKUS = {
  starter: 'ait-sku-REPLACE-starter-pack',
  adFree: 'ait-sku-REPLACE-ad-free',
} as const;
