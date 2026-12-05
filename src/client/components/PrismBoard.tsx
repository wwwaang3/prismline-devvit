import type { CSSProperties, ReactNode } from 'react';
import {
  COLOR_HEX,
  COLOR_NAME,
  COLOR_SHORT,
  getTileStateCount,
} from '../../shared/engine.ts';
import type { Dir, SimulationResult, StagePuzzle, TileSpec } from '../../shared/types.ts';

type PrismBoardProps = {
  stage: StagePuzzle;
  cells: readonly TileSpec[];
  simulation: SimulationResult;
  selectedIdx: number | null;
  lastRotatedIdx: number | null;
  onRotateCell: (idx: number) => void;
  onSelectCell: (idx: number) => void;
};

const CELL = 100;
const HALF = 50;

const facePoint = (cx: number, cy: number, dir: Dir): { x: number; y: number } => {
  switch (dir) {
    case 0:
      return { x: cx, y: cy - HALF };
    case 1:
      return { x: cx + HALF, y: cy };
    case 2:
      return { x: cx, y: cy + HALF };
    case 3:
      return { x: cx - HALF, y: cy };
  }
};

const dirAngleDeg = (dir: Dir): number => {
  // 0: N (-90deg from +X), 1: E (0deg), 2: S (90deg), 3: W (180deg)
  return (dir - 1) * 90;
};

const getChannelColors = (mask: number): string[] => {
  const cols: string[] = [];
  if (mask & 1) cols.push(COLOR_HEX[1]!);
  if (mask & 2) cols.push(COLOR_HEX[2]!);
  if (mask & 4) cols.push(COLOR_HEX[4]!);
  return cols;
};

