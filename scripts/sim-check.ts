/**
 * 임시 헤드리스 검증 스크립트 (빌드 산출물 아님).
 * Canvas 2D를 스텁으로 바꿔 GameEngine의 시뮬레이션 루프를 Node에서 직접 돌린다.
 */
import { GameEngine } from '../src/game/engine';
import { createInitialState, computeOffline } from '../src/game/save';
import { solveLaunchAngle } from '../src/game/math';
import { createTerrain, surfaceAt } from '../src/game/terrain';

const noop = () => {};
const gradient = { addColorStop: noop };

function makeCtx(): unknown {
  const ctx: Record<string, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    measureText: () => ({ width: 10 }),
  };
  const methods = [
    'setTransform', 'save', 'restore', 'translate', 'rotate', 'scale', 'beginPath', 'closePath',
    'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'fill', 'stroke',
    'fillRect', 'strokeRect', 'clearRect', 'drawImage', 'fillText', 'strokeText', 'clip',
  ];
  for (const m of methods) ctx[m] = noop;
  return ctx;
}

const ctx = makeCtx();

function makeCanvas(w: number, h: number) {
  return {
    width: w,
    height: h,
    clientWidth: w,
    clientHeight: h,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
    addEventListener: noop,
    removeEventListener: noop,
  };
}

(globalThis as Record<string, unknown>).window = { devicePixelRatio: 2, setTimeout, addEventListener: noop, localStorage: undefined };
(globalThis as Record<string, unknown>).document = {
  createElement: () => makeCanvas(390, 700),
  addEventListener: noop,
  removeEventListener: noop,
  visibilityState: 'visible',
};
(globalThis as Record<string, unknown>).requestAnimationFrame = () => 1;
(globalThis as Record<string, unknown>).cancelAnimationFrame = noop;

const results: string[] = [];
const check = (name: string, ok: boolean, extra = '') => {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
};

// ---------------------------------------------------------------- 순수 함수

const t = createTerrain(390, 700, 42);
check('terrain cols/surface', t.cols > 100 && surfaceAt(t, 100) > 0 && Number.isFinite(surfaceAt(t, 389)));

const angle = solveLaunchAngle(260, -40, 560, 620, 12);
check('ballistic solver returns angle', angle !== null, angle ? `${(angle * 180 / Math.PI).toFixed(1)}°` : 'null');

// 실제 물리로 그 각을 쐈을 때 목표 x에 닿는지 검증
if (angle !== null) {
  const speed = 560;
  const vx0 = Math.cos(angle) * speed;
  const vy0 = -Math.sin(angle) * speed;
  const quad = vy0 * vy0 + 2 * 620 * -40;
  const tf = (-vy0 + Math.sqrt(quad)) / 620;
  const xAt = vx0 * tf + 0.5 * 12 * tf * tf;
  check('ballistic solver lands on target', Math.abs(xAt - 260) < 6, `x=${xAt.toFixed(1)} (target 260)`);
}

// ---------------------------------------------------------------- 엔진 루프

const events: string[] = [];
const longLog: string[] = [];
const state = createInitialState(Date.now() - 1000);
const canvas = makeCanvas(390, 700);
const engine = new GameEngine(canvas as unknown as HTMLCanvasElement, state, {
  onSnapshot: noop,
  onEvent: (e) => events.push(e.type === 'toast' ? `toast:${e.text}` : e.type),
  onPersist: noop,
});

const step = (engine as unknown as { step: (dt: number) => void }).step.bind(engine);
// 자동사냥 3분
for (let i = 0; i < 60 * 180; i += 1) step(1 / 60);

const s1 = engine.getState();
const killsAfterRun = s1.totalKills;
check('auto-battle kills enemies', killsAfterRun > 0, `kills=${killsAfterRun}`);
check('stage advanced past 1', s1.stage > 1, `stage=${s1.stage} wave=${s1.wave}`);
check('gold earned', s1.gold > 0, `gold=${s1.gold}`);
check('parts earned', s1.parts > 0, `parts=${s1.parts}`);
check('no NaN in state', Number.isFinite(s1.gold) && Number.isFinite(s1.tankStats.hp) && Number.isFinite(s1.stage));
check('hp within bounds', s1.tankStats.hp >= 0 && s1.tankStats.hp <= s1.tankStats.hpMax, `hp=${s1.tankStats.hp.toFixed(1)}/${s1.tankStats.hpMax}`);

