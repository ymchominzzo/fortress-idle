import { clamp, mulberry32 } from './math';

/**
 * 높이맵 지형. 폭을 128열로 나눠 각 열의 지표 y를 Float32Array에 담는다.
 * 파괴는 열 값을 아래로 밀어(값이 커짐) 분화구를 만든다 — 배열 하나로 60fps에 충분하다.
 */
export interface Terrain {
  cols: number;
  colW: number;
  /** 각 열의 지표 y (화면 좌표, 아래로 증가) */
  y: Float32Array;
  width: number;
  height: number;
  /** 파괴된 흙의 양(연출·통계용) */
  carved: number;
}

const COLS = 132;

export function createTerrain(width: number, height: number, seed: number): Terrain {
  const rng = mulberry32(seed);
  const y = new Float32Array(COLS);
  const baseY = height * 0.68;
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  const a1 = height * 0.055 * (0.7 + rng() * 0.6);
  const a2 = height * 0.028 * (0.6 + rng() * 0.8);
  const a3 = height * 0.012 * (0.5 + rng() * 1.0);
  const flatZone = 0.24; // 탱크가 서는 왼쪽은 평평하게

  const raw = new Float32Array(COLS);
  for (let i = 0; i < COLS; i += 1) {
    const t = i / (COLS - 1);
    const x = t * width;
    const h =
      Math.sin(t * Math.PI * 2.1 + p1) * a1 +
      Math.sin(t * Math.PI * 4.7 + p2) * a2 +
      Math.sin(t * Math.PI * 9.3 + p3) * a3;
    raw[i] = baseY + h + (t > 0.5 ? height * 0.02 : 0);
    void x;
  }

  // 왼쪽 스폰 구간은 평탄화(블렌딩) — 탱크가 기울지 않게
  const flatCount = Math.floor(COLS * flatZone);
  let sum = 0;
  for (let i = 0; i < flatCount; i += 1) sum += raw[i];
  const flatY = sum / flatCount;
  for (let i = 0; i < COLS; i += 1) {
    const t = i / flatCount;
    const blend = i < flatCount ? 1 - t * t : 0;
    const v = raw[i] * (1 - blend) + flatY * blend;
    y[i] = clamp(v, height * 0.42, height * 0.88);
  }

  return { cols: COLS, colW: width / COLS, y, width, height, carved: 0 };
}

/** x 위치의 지표 y (열 사이는 선형 보간) */
export function surfaceAt(terrain: Terrain, x: number): number {
  const pos = clamp(x / terrain.colW - 0.5, 0, terrain.cols - 1);
  const i0 = Math.floor(pos);
  const i1 = Math.min(terrain.cols - 1, i0 + 1);
  const frac = pos - i0;
  return terrain.y[i0] * (1 - frac) + terrain.y[i1] * frac;
}

/** 폭발로 지형을 깎는다. (x, y) 중심 반경 radius의 그릇 모양 분화구. */
export function carveTerrain(terrain: Terrain, x: number, y: number, radius: number): void {
  const i0 = Math.max(0, Math.floor((x - radius) / terrain.colW));
  const i1 = Math.min(terrain.cols - 1, Math.ceil((x + radius) / terrain.colW));
  const maxDepth = terrain.height - 6;
  const r2 = radius * radius;
  for (let i = i0; i <= i1; i += 1) {
    const cx = (i + 0.5) * terrain.colW;
    const dx = cx - x;
    const inside = r2 - dx * dx;
    if (inside <= 0) continue;
    const depth = Math.sqrt(inside) * 0.85;
    const target = y + depth;
    if (target > terrain.y[i]) {
      terrain.carved += target - terrain.y[i];
      terrain.y[i] = Math.min(maxDepth, target);
    }
  }
}

/** 지형을 다시 그린다 — 매 프레임 호출되므로 할당 없이 path만 만든다 */
export function traceTerrain(ctx: CanvasRenderingContext2D, terrain: Terrain): void {
  const { cols, colW, y, height } = terrain;
  ctx.beginPath();
  ctx.moveTo(0, y[0]);
  for (let i = 1; i < cols; i += 1) {
    const x = i * colW;
    ctx.lineTo(x, y[i]);
  }
  ctx.lineTo(terrain.width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
}
