import gsap from 'gsap';
import Matter from 'matter-js';
import { H, W } from './physics.ts';
const { Body } = Matter;

// Where the jar is (x, y in jar units, turn in radians around its middle) and what the hand does.
// `out` is how far the hand still is from the glass, `grip` goes from an open hand to a closed one.
export type Motion = { x: number; y: number; turn: number; out: number; grip: number };
export const still = (): Motion => ({ x: 0, y: 0, turn: 0, out: 0, grip: 0 });
export const MIDDLE = { x: W / 2, y: H * 0.55 };
const LIFT = -20;

// Reach in, grab, shake, put the jar down, let go. It starts from wherever the jar and the hand are, so a second press just keeps shaking.
// The jar swings along x, y and turn at the same pace but out of step, so a shake can go sideways, up and down, or round and round.
// `heading` is the last shake's direction, and the new one always differs from it.
export function shakeOnce(m: Motion, away: number, heading: number, random = Math.random) {
  const between = (a: number, b: number) => a + random() * (b - a), sign = () => (random() < 0.5 ? -1 : 1);
  const next = (heading + between(0.9, Math.PI - 0.9)) % Math.PI;
  const swings = Math.round(between(3, 5)), pace = between(3.7, 4.7), size = between(17, 23), turn = between(0.05, 0.13) * sign();
  const late = between(0.15, 1.5) * sign(), lateTurn = between(-1, 1), uneven = between(-0.5, 0.5);
  const wave = { p: 0 };
  const swing = () => {
    const at = wave.p * swings * Math.PI * 2 + uneven * Math.sin(wave.p * Math.PI * 2);
    const big = size * Math.min(1, wave.p * swings * 1.6, (1 - wave.p) * swings * 1.1);
    m.x = Math.cos(next) * big * Math.sin(at);
    // Always a good part up and down, or wide notes lying flat would hardly move.
    m.y = LIFT + (0.5 + Math.sin(next) / 2) * big * Math.sin(at + late);
    m.turn = turn * (big / size) * Math.sin(at + lateTurn);
  };
  const timeline = gsap.timeline({ paused: true })
    .to(m, { out: 0, duration: m.out && 0.2 + Math.min(0.25, m.out / 1600), ease: 'power3.out' })
    .to(m, { grip: 1, duration: 0.16 * (1 - m.grip), ease: 'power2.out' }, m.grip ? '>' : '>-0.08')
    .addLabel('held')
    .to(m, { x: 0, y: LIFT, turn: 0, duration: 0.14, ease: 'sine.inOut' })
    .to(wave, { p: 1, duration: swings / pace, ease: 'none', onUpdate: swing })
    .to(m, { x: 0, y: 0, turn: 0, duration: 0.17, ease: 'power2.in' })
    .addLabel('down')
    .to(m, { grip: 0, duration: 0.18, ease: 'power2.out' }, '>0.1')
    .to(m, { out: away, duration: 0.25 + Math.min(0.25, away / 1600), ease: 'power2.in' }, '<0.06');
  return { timeline, heading: next };
}

const at = (m: Motion, x: number, y: number) => {
  const c = Math.cos(m.turn), s = Math.sin(m.turn), dx = x - MIDDLE.x, dy = y - MIDDLE.y;
  return { x: m.x + dx * c - dy * s, y: m.y + dx * s + dy * c };
};
// The push is a bit stronger than in real life, so paper flies as if it weighed nothing. HARDEST keeps a note from crossing the jar in one step.
const BOOST = 1.8, HARDEST = 11;

// The notes live inside the jar's own picture, so they feel its movement as a push the other way.
// `a`, `b` and `c` are the last three places the jar was at. Notes still above the neck are left alone, or they would fly off.
export function push(engine: Matter.Engine, bodies: Iterable<Matter.Body>, [a, b, c]: Motion[]) {
  engine.gravity.x = 1.1 * Math.sin(c.turn);
  engine.gravity.y = 1.1 * Math.cos(c.turn);
  const spin = c.turn - 2 * b.turn + a.turn;
  for (const body of bodies) {
    if (body.label !== 'inside') continue;
    const { x, y } = body.position, [p, q, r] = [a, b, c].map((m) => at(m, x, y));
    const ax = r.x - 2 * q.x + p.x, ay = r.y - 2 * q.y + p.y;
    const soft = Math.min(BOOST, HARDEST / (Math.hypot(ax, ay) || 1)), cos = Math.cos(c.turn), sin = Math.sin(c.turn);
    Body.setVelocity(body, { x: body.velocity.x - (ax * cos + ay * sin) * soft, y: body.velocity.y - (ay * cos - ax * sin) * soft });
    Body.setAngularVelocity(body, body.angularVelocity - spin * BOOST);
  }
}
