export type RunwayMode = 'ring' | 'classic';

export interface FeelParams {
  K: number;
  C: number;
  lag: number;
}

export const FEEL_BALANCED: FeelParams = {
  K: 95,
  C: 2 * Math.sqrt(95),
  lag: 0.04,
};

export const LOOK_COUNT = 7;
export const BODY_COUNT = LOOK_COUNT * Math.ceil(8 / LOOK_COUNT); // 14

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function wrapMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function shortestLoopDelta(fromIndex: number, toIndex: number, count = LOOK_COUNT): number {
  let d = wrapMod(toIndex - fromIndex, count);
  if (d > count / 2) {
    d -= count;
  }
  return d;
}

export interface FrameAndModelMetrics {
  frameH: number;
  fs: number;
  modelH: number;
  hx: number;
  hy: number;
  axPct: number;
}

export function computeFrameHeight(opts: {
  mobile: boolean;
  innerHeight: number;
  latchedMobileVh: number;
  headerHeight: number;
  mobileHeightVh: number;
}): number {
  if (opts.mobile) {
    return (opts.latchedMobileVh * clamp(opts.mobileHeightVh, 50, 120)) / 100;
  }
  return Math.max(380, opts.innerHeight - opts.headerHeight);
}

export function computeStageMetrics(opts: {
  mode: RunwayMode;
  mobile: boolean;
  stageWidth: number;
  stageHeight: number;
}): Omit<FrameAndModelMetrics, 'frameH'> {
  const { mode, mobile, stageWidth: W, stageHeight: H } = opts;
  const fs = mode === 'ring' ? 1.08 : 1;
  const modelH =
    mode === 'ring'
      ? Math.max(200, Math.round((H - 34 - 18) / 1.08))
      : Math.max(200, Math.round(H - (mobile ? 24 : 36) - 18));

  const hx = mode === 'ring' ? 0.5 * W : (mobile ? 0.3 : 0.4) * W;
  const hy = mode === 'ring' ? 34 : mobile ? 22 : 36;
  const axPct = W > 0 ? (hx / W) * 100 : 40;

  return { fs, modelH, hx, hy, axPct };
}

export interface BodyPose {
  x: number;
  bottom: number;
  scale: number;
  opacity: number;
  blur: number;
  z: number;
}

export function shouldCullOffscreen(
  x: number,
  bodyWidth: number,
  scale: number,
  stageWidth: number,
): boolean {
  const half = (bodyWidth * scale) / 2;
  return x + half < -4 || x - half > stageWidth + 4;
}

export function wrapAnglePi(angle: number): number {
  const twoPi = Math.PI * 2;
  let a = ((angle % twoPi) + twoPi) % twoPi;
  if (a > Math.PI) a -= twoPi;
  return a;
}

export function computeRingUnit(stageWidth: number, mobile: boolean): number {
  return Math.max(mobile ? 90 : 120, 0.3 * stageWidth);
}

export function computeRingRank(bodyIndex: number, target: number, bodyCount = BODY_COUNT): number {
  const step = (Math.PI * 2) / bodyCount;
  const phi = wrapAnglePi((bodyIndex - target) * step);
  return Math.round(phi / step);
}

export function computeRingPose(opts: {
  bodyIndex: number;
  cur: number;
  stageWidth: number;
  stageHeight: number;
  mobile: boolean;
  still: boolean;
  blurEnabled: boolean;
  bodyCount?: number;
}): BodyPose {
  const N = opts.bodyCount ?? BODY_COUNT;
  const W = opts.stageWidth;
  const H = opts.stageHeight;
  const cx = 0.5 * W;
  const R = (opts.mobile ? 0.72 : 0.62) * W;
  const P = (opts.mobile ? 1.9 : 1.65) * W;
  const floor = H - 34;
  const horizon = 0.36 * H;
  const step = (Math.PI * 2) / N;
  const fs = 1.08;

  const phi = wrapAnglePi((opts.bodyIndex - opts.cur) * step);
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const zDepth = R * (1 - cosPhi);
  const persp = P / (P + zDepth);
  const sl = Math.abs(phi) / step;
  const scale = persp * (1 + (fs - 1) * clamp(1 - sl, 0, 1));
  const x = cx + R * sinPhi * persp;
  const feet = horizon + (floor - horizon) * persp;
  const bottom = H - feet;
  const blur = opts.blurEnabled
    ? sl <= 1
      ? 1.8 * sl
      : Math.min(1.8 + (sl - 1) * 2, 6.5)
    : 0;
  let opacity = clamp((cosPhi + 0.55) / 0.3, 0, 1);
  if (opts.still && sl < 0.02) {
    opacity = 0;
  }
  const z = Math.round(scale * 1000);

  return { x, bottom, scale, opacity, blur, z };
}

