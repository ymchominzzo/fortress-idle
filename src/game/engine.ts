import {
  AMMO,
  AMMO_ORDER,
  BASE_TANK,
  DESIGN_WIDTH,
  ENEMY,
  FIXED_STEP,
  GRAVITY,
  PRESTIGE_BONUS,
  STUCK_SECONDS,
  UPGRADES,
  WIND_MAX,
  WIND_PERIOD,
  enemiesPerWave,
  killGold,
  killParts,
  permanentCost,
  prestigeGain,
  upgradeCost,
  wavesPerStage,
} from './config';
import { clamp, hashSeed, mulberry32, rad2deg, solveLaunchAngles } from './math';
import { carveTerrain, createTerrain, surfaceAt, traceTerrain, type Terrain } from './terrain';
import type {
  AmmoId,
  EngineEvent,
  GameState,
  HudSnapshot,
  PermanentId,
  UpgradeId,
  UpgradeQuote,
} from './types';

interface Enemy {
  alive: boolean;
  id: number;
  x: number;
  groundY: number;
  hp: number;
  maxHp: number;
  kind: 'grunt' | 'turret' | 'boss';
  radius: number;
  speed: number;
  fireTimer: number;
  hitFlash: number;
  spawn: number;
  wobble: number;
}

interface Shell {
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  blast: number;
  fromPlayer: boolean;
  crit: boolean;
  guided: boolean;
  targetId: number;
  color: string;
  life: number;
}

interface Particle {
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
}

interface FloatText {
  alive: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  text: string;
  crit: boolean;
}

export interface EngineOptions {
  onSnapshot: (snapshot: HudSnapshot) => void;
  onEvent: (event: EngineEvent) => void;
  onPersist: (state: GameState) => void;
}

