import assert from 'node:assert/strict';
import { test } from 'node:test';
import Matter from 'matter-js';
import { FLOOR, keepIn, LEFT, makeSlip, MOUTH, RIGHT, STEP, walls } from '../src/physics.ts';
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