export interface RingSpringState {
  cur: number;
  vel: number;
}

export function stepRingSpring(
  state: RingSpringState,
  target: number,
  dt: number,
  feel: FeelParams = FEEL_BALANCED,
): { cur: number; vel: number; settled: boolean } {
  const clampedDt = Math.min(0.034, Math.max(0, dt));
  const subSteps = 3;
  const h = clampedDt / subSteps;
  let cur = state.cur;
  let vel = state.vel;

  for (let i = 0; i < subSteps; i++) {
    const acc = -feel.K * (cur - target) - feel.C * vel;
    vel += acc * h;
    cur += vel * h;
  }

  if (Math.abs(cur - target) <= 0.0005 && Math.abs(vel) <= 0.0005) {
    return { cur: target, vel: 0, settled: true };
  }
  return { cur, vel, settled: false };
}

export interface ClassicBodyState {
  x: number;
  g: number;
  vel: number;
  goal: number;
  trip: boolean;
  from: number;
}

export interface ClassicConstants {
  ax: number;
  ay: number;
  sx: number;
  sy: number;
  sr: number;
  ex: number;
  d: number;
}

export const CLASSIC_PHONE: ClassicConstants = {
  ax: 0.3,
  ay: 22,
  sx: 0.32,
  sy: 22,
  sr: 0.76,
  ex: 0.55,
  d: 4,
};

export const CLASSIC_DESKTOP: ClassicConstants = {
  ax: 0.4,
  ay: 36,
  sx: 0.125,
  sy: 58,
  sr: 0.76,
  ex: 0.38,
  d: 5,
};

export function computeClassicUnit(stageWidth: number, mobile: boolean): number {
  const c = mobile ? CLASSIC_PHONE : CLASSIC_DESKTOP;
  return Math.max(mobile ? 90 : 120, stageWidth * c.sx * 1.6);
}

export function createClassicBodyState(
  bodyIndex: number,
  target: number,
  startOffset: number,
  bodyCount = BODY_COUNT,
): ClassicBodyState {
  const goal = wrapMod(bodyIndex - target, bodyCount);
  const initial = goal + startOffset;
  return {
    x: initial,
    g: initial,
    vel: 0,
    goal,
    trip: false,
    from: initial,
  };
}

export function stepClassicBody(
  body: ClassicBodyState,
  bodyIndex: number,
  target: number,
  dt: number,
  dragging: boolean,
  feel: FeelParams = FEEL_BALANCED,
  bodyCount = BODY_COUNT,
): { settled: boolean } {
  const newGoal = wrapMod(bodyIndex - target, bodyCount);
  if (Math.abs(newGoal - body.goal) > bodyCount / 2) {
    body.trip = true;
    body.from = body.x;
  }
  body.goal = newGoal;

  const clampedDt = Math.min(0.034, Math.max(0, dt));
  const tau = dragging
    ? 0.016
    : body.trip
      ? 0.1
      : 0.03 + feel.lag * Math.min(body.goal, 4);

  body.g += (body.goal - body.g) * (1 - Math.exp(-clampedDt / tau));

  const subSteps = 3;
  const h = clampedDt / subSteps;
  for (let i = 0; i < subSteps; i++) {
    const acc = -feel.K * (body.x - body.g) - feel.C * body.vel;
    body.vel += acc * h;
    body.x += body.vel * h;
  }

  if (body.trip && Math.abs(body.x - body.goal) < 0.02) {
    body.trip = false;
  }

  if (
    !body.trip &&
    Math.abs(body.x - body.goal) <= 0.0006 &&
    Math.abs(body.g - body.goal) <= 0.0006 &&
    Math.abs(body.vel) <= 0.0006
  ) {
    body.x = body.goal;
    body.g = body.goal;
    body.vel = 0;
    return { settled: true };
  }

  return { settled: false };
}

