/** 작은 수학 도구 모음 — 엔진의 매 프레임 경로에서 새 객체를 만들지 않도록 순수 함수만 둔다. */

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function rad2deg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function deg2rad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** 시드 고정 RNG (mulberry32) — 같은 시드면 지형이 항상 같다 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(...parts: number[]): number {
  let h = 2166136261;
  for (let i = 0; i < parts.length; i += 1) {
    h ^= Math.floor(parts[i]) & 0xffffffff;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * 포물선 발사각 후보를 수치적으로 구한다(바람·중력 포함).
 *
 * x(t) = mx + v·cosθ·t + 0.5·wind·t²
 * y(t) = my − v·sinθ·t + 0.5·g·t²
 *
 * dy(수직 거리)에서 t를 닫힌 형태로 구하고, x 오차가 0이 되는 θ를 6°~86°에서 훑어
 * 부호가 바뀌는 구간마다 이분 탐색한다. 저각(직사) → 고각(곡사) 순으로 최대 2개가 나온다.
 * 사거리 밖이면 빈 배열.
 */
export function solveLaunchAngles(
  dx: number,
  dy: number,
  speed: number,
  gravity: number,
  wind: number,
): number[] {
  const minDeg = 6;
  const maxDeg = 86;
  const steps = 180;

  const errorAt = (deg: number): number => {
    const th = deg2rad(deg);
    const vx = Math.cos(th) * speed;
    const vy = -Math.sin(th) * speed;
    const disc = vy * vy + 2 * gravity * dy;
    if (disc < 0) return Number.NaN;
    // 0.5·g·t² + vy·t − dy = 0 의 양의 근 (위로 쏠 때 vy는 음수)
    const t = (-vy + Math.sqrt(disc)) / gravity;
    if (!(t > 0)) return Number.NaN;
    return vx * t + 0.5 * wind * t * t - dx;
  };

  const roots: number[] = [];
  let prevDeg = minDeg;
  let prevErr = errorAt(prevDeg);
  if (Number.isFinite(prevErr) && Math.abs(prevErr) < 0.5) roots.push(deg2rad(prevDeg));

  for (let i = 1; i <= steps; i += 1) {
    const deg = minDeg + ((maxDeg - minDeg) * i) / steps;
    const err = errorAt(deg);
    if (!Number.isFinite(err)) {
      prevDeg = deg;
      prevErr = Number.NaN;
      continue;
    }
    if (Number.isFinite(prevErr) && Math.sign(prevErr) !== Math.sign(err)) {
      let lo = prevDeg;
      let hi = deg;
      let loErr = prevErr;
      for (let k = 0; k < 22; k += 1) {
        const mid = (lo + hi) / 2;
        const midErr = errorAt(mid);
        if (!Number.isFinite(midErr)) break;
        if (Math.sign(midErr) === Math.sign(loErr)) {
          lo = mid;
          loErr = midErr;
        } else {
          hi = mid;
        }
      }
      roots.push(deg2rad((lo + hi) / 2));
    }
    prevDeg = deg;
    prevErr = err;
  }

  return roots;
}

/** 저각(직사) 해 하나만 필요할 때 */
export function solveLaunchAngle(
  dx: number,
  dy: number,
  speed: number,
  gravity: number,
  wind: number,
): number | null {
  const roots = solveLaunchAngles(dx, dy, speed, gravity, wind);
  return roots.length ? roots[0] : null;
}
