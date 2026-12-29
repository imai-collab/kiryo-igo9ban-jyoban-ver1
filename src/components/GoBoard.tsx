import React, { useMemo, useState } from 'react';
import {
  BOARD_SIZE,
  COL_LABELS,
  STAR_POINTS,
  coordToPoint,
  pointToCoord,
  samePoint,
} from '../lib/goEngine.ts';
import type {
  AppMode,
  BoardState,
  JosekiBranchStone,
  MoveGrade,
  Point,
  QuizCandidate,
} from '../types/go.ts';

interface GoBoardProps {
  board: BoardState;
  mode: AppMode;
  showCoords: boolean;
  showMoveNumbers: boolean;
  showHints: boolean;
  showBranches: boolean;
  /** Upcoming main-line guide move (used when mode === 'guide') */
  guideNextMove?: { coord: string; color: 'B' | 'W'; shapeName: string } | null;
  /** Current quiz candidates (used when mode === 'quiz') */
  quizCandidates?: QuizCandidate[];
  /** Whether the user has already answered the current quiz question */
  quizAnswered?: boolean;
  /** Selected candidate coordinate if user answered */
  selectedCandidateCoord?: string | null;
  /** Optional branch variation stones to overlay when showBranches is true */
  branchStones?: JosekiBranchStone[];
  /** Extra coordinates highlighted by the AI/rule coach */
  coachCoords?: string[];
  onPlayPoint: (point: Point) => void;
  disabled?: boolean;
}

const WOOD_TEXTURE_URL = '/src/assets/images/kaya_wood_texture_1798455454201.jpg';

const CELL_SIZE = 56;
const BOARD_PADDING = 34; // Outer margin between edge lines and wood frame
const COORD_MARGIN = 26;  // Space for A-J / 1-9 labels when enabled

function gradeStyle(grade: MoveGrade): { stroke: string; fill: string; text: string; badge: string } {
  if (grade === 'best') {
    return {
      stroke: '#2E6F4E',
      fill: 'rgba(46, 111, 78, 0.22)',
      text: '#FFFFFF',
      badge: '★',
    };
  }
  if (grade === 'good') {
    return {
      stroke: '#2B4C6F',
      fill: 'rgba(43, 76, 111, 0.22)',
      text: '#FFFFFF',
      badge: '○',
    };
  }
  return {
    stroke: '#B83B2E',
    fill: 'rgba(184, 59, 46, 0.22)',
    text: '#FFFFFF',
    badge: '×',
  };
}