const MAX_ENEMIES = 16;
const MAX_SHELLS = 48;
const MAX_PARTICLES = 320;
const MAX_TEXTS = 40;

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly opts: EngineOptions;
  private readonly state: GameState;

  private width = 0;
  private height = 0;
  private dpr = 1;
  /** 디자인 기준(390px) 대비 배율 — 거리·속도·반경에 일괄 적용 */
  private k = 1;

  private terrain: Terrain;
  /** 지형 재생성 시드 — 창 크기가 바뀌어도 같은 지형을 유지한다 */
  private terrainSeed = 1;
  private bg: HTMLCanvasElement | null = null;
  private dirtGrad: CanvasGradient | null = null;

  private tankX = 0;
  private tankGroundY = 0;
  private barrelAngle = -Math.PI / 3.2;
  private barrelTarget = -Math.PI / 3.2;
  private recoil = 0;
  private repairTimer = 0;
  private hurtFlash = 0;

  private enemies: Enemy[] = [];
  private shells: Shell[] = [];
  private particles: Particle[] = [];
  private texts: FloatText[] = [];
  private enemySeq = 1;

  private waveTarget = 1;
  private spawnedInWave = 0;
  private spawnTimer = 0;
  private mode: 'push' | 'farm' = 'push';
  private farmStage = 1;
  private farmWaves = 0;
  /** 파밍에 들어가기 전 도전 중이던 웨이브 — 복귀할 때 이어서 진행한다 */
  private pushWave = 1;

  private wind = 0;
  private windTimer = WIND_PERIOD;
  private fireTimer = 0;
  private timeSinceKill = 0;
  private time = 0;

  private dmgAccum = 0;
  private dpsTimer = 0;
  private dps = 0;

  private shake = 0;
  private snapshotTimer = 0;
  private persistTimer = 0;

  private manual = { active: false, angle: -Math.PI / 3.2, power: 0.75, px: 0, py: 0 };

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private running = false;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement, state: GameState, opts: EngineOptions) {
    this.canvas = canvas;
    this.opts = opts;
    this.state = state;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D 컨텍스트를 만들 수 없습니다.');
    this.ctx = ctx;

    for (let i = 0; i < MAX_ENEMIES; i += 1) this.enemies.push(this.blankEnemy());
    for (let i = 0; i < MAX_SHELLS; i += 1) this.shells.push(this.blankShell());
    for (let i = 0; i < MAX_PARTICLES; i += 1) this.particles.push(this.blankParticle());
    for (let i = 0; i < MAX_TEXTS; i += 1) this.texts.push(this.blankText());

    this.terrain = createTerrain(Math.max(320, canvas.clientWidth || 360), Math.max(480, canvas.clientHeight || 640), hashSeed(1));

    this.resize();
    this.recomputeStats();
    // 저장된 웨이브부터 이어서 시작한다(웨이브 내 처치 수는 0부터 다시 센다).
    // 세이브가 옛 스키마여서 웨이브가 범위를 벗어나 있으면 클램프한다.
    const resumeWave = Math.min(Math.max(1, this.state.wave), wavesPerStage(this.state.stage));
    this.startWave(this.state.stage, resumeWave);
    this.attachInput();
  }

  // ---------------------------------------------------------------- 수명주기

  start(): void {
    if (this.running || this.destroyed) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas);
    }
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  destroy(): void {
    this.stop();
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.detachInput();
  }

  /** 외부(세이브) 저장 직전 상태 */
  getState(): GameState {
    this.state.offlineTimestamp = Date.now();
    return this.state;
  }

  // ---------------------------------------------------------------- 스냅샷

  snapshot(): HudSnapshot {
    return {
      stage: this.state.stage,
      wave: this.state.wave,
      wavesPerStage: wavesPerStage(this.state.stage),
      waveKills: this.state.waveKills,
      enemiesPerWave: this.waveTarget,
      gold: this.state.gold,
      parts: this.state.parts,
      prestigeCount: this.state.prestigeCount,
      bestStage: this.state.bestStage,
      runBestStage: this.state.runBestStage,
      prestigeGain: prestigeGain(this.state.runBestStage),
      dps: Math.round(this.dps),
      hp: Math.round(this.state.tankStats.hp),
      hpMax: Math.round(this.state.tankStats.hpMax),
      wind: this.wind,
      mode: this.mode,
      stuckSeconds: Math.round(this.timeSinceKill),
      enemyCount: this.enemies.filter((e) => e.alive).length,
      selectedAmmo: this.state.selectedAmmo,
      upgrades: { ...this.state.upgrades },
      aiming: this.manual.active,
      aimAngleDeg: Math.round(rad2deg(-this.barrelAngle)),
      aimPower: this.manual.power,
      autoFarm: this.state.autoFarm,
      starterPack: this.state.starterPack,
      adFree: this.state.adFree,
    };
  }

  private emitSnapshot(): void {
    if (!this.destroyed) this.opts.onSnapshot(this.snapshot());
  }

  private emit(event: EngineEvent): void {
    this.opts.onEvent(event);
  }

  private persist(): void {
    this.opts.onPersist(this.getState());
  }

  // ---------------------------------------------------------------- 스탯

  private damageMultiplier(): number {
    const prestige = 1 + PRESTIGE_BONUS * this.state.prestigeCount;
    const permanent = 1 + 0.08 * this.state.permanent.power;
    const starter = this.state.starterPack ? 1.25 : 1;
    return prestige * permanent * starter;
  }

  private goldMultiplier(): number {
    const prestige = 1 + PRESTIGE_BONUS * this.state.prestigeCount;
    const permanent = 1 + 0.1 * this.state.permanent.greed;
    const starter = this.state.starterPack ? 1.2 : 1;
    return prestige * permanent * starter;
  }

  /** 업그레이드 레벨 → 실제 탱크 스펙 재계산 */
  private recomputeStats(): void {
    const u = this.state.upgrades;
    const mult = this.damageMultiplier();
    const stats = this.state.tankStats;
    const hpRatio = stats.hpMax > 0 ? stats.hp / stats.hpMax : 1;
    stats.damage = (BASE_TANK.damage + UPGRADES.damage.perLevel * u.damage) * mult;
    stats.fireInterval = Math.max(0.14, BASE_TANK.fireInterval - UPGRADES.fireRate.perLevel * u.fireRate);
    stats.speed = BASE_TANK.speed + UPGRADES.speed.perLevel * u.speed;
    stats.blastRadius = BASE_TANK.blastRadius + UPGRADES.blast.perLevel * u.blast;
    stats.critMultiplier = BASE_TANK.critMultiplier + UPGRADES.crit.perLevel * u.crit;
    stats.hpMax = BASE_TANK.hp + UPGRADES.hp.perLevel * u.hp;
    stats.hp = clamp(stats.hpMax * hpRatio, 1, stats.hpMax);
    stats.hpRegen = BASE_TANK.hpRegen + u.hp * 0.4;
  }

  // ---------------------------------------------------------------- 구매·초월

  quoteUpgrade(id: UpgradeId): UpgradeQuote {
    const spec = UPGRADES[id];
    const level = this.state.upgrades[id];
    const maxed = level >= spec.maxLevel;
    const cost = maxed ? 0 : upgradeCost(id, level);
    return {
      id,
      level,
      cost,
      affordable: !maxed && this.state.gold >= cost,
      maxed,
      display: maxed ? '최대' : `${cost}G`,
    };
  }

  purchaseUpgrade(id: UpgradeId): { ok: boolean; message: string } {
    const quote = this.quoteUpgrade(id);
    if (quote.maxed) return { ok: false, message: '이미 최대 레벨입니다.' };
    if (!quote.affordable) return { ok: false, message: '골드가 부족합니다.' };
    this.state.gold -= quote.cost;
    this.state.upgrades[id] += 1;
    this.recomputeStats();
    this.persist();
    this.emitSnapshot();
    return { ok: true, message: `${UPGRADES[id].name} Lv.${this.state.upgrades[id]}` };
  }

  quotePermanent(id: PermanentId): { cost: number; level: number; affordable: boolean } {
    const level = this.state.permanent[id];
    const cost = permanentCost(id, level);
    return { cost, level, affordable: this.state.parts >= cost };
  }

  purchasePermanent(id: PermanentId): { ok: boolean; message: string } {
    const q = this.quotePermanent(id);
    if (!q.affordable) return { ok: false, message: '부품이 부족합니다.' };
    this.state.parts -= q.cost;
    this.state.permanent[id] += 1;
    this.recomputeStats();
    this.persist();
    this.emitSnapshot();
    return { ok: true, message: '영구 강화 완료' };
  }

  /** 초월 가능 여부와 예상 획득량 */
  canPrestige(): { ok: boolean; gain: number; reason?: string } {
    const gain = prestigeGain(this.state.runBestStage);
    if (this.state.runBestStage < 10) return { ok: false, gain, reason: '스테이지 10부터 초월할 수 있습니다.' };
    if (gain <= 0) return { ok: false, gain, reason: '아직 얻을 부품이 없습니다.' };
    return { ok: true, gain };
  }

  /**
   * 초월(환생): 스테이지·골드·업그레이드를 초기화하고 부품·영구 배율을 얻는다.
   * 스테이지 상한이 없으므로 초월이 유일한 "리셋 후 성장" 축이다.
   */
  prestige(): { ok: boolean; gain: number; message: string } {
    const check = this.canPrestige();
    if (!check.ok) return { ok: false, gain: 0, message: check.reason ?? '초월할 수 없습니다.' };
    this.state.prestigeCount += 1;
    this.state.parts += check.gain;
    this.state.stage = 1;
    this.state.wave = 1;
    this.state.waveKills = 0;
    this.state.gold = 0;
    this.state.runBestStage = 1;
    this.state.upgrades = { damage: 0, fireRate: 0, blast: 0, crit: 0, hp: 0, speed: 0 };
    this.state.tankStats.hpMax = BASE_TANK.hp;
    this.state.tankStats.hp = BASE_TANK.hp;
    this.recomputeStats();
    this.mode = 'push';
    this.farmWaves = 0;
    this.enemies.forEach((e) => (e.alive = false));
    this.shells.forEach((s) => (s.alive = false));
    this.startWave(1, 1);
    this.emit({ type: 'prestige', gained: check.gain });
    this.emit({ type: 'toast', text: `초월 ${this.state.prestigeCount}회 — 부품 ${check.gain}개` });
    this.persist();
    this.emitSnapshot();
    return { ok: true, gain: check.gain, message: '초월 완료' };
  }

  selectAmmo(id: AmmoId): boolean {
    const slot = this.state.ammoSlots.find((s) => s.id === id);
    if (!slot?.unlocked) return false;
    this.state.selectedAmmo = id;
    this.persist();
    this.emitSnapshot();
    return true;
  }

  grantReward(gold: number, parts: number): void {
    this.state.gold += Math.max(0, Math.floor(gold));
    this.state.parts += Math.max(0, Math.floor(parts));
    this.persist();
    this.emitSnapshot();
  }

  grantStarterPack(): void {
    this.state.starterPack = true;
    this.state.adFree = true;
    this.state.gold += 500;
    this.recomputeStats();
    this.emit({ type: 'toast', text: '스타터팩 적용 — 영구 피해 +25%' });
    this.persist();
    this.emitSnapshot();
  }

  grantAdFree(): void {
    this.state.adFree = true;
    this.emit({ type: 'toast', text: '광고 제거가 적용되었습니다.' });
    this.persist();
    this.emitSnapshot();
  }

  setAutoFarm(on: boolean): void {
    this.state.autoFarm = on;
    if (!on && this.mode === 'farm') this.switchToPush();
    this.persist();
    this.emitSnapshot();
  }

  /** 보상형 광고로 즉시 골드 버스트 (지면: gold_burst) */
  applyGoldBurst(factor = 7): void {
    const stage = Math.max(1, this.state.runBestStage);
    const burst = Math.round(killGold(stage) * factor * this.goldMultiplier());
    this.state.gold += burst;
    this.emit({ type: 'toast', text: `광고 보상 +${burst}G` });
    this.persist();
    this.emitSnapshot();
  }

  /** 보상형 광고로 탱크 즉시 수리 (지면: revive, boss_retry) */
  applyRepair(): void {
    const stats = this.state.tankStats;
    stats.hp = stats.hpMax;
    this.repairTimer = 0;
    this.hurtFlash = 0;
    this.emit({ type: 'toast', text: '탱크를 수리했습니다.' });
    this.persist();
    this.emitSnapshot();
  }

  // ---------------------------------------------------------------- 웨이브

  private spawnStage(): number {
    return this.mode === 'farm' ? this.farmStage : this.state.stage;
  }

  private startWave(stage: number, wave: number): void {
    this.state.stage = stage;
    this.state.wave = wave;
    this.state.waveKills = 0;
    this.waveTarget = enemiesPerWave(this.mode === 'farm' ? this.farmStage : stage);
    this.spawnedInWave = 0;
    this.spawnTimer = 0.2;
    this.enemies.forEach((e) => (e.alive = false));
    this.shells.forEach((s) => (s.alive = false));
    this.terrainSeed = hashSeed(stage, wave, this.mode === 'farm' ? this.farmStage : 0, this.state.prestigeCount);
    this.terrain = createTerrain(this.width, this.height, this.terrainSeed);
    this.layoutTank();
    this.rollWind();
    this.timeSinceKill = 0;
  }

  private advanceWave(): void {
    if (this.mode === 'farm') {
      this.farmWaves += 1;
      if (this.farmWaves >= 2) {
        this.switchToPush();
        return;
      }
      this.startWave(this.state.stage, this.state.wave);
      return;
    }

    const perStage = wavesPerStage(this.state.stage);
    if (this.state.wave >= perStage) {
      const cleared = this.state.stage;
      const bonus = Math.round(killGold(cleared) * 4 * this.goldMultiplier());
      const partsBonus = killParts(cleared) * 2;
      this.state.gold += bonus;
      this.state.parts += partsBonus;
      this.state.stage = cleared + 1;
      this.state.wave = 1;
      this.state.runBestStage = Math.max(this.state.runBestStage, this.state.stage);
      if (this.state.stage > this.state.bestStage) {
        this.state.bestStage = this.state.stage;
        this.unlockAmmo();
      }
      this.emit({ type: 'toast', text: `스테이지 ${cleared} 돌파! +${bonus}G +${partsBonus}부품` });
      this.startWave(this.state.stage, 1);
      this.persist();
      return;
    }
    this.startWave(this.state.stage, this.state.wave + 1);
  }

  private unlockAmmo(): void {
    for (const id of AMMO_ORDER) {
      const slot = this.state.ammoSlots.find((s) => s.id === id);
      if (slot && !slot.unlocked && AMMO[id].unlockStage <= this.state.bestStage) {
        slot.unlocked = true;
        this.emit({ type: 'toast', text: `${AMMO[id].name} 해금!` });
      }
    }
  }

  private switchToFarm(): void {
    this.mode = 'farm';
    this.pushWave = Math.max(1, this.state.wave);
    this.farmStage = Math.max(1, this.state.runBestStage - 2);
    this.farmWaves = 0;
    this.emit({ type: 'toast', text: `자동 파밍 시작 — 스테이지 ${this.farmStage}에서 골드·부품 수급` });
    this.startWave(this.state.stage, 1);
  }

  private switchToPush(): void {
    this.mode = 'push';
    this.farmWaves = 0;
    this.emit({ type: 'toast', text: `파밍 완료 — 스테이지 ${this.state.stage} 재도전` });
    this.startWave(this.state.stage, this.pushWave);
  }

  // ---------------------------------------------------------------- 입력

  private onPointerDown = (ev: PointerEvent): void => {
    ev.preventDefault();
    this.manual.active = true;
    this.updateAim(ev);
  };

  private onPointerMove = (ev: PointerEvent): void => {
    if (!this.manual.active) return;
    ev.preventDefault();
    this.updateAim(ev);
  };

  private onPointerUp = (ev: PointerEvent): void => {
    if (!this.manual.active) return;
    ev.preventDefault();
    this.updateAim(ev);
    this.manual.active = false;
    this.fireManual();
  };

  private onPointerCancel = (): void => {
    this.manual.active = false;
  };

  private attachInput(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerCancel);
  }

  private detachInput(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancel);
  }

  private updateAim(ev: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    this.manual.px = px;
    this.manual.py = py;
    const pivotX = this.tankX;
    const pivotY = this.tankGroundY - 20 * this.k;
    const dx = px - pivotX;
    const dy = pivotY - py;
    const angle = Math.atan2(dy, Math.max(8, dx));
    this.manual.angle = clamp(angle, 0.06, Math.PI / 2 - 0.04);
    const dist = Math.hypot(dx, dy);
    this.manual.power = clamp(dist / (this.width * 0.42), 0.4, 1);
    this.barrelTarget = -this.manual.angle;
  }

  // ---------------------------------------------------------------- 발사

  private muzzle(): { x: number; y: number } {
    const len = 30 * this.k;
    const x = this.tankX + Math.cos(this.barrelAngle) * len;
    const rawY = this.tankGroundY - 20 * this.k + Math.sin(this.barrelAngle) * len;
    // 포구가 지형에 파묻히면 탄이 즉시 땅에 떨어진다 → 지표 위로 끌어올린다
    const groundY = surfaceAt(this.terrain, x);
    return { x, y: Math.min(rawY, groundY - 5 * this.k) };
  }

  private findShell(): Shell | null {
    for (let i = 0; i < this.shells.length; i += 1) if (!this.shells[i].alive) return this.shells[i];
    return null;
  }

  private currentAmmo() {
    return AMMO[this.state.selectedAmmo];
  }

  private canAffordShot(): boolean {
    return this.state.gold >= this.currentAmmo().goldPerShot;
  }

  private fire(angleRad: number, power: number, crit: boolean): void {
    const ammo = this.currentAmmo();
    if (ammo.goldPerShot > 0) {
      if (this.state.gold < ammo.goldPerShot) {
        this.state.selectedAmmo = 'standard';
        this.emit({ type: 'toast', text: '골드가 부족해 일반탄으로 전환했습니다.' });
        return;
      }
      this.state.gold -= ammo.goldPerShot;
    }

    const stats = this.state.tankStats;
    const muzzle = this.muzzle();
    const speed = stats.speed * ammo.speedScale * power;
    const baseDamage = stats.damage * ammo.damageScale * (crit ? stats.critMultiplier : 1);
    const blast = stats.blastRadius * ammo.blastScale * this.k;
    const target = this.pickTarget();

    for (let i = 0; i < ammo.projectiles; i += 1) {
      const shell = this.findShell();
      if (!shell) break;
      const offset = (i - (ammo.projectiles - 1) / 2) * ammo.spread;
      const a = angleRad + offset;
      shell.alive = true;
      shell.x = muzzle.x;
      shell.y = muzzle.y;
      shell.vx = Math.cos(a) * speed;
      shell.vy = -Math.sin(a) * speed;
      shell.radius = 4 * this.k;
      shell.damage = baseDamage;
      shell.blast = blast;
      shell.fromPlayer = true;
      shell.crit = crit;
      shell.guided = ammo.id === 'guided';
      shell.targetId = shell.guided && target ? target.id : 0;
      shell.color = ammo.color;
      shell.life = 6;
    }

    this.barrelAngle = -angleRad;
    this.barrelTarget = -angleRad;
    this.recoil = 1;
    this.fireTimer = stats.fireInterval;
    this.spawnParticles(muzzle.x, muzzle.y, 6, ammo.color, 60, 0.25);
  }

  /** 발사각을 그대로 시뮬레이션해 목표 전에 지형에 닿지 않는지 확인한다 */
  private pathClear(angleRad: number, speed: number, target: Enemy): boolean {
    const muzzle = this.muzzle();
    let x = muzzle.x;
    let y = muzzle.y;
    let vx = Math.cos(angleRad) * speed;
    let vy = -Math.sin(angleRad) * speed;
    const dt = 0.02;
    const g = GRAVITY * this.k;
    const wind = this.wind * this.k;
    for (let i = 0; i < 220; i += 1) {
      vx += wind * dt;
      vy += g * dt;
      x += vx * dt;
      y += vy * dt;
      if (x >= target.x - target.radius * 0.5) return true;
      if (x < -20 || y > this.height) return false;
      if (y >= surfaceAt(this.terrain, x)) return false;
    }
    return false;
  }

  private fireManual(): void {
    if (this.repairTimer > 0) return;
    if (!this.canAffordShot()) {
      this.emit({ type: 'toast', text: '골드가 부족합니다.' });
      return;
    }
    this.fire(this.manual.angle, this.manual.power, true);
  }

  private pickTarget(): Enemy | null {
    let best: Enemy | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i < this.enemies.length; i += 1) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      // 남은 체력이 가장 적은 적부터 처리 → 웨이브 클리어가 가장 빠르다(거리는 약한 타이브레이크)
      const dist = Math.abs(e.x - this.tankX);
      const score = -e.hp - dist * 0.02;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private autoFire(): void {
    if (this.repairTimer > 0 || this.manual.active) return;
    if (this.fireTimer > 0) return;
    const target = this.pickTarget();
    if (!target) {
      this.fireTimer = 0.3;
      return;
    }
    if (!this.canAffordShot()) {
      this.state.selectedAmmo = 'standard';
      if (!this.canAffordShot()) return;
    }
    const muzzle = this.muzzle();
    const dx = target.x - muzzle.x;
    const dy = target.groundY - target.radius * 0.85 - muzzle.y;
    const ammo = this.currentAmmo();
    const speed = this.state.tankStats.speed * ammo.speedScale;
    const gravity = GRAVITY * this.k;
    // 가까운 표적은 45° 사거리 안쪽이라 풀파워로는 각이 풀리지 않는다 → 파워를 낮춰 사거리를 맞춘다.
    // 계산값은 바람·포구 높이 때문에 살짝 모자랄 수 있으므로 파워를 키워가며 해를 찾는다.
    const fullRange = (speed * speed) / gravity;
    const basePower = dx < fullRange * 0.4 ? clamp(Math.sqrt(Math.max(1, dx) * gravity) / speed, 0.22, 1) : 1;
    const powers = basePower >= 1 ? [1] : [basePower, Math.min(1, basePower * 1.4), Math.min(1, basePower * 2), 1];
    const wind = this.wind * this.k;
    let candidates: number[] = [];
    let power = 1;
    for (let i = 0; i < powers.length; i += 1) {
      const found = solveLaunchAngles(dx, dy, speed * powers[i], gravity, wind);
      if (found.length) {
        candidates = found;
        power = powers[i];
        break;
      }
    }
    if (!candidates.length) {
      // 사거리 밖 → 조준만 하고 대기(업그레이드로 탄속을 올려야 닿는다)
      this.barrelTarget = -Math.PI / 4;
      this.fireTimer = 0.4;
      return;
    }
    const shotSpeed = speed * power;
    // 저각이 언덕에 막히면 고각으로 넘긴다
    let angle = candidates[candidates.length - 1];
    for (let i = 0; i < candidates.length; i += 1) {
      if (this.pathClear(candidates[i], shotSpeed, target)) {
        angle = candidates[i];
        break;
      }
    }
    this.fire(angle, power, false);
  }

  // ---------------------------------------------------------------- 시뮬레이션

  private frame = (now: number): void => {
    if (!this.running) return;
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    this.accumulator += Math.min(0.25, Math.max(0, rawDt));
    let steps = 0;
    while (this.accumulator >= FIXED_STEP && steps < 5) {
      this.step(FIXED_STEP);
      this.accumulator -= FIXED_STEP;
      steps += 1;
    }
    if (steps === 5) this.accumulator = 0;
    this.render();

    this.snapshotTimer += rawDt;
    if (this.snapshotTimer >= 0.12) {
      this.snapshotTimer = 0;
      this.emitSnapshot();
    }
    this.persistTimer += rawDt;
    if (this.persistTimer >= 5) {
      this.persistTimer = 0;
      this.state.totalPlayMs += 5000;
      this.persist();
    }
    this.rafId = requestAnimationFrame(this.frame);
  };

  private step(dt: number): void {
    this.time += dt;
    this.windTimer -= dt;
    if (this.windTimer <= 0) this.rollWind();

    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.shake = Math.max(0, this.shake - dt * 26);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.2);
    this.barrelAngle += (this.barrelTarget - this.barrelAngle) * Math.min(1, dt * 12);

    const stats = this.state.tankStats;
    if (this.repairTimer > 0) {
      this.repairTimer -= dt;
      if (this.repairTimer <= 0) {
        stats.hp = stats.hpMax * 0.6;
        this.emit({ type: 'toast', text: '수리 완료 — 전투 복귀' });
      }
    } else {
      stats.hp = Math.min(stats.hpMax, stats.hp + stats.hpRegen * dt);
      this.fireTimer = Math.max(0, this.fireTimer - dt);
      this.autoFire();
    }

    this.updateSpawning(dt);
    this.updateEnemies(dt);
    this.updateShells(dt);
    this.updateParticles(dt);
    this.updateTexts(dt);

    this.dpsTimer += dt;
    if (this.dpsTimer >= 1) {
      this.dps = this.dmgAccum / this.dpsTimer;
      this.dmgAccum = 0;
      this.dpsTimer = 0;
    }

    this.timeSinceKill += dt;

    if (this.mode === 'push' && this.state.autoFarm && this.timeSinceKill > STUCK_SECONDS && this.state.stage > 3) {
      this.switchToFarm();
    }

    if (this.state.waveKills >= this.waveTarget && !this.enemies.some((e) => e.alive)) {
      this.advanceWave();
    }
  }

  private rollWind(): void {
    const rng = mulberry32(hashSeed(Math.floor(this.time * 1000), this.state.stage));
    this.wind = (rng() * 2 - 1) * WIND_MAX;
    this.windTimer = WIND_PERIOD;
    // 유도탄 외 탄종은 바람의 영향을 받는다 — HUD에 방향·세기를 표시한다
  }

  private updateSpawning(dt: number): void {
    if (this.spawnedInWave >= this.waveTarget) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = 0.45;
    const slot = this.enemies.find((e) => !e.alive);
    if (!slot) return;
    const stage = this.mode === 'farm' ? this.farmStage : this.state.stage;
    const isLastWave = this.mode === 'push' && this.state.wave >= wavesPerStage(this.state.stage);
    const isBoss = isLastWave && this.spawnedInWave === this.waveTarget - 1 && this.waveTarget >= 3;
    const rng = mulberry32(hashSeed(stage, this.state.wave, this.spawnedInWave, this.state.prestigeCount));
    const x = this.width * (0.46 + rng() * 0.46);
    const turret = !isBoss && stage >= 3 && rng() < 0.35;
    const kind: Enemy['kind'] = isBoss ? 'boss' : turret ? 'turret' : 'grunt';
    const radius = (isBoss ? ENEMY.bossRadius : turret ? ENEMY.turretRadius : ENEMY.radius) * this.k;
    const hpBase = this.enemyHp(stage, this.state.wave);
    const maxHp = isBoss ? hpBase * 6 : turret ? hpBase * 1.3 : hpBase;

    slot.alive = true;
    slot.id = this.enemySeq++;
    slot.x = x;
    slot.groundY = surfaceAt(this.terrain, x);
    slot.hp = maxHp;
    slot.maxHp = maxHp;
    slot.kind = kind;
    slot.radius = radius;
    slot.speed = kind === 'grunt' ? (8 + rng() * 5) * this.k : 0;
    slot.fireTimer = kind === 'grunt' ? 0 : 1.6 + rng() * 1.4;
    slot.hitFlash = 0;
    slot.spawn = 0;
    slot.wobble = rng() * Math.PI * 2;
    this.spawnedInWave += 1;
  }

  private enemyHp(stage: number, wave: number): number {
    const base = ENEMY.hpBase * Math.pow(ENEMY.hpGrowth, stage - 1) * (1 + ENEMY.waveBonus * (wave - 1));
    // 파밍 모드는 확실히 약하게 — 막힌 구간을 뚫기 위한 숨통
    return this.mode === 'farm' ? base * 0.55 : base;
  }

  private updateEnemies(dt: number): void {
    for (let i = 0; i < this.enemies.length; i += 1) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      e.groundY = surfaceAt(this.terrain, e.x);
      e.spawn = Math.min(1, e.spawn + dt * 3);
      e.hitFlash = Math.max(0, e.hitFlash - dt * 4);
      e.wobble += dt * 3;

      if (e.kind === 'grunt') {
        const stopX = this.tankX + 140 * this.k;
        if (e.x > stopX) {
          e.x -= e.speed * dt;
        } else {
          // 접근한 그런트는 지속 피해를 준다(수리·광고 부활의 필요성)
          this.damageTank(1.0 * dt);
        }
      }

      if (e.kind !== 'grunt') {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          e.fireTimer = e.kind === 'boss' ? 2.4 : 3.2;
          this.enemyShoot(e);
        }
      }

      if (e.hp <= 0) this.killEnemy(e);
    }
  }

  private enemyShoot(e: Enemy): void {
    const shell = this.findShell();
    if (!shell) return;
    const ox = e.x;
    const oy = e.groundY - e.radius * 1.2;
    const dx = this.tankX - ox;
    const dy = this.tankGroundY - 18 * this.k - oy;
    const speed = 190 * this.k;
    const shots = e.kind === 'boss' ? 3 : 1;
    for (let i = 0; i < shots; i += 1) {
      const s = i === 0 ? shell : this.findShell();
      if (!s) return;
      const spread = shots > 1 ? (i - 1) * 0.09 : 0;
      const angle = Math.atan2(dy, dx) + spread;
      s.alive = true;
      s.x = ox;
      s.y = oy;
      s.vx = Math.cos(angle) * speed;
      s.vy = Math.sin(angle) * speed;
      s.radius = 4 * this.k;
      s.damage = 4 + this.state.stage * 0.8;
      s.blast = 18 * this.k;
      s.fromPlayer = false;
      s.crit = false;
      s.guided = false;
      s.targetId = 0;
      s.color = '#ff5d73';
      s.life = 5;
    }
  }

  private updateShells(dt: number): void {
    for (let i = 0; i < this.shells.length; i += 1) {
      const s = this.shells[i];
      if (!s.alive) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.alive = false;
        continue;
      }

      if (s.guided) {
        const target = this.enemies.find((e) => e.alive && e.id === s.targetId) ?? this.pickTarget();
        if (target) {
          const tx = target.x;
          const ty = target.groundY - target.radius * 0.85;
          const speed = Math.hypot(s.vx, s.vy);
          const desiredX = tx - s.x;
          const desiredY = ty - s.y;
          const desiredLen = Math.hypot(desiredX, desiredY) || 1;
          const turn = Math.min(1, dt * 4.5);
          s.vx += ((desiredX / desiredLen) * speed - s.vx) * turn;
          s.vy += ((desiredY / desiredLen) * speed - s.vy) * turn;
        } else {
          s.vy += GRAVITY * this.k * dt;
        }
      } else {
        s.vx += this.wind * this.k * dt;
        s.vy += GRAVITY * this.k * dt;
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (s.x < -40 || s.x > this.width + 40 || s.y > this.height + 40) {
        s.alive = false;
        continue;
      }

      if (s.fromPlayer) {
        for (let j = 0; j < this.enemies.length; j += 1) {
          const e = this.enemies[j];
          if (!e.alive) continue;
          const cy = e.groundY - e.radius * 0.85;
          if (Math.abs(e.x - s.x) < e.radius + s.radius && Math.abs(cy - s.y) < e.radius + s.radius) {
            s.alive = false;
            this.explode(s.x, s.y, s);
            break;
          }
        }
        if (!s.alive) continue;
      } else {
        const tankHitX = Math.abs(s.x - this.tankX) < 20 * this.k;
        const tankHitY = s.y > this.tankGroundY - 34 * this.k && s.y < this.tankGroundY;
        if (tankHitX && tankHitY) {
          s.alive = false;
          this.damageTank(s.damage);
          this.spawnParticles(s.x, s.y, 8, '#ff5d73', 90, 0.4);
          continue;
        }
      }

      if (s.y >= surfaceAt(this.terrain, s.x)) {
        s.alive = false;
        this.explodedOnGround(s);
      }
    }
  }

  private explodedOnGround(s: Shell): void {
    if (s.fromPlayer) {
      this.explode(s.x, surfaceAt(this.terrain, s.x), s);
      return;
    }
    carveTerrain(this.terrain, s.x, surfaceAt(this.terrain, s.x), 10 * this.k);
    this.spawnParticles(s.x, s.y, 6, '#ff8fa3', 70, 0.35);
  }

  private explode(x: number, y: number, s: Shell): void {
    carveTerrain(this.terrain, x, surfaceAt(this.terrain, x), s.blast * 0.75);
    this.shake = Math.min(9, 4 + s.blast * 0.05);
    this.spawnParticles(x, y, s.blast > 60 * this.k ? 26 : 16, s.color, 150, 0.6);

    let hitAny = false;
    for (let i = 0; i < this.enemies.length; i += 1) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const cy = e.groundY - e.radius * 0.85;
      const d = Math.hypot(e.x - x, cy - y);
      const reach = s.blast + e.radius;
      if (d > reach) continue;
      const falloff = clamp(1 - d / (reach + 1), 0.35, 1);
      const dmg = s.damage * falloff;
      e.hp -= dmg;
      e.hitFlash = 1;
      this.dmgAccum += dmg;
      hitAny = true;
      this.addText(e.x, e.groundY - e.radius * 1.8, Math.round(dmg), s.crit || falloff > 0.95);
      if (e.hp <= 0) this.killEnemy(e);
    }

    if (!hitAny) {
      // 빗나간 탄은 지형만 깎는다 — 이게 다음 사격의 각도를 바꾼다
      this.addText(x, y - 12 * this.k, 0, false);
    }
  }

  private killEnemy(e: Enemy): void {
    if (!e.alive) return;
    e.alive = false;
    const stage = this.spawnStage();
    const gold = Math.round(killGold(stage) * this.goldMultiplier() * (e.kind === 'boss' ? 8 : 1));
    const parts = killParts(stage) * (e.kind === 'boss' ? 4 : 1);
    this.state.gold += gold;
    this.state.parts += parts;
    this.state.waveKills += 1;
    this.state.totalKills += 1;
    this.timeSinceKill = 0;
    this.addText(e.x, e.groundY - e.radius * 2.2, gold, false);
    this.spawnParticles(e.x, e.groundY - e.radius, e.kind === 'boss' ? 30 : 14, e.kind === 'boss' ? '#ffd166' : '#c77dff', 130, 0.55);
    if (e.kind === 'boss') {
      this.shake = 10;
      this.emit({ type: 'toast', text: `보스 처치! +${gold}G` });
    }
  }

  private damageTank(amount: number): void {
    if (this.repairTimer > 0) return;
    const stats = this.state.tankStats;
    stats.hp -= amount;
    this.hurtFlash = Math.min(1, this.hurtFlash + amount / 30);
    if (stats.hp <= 0) {
      stats.hp = 0;
      this.repairTimer = 3;
      this.state.wave = 1;
      this.state.waveKills = 0;
      this.shake = 10;
      this.emit({ type: 'toast', text: '탱크 파괴 — 3초 후 자동 수리' });
      this.startWave(this.state.stage, 1);
    }
  }

  // ---------------------------------------------------------------- 이펙트

  private blankEnemy(): Enemy {
    return {
      alive: false,
      id: 0,
      x: 0,
      groundY: 0,
      hp: 0,
      maxHp: 1,
      kind: 'grunt',
      radius: 14,
      speed: 0,
      fireTimer: 0,
      hitFlash: 0,
      spawn: 0,
      wobble: 0,
    };
  }

  private blankShell(): Shell {
    return {
      alive: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 4,
      damage: 0,
      blast: 0,
      fromPlayer: true,
      crit: false,
      guided: false,
      targetId: 0,
      color: '#ffd166',
      life: 0,
    };
  }

  private blankParticle(): Particle {
    return { alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#fff', gravity: 0 };
  }

  private blankText(): FloatText {
    return { alive: false, x: 0, y: 0, vy: 0, life: 0, text: '', crit: false };
  }

  private spawnParticles(x: number, y: number, count: number, color: string, speed: number, life: number): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i += 1) {
      const p = this.particles[i];
      if (p.alive) continue;
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      p.alive = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v - 30;
      p.life = life * (0.6 + Math.random() * 0.6);
      p.maxLife = p.life;
      p.size = (1.6 + Math.random() * 2.6) * this.k;
      p.color = color;
      p.gravity = 240;
      spawned += 1;
    }
  }

  private addText(x: number, y: number, value: number, crit: boolean): void {
    for (let i = 0; i < this.texts.length; i += 1) {
      const t = this.texts[i];
      if (t.alive) continue;
      t.alive = true;
      t.x = x;
      t.y = y;
      t.vy = -34;
      t.life = crit ? 0.9 : 0.7;
      t.text = value > 0 ? `${value}` : 'MISS';
      t.crit = crit;
      return;
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  private updateTexts(dt: number): void {
    for (let i = 0; i < this.texts.length; i += 1) {
      const t = this.texts[i];
      if (!t.alive) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.alive = false;
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.96;
    }
  }

  // ---------------------------------------------------------------- 렌더

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(280, rect.width || this.canvas.clientWidth || 360);
    const cssH = Math.max(360, rect.height || this.canvas.clientHeight || 600);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = cssW;
    this.height = cssH;
    this.k = cssW / DESIGN_WIDTH;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    // 회전·창 크기 변경: 높이맵을 같은 시드로 다시 만들어 좌표계를 맞춘다
    if (Math.abs(this.terrain.width - cssW) > 0.5 || Math.abs(this.terrain.height - cssH) > 0.5) {
      this.terrain = createTerrain(cssW, cssH, this.terrainSeed);
    }
    this.layoutTank();
    this.buildBackground();
    this.dirtGrad = null;
  }

  private layoutTank(): void {
    this.tankX = this.width * 0.13;
    this.tankGroundY = surfaceAt(this.terrain, this.tankX);
  }

  /** 하늘·달·원경 언덕은 정적이라 오프스크린에 한 번만 그린다(매 프레임 재계산 금지) */
  private buildBackground(): void {
    if (this.width <= 0 || this.height <= 0) return;
    const bg = document.createElement('canvas');
    bg.width = Math.round(this.width * this.dpr);
    bg.height = Math.round(this.height * this.dpr);
    const c = bg.getContext('2d');
    if (!c) return;
    c.scale(this.dpr, this.dpr);

    const sky = c.createLinearGradient(0, 0, 0, this.height);
    sky.addColorStop(0, '#0a0f22');
    sky.addColorStop(0.45, '#1b1740');
    sky.addColorStop(1, '#3a2154');
    c.fillStyle = sky;
    c.fillRect(0, 0, this.width, this.height);

    c.fillStyle = 'rgba(255,255,255,0.7)';
    const rng = mulberry32(1337);
    for (let i = 0; i < 70; i += 1) {
      const x = rng() * this.width;
      const y = rng() * this.height * 0.55;
      const r = rng() * 1.2 + 0.3;
      c.globalAlpha = 0.25 + rng() * 0.6;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    // 달
    const moonX = this.width * 0.78;
    const moonY = this.height * 0.14;
    const moonR = 26 * this.k;
    const moonGlow = c.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * 4);
    moonGlow.addColorStop(0, 'rgba(255,240,200,0.55)');
    moonGlow.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = moonGlow;
    c.beginPath();
    c.arc(moonX, moonY, moonR * 4, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f7edd2';
    c.beginPath();
    c.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    c.fill();

    // 원경 언덕 2겹
    const hills = [
      { color: '#2a1d43', base: 0.58, amp: 0.06, freq: 1.7, phase: 0.4 },
      { color: '#1d1633', base: 0.66, amp: 0.045, freq: 2.6, phase: 2.1 },
    ];
    for (const h of hills) {
      c.fillStyle = h.color;
      c.beginPath();
      c.moveTo(0, this.height);
      for (let x = 0; x <= this.width; x += 6) {
        const t = x / this.width;
        const y = this.height * h.base + Math.sin(t * Math.PI * h.freq + h.phase) * this.height * h.amp;
        c.lineTo(x, y);
      }
      c.lineTo(this.width, this.height);
      c.closePath();
      c.fill();
    }

    this.bg = bg;
  }

  private render(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.bg) {
      ctx.drawImage(this.bg, 0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = '#0a0f22';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    ctx.save();
    ctx.translate(shakeX, shakeY);

    this.drawTerrain(ctx);
    this.drawAimGuide(ctx);
    this.drawEnemies(ctx);
    this.drawTank(ctx);
    this.drawShells(ctx);
    this.drawParticles(ctx);
    this.drawTexts(ctx);

    ctx.restore();

    if (this.hurtFlash > 0) {
      ctx.fillStyle = `rgba(255,60,80,${this.hurtFlash * 0.25})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    if (this.repairTimer > 0) {
      ctx.fillStyle = 'rgba(6,8,18,0.45)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.fillStyle = '#ffd166';
      ctx.font = `600 ${Math.round(16 * this.k)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`수리 중… ${this.repairTimer.toFixed(1)}s`, this.width / 2, this.height * 0.42);
      ctx.textAlign = 'left';
    }
  }

  private drawTerrain(ctx: CanvasRenderingContext2D): void {
    if (!this.dirtGrad) {
      const g = ctx.createLinearGradient(0, this.height * 0.4, 0, this.height);
      g.addColorStop(0, '#3b2b52');
      g.addColorStop(0.35, '#2a1f3d');
      g.addColorStop(1, '#150f24');
      this.dirtGrad = g;
    }
    traceTerrain(ctx, this.terrain);
    ctx.fillStyle = this.dirtGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(147,197,253,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, this.terrain.y[0]);
    for (let i = 1; i < this.terrain.cols; i += 1) {
      ctx.lineTo(i * this.terrain.colW, this.terrain.y[i]);
    }
    ctx.stroke();
  }

  private drawAimGuide(ctx: CanvasRenderingContext2D): void {
    if (!this.manual.active) return;
    const ammo = this.currentAmmo();
    const speed = this.state.tankStats.speed * ammo.speedScale * this.manual.power;
    const muzzle = this.muzzle();
    let x = muzzle.x;
    let y = muzzle.y;
    let vx = Math.cos(this.manual.angle) * speed;
    let vy = -Math.sin(this.manual.angle) * speed;
    const dt = 0.055;
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 26; i += 1) {
      vx += this.wind * this.k * dt;
      vy += GRAVITY * this.k * dt;
      x += vx * dt;
      y += vy * dt;
      if (y > surfaceAt(this.terrain, x) || x > this.width) break;
      if (i % 2 === 0) {
        ctx.beginPath();
        ctx.arc(x, y, 2 * this.k, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(255,209,102,0.85)';
    ctx.lineWidth = 2 * this.k;
    ctx.beginPath();
    ctx.moveTo(this.tankX, this.tankGroundY - 20 * this.k);
    ctx.lineTo(this.tankX + Math.cos(this.manual.angle) * 46 * this.k, this.tankGroundY - 20 * this.k - Math.sin(this.manual.angle) * 46 * this.k);
    ctx.stroke();
  }

  private drawTank(ctx: CanvasRenderingContext2D): void {
    const k = this.k;
    const baseY = this.tankGroundY;
    const x = this.tankX;

    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(x, baseY + 2 * k, 26 * k, 5 * k, 0, 0, Math.PI * 2);
    ctx.fill();

    // 궤도
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.roundRect(x - 24 * k, baseY - 14 * k, 48 * k, 14 * k, 5 * k);
    ctx.fill();
    ctx.fillStyle = '#374151';
    for (let i = 0; i < 5; i += 1) {
      ctx.beginPath();
      ctx.arc(x - 18 * k + i * 9 * k, baseY - 7 * k, 2.4 * k, 0, Math.PI * 2);
      ctx.fill();
    }

    // 차체
    const bodyGrad = ctx.createLinearGradient(x - 20 * k, baseY - 26 * k, x + 20 * k, baseY - 12 * k);
    bodyGrad.addColorStop(0, '#5eead4');
    bodyGrad.addColorStop(1, '#0f766e');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(x - 19 * k, baseY - 26 * k, 38 * k, 14 * k, 4 * k);
    ctx.fill();

    // 포탑 + 포신
    ctx.save();
    ctx.translate(x, baseY - 20 * k);
    ctx.rotate(this.barrelAngle + Math.PI);
    ctx.fillStyle = '#94a3b8';
    const recoilOffset = this.recoil * 4 * k;
    ctx.beginPath();
    ctx.roundRect(-3 * k - recoilOffset, -3 * k, 30 * k, 6 * k, 3 * k);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#99f6e4';
    ctx.beginPath();
    ctx.arc(x, baseY - 20 * k, 7 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#042f2e';
    ctx.beginPath();
    ctx.arc(x, baseY - 20 * k, 3 * k, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawEnemies(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.enemies.length; i += 1) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const bob = Math.sin(e.wobble) * 1.8 * this.k;
      const cx = e.x;
      const cy = e.groundY - e.radius * 0.85 + bob;
      const r = e.radius * (0.5 + 0.5 * e.spawn);

      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(cx, e.groundY, r * 0.9, 4 * this.k, 0, 0, Math.PI * 2);
      ctx.fill();

      const body = e.kind === 'boss' ? '#ff8fab' : e.kind === 'turret' ? '#94a3b8' : '#c77dff';
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : body;
      ctx.beginPath();
      if (e.kind === 'turret') {
        ctx.roundRect(cx - r, cy - r * 0.75, r * 2, r * 1.4, 6 * this.k);
      } else {
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      }
      ctx.fill();

      if (e.kind === 'boss') {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2 * this.k;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.12, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#0b1020';
      ctx.beginPath();
      ctx.arc(cx - r * 0.32, cy - r * 0.15, r * 0.16, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.32, cy - r * 0.15, r * 0.16, 0, Math.PI * 2);
      ctx.fill();

      // 체력바
      const barW = r * 2.2;
      const barH = 3.4 * this.k;
      const ratio = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(cx - barW / 2, cy - r - 9 * this.k, barW, barH);
      ctx.fillStyle = ratio > 0.5 ? '#4ade80' : ratio > 0.22 ? '#fbbf24' : '#f87171';
      ctx.fillRect(cx - barW / 2, cy - r - 9 * this.k, barW * ratio, barH);
    }
  }

  private drawShells(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.shells.length; i += 1) {
      const s = this.shells[i];
      if (!s.alive) continue;
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = s.radius * 0.9;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.alive) continue;
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawTexts(ctx: CanvasRenderingContext2D): void {
    ctx.textAlign = 'center';
    for (let i = 0; i < this.texts.length; i += 1) {
      const t = this.texts[i];
      if (!t.alive) continue;
      const a = clamp(t.life / 0.7, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = t.crit ? '#ffd166' : '#e2e8f0';
      ctx.font = `${t.crit ? 700 : 500} ${Math.round((t.crit ? 17 : 13) * this.k)}px system-ui, sans-serif`;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}