export const PrismBoard = ({
  stage,
  cells,
  simulation,
  selectedIdx,
  lastRotatedIdx,
  onRotateCell,
  onSelectCell,
}: PrismBoardProps) => {
  const size = stage.size;
  const viewSize = size * CELL;

  const renderBeamLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    colorMask: number,
    key: string
  ) => {
    const hex = COLOR_HEX[colorMask] ?? '#22d3ee';
    return (
      <g key={key} pointerEvents="none">
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={hex}
          strokeWidth={14}
          strokeLinecap="round"
          strokeOpacity={0.22}
        />
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={hex}
          strokeWidth={5.5}
          strokeLinecap="round"
          strokeOpacity={0.95}
        />
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke="#ffffff"
          strokeWidth={2}
          strokeLinecap="round"
          strokeOpacity={0.65}
          className="beam-flow"
        />
      </g>
    );
  };

  return (
    <div className="relative w-full max-w-[460px] mx-auto aspect-square rounded-2xl p-2 bg-gradient-to-br from-slate-900/95 via-[#0b1122]/95 to-slate-950/95 border border-cyan-400/20 shadow-[0_0_50px_-12px_rgba(34,211,238,0.28)]">
      <svg
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        className="w-full h-full rounded-xl overflow-hidden block touch-manipulation"
        role="grid"
        aria-label={`PRISMLINE ${stage.label} ${size} by ${size} optical puzzle grid`}
      >
        <defs>
          <radialGradient id="boardSurface" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#060913" />
          </radialGradient>
          <pattern
            id="wallHatch"
            width="10"
            height="10"
            patternTransform="rotate(45 0 0)"
            patternUnits="userSpaceOnUse"
          >
            <line x1="0" y1="0" x2="0" y2="10" stroke="#1e293b" strokeWidth="3" />
          </pattern>
        </defs>

        <rect width={viewSize} height={viewSize} fill="url(#boardSurface)" />

        {/* Layer 1: Cell backgrounds & interactive hit targets */}
        {cells.map((tile, idx) => {
          const r = Math.floor(idx / size);
          const c = idx % size;
          const x = c * CELL;
          const y = r * CELL;
          const rotatable = getTileStateCount(tile) > 0;
          const isSelected = selectedIdx === idx;
          const isJustRotated = lastRotatedIdx === idx;
          const beams = simulation.cellBeams[idx];
          const isActive =
            beams &&
            ((beams.outEdges[0] |
              beams.outEdges[1] |
              beams.outEdges[2] |
              beams.outEdges[3]) > 0 ||
              beams.received > 0);

          let fill = '#0b1020';
          if (tile.kind === 'wall') fill = '#070a14';
          else if (rotatable) fill = isActive ? '#111c36' : '#0f172d';
          else if (tile.kind === 'receiver' && beams?.received === tile.target) {
            fill = '#10242d';
          }

          return (
            <g
              key={`bg-${idx}`}
              onClick={() => {
                onSelectCell(idx);
                if (rotatable) {
                  onRotateCell(idx);
                }
              }}
              style={{ cursor: rotatable ? 'pointer' : 'default' } as CSSProperties}
            >
              <rect
                x={x + 2.5}
                y={y + 2.5}
                width={CELL - 5}
                height={CELL - 5}
                rx={11}
                fill={fill}
                stroke={
                  isSelected
                    ? '#22d3ee'
                    : isJustRotated
                      ? '#38bdf8'
                      : rotatable
                        ? 'rgba(56, 189, 248, 0.28)'
                        : 'rgba(148, 163, 184, 0.1)'
                }
                strokeWidth={isSelected ? 2.5 : rotatable ? 1.5 : 1}
              />
              {/* Subtle corner pips on rotatable tiles so interactive nodes read instantly */}
              {rotatable && (
                <g fill="#38bdf8" fillOpacity={isActive ? 0.65 : 0.35} pointerEvents="none">
                  <circle cx={x + 11} cy={y + 11} r={2} />
                  <circle cx={x + CELL - 11} cy={y + 11} r={2} />
                  <circle cx={x + 11} cy={y + CELL - 11} r={2} />
                  <circle cx={x + CELL - 11} cy={y + CELL - 11} r={2} />
                </g>
              )}
            </g>
          );
        })}

        {/* Layer 2: Laser Beam Rays */}
        {cells.map((tile, idx) => {
          const beams = simulation.cellBeams[idx];
          if (!beams) return null;
          const r = Math.floor(idx / size);
          const c = idx % size;
          const cx = c * CELL + HALF;
          const cy = r * CELL + HALF;
          const lines: ReactNode[] = [];

          if (tile.kind !== 'emitter') {
            for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
              const mask = beams.inEdges[d];
              if (!mask) continue;
              const enterSide = ((d + 2) % 4) as Dir;
              const fp = facePoint(cx, cy, enterSide);
              const stopX =
                tile.kind === 'receiver' ? fp.x + (cx - fp.x) * 0.52 : cx;
              const stopY =
                tile.kind === 'receiver' ? fp.y + (cy - fp.y) * 0.52 : cy;
              lines.push(renderBeamLine(fp.x, fp.y, stopX, stopY, mask, `in-${idx}-${d}`));
            }
          }

          for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
            const mask = beams.outEdges[d];
            if (!mask) continue;
            const fp = facePoint(cx, cy, d);
            const startX =
              tile.kind === 'emitter' ? cx + (fp.x - cx) * 0.38 : cx;
            const startY =
              tile.kind === 'emitter' ? cy + (fp.y - cy) * 0.38 : cy;
            lines.push(renderBeamLine(startX, startY, fp.x, fp.y, mask, `out-${idx}-${d}`));
          }

          return <g key={`beams-${idx}`}>{lines}</g>;
        })}

        {/* Layer 3: Optical Hardware Tiles */}
        {cells.map((tile, idx) => {
          const r = Math.floor(idx / size);
          const c = idx % size;
          const cx = c * CELL + HALF;
          const cy = r * CELL + HALF;
          const beams = simulation.cellBeams[idx];

          if (tile.kind === 'empty') {
            return null;
          }

          if (tile.kind === 'wall') {
            const x = c * CELL + 12;
            const y = r * CELL + 12;
            return (
              <g key={`tile-${idx}`} pointerEvents="none">
                <rect
                  x={x}
                  y={y}
                  width={CELL - 24}
                  height={CELL - 24}
                  rx={10}
                  fill="url(#wallHatch)"
                  stroke="#334155"
                  strokeWidth={2}
                />
                <rect
                  x={x + 12}
                  y={y + 12}
                  width={CELL - 48}
                  height={CELL - 48}
                  rx={4}
                  fill="#0f172a"
                  stroke="#475569"
                  strokeWidth={1.5}
                />
              </g>
            );
          }

          if (tile.kind === 'emitter') {
            const hex = COLOR_HEX[tile.color] ?? '#22d3ee';
            const angle = dirAngleDeg(tile.dir);
            return (
              <g
                key={`tile-${idx}`}
                transform={`translate(${cx} ${cy}) rotate(${angle})`}
                pointerEvents="none"
              >
                <circle r={27} fill="#0f172a" stroke={hex} strokeWidth={2.5} />
                <polygon points="10,-12 31,-6 31,6 10,12" fill="#1e293b" stroke={hex} strokeWidth={2} />
                <circle r={12} fill={hex} fillOpacity={0.9} />
                <circle r={5} fill="#ffffff" />
              </g>
            );
          }

          if (tile.kind === 'receiver') {
            const targetHex = COLOR_HEX[tile.target] ?? '#f8fafc';
            const received = beams?.received ?? 0;
            const isMatched = received === tile.target;
            const isWrong = received > 0 && !isMatched;
            const channels = getChannelColors(tile.target);
            const shortLabel = COLOR_SHORT[tile.target] ?? '';

            return (
              <g
                key={`tile-${idx}`}
                transform={`translate(${cx} ${cy})`}
                pointerEvents="none"
              >
                {isMatched && (
                  <circle
                    r={33}
                    fill={targetHex}
                    fillOpacity={0.22}
                    className="prism-pulse"
                  />
                )}
                {isWrong && (
                  <circle
                    r={28}
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                  />
                )}
                {/* Outer faceted ring */}
                <polygon
                  points="0,-24 21,-10 21,10 0,24 -21,10 -21,-10"
                  fill={isMatched ? targetHex : '#0f172a'}
                  fillOpacity={isMatched ? 0.35 : 0.95}
                  stroke={targetHex}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                />
                {/* Component channel pips for clear colorblind readability */}
                {channels.map((ch, cIdx) => {
                  const spread = (cIdx - (channels.length - 1) / 2) * 10;
                  return (
                    <circle
                      key={`pip-${cIdx}`}
                      cx={spread}
                      cy={-11}
                      r={2.8}
                      fill={ch}
                      stroke="#070913"
                      strokeWidth={0.9}
                    />
                  );
                })}
                {/* Inner diamond */}
                <polygon
                  points="0,-7 9,3 0,13 -9,3"
                  fill={isMatched ? '#ffffff' : targetHex}
                  fillOpacity={isMatched ? 0.95 : 0.38}
                  stroke={targetHex}
                  strokeWidth={1.5}
                />
                <text
                  y={38}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fill={isMatched ? '#f8fafc' : '#cbd5e1'}
                  letterSpacing="0.04em"
                >
                  {isMatched ? `✓ ${COLOR_NAME[tile.target]}` : shortLabel}
                </text>
              </g>
            );
          }

          if (tile.kind === 'mirror') {
            const angle = tile.rot === 0 ? -45 : 45;
            const active =
              beams &&
              (beams.outEdges[0] | beams.outEdges[1] | beams.outEdges[2] | beams.outEdges[3]) > 0;
            return (
              <g
                key={`tile-${idx}`}
                transform={`translate(${cx} ${cy}) rotate(${angle})`}
                pointerEvents="none"
              >
                <rect
                  x={-31}
                  y={-5.5}
                  width={62}
                  height={11}
                  rx={5.5}
                  fill="#0f172a"
                  stroke={active ? '#7dd3fc' : '#64748b'}
                  strokeWidth={2}
                />
                <line
                  x1={-25}
                  y1={0}
                  x2={25}
                  y2={0}
                  stroke={active ? '#f8fafc' : '#cbd5e1'}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                />
              </g>
            );
          }

          if (tile.kind === 'splitter') {
            const angle = tile.rot === 0 ? -45 : 45;
            const active =
              beams &&
              (beams.outEdges[0] | beams.outEdges[1] | beams.outEdges[2] | beams.outEdges[3]) > 0;
            return (
              <g
                key={`tile-${idx}`}
                transform={`translate(${cx} ${cy})`}
                pointerEvents="none"
              >
                {/* '+' crosshair housing */}
                <line x1={-24} y1={0} x2={24} y2={0} stroke="#475569" strokeWidth={2} strokeDasharray="3 3" />
                <line x1={0} y1={-24} x2={0} y2={24} stroke="#475569" strokeWidth={2} strokeDasharray="3 3" />
                <circle r={17} fill="#0f172a" fillOpacity={0.7} stroke={active ? '#38bdf8' : '#64748b'} strokeWidth={2} />
                {/* Dichroic semi-mirror blade */}
                <g transform={`rotate(${angle})`}>
                  <line
                    x1={-25}
                    y1={0}
                    x2={25}
                    y2={0}
                    stroke={active ? '#a78bfa' : '#94a3b8'}
                    strokeWidth={4.5}
                    strokeLinecap="round"
                    strokeDasharray="7 3"
                  />
                </g>
                <circle r={4} fill={active ? '#f8fafc' : '#94a3b8'} />
              </g>
            );
          }

          if (tile.kind === 'bend') {
            // rot=0 opens N(0) & E(1) -> apex points SW, open quadrant is NE!
            // Base geometry drawn for rot=0 (N & E open):
            // Corner channel goes from (0,-34) to (0,0) to (34,0); opaque shield covers SW hypotenuse.
            const angle = tile.rot * 90;
            const active =
              beams &&
              (beams.outEdges[0] | beams.outEdges[1] | beams.outEdges[2] | beams.outEdges[3]) > 0;
            return (
              <g
                key={`tile-${idx}`}
                transform={`translate(${cx} ${cy}) rotate(${angle})`}
                pointerEvents="none"
              >
                {/* Opaque SW prism shield hugging closed faces without overlapping the NE optical channel */}
                <polygon
                  points="-28,-16 -28,28 16,28 16,16 -16,16 -16,-16"
                  fill="#1e293b"
                  stroke={active ? '#38bdf8' : '#64748b'}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
                {/* Reflective inner glass channel */}
                <path
                  d="M 0,-30 L 0,0 L 30,0"
                  fill="none"
                  stroke={active ? '#e0f2fe' : '#94a3b8'}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx={0} cy={0} r={4.5} fill={active ? '#38bdf8' : '#64748b'} />
              </g>
            );
          }

          if (tile.kind === 'combiner') {
            // Base geometry points East (dir = 1); rotate by dirAngleDeg(tile.rot)
            const angle = dirAngleDeg(tile.rot);
            const outMask = beams?.outEdges[tile.rot] ?? 0;
            const outHex = outMask > 0 ? (COLOR_HEX[outMask] ?? '#34d399') : '#94a3b8';
            return (
              <g
                key={`tile-${idx}`}
                transform={`translate(${cx} ${cy}) rotate(${angle})`}
                pointerEvents="none"
              >
                <polygon
                  points="-22,-26 28,0 -22,26 -10,0"
                  fill="#111c36"
                  stroke={outHex}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                />
                <circle cx={2} cy={0} r={7.5} fill={outHex} fillOpacity={outMask > 0 ? 0.95 : 0.45} />
                <polygon points="18,-5 30,0 18,5" fill={outHex} />
              </g>
            );
          }

          return null;
        })}
      </svg>
    </div>
  );
};