export const GoBoard: React.FC<GoBoardProps> = ({
  board,
  mode,
  showCoords,
  showMoveNumbers,
  showHints,
  showBranches,
  guideNextMove,
  quizCandidates,
  quizAnswered = false,
  selectedCandidateCoord = null,
  branchStones = [],
  coachCoords = [],
  onPlayPoint,
  disabled = false,
}) => {
  const [hoverPoint, setHoverPoint] = useState<Point | null>(null);
  const [textureFailed, setTextureFailed] = useState(false);

  const gridSpan = (BOARD_SIZE - 1) * CELL_SIZE;
  const edgePad = BOARD_PADDING + (showCoords ? COORD_MARGIN : 0);
  const viewBoxSize = gridSpan + edgePad * 2;

  const toSvgCoord = (index: number) => edgePad + index * CELL_SIZE;

  const branchMap = useMemo(() => {
    const map = new Map<string, JosekiBranchStone>();
    if (showBranches && branchStones) {
      for (const s of branchStones) {
        map.set(s.coord.toUpperCase(), s);
      }
    }
    return map;
  }, [showBranches, branchStones]);

  const coachCoordSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of coachCoords) {
      set.add(c.toUpperCase());
    }
    return set;
  }, [coachCoords]);

  const guideNextPoint = useMemo(() => {
    if (mode !== 'guide' || !showHints || !guideNextMove) return null;
    return coordToPoint(guideNextMove.coord);
  }, [mode, showHints, guideNextMove]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (disabled) {
      setHoverPoint(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = viewBoxSize / rect.width;
    const scaleY = viewBoxSize / rect.height;
    const svgX = (e.clientX - rect.left) * scaleX;
    const svgY = (e.clientY - rect.top) * scaleY;
    const gx = Math.round((svgX - edgePad) / CELL_SIZE);
    const gy = Math.round((svgY - edgePad) / CELL_SIZE);
    if (gx >= 0 && gx < BOARD_SIZE && gy >= 0 && gy < BOARD_SIZE) {
      setHoverPoint({ x: gx, y: gy });
    } else {
      setHoverPoint(null);
    }
  };

  const handlePointerLeave = () => setHoverPoint(null);

  const handleBoardClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = viewBoxSize / rect.width;
    const scaleY = viewBoxSize / rect.height;
    const svgX = (e.clientX - rect.left) * scaleX;
    const svgY = (e.clientY - rect.top) * scaleY;
    const gx = Math.round((svgX - edgePad) / CELL_SIZE);
    const gy = Math.round((svgY - edgePad) / CELL_SIZE);
    if (gx >= 0 && gx < BOARD_SIZE && gy >= 0 && gy < BOARD_SIZE) {
      onPlayPoint({ x: gx, y: gy });
    }
  };

  const stoneRadius = CELL_SIZE * 0.465;

  return (
    <div
      className="relative mx-auto w-full select-none overflow-hidden rounded-[6px] border border-[#8E6F47]/45 shadow-[0_14px_32px_-12px_rgba(38,28,15,0.28),0_2px_6px_rgba(38,28,15,0.12)]"
      style={{
        aspectRatio: '1 / 1',
        background: textureFailed
          ? 'linear-gradient(135deg, #E2B874 0%, #D3A359 48%, #C99649 100%)'
          : '#D8A960',
      }}
    >
      {/* Kaya wood grain image background with zero-broken-image fallback */}
      {!textureFailed && (
        <img
          src={WOOD_TEXTURE_URL}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setTextureFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-95"
        />
      )}
      {/* Subtle warm sheen & vignette for tactile realism */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_25%_20%,rgba(255,248,225,0.22),transparent_60%),radial-gradient(ellipse_at_80%_90%,rgba(92,58,18,0.18),transparent_65%)]"
      />

      <svg
        viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
        className={`relative z-10 h-full w-full touch-manipulation ${disabled ? 'cursor-default' : 'cursor-pointer'}`}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleBoardClick}
        role="img"
        aria-label={`9路囲碁盤。現在${board.moveCount}手目。`}
      >
        <defs>
          {/* Black slate stone (Nachi-guro) */}
          <radialGradient id="stone-black" cx="35%" cy="30%" r="65%">
            <stop offset="0%" stopColor="#565451" />
            <stop offset="32%" stopColor="#262422" />
            <stop offset="100%" stopColor="#0E0D0C" />
          </radialGradient>

          {/* White clam-shell stone (Hamaguri) */}
          <radialGradient id="stone-white" cx="34%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#F5F3EE" />
            <stop offset="88%" stopColor="#DDD7CB" />
            <stop offset="100%" stopColor="#C3BAA9" />
          </radialGradient>

          {/* Soft grounded drop shadow for stones */}
          <filter id="stone-shadow" x="-25%" y="-25%" width="160%" height="160%">
            <feDropShadow dx="1.2" dy="2.1" stdDeviation="1.4" floodColor="#1A1208" floodOpacity="0.42" />
          </filter>
        </defs>

        {/* Grid lines */}
        <g stroke="#2C2217" strokeOpacity="0.86">
          {Array.from({ length: BOARD_SIZE }).map((_, i) => {
            const pos = toSvgCoord(i);
            const isEdge = i === 0 || i === BOARD_SIZE - 1;
            const sw = isEdge ? 1.8 : 1.05;
            return (
              <React.Fragment key={i}>
                <line x1={edgePad} y1={pos} x2={edgePad + gridSpan} y2={pos} strokeWidth={sw} />
                <line x1={pos} y1={edgePad} x2={pos} y2={edgePad + gridSpan} strokeWidth={sw} />
              </React.Fragment>
            );
          })}
        </g>

        {/* Coordinate labels (A-J skipping I, 1-9) */}
        {showCoords && (
          <g
            fill="#3B2D1C"
            fillOpacity="0.88"
            fontFamily="IBM Plex Mono, ui-monospace, monospace"
            fontSize="12.5"
            fontWeight="600"
            textAnchor="middle"
            dominantBaseline="central"
          >
            {COL_LABELS.map((col, idx) => {
              const x = toSvgCoord(idx);
              return (
                <React.Fragment key={`col-${col}`}>
                  <text x={x} y={edgePad - 25}>
                    {col}
                  </text>
                  <text x={x} y={edgePad + gridSpan + 25}>
                    {col}
                  </text>
                </React.Fragment>
              );
            })}
            {Array.from({ length: BOARD_SIZE }).map((_, idx) => {
              const rowLabel = BOARD_SIZE - idx;
              const y = toSvgCoord(idx);
              return (
                <React.Fragment key={`row-${rowLabel}`}>
                  <text x={edgePad - 26} y={y}>
                    {rowLabel}
                  </text>
                  <text x={edgePad + gridSpan + 26} y={y}>
                    {rowLabel}
                  </text>
                </React.Fragment>
              );
            })}
          </g>
        )}

        {/* 5 Star points (hoshi) */}
        <g fill="#231A10">
          {STAR_POINTS.map((sp) => (
            <circle
              key={`star-${sp.x}-${sp.y}`}
              cx={toSvgCoord(sp.x)}
              cy={toSvgCoord(sp.y)}
              r="4.4"
            />
          ))}
        </g>

        {/* Coach suggested coordinates highlight */}
        {Array.from(coachCoordSet).map((coord) => {
          const pt = coordToPoint(coord);
          if (!pt || board.grid[pt.y][pt.x] !== null) return null;
          const cx = toSvgCoord(pt.x);
          const cy = toSvgCoord(pt.y);
          return (
            <g key={`coach-${coord}`} className="pointer-events-none">
              <circle
                cx={cx}
                cy={cy}
                r={stoneRadius * 0.92}
                fill="rgba(43, 76, 111, 0.16)"
                stroke="#2B4C6F"
                strokeWidth="2"
                strokeDasharray="4 2"
              />
              <circle cx={cx} cy={cy} r={3.5} fill="#2B4C6F" />
            </g>
          );
        })}

        {/* Guide next move overlay */}
        {guideNextPoint && board.grid[guideNextPoint.y][guideNextPoint.x] === null && (
          <g className="pointer-events-none">
            <circle
              cx={toSvgCoord(guideNextPoint.x)}
              cy={toSvgCoord(guideNextPoint.y)}
              r={stoneRadius * 0.9}
              fill="rgba(46, 111, 78, 0.22)"
              stroke="#2E6F4E"
              strokeWidth="2.2"
            />
            <text
              x={toSvgCoord(guideNextPoint.x)}
              y={toSvgCoord(guideNextPoint.y) + 0.5}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="14"
              fontWeight="700"
              fill="#1E4D36"
            >
              ★
            </text>
          </g>
        )}

        {/* Branch variation reference stones (参考図) */}
        {showBranches &&
          Array.from(branchMap.values()).map((bs) => {
            const pt = coordToPoint(bs.coord);
            if (!pt || board.grid[pt.y][pt.x] !== null) return null;
            const cx = toSvgCoord(pt.x);
            const cy = toSvgCoord(pt.y);
            const isBlack = bs.color === 'B';
            return (
              <g key={`branch-${bs.coord}`} className="pointer-events-none">
                <circle
                  cx={cx}
                  cy={cy}
                  r={stoneRadius * 0.88}
                  fill={isBlack ? 'rgba(30, 28, 26, 0.58)' : 'rgba(255, 253, 248, 0.78)'}
                  stroke={isBlack ? '#1E1C1A' : '#574E42'}
                  strokeWidth="1.6"
                  strokeDasharray="3 2"
                />
                <text
                  x={cx}
                  y={cy + 0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="12"
                  fontWeight="700"
                  fill={isBlack ? '#FFFFFF' : '#1E1C1A'}
                >
                  {bs.label}
                </text>
              </g>
            );
          })}

        {/* Quiz candidate overlays */}
        {mode === 'quiz' &&
          quizCandidates &&
          (showHints || quizAnswered) &&
          quizCandidates.map((cand) => {
            const pt = coordToPoint(cand.coord);
            if (!pt || board.grid[pt.y][pt.x] !== null) return null;
            const cx = toSvgCoord(pt.x);
            const cy = toSvgCoord(pt.y);
            const isSelected = selectedCandidateCoord?.toUpperCase() === cand.coord.toUpperCase();

            if (!quizAnswered) {
              // Neutral hint ring before answer (doesn't spoil the best move)
              return (
                <g key={`cand-pre-${cand.coord}`} className="pointer-events-none">
                  <circle
                    cx={cx}
                    cy={cy}
                    r={stoneRadius * 0.86}
                    fill="rgba(43, 76, 111, 0.16)"
                    stroke="#2B4C6F"
                    strokeWidth="2"
                  />
                  <circle cx={cx} cy={cy} r={4} fill="#2B4C6F" />
                </g>
              );
            }

            const style = gradeStyle(cand.grade);
            return (
              <g key={`cand-post-${cand.coord}`} className="pointer-events-none">
                <circle
                  cx={cx}
                  cy={cy}
                  r={stoneRadius * 0.92}
                  fill={style.stroke}
                  fillOpacity={isSelected ? 0.96 : 0.82}
                  stroke="#FFFFFF"
                  strokeWidth={isSelected ? 2.4 : 1.5}
                />
                <text
                  x={cx}
                  y={cy + 0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="13.5"
                  fontWeight="700"
                  fill={style.text}
                >
                  {style.badge}
                </text>
              </g>
            );
          })}

        {/* Simple ko marker */}
        {board.koPoint && board.grid[board.koPoint.y][board.koPoint.x] === null && (
          <rect
            x={toSvgCoord(board.koPoint.x) - 6}
            y={toSvgCoord(board.koPoint.y) - 6}
            width="12"
            height="12"
            fill="none"
            stroke="#B83B2E"
            strokeWidth="2"
            className="pointer-events-none"
          />
        )}

        {/* Placed stones */}
        <g>
          {board.grid.map((row, y) =>
            row.map((cell, x) => {
              if (!cell) return null;
              const cx = toSvgCoord(x);
              const cy = toSvgCoord(y);
              const isLast = samePoint(board.lastMove, { x, y });
              const moveNum = board.moveNumbers[y][x];
              const isBlack = cell === 'B';

              return (
                <g key={`stone-${x}-${y}-${moveNum ?? 0}`} className={isLast ? 'stone-enter' : ''}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={stoneRadius}
                    fill={isBlack ? 'url(#stone-black)' : 'url(#stone-white)'}
                    stroke={isBlack ? '#0E0D0C' : '#9C9282'}
                    strokeWidth={isBlack ? 0.4 : 0.7}
                    filter="url(#stone-shadow)"
                  />

                  {/* Last-move indicator ring or center marker */}
                  {showMoveNumbers && moveNum !== null ? (
                    <>
                      {isLast && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={stoneRadius - 2}
                          fill="none"
                          stroke="#C84638"
                          strokeWidth="1.9"
                        />
                      )}
                      <text
                        x={cx}
                        y={cy + 0.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontFamily="IBM Plex Mono, ui-monospace, monospace"
                        fontSize={moveNum >= 100 ? '13.5' : moveNum >= 10 ? '16' : '18'}
                        fontWeight="600"
                        fill={isBlack ? '#F8F6F1' : '#1E1C1A'}
                        className="pointer-events-none"
                      >
                        {moveNum}
                      </text>
                    </>
                  ) : (
                    isLast && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.34}
                        fill="none"
                        stroke={isBlack ? '#F2ECE1' : '#B83B2E'}
                        strokeWidth="2.1"
                        className="pointer-events-none"
                      />
                    )
                  )}
                </g>
              );
            }),
          )}
        </g>

        {/* Interactive hover ghost stone */}
        {hoverPoint &&
          !disabled &&
          board.grid[hoverPoint.y][hoverPoint.x] === null &&
          !(board.koPoint && samePoint(board.koPoint, hoverPoint)) && (
            <g className="pointer-events-none">
              <circle
                cx={toSvgCoord(hoverPoint.x)}
                cy={toSvgCoord(hoverPoint.y)}
                r={stoneRadius * 0.94}
                fill={board.turn === 'B' ? 'rgba(20, 19, 17, 0.42)' : 'rgba(255, 253, 248, 0.62)'}
                stroke={board.turn === 'B' ? 'rgba(20, 19, 17, 0.65)' : 'rgba(110, 100, 86, 0.65)'}
                strokeWidth="1"
              />
              {showCoords && (
                <text
                  x={toSvgCoord(hoverPoint.x)}
                  y={toSvgCoord(hoverPoint.y) + 0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily="IBM Plex Mono, ui-monospace, monospace"
                  fontSize="11"
                  fontWeight="600"
                  fill={board.turn === 'B' ? '#FFFFFF' : '#1E1C1A'}
                >
                  {pointToCoord(hoverPoint)}
                </text>
              )}
            </g>
          )}
      </svg>
    </div>
  );
};
