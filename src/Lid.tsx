import type { ReactNode, RefObject } from 'react';

// The cloth on a jar. Jars made by whoever runs the site have one of four special lids that go with their papers.
const CLOTH = 'M34 20C40 6 60 4 120 4s80 2 86 16l5 34 25 34c-12 12-20 4-30 10-10 6-18-5-29 0-10 5-18-6-28 0-11 6-19-5-29 0-11 5-18-6-28 0-11 5-19-6-29 0-10 5-18-4-29-10L4 88l25-34z';
const PAPERS = ['#fff', '#ffd84a', '#ffabc8', '#a6e4c6', '#ffb47d', '#cfbcff', '#9fdcff', '#d6ef7a'];
// x, y, turn and paper color of each piece. Those without a turn are round.
const CONFETTI: [number, number, number | null, number][] = [[52, 22, 30, 2], [78, 14, null, 3], [100, 30, -40, 6], [128, 15, 60, 4], [152, 31, null, 5], [176, 15, 20, 3], [194, 34, -30, 2], [66, 41, null, 7], [34, 72, 15, 4], [58, 84, null, 2], [84, 76, -50, 3], [160, 82, null, 6], [184, 74, 40, 2], [208, 84, -20, 5], [146, 86, 30, 7], [110, 88, null, 5]];

const checks = (color: string, base: string, opacity: number) => <><path fill={base} d="M0 0h20v20H0z" /><path fill={color} fillOpacity={opacity} d="M0 0h10v20H0z" /><path fill={color} fillOpacity={opacity} d="M0 0h20v10H0z" /></>;
const LIDS: { size?: [number, number]; cloth: ReactNode; string: string; extra?: ReactNode }[] = [
  { cloth: checks('#ffb400', '#fff', 0.55), string: '#d5341f' },
  {
    // All eight papers as patches, sewn together.
    size: [248, 104], string: '#14286f',
    cloth: [0, 1, 2, 3].map((row) => Array.from({ length: 9 }, (_, i) => {
      const x = i * 31 - (row % 2) * 15.5, y = row * 26;
      return <g key={`${row}.${i}`}><path fill={PAPERS[(i * 3 + row * 5) % 8]} d={`M${x} ${y}h31.5v26.5h-31.5z`} /><path d={`M${x} ${y + 2}v22M${x + 2} ${y}h27`} fill="none" stroke="#14286f" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="4 4" /></g>;
    })),
  },
  {
    cloth: checks('#14286f', '#4d6bd6', 0.62), string: '#ffd84a',
    extra: CONFETTI.map(([x, y, turn, color], i) => turn === null ? <circle key={i} cx={x} cy={y} r="4" fill={PAPERS[color]} /> : <rect key={i} x="-6" y="-3.25" width="12" height="6.5" fill={PAPERS[color]} transform={`translate(${x} ${y}) rotate(${turn})`} />),
  },
  { cloth: checks('#d5341f', '#fff', 0.6), string: '#ffd84a' },
];
const USUAL = LIDS[3];

// The hand that shakes the jar has a cuff of the same cloth.
export const clothId = (mark?: number) => `gingham${mark ?? ''}`;

export function Lid({ mark, className = 'jar-lid', ref }: { mark?: number; className?: string; ref?: RefObject<SVGSVGElement | null> }) {
  const { size: [width, height] = [20, 20], cloth, string, extra } = LIDS[mark ?? -1] ?? USUAL, id = clothId(mark);
  return (
    <svg className={className} ref={ref} viewBox="0 0 240 104" aria-hidden="true">
      <defs>
        <pattern id={id} width={width} height={height} patternUnits="userSpaceOnUse">{cloth}</pattern>
        {extra && <clipPath id={`${id}-edge`}><path d={CLOTH} /></clipPath>}
      </defs>
      <path d={CLOTH} fill={`url(#${id})`} />
      {extra && <g clipPath={`url(#${id}-edge)`}>{extra}</g>}
      <path d="M29 54h182l5 7H24z" fill="#14286f" fillOpacity=".16" />
      <path d="M28 54c50 8 134 8 184 0" fill="none" stroke={string} strokeWidth="5" strokeLinecap="round" />
      <path d="M120 60c-20-20-34-8-24 0 6 5 16 3 24 0 20-20 34-8 24 0-6 5-16 3-24 0l-12 24m12-24 14 22" fill="none" stroke={string} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      {mark === 3 && (
        <g transform="translate(86 -44) scale(1.7)">
          <path d="M4 30 1 6l11 9L20 1l8 14L39 6l-3 24z" fill="#ffd84a" /><path d="M4 30 3 22q17 4 34 0l-1 8z" fill="#f2b91e" />
          <circle cx="1.5" cy="6" r="2.6" fill="#ffabc8" /><circle cx="20" cy="2" r="2.8" fill="#a6e4c6" /><circle cx="38.5" cy="6" r="2.6" fill="#ffabc8" />
        </g>
      )}
    </svg>
  );
}