// 업그레이드 구매 → 스탯 반영
const before = s1.tankStats.damage;
const quote = engine.quoteUpgrade('damage');
const buy = engine.purchaseUpgrade('damage');
check('upgrade purchase', buy.ok, buy.message);
check('upgrade raises damage', engine.getState().tankStats.damage > before, `${before.toFixed(1)} → ${engine.getState().tankStats.damage.toFixed(1)} (cost ${quote.cost})`);

// 보상형 광고 훅(엔진 측 보상)
const goldBefore = engine.getState().gold;
engine.applyGoldBurst();
check('rewarded ad gold burst', engine.getState().gold > goldBefore, `+${engine.getState().gold - goldBefore}G`);
engine.applyRepair();
check('rewarded ad repair', engine.getState().tankStats.hp === engine.getState().tankStats.hpMax);

// 초월
const st = engine.getState();
st.runBestStage = 24;
const p = engine.prestige();
check('prestige works', p.ok, `gain=${p.gain}, count=${engine.getState().prestigeCount}, stage=${engine.getState().stage}`);
check('prestige resets stage/gold', engine.getState().stage === 1 && engine.getState().gold === 0);
check('prestige keeps parts', engine.getState().parts >= p.gain);

// 초월 후에도 계속 돈다
for (let i = 0; i < 60 * 60; i += 1) step(1 / 60);
check('runs after prestige', engine.getState().totalKills > killsAfterRun, `kills=${engine.getState().totalKills} (was ${killsAfterRun})`);

// 수동 조준 치명타
const engineAny = engine as unknown as {
  manual: { angle: number; power: number; active: boolean };
  fireManual: () => void;
  shells: Array<{ alive: boolean; damage: number; crit: boolean; fromPlayer: boolean }>;
  render: () => void;
};
engineAny.manual.angle = 0.65;
engineAny.manual.power = 0.9;
const dmgBefore = engine.getState().tankStats.damage;
engineAny.fireManual();
const critShell = engineAny.shells.find((sh) => sh.alive && sh.fromPlayer && sh.crit);
check(
  'manual shot gets crit multiplier',
  !!critShell && critShell.crit && Math.abs(critShell.damage - dmgBefore * engine.getState().tankStats.critMultiplier) < 0.01,
  critShell ? `damage=${critShell.damage.toFixed(1)} (base ${dmgBefore.toFixed(1)} × ${engine.getState().tankStats.critMultiplier})` : 'no shell',
);

// 렌더 경로가 예외 없이 한 프레임 그리는지
let renderOk = true;
try {
  engineAny.render();
} catch (err) {
  renderOk = false;
  console.log('render error:', err);
}
check('render frame without exception', renderOk);

// 긴 플레이(10분) — 무한 진행·정체 시 자동 파밍 전환
const longState = createInitialState(Date.now());
const longEngine = new GameEngine(makeCanvas(390, 700) as unknown as HTMLCanvasElement, longState, {
  onSnapshot: noop,
  onEvent: (e) => {
    if (e.type === 'toast' && (e.text.includes('파밍') || e.text.includes('돌파'))) longLog.push(e.text);
  },
  onPersist: noop,
});
const longStep = (longEngine as unknown as { step: (dt: number) => void }).step.bind(longEngine);
for (let i = 0; i < 60 * 600; i += 1) longStep(1 / 60);
const ls = longEngine.getState();
check('10분 플레이 진행', ls.bestStage >= 6, `stage=${ls.stage} best=${ls.bestStage} kills=${ls.totalKills}`);
check('자동 파밍 전환 발생', longLog.some((t) => t.includes('파밍')), longLog.filter((t) => t.includes('파밍')).slice(0, 2).join(' / ') || 'none');
check('10분 상태 유한', Number.isFinite(ls.gold) && Number.isFinite(ls.tankStats.hp));

// 오프라인 보상
const offState = createInitialState(Date.now() - 3 * 3600 * 1000);
offState.runBestStage = 20;
const reward = computeOffline(offState);
check('offline reward computed', reward !== null && reward.gold > 0, reward ? `gold=${reward.gold} parts=${reward.parts}` : 'null');

// 저장/복원 라운드트립
const snapshotJson = JSON.stringify(engine.getState());
check('save serializes', snapshotJson.length > 100 && !snapshotJson.includes('NaN'));

console.log(results.join('\n'));
console.log(`\n이벤트 ${events.length}건 (예: ${events.slice(0, 3).join(' | ')})`);
const failed = results.filter((r) => r.startsWith('FAIL'));
console.log(`${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
console.log('engine.snapshot() =', JSON.stringify(engine.snapshot()));
