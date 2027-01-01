import assert from 'node:assert/strict';
import { test } from 'node:test';
import Matter from 'matter-js';
import { FLOOR, keepIn, LEFT, makeSlip, MOUTH, RIGHT, STEP, walls } from '../src/physics.ts';
import { push, shakeOnce, still, type Motion } from '../src/shake.ts';
const { Composite, Constraint, Engine } = Matter;

let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

for (const closed of [false, true]) test(`no throw gets a note out of ${closed ? 'a closed' : 'an open'} jar`, () => {
  for (let run = 0; run < 150; run++) {
    const engine = Engine.create();
    engine.gravity.y = 1.1;
    const notes = Array.from({ length: 7 }, (_, n) => makeSlip(130 + random() * 60, 340 - n * 38, 90 + random() * 140, 38, 0));
    Composite.add(engine.world, [...walls(closed), ...notes]);
    const step = () => { Engine.update(engine, STEP); notes.forEach(keepIn); };
    for (let i = 0; i < 40; i++) step();
    const body = notes[Math.floor(random() * 7)], angle = random() * Math.PI * 2, speed = 40 + random() * 400;
    const grab = Constraint.create({ pointA: { ...body.position }, bodyB: body, pointB: { x: (random() - 0.5) * 60, y: 0 }, stiffness: 0.12, damping: 0.1, length: 0 });
    Composite.add(engine.world, grab);
    // The pointer itself is not limited here, which is harsher than the page.
    for (let i = 0; i < 8; i++) { grab.pointA.x += Math.cos(angle) * speed; grab.pointA.y += Math.sin(angle) * speed; step(); }
    Composite.remove(engine.world, grab);
    for (let i = 0; i < 120; i++) {
      step();
      for (const { position: p } of notes) assert.ok(p.x > LEFT && p.x < RIGHT && p.y < FLOOR && p.y > MOUTH - 14, `run ${run}: a note is at ${Math.round(p.x)}, ${Math.round(p.y)}`);
    }
  }
});

test('a note still falls in through the mouth', () => {
  const engine = Engine.create(), note = makeSlip(160, -200, 180, 38, 0.4);
  Composite.add(engine.world, [...walls(false), note]);
  for (let i = 0; i < 240; i++) { Engine.update(engine, STEP); keepIn(note); }
  assert.equal(note.label, 'inside');
  assert.ok(note.position.y > 300);
});

test('the hand shakes the notes around, never out, and always differently', () => {
  let heading = 0;
  const paths = new Set<string>();
  for (let run = 0; run < 120; run++) {
    const engine = Engine.create();
    engine.gravity.y = 1.1;
    const notes = Array.from({ length: 1 + (run % 9) }, (_, n) => makeSlip(130 + random() * 60, 340 - n * 26, 70 + random() * 140, 30, 0));
    Composite.add(engine.world, [...walls(run % 2 === 0), ...notes]);
    const step = () => { Engine.update(engine, STEP); notes.forEach(keepIn); };
    for (let i = 0; i < 120; i++) step();
    const before = notes.map((b) => ({ ...b.position })), m = { ...still(), out: 300 }, trail: Motion[] = [], path: string[] = [];
    let rise = 0, far = 0, time = 0;
    const shake = () => { const next = shakeOnce(m, 300, heading, random), turned = Math.abs(next.heading - heading); assert.ok(Math.min(turned, Math.PI - turned) > 0.8); heading = next.heading; return next.timeline; };
    let timeline = shake();
    // Every third run presses the button again at some point, even while the hand is leaving.
    let again = run % 3 ? Infinity : 1 + random() * 130;
    for (let i = 0; timeline.progress() < 1; i++) {
      assert.ok(++time < 600, 'the hand never leaves');
      if (i > again) { timeline = shake(); again = Infinity; }
      timeline.time(timeline.time() + STEP / 1000);
      trail.push({ ...m });
      if (trail.length > 3) trail.shift();
      if (trail.length === 3 && timeline.time() > timeline.labels.held && timeline.time() < timeline.labels.down + 0.05) push(engine, notes, trail);
      step();
      far = Math.max(far, Math.hypot(m.x, m.y));
      if (i % 20 === 0) path.push(`${m.x.toFixed(1)} ${m.y.toFixed(1)}`);
      for (const [n, { position: p }] of notes.entries()) { rise = Math.max(rise, before[n].y - p.y); assert.ok(p.x > LEFT && p.x < RIGHT && p.y < FLOOR && p.y > MOUTH - 14, `run ${run}: a note is at ${Math.round(p.x)}, ${Math.round(p.y)}`); }
    }
    assert.ok(far < 60, `the jar moved ${far}`);
    assert.ok(rise > 20, `run ${run}: the notes hardly moved`);
    assert.deepEqual([m.x, m.y, m.turn, m.grip, m.out], [0, 0, 0, 0, 300]);
    assert.ok(Math.abs(engine.gravity.x) < 1e-9 && Math.abs(engine.gravity.y - 1.1) < 1e-9);
    paths.add(path.join());
  }
  assert.equal(paths.size, 120);
});

test('shaking an overfull open jar throws no note off the screen', () => {
  for (let run = 0; run < 12; run++) {
    const engine = Engine.create();
    engine.gravity.y = 1.1;
    const notes = Array.from({ length: 30 }, (_, n) => makeSlip(130 + random() * 60, -20 - n * 46, 90 + random() * 60, 30, random() - 0.5));
    Composite.add(engine.world, [...walls(false), ...notes]);
    const step = () => { Engine.update(engine, STEP); notes.forEach(keepIn); };
    for (let i = 0; i < 400; i++) step();
    const top = Math.min(...notes.map((b) => b.position.y)), m = { ...still(), out: 300 }, trail: Motion[] = [], { timeline } = shakeOnce(m, 300, run, random);
    while (timeline.progress() < 1) {
      timeline.time(timeline.time() + STEP / 1000);
      trail.push({ ...m });
      if (trail.length > 3) trail.shift();
      if (trail.length === 3 && timeline.time() > timeline.labels.held && timeline.time() < timeline.labels.down + 0.05) push(engine, notes, trail);
      step();
      for (const { position: p } of notes) assert.ok(p.y > top - 260, `run ${run}: a note flew to ${Math.round(p.y)}, the pile ended at ${Math.round(top)}`);
    }
  }
});
