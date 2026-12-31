import Matter from 'matter-js';
const { Bodies, Body } = Matter;

export const W = 320, H = 400, FLOOR = 372, LEFT = 24, RIGHT = 296, MOUTH = 78;
export const STEP = 1000 / 60;

export function walls(closed: boolean) {
  const wall = { isStatic: true, friction: 0.6 };
  return [
    Bodies.rectangle(W / 2, FLOOR + 40, W * 2, 80, wall),
    Bodies.rectangle(LEFT - 40, H / 2 - 300, 80, H * 4, wall),
    Bodies.rectangle(RIGHT + 40, H / 2 - 300, 80, H * 4, wall),
    Bodies.rectangle(LEFT + 6, FLOOR - 6, 60, 40, { ...wall, angle: Math.PI / 4 }),
    Bodies.rectangle(RIGHT - 6, FLOOR - 6, 60, 40, { ...wall, angle: -Math.PI / 4 }),
    ...(closed ? [Bodies.rectangle(W / 2, MOUTH - 40, W, 80, wall)] : []),
  ];
}

export const makeSlip = (x: number, y: number, width: number, height: number, angle: number) =>
  Bodies.rectangle(x, y, width, height, { friction: 0.5, frictionAir: 0.022, restitution: 0.12, density: 0.001, angle, sleepThreshold: 45, label: 'falling' });

// Walls alone don't stop a fast throw: a note can cross one between two steps. Run this after every step.
// A note that has dropped in can't leave through the mouth either.
export function keepIn(body: Matter.Body) {
  const { min, max } = body.bounds, slack = 4;
  if (body.position.y > MOUTH + 14) body.label = 'inside';
  const x = Math.max(0, LEFT - slack - min.x) - Math.max(0, max.x - RIGHT - slack);
  const y = (body.label === 'inside' ? Math.max(0, MOUTH - 14 - min.y) : 0) || -Math.max(0, max.y - FLOOR - slack);
  if (!x && !y) return;
  const v = body.velocity;
  Body.setPosition(body, { x: body.position.x + x, y: body.position.y + y });
  Body.setVelocity(body, { x: x ? 0 : v.x, y: y ? 0 : v.y });
}
