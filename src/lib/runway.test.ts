import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  BODY_COUNT,
  FEEL_BALANCED,
  LOOK_COUNT,
  computeClassicPose,
  computeDesktopMomentumTarget,
  computeFrameHeight,
  computeMobileSwipeTarget,
  computeRingPose,
  computeStageMetrics,
  createClassicBodyState,
  createWheelGestureState,
  detectFootOffsetFromAlpha,
  processWheelStep,
  shortestLoopDelta,
  shouldCullOffscreen,
  stepClassicBody,
  stepRingSpring,
} from './carousel-math';
import { NATIVE_CATALOG, indexCatalogVariants, validateCatalog } from './catalog';
import {
  addItemsToBag,
  buildShortlistText,
  formatInr,
  getBagBundleSavings,
  getBagCount,
  getBagSubtotal,
  parseStoredBag,
  removeItemFromBag,
} from './bag';

function approx(actual: number, expected: number, eps = 0.005) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`,
  );
}

test('ring mode geometry is symmetric and depth-blurred across 7 looks (14 bodies)', () => {
  assert.equal(LOOK_COUNT, 7);
  assert.equal(BODY_COUNT, 14);
  const W = 1000;
  const H = 700;

  const s0Moving = computeRingPose({
    bodyIndex: 0,
    cur: 0,
    stageWidth: W,
    stageHeight: H,
    mobile: false,
    still: false,
    blurEnabled: true,
  });
  approx(s0Moving.scale, 1.08, 0.001);
  approx(s0Moving.x / W, 0.5, 0.001);
  assert.equal(s0Moving.blur, 0);
  assert.equal(s0Moving.opacity, 1);
  assert.equal(s0Moving.z, 1080);

  const s0Still = computeRingPose({
    bodyIndex: 0,
    cur: 0,
    stageWidth: W,
    stageHeight: H,
    mobile: false,
    still: true,
    blurEnabled: true,
  });
  assert.equal(s0Still.opacity, 0);

  const s1 = computeRingPose({
    bodyIndex: 1,
    cur: 0,
    stageWidth: W,
    stageHeight: H,
    mobile: false,
    still: true,
    blurEnabled: true,
  });
  const sMinus1 = computeRingPose({
    bodyIndex: BODY_COUNT - 1,
    cur: 0,
    stageWidth: W,
    stageHeight: H,
    mobile: false,
    still: true,
    blurEnabled: true,
  });
  approx(s1.x + sMinus1.x, W, 0.01);
  approx(s1.scale, sMinus1.scale, 0.001);
  approx(s1.blur, 1.8, 0.01);
  assert.equal(s1.opacity, 1);

  const s2 = computeRingPose({
    bodyIndex: 2,
    cur: 0,
    stageWidth: W,
    stageHeight: H,
    mobile: false,
    still: true,
    blurEnabled: true,
  });
  approx(s2.blur, 3.8, 0.01);
  assert.ok(s2.scale < s1.scale);
  assert.equal(s2.opacity, 1);

  const s6 = computeRingPose({
    bodyIndex: 6,
    cur: 0,
    stageWidth: W,
    stageHeight: H,
    mobile: false,
    still: true,
    blurEnabled: true,
  });
  assert.equal(s6.opacity, 0);
});

test('classic phone mode matches exact slot table', () => {
  const W = 390;

  const k0 = computeClassicPose({
    body: { x: 0, goal: 0, trip: false, from: 0 },
    stageWidth: W,
    mobile: true,
    still: false,
    blurEnabled: true,
  });
  approx(k0.x / W, 0.3, 0.001);
  assert.equal(k0.bottom, 22);
  assert.equal(k0.scale, 1);
  assert.equal(k0.opacity, 1);
  assert.equal(k0.blur, 0);

  const k1 = computeClassicPose({
    body: { x: 1, goal: 1, trip: false, from: 1 },
    stageWidth: W,
    mobile: true,
    still: true,
    blurEnabled: true,
  });
  approx(k1.x / W, 0.62, 0.001);
  assert.equal(k1.bottom, 44);
  approx(k1.scale, 0.76, 0.001);
  approx(k1.opacity, 0.87, 0.001);
  approx(k1.blur, 0.9, 0.001);

  const k2 = computeClassicPose({
    body: { x: 2, goal: 2, trip: false, from: 2 },
    stageWidth: W,
    mobile: true,
    still: true,
    blurEnabled: true,
  });
  approx(k2.x / W, 0.94, 0.001);
  assert.equal(k2.bottom, 66);
  approx(k2.scale, 0.5776, 0.001);
  approx(k2.opacity, 0.74, 0.001);
  approx(k2.blur, 1.8, 0.001);
});

test('ring spring converges critically damped without overshoot', () => {
  let state = { cur: -1.15, vel: 0 };
  let settled = false;
  for (let i = 0; i < 300; i++) {
    const res = stepRingSpring(state, 0, 1 / 60, FEEL_BALANCED);
    state = { cur: res.cur, vel: res.vel };
    assert.ok(state.cur <= 0.001, `Unexpected overshoot: ${state.cur}`);
    if (res.settled) {
      settled = true;
      break;
    }
  }
  assert.equal(settled, true);
  assert.equal(state.cur, 0);
  assert.equal(state.vel, 0);
});

test('classic body detects wrap trip and settles cleanly', () => {
  const b = createClassicBodyState(0, 0, 0, BODY_COUNT);
  stepClassicBody(b, 0, 1, 1 / 60, false, FEEL_BALANCED, BODY_COUNT);
  assert.equal(b.trip, true);
  assert.equal(b.goal, BODY_COUNT - 1);

  let settled = false;
  for (let i = 0; i < 600; i++) {
    const res = stepClassicBody(b, 0, 1, 1 / 60, false, FEEL_BALANCED, BODY_COUNT);
    if (res.settled) {
      settled = true;
      break;
    }
  }
  assert.equal(settled, true);
  assert.equal(b.x, BODY_COUNT - 1);
  assert.equal(b.trip, false);
});

test('shortest loop delta, frame height, stage metrics, culling, swipe and feet detection', () => {
  assert.equal(shortestLoopDelta(0, 6, 7), -1);
  assert.equal(shortestLoopDelta(6, 0, 7), 1);
  assert.equal(shortestLoopDelta(1, 4, 7), 3);

  assert.equal(
    computeFrameHeight({
      mobile: false,
      innerHeight: 900,
      latchedMobileVh: 900,
      headerHeight: 88,
      mobileHeightVh: 109,
    }),
    812,
  );
  approx(
    computeFrameHeight({
      mobile: true,
      innerHeight: 844,
      latchedMobileVh: 844,
      headerHeight: 68,
      mobileHeightVh: 109,
    }),
    844 * 1.09,
    0.01,
  );

  const ringMetrics = computeStageMetrics({
    mode: 'ring',
    mobile: false,
    stageWidth: 1060,
    stageHeight: 620,
  });
  assert.equal(ringMetrics.fs, 1.08);
  assert.equal(ringMetrics.hx, 530);
  assert.equal(ringMetrics.hy, 34);
  assert.equal(ringMetrics.modelH, Math.round((620 - 34 - 18) / 1.08));

  assert.equal(shouldCullOffscreen(-200, 300, 1, 1000), true);
  assert.equal(shouldCullOffscreen(500, 300, 1, 1000), false);

  assert.equal(computeMobileSwipeTarget(2, -50, -0.5), 3);
  assert.equal(computeMobileSwipeTarget(2, 50, 0.5), 1);
  assert.equal(computeMobileSwipeTarget(2, 10, 0.05), 2);
  assert.equal(computeDesktopMomentumTarget(2, 2.2, -0.6, 300), 3);

  const w = 4;
  const h = 10;
  const rgba = new Uint8ClampedArray(w * h * 4);
  rgba[(7 * w + 2) * 4 + 3] = 200;
  approx(detectFootOffsetFromAlpha(rgba, w, h), 0.2, 0.0001);
});

test('Pehnava styling bag validates catalog, persists cleanly, calculates INR totals, and builds shortlist', () => {
  const catalog = validateCatalog(NATIVE_CATALOG);
  const index = indexCatalogVariants(catalog);
  assert.equal(catalog.looks.length, 7);
  assert.equal(catalog.items.length, 21);

  const parsed = parseStoredBag(
    JSON.stringify([
      { id: 810103, quantity: 2 },
      { id: -5, quantity: 1 },
      { id: 810203, quantity: 99 },
      { id: 'bad', quantity: 1 },
    ]),
  );
  assert.deepEqual(parsed, [{ id: 810103, quantity: 2 }]);

  let bag = addItemsToBag(
    [],
    [
      { id: 810103, quantity: 1 }, // Zardozi Embroidered Cape Jacket M (₹18,500)
      { id: 810203, quantity: 1 }, // Crimson Pleated Bustier M (₹6,500)
      { id: 810303, quantity: 1 }, // Organza Flared Lehenga Skirt M (₹24,000)
    ],
    index,
  );
  assert.equal(getBagCount(bag), 3);
  assert.equal(getBagSubtotal(bag, index), 49000);
  assert.equal(formatInr(49000), '₹49,000');

  bag = addItemsToBag(bag, [{ id: 810103, quantity: 1 }], index);
  assert.equal(getBagCount(bag), 4);
  assert.equal(getBagSubtotal(bag, index), 67500);

  assert.throws(() => addItemsToBag(bag, [{ id: 999999999, quantity: 1 }], index), {
    message: 'Please choose an available size.',
  });

  const shortlist = buildShortlistText(bag, index);
  assert.ok(shortlist.startsWith('PEHNAVA RUNWAY — STYLING SHORTLIST'));
  assert.ok(shortlist.includes('Zardozi Embroidered Cape Jacket'));
  assert.ok(shortlist.includes('Reference subtotal: ₹67,500'));

  bag = removeItemFromBag(bag, 810103);
  assert.equal(getBagCount(bag), 2);
});

test('index.html contains all 7 Pehnava looks, 21 pieces, and every referenced local asset exists on disk', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

  assert.equal((html.match(/data-rw-panel="/g) || []).length, 7);
  assert.equal((html.match(/data-rw-card="/g) || []).length, 21);
  assert.equal((html.match(/data-rw-tick="/g) || []).length, 7);
  assert.equal((html.match(/class="rw__tag"/g) || []).length, 3);
  assert.ok(html.includes('Try the Look — Pehnava Runway'));
  assert.ok(!html.includes('nike-logo.svg'));
  assert.ok(html.includes('data-variant-id="811101"'));
  assert.ok(html.includes('data-rw-zoom-close aria-label="Close" tabindex="-1"'));
  assert.ok(!html.includes('class="rw__head"'));
  assert.ok(!html.includes('class="rw__intro"'));
  assert.ok(html.includes('data-rw-live'));
  assert.ok(html.includes('/src/assets/pehnava/pehnava-logo.svg'));

  const assetMatches = html.match(/\/src\/assets\/pehnava\/[a-z0-9._-]+/gi) || [];
  const uniqueAssets = [...new Set(assetMatches)];
  assert.ok(uniqueAssets.length >= 34, `Expected >= 34 unique Pehnava assets, found ${uniqueAssets.length}`);

  for (const rel of uniqueAssets) {
    const abs = path.resolve(process.cwd(), rel.slice(1));
    assert.ok(fs.existsSync(abs), `Missing asset on disk: ${rel}`);
  }
});

test('wheel step fires once per swipe through long decaying trackpad inertia and unlocks cleanly for new gestures', () => {
  const ws = createWheelGestureState();
  // Realistic single trackpad swipe with acceleration + 1000ms decaying momentum tail
  const singleSwipeDeltas = [
    15, 32, 48, 52, 46, 40, 34, 28, 23, 19, 16, 13, 11, 9, 7, 6, 5, 4, 3, 3, 2, 2, 1, 1,
  ];
  let steps = 0;
  let t = 100;
  for (const d of singleSwipeDeltas) {
    steps += processWheelStep(ws, d, t);
    t += 40;
  }
  assert.equal(steps, 1, `Expected 1 step for one swipe with inertia, got ${steps}`);

  // Fresh deliberate second swipe surging on top of fading inertia (t still only +40ms from last tail event!)
  assert.equal(processWheelStep(ws, 30, t), 0);
  t += 16;
  assert.equal(processWheelStep(ws, 35, t), 1);

  // Reversing direction after lock window unlocks immediately
  t += 360;
  assert.equal(processWheelStep(ws, -60, t), -1);

  // Discrete mouse wheel notches spaced 360ms apart each trigger strictly once
  const mouse = createWheelGestureState();
  assert.equal(processWheelStep(mouse, 100, 100), 1);
  assert.equal(processWheelStep(mouse, 100, 460), 1);
  assert.equal(processWheelStep(mouse, -100, 820), -1);
});

test('complete-look 10% bundle savings match displayed bundle discount without altering raw subtotal', () => {
  const catalog = validateCatalog(NATIVE_CATALOG);
  const index = indexCatalogVariants(catalog);

  // Partial look (2 of 3 items from Royal Bridal) -> no bundle savings yet
  let bag = addItemsToBag(
    [],
    [
      { id: 810703, quantity: 1 }, // ₹12,000
      { id: 810803, quantity: 1 }, // ₹48,000
    ],
    index,
  );
  assert.deepEqual(getBagBundleSavings(bag, catalog, index), { completedLooks: 0, savings: 0 });

  // Adding the 3rd piece completes Royal Bridal (₹70,000 -> ₹7,000 savings -> ₹63,000)
  bag = addItemsToBag(bag, [{ id: 810901, quantity: 1 }], index); // ₹10,000
  assert.equal(getBagSubtotal(bag, index), 70000);
  assert.deepEqual(getBagBundleSavings(bag, catalog, index), { completedLooks: 1, savings: 7000 });

  const shortlist = buildShortlistText(bag, index, catalog);
  assert.ok(shortlist.includes('Reference subtotal: ₹70,000'));
  assert.ok(shortlist.includes('Complete-look bundle savings (10%): -₹7,000'));
  assert.ok(shortlist.includes('Estimated total: ₹63,000'));
});