export function computeClassicPose(opts: {
  body: Pick<ClassicBodyState, 'x' | 'goal' | 'trip' | 'from'>;
  stageWidth: number;
  mobile: boolean;
  still: boolean;
  blurEnabled: boolean;
}): BodyPose {
  const c = opts.mobile ? CLASSIC_PHONE : CLASSIC_DESKTOP;
  const W = opts.stageWidth;
  const { body } = opts;

  let k = body.x;
  let e = -1;

  if (body.trip) {
    const span = Math.abs(body.goal - body.from);
    const u = span > 1e-6 ? clamp(Math.abs(body.x - body.from) / span, 0, 1) : 1;
    if (body.goal > body.from) {
      if (u < 0.5) {
        e = 2 * u * 1.4;
      } else {
        k = body.goal + 2 * (1 - u);
      }
    } else {
      if (u < 0.5) {
        k = body.from + 2 * u;
      } else {
        e = 2 * (1 - u) * 1.4;
      }
    }
  } else if (k < 0) {
    e = Math.min(-k, 1.4);
  }

  if (e >= 0) {
    return {
      x: W * (c.ax - c.ex * e),
      bottom: c.ay - 22 * e,
      scale: 1 + 0.14 * e,
      opacity: Math.max(0, 1 - 1.05 * e),
      blur: opts.blurEnabled ? 4 * Math.min(e, 1) : 0,
      z: 1100,
    };
  }

  const x = W * (c.ax + c.sx * k);
  const bottom = c.ay + c.sy * k;
  const scale = Math.pow(c.sr, k);
  let opacity =
    k <= c.d - 1
      ? 1 - 0.13 * k
      : Math.max(0, (1 - 0.13 * (c.d - 1)) * (c.d - k));
  if (opts.still && Math.abs(k) < 0.02) {
    opacity = 0;
  }
  const blur = opts.blurEnabled ? Math.min(0.9 * k, 3.2) : 0;
  const z = 1000 - Math.round(10 * k);

  return { x, bottom, scale, opacity, blur, z };
}

export function computeMobileSwipeTarget(from: number, dx: number, vx: number): number {
  const sign = -1;
  if (Math.abs(dx) > 30 || Math.abs(vx) > 0.3) {
    const dir = Math.abs(dx) > 0 ? (dx > 0 ? 1 : -1) : vx > 0 ? 1 : -1;
    return from + sign * dir;
  }
  return from;
}

export function computeDesktopMomentumTarget(
  from: number,
  target: number,
  vx: number,
  unit: number,
): number {
  const sign = -1;
  let next = Math.round(target + (sign * vx * 160) / unit);
  if (next === from && Math.abs(vx) > 0.3) {
    next = from + sign * (vx > 0 ? 1 : -1);
  }
  return clamp(next, from - 2, from + 2);
}

export function detectFootOffsetFromAlpha(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): number {
  if (width <= 0 || height <= 0) return 0;
  let lastRow = -1;
  for (let y = height - 1; y >= 0; y--) {
    const rowStart = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (rgba[rowStart + x * 4 + 3] > 40) {
        lastRow = y;
        break;
      }
    }
    if (lastRow !== -1) break;
  }
  if (lastRow === -1) return 0;
  return clamp((height - 1 - lastRow) / height, 0, 0.4);
}

export interface WheelGestureState {
  acc: number;
  lastTime: number;
  lastDir: -1 | 0 | 1;
  locked: boolean;
  lockedUntil: number;
  minAbsAfterLock: number;
}

export function createWheelGestureState(): WheelGestureState {
  return {
    acc: 0,
    lastTime: 0,
    lastDir: 0,
    locked: false,
    lockedUntil: 0,
    minAbsAfterLock: 0,
  };
}

export function processWheelStep(
  state: WheelGestureState,
  delta: number,
  now: number,
): -1 | 0 | 1 {
  if (delta === 0) return 0;
  const dir: -1 | 1 = delta > 0 ? 1 : -1;
  const abs = Math.abs(delta);
  const gap = state.lastTime > 0 ? now - state.lastTime : Infinity;
  state.lastTime = now;

  if (state.locked) {
    // During the brief initial lock window, absorb burst/peak events and track decaying magnitude
    if (now < state.lockedUntil) {
      state.minAbsAfterLock = abs;
      state.lastDir = dir;
      return 0;
    }

    // Unlock when there is a pause between gestures, a direction reversal,
    // or a clear fresh acceleration surge above the decaying inertia tail
    const paused = gap > 120;
    const reversed = state.lastDir !== 0 && dir !== state.lastDir;
    const freshSurge = abs >= 16 && abs > state.minAbsAfterLock * 1.6 + 8;

    if (paused || reversed || freshSurge) {
      state.locked = false;
      state.acc = 0;
    } else {
      state.minAbsAfterLock = Math.min(state.minAbsAfterLock, abs);
      state.lastDir = dir;
      return 0;
    }
  } else if (gap > 180 || (state.lastDir !== 0 && dir !== state.lastDir)) {
    state.acc = 0;
  }

  state.lastDir = dir;
  state.acc += delta;

  if (Math.abs(state.acc) > 45) {
    const step: -1 | 1 = state.acc > 0 ? 1 : -1;
    state.acc = 0;
    state.locked = true;
    state.lockedUntil = now + 320;
    state.minAbsAfterLock = abs;
    return step;
  }

  return 0;
}
