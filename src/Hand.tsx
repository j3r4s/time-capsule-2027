import type { RefObject } from 'react';
import { MIDDLE, type Motion } from './shake.ts';
import { H, RIGHT, W } from './physics.ts';
import { clothId } from './Lid.tsx';

// A paper hand with a sleeve cut from the same cloth as the lid. It is drawn reaching in from the right, with 0,0 where it
// touches the glass, and mirrored for the left. The thumb goes behind the glass and the fingers in front.
export type Reach = { side: 1 | -1; y: number; tilt: number; arm: number };
const WRIST = 112;
const FINGERS = [{ y: -52, long: 104, thick: 35, fan: 13 }, { y: -17, long: 124, thick: 37, fan: 4 }, { y: 19, long: 117, thick: 36, fan: -5 }, { y: 53, long: 90, thick: 32, fan: -15 }];

export function Thumb({ ref }: { ref: RefObject<SVGSVGElement | null> }) {
  return (
    <svg className="jar-hand" ref={ref} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <g className="hand-all"><path className="hand-skin hand-thumb" d="M62-34C40-62 6-84-40-100c-15-5-29 2-33 14s3 24 17 30C-22-44 4-20 20 12z" /></g>
    </svg>
  );
}

export function Hand({ ref, mark }: { ref: RefObject<SVGSVGElement | null>; mark?: number }) {
  return (
    <svg className="jar-hand" ref={ref} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <g className="hand-all">
        <path className="hand-skin" d="M2-64C16-76 44-72 66-58c20 13 36 20 60 22v70c-26 2-42 10-60 24C46 74 20 80 4 68z" />
        {FINGERS.map((f) => (
          <g className="hand-finger" key={f.y}>
            <rect className="hand-skin" x={-f.long} y={f.y - f.thick / 2} width={f.long + 34} height={f.thick} rx={f.thick / 2} />
            <rect className="hand-nail" x={6 - f.long} y={f.y - f.thick * 0.29} width="21" height={f.thick * 0.58} rx={f.thick * 0.27} />
            <path className="hand-line" d={`M${4 - f.long * 0.42} ${f.y - 8}q5 8 0 16`} />
          </g>
        ))}
        <g className="hand-arm">
          <rect className="hand-sleeve" x={WRIST + 22} y="-50" width="100" height="100" />
          <path d="M116-56c8-6 14 3 22-2 7-5 13 3 21 0l6 116c-8-4-13 5-21 1-8-5-14 4-23-1-7-6 2-12-3-19-6-8 3-13-1-21-5-8 3-14-1-22-4-7 4-13 0-21-3-8 5-13 0-21z" fill={`url(#${clothId(mark)})`} />
          <path d="M159.5-53l5.5 106" fill="none" stroke="#ffd84a" strokeWidth="5" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

export function moveHand(layers: (SVGSVGElement | null)[], m: Motion, { side, y, tilt, arm }: Reach, shown: boolean) {
  for (const svg of layers) {
    if (!svg) continue;
    svg.style.display = shown ? 'block' : '';
    if (!shown) continue;
    svg.querySelector('.hand-all')!.setAttribute('transform', `translate(${W / 2 + side * (RIGHT - W / 2)} ${y}) scale(${side} 1) rotate(${tilt}) translate(${m.out} 0)`);
    svg.querySelectorAll('.hand-finger').forEach((el, i) => {
      const f = FINGERS[i], open = 1 - m.grip;
      el.setAttribute('transform', `rotate(${f.fan * open} 24 ${f.y}) translate(${-8 * open} 0)`);
    });
    svg.querySelector('.hand-thumb')?.setAttribute('transform', `rotate(${18 * (1 - m.grip)} 40 -10)`);
    // The elbow stays where it is off the screen, so the arm bends at the wrist.
    const wrist = m.y + Math.sin(m.turn) * side * (RIGHT - MIDDLE.x + WRIST);
    const bend = -Math.atan(wrist / (arm + 260)) - m.turn * side;
    svg.querySelector('.hand-arm')?.setAttribute('transform', `rotate(${(bend * 180) / Math.PI} ${WRIST} 0)`);
    svg.querySelector('.hand-sleeve')?.setAttribute('width', String(arm));
  }
}
