import { BASE_TANK, OFFLINE_CAP_HOURS, SAVE_VERSION, killGold, killParts } from './config';
import type { AmmoSlot, GameState, OfflineReward } from './types';
import { AMMO_ORDER, AMMO } from './config';

const SAVE_KEY = 'fortress-idle:save:v3';

export const STORAGE_KEY = SAVE_KEY;

export function createInitialState(now = Date.now()): GameState {
  const ammoSlots: AmmoSlot[] = AMMO_ORDER.map((id) => ({ id, unlocked: AMMO[id].unlockStage <= 1 }));
  return {
    version: SAVE_VERSION,
    stage: 1,
    wave: 1,
    waveKills: 0,
    gold: 0,
    parts: 0,
    prestigeCount: 0,
    offlineTimestamp: now,
    tankStats: {
      damage: BASE_TANK.damage,
      fireInterval: BASE_TANK.fireInterval,
      speed: BASE_TANK.speed,
      blastRadius: BASE_TANK.blastRadius,
      critMultiplier: BASE_TANK.critMultiplier,
      hp: BASE_TANK.hp,
      hpMax: BASE_TANK.hp,
      hpRegen: BASE_TANK.hpRegen,
    },
    ammoSlots,
    selectedAmmo: 'standard',
    upgrades: { damage: 0, fireRate: 0, blast: 0, crit: 0, hp: 0, speed: 0 },
    permanent: { power: 0, greed: 0 },
    bestStage: 1,
    runBestStage: 1,
    totalKills: 0,
    totalPlayMs: 0,
    adFree: false,
    starterPack: false,
    autoFarm: true,
    soundOn: true,
  };
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * 저장 데이터를 현재 스키마로 끌어올린다.
 * 알 수 없는 필드는 기본값으로 채우고, 모르는 필드는 버린다(스키마 밖 상태가 런타임을 오염시키지 않게).
 */
export function normalizeState(raw: unknown, now = Date.now()): GameState {
  const base = createInitialState(now);
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Record<string, unknown>;

  const tank = (src.tankStats ?? {}) as Record<string, unknown>;
  const upgrades = (src.upgrades ?? {}) as Record<string, unknown>;
  const permanent = (src.permanent ?? {}) as Record<string, unknown>;

  const state: GameState = {
    version: SAVE_VERSION,
    stage: Math.max(1, Math.floor(num(src.stage, 1))),
    wave: Math.max(1, Math.floor(num(src.wave, 1))),
    waveKills: Math.max(0, Math.floor(num(src.waveKills, 0))),
    gold: Math.max(0, Math.floor(num(src.gold, 0))),
    parts: Math.max(0, Math.floor(num(src.parts, 0))),
    prestigeCount: Math.max(0, Math.floor(num(src.prestigeCount, 0))),
    offlineTimestamp: num(src.offlineTimestamp, now),
    tankStats: {
      damage: Math.max(1, num(tank.damage, base.tankStats.damage)),
      fireInterval: Math.min(2, Math.max(0.12, num(tank.fireInterval, base.tankStats.fireInterval))),
      speed: Math.max(120, num(tank.speed, base.tankStats.speed)),
      blastRadius: Math.max(10, num(tank.blastRadius, base.tankStats.blastRadius)),
      critMultiplier: Math.max(1, num(tank.critMultiplier, base.tankStats.critMultiplier)),
      hp: Math.max(1, num(tank.hp, base.tankStats.hp)),
      hpMax: Math.max(1, num(tank.hpMax, base.tankStats.hpMax)),
      hpRegen: Math.max(0, num(tank.hpRegen, base.tankStats.hpRegen)),
    },
    ammoSlots: base.ammoSlots.map((slot) => ({
      id: slot.id,
      unlocked: AMMO[slot.id].unlockStage <= Math.max(1, num(src.bestStage, 1)),
    })),
    selectedAmmo: base.selectedAmmo,
    upgrades: {
      damage: Math.max(0, Math.floor(num(upgrades.damage, 0))),
      fireRate: Math.max(0, Math.floor(num(upgrades.fireRate, 0))),
      blast: Math.max(0, Math.floor(num(upgrades.blast, 0))),
      crit: Math.max(0, Math.floor(num(upgrades.crit, 0))),
      hp: Math.max(0, Math.floor(num(upgrades.hp, 0))),
      speed: Math.max(0, Math.floor(num(upgrades.speed, 0))),
    },
    permanent: {
      power: Math.max(0, Math.floor(num(permanent.power, 0))),
      greed: Math.max(0, Math.floor(num(permanent.greed, 0))),
    },
    bestStage: Math.max(1, Math.floor(num(src.bestStage, 1))),
    runBestStage: Math.max(1, Math.floor(num(src.runBestStage, 1))),
    totalKills: Math.max(0, Math.floor(num(src.totalKills, 0))),
    totalPlayMs: Math.max(0, num(src.totalPlayMs, 0)),
    adFree: src.adFree === true,
    starterPack: src.starterPack === true,
    autoFarm: src.autoFarm !== false,
    soundOn: src.soundOn !== false,
  };

  const requestedAmmo = typeof src.selectedAmmo === 'string' ? src.selectedAmmo : 'standard';
  const slot = state.ammoSlots.find((s) => s.id === requestedAmmo && s.unlocked);
  state.selectedAmmo = slot ? slot.id : 'standard';
  return state;
}

/**
 * 오프라인 보상 — 마지막 저장 이후 경과 시간에 비례해 골드·부품을 준다(최대 8시간).
 * 실제 생산량은 자동사냥 DPS에 종속되므로, 여기서는 "최고 스테이지 기준 초당 생산"으로 근사한다.
 */
export function computeOffline(state: GameState, now = Date.now()): OfflineReward | null {
  const elapsedMs = Math.max(0, now - state.offlineTimestamp);
  if (elapsedMs < 60_000) return null;
  const cappedMs = Math.min(elapsedMs, OFFLINE_CAP_HOURS * 3600_000);
  const seconds = cappedMs / 1000;
  const stage = Math.max(1, state.runBestStage);
  // 초당 처치 수 ≈ 0.25, 처치당 골드·부품에 0.35 계수(오프라인은 라이브의 35% 효율)
  const gold = Math.floor(killGold(stage) * 0.25 * seconds * 0.35);
  const parts = Math.floor(killParts(stage) * 0.25 * seconds * 0.35 * 0.5);
  if (gold <= 0 && parts <= 0) return null;
  return { elapsedMs, gold, parts };
}

export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h <= 0) return `${m}분`;
  return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
}

export function formatNumber(value: number): string {
  if (value < 1000) return `${Math.floor(value)}`;
  if (value < 1_000_000) {
    const k = value / 1000;
    return `${k < 10 ? k.toFixed(1) : Math.floor(k)}k`;
  }
  const m = value / 1_000_000;
  return `${m < 10 ? m.toFixed(2) : Math.floor(m)}M`;
}
