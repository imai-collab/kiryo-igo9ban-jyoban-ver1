import type { BoardState, IntersectionState, Point, StoneColor } from '../types/go.ts';

export const BOARD_SIZE = 9;

/** Standard Go column labels for 9x9 (skipping 'I') */
export const COL_LABELS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J',
] as const;

/** Standard 5 star points (hoshi) on a 9x9 board */
export const STAR_POINTS: Point[] = [
  { x: 2, y: 2 },  // C7
  { x: 6, y: 2 },  // G7
  { x: 4, y: 4 },  // E5 (天元)
  { x: 2, y: 6 },  // C3
  { x: 6, y: 6 },  // G3
];

export function opponentOf(color: StoneColor): StoneColor {
  return color === 'B' ? 'W' : 'B';
}

export function pointToCoord(point: Point): string {
  const col = COL_LABELS[point.x];
  const row = BOARD_SIZE - point.y;
  return `${col}${row}`;
}

export function coordToPoint(coord: string): Point | null {
  const trimmed = coord.trim().toUpperCase();
  if (trimmed.length < 2 || trimmed.length > 3) return null;
  const colChar = trimmed[0];
  const x = COL_LABELS.indexOf(colChar as (typeof COL_LABELS)[number]);
  const rowNum = Number.parseInt(trimmed.slice(1), 10);
  if (x === -1 || Number.isNaN(rowNum) || rowNum < 1 || rowNum > BOARD_SIZE) {
    return null;
  }
  return { x, y: BOARD_SIZE - rowNum };
}

export function samePoint(a: Point | null, b: Point | null): boolean {
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y;
}

export function createEmptyGrid(): IntersectionState[][] {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from<IntersectionState>({ length: BOARD_SIZE }).fill(null),
  );
}

export function createEmptyMoveNumbers(): (number | null)[][] {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from<number | null>({ length: BOARD_SIZE }).fill(null),
  );
}

export function cloneGrid(grid: IntersectionState[][]): IntersectionState[][] {
  return grid.map((row) => row.slice());
}

export function cloneMoveNumbers(nums: (number | null)[][]): (number | null)[][] {
  return nums.map((row) => row.slice());
}

export function hashGrid(grid: IntersectionState[][]): string {
  let out = '';
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const c = grid[y][x];
      out += c === 'B' ? 'B' : c === 'W' ? 'W' : '.';
    }
  }
  return out;
}

export function createInitialBoardState(): BoardState {
  return {
    grid: createEmptyGrid(),
    turn: 'B',
    captures: { B: 0, W: 0 },
    moveCount: 0,
    lastMove: null,
    koPoint: null,
    previousBoardHash: null,
    history: [],
    moveNumbers: createEmptyMoveNumbers(),
    consecutivePasses: 0,
  };
}

function getNeighbors(x: number, y: number): Point[] {
  const result: Point[] = [];
  if (x > 0) result.push({ x: x - 1, y });
  if (x < BOARD_SIZE - 1) result.push({ x: x + 1, y });
  if (y > 0) result.push({ x, y: y - 1 });
  if (y < BOARD_SIZE - 1) result.push({ x, y: y + 1 });
  return result;
}

/** Collects connected group stones and their liberty count */
export function getGroupInfo(
  grid: IntersectionState[][],
  startX: number,
  startY: number,
): { stones: Point[]; liberties: Set<string>; libertyCount: number } {
  const color = grid[startY][startX];
  if (!color) {
    return { stones: [], liberties: new Set(), libertyCount: 0 };
  }

  const visited = new Set<string>();
  const liberties = new Set<string>();
  const stones: Point[] = [];
  const stack: Point[] = [{ x: startX, y: startY }];
  visited.add(`${startX},${startY}`);

  while (stack.length > 0) {
    const curr = stack.pop()!;
    stones.push(curr);

    for (const n of getNeighbors(curr.x, curr.y)) {
      const key = `${n.x},${n.y}`;
      const cell = grid[n.y][n.x];
      if (cell === null) {
        liberties.add(key);
      } else if (cell === color && !visited.has(key)) {
        visited.add(key);
        stack.push(n);
      }
    }
  }

  return { stones, liberties, libertyCount: liberties.size };
}

export type PlayMoveResult =
  | { ok: true; state: BoardState; capturedPoints: Point[] }
  | { ok: false; reason: 'occupied' | 'suicide' | 'ko'; message: string };

/** Plays a stone with full basic Go rule checks (occupation, captures, suicide, simple ko) */
export function playMove(
  state: BoardState,
  point: Point,
  options?: { color?: StoneColor; note?: string },
): PlayMoveResult {
  const color = options?.color ?? state.turn;
  const { x, y } = point;

  if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) {
    return { ok: false, reason: 'occupied', message: '盤外には打てません。' };
  }

  if (state.grid[y][x] !== null) {
    return { ok: false, reason: 'occupied', message: 'すでに石が置かれている場所です。' };
  }

  if (state.koPoint && state.koPoint.x === x && state.koPoint.y === y) {
    return {
      ok: false,
      reason: 'ko',
      message: 'コウのルールにより、すぐに取り返すことはできません（1手別の場所へ打ってください）。',
    };
  }

  const nextGrid = cloneGrid(state.grid);
  const currentHash = hashGrid(state.grid);
  nextGrid[y][x] = color;

  const opp = opponentOf(color);
  const capturedPoints: Point[] = [];
  const checkedGroups = new Set<string>();

  for (const n of getNeighbors(x, y)) {
    const nKey = `${n.x},${n.y}`;
    if (nextGrid[n.y][n.x] === opp && !checkedGroups.has(nKey)) {
      const info = getGroupInfo(nextGrid, n.x, n.y);
      for (const s of info.stones) {
        checkedGroups.add(`${s.x},${s.y}`);
      }
      if (info.libertyCount === 0) {
        for (const s of info.stones) {
          nextGrid[s.y][s.x] = null;
          capturedPoints.push(s);
        }
      }
    }
  }

  const selfInfo = getGroupInfo(nextGrid, x, y);
  if (selfInfo.libertyCount === 0) {
    return {
      ok: false,
      reason: 'suicide',
      message: '自分の呼吸点（ダメ）がなくなる自殺手は打てません。',
    };
  }

  const nextHash = hashGrid(nextGrid);
  if (state.previousBoardHash && nextHash === state.previousBoardHash) {
    return {
      ok: false,
      reason: 'ko',
      message: 'コウ（同形反復）になるため打てません。先にコウダテが必要です。',
    };
  }

  // Detect simple ko point: single stone captured and placed stone now has 1 liberty
  let nextKoPoint: Point | null = null;
  if (capturedPoints.length === 1 && selfInfo.stones.length === 1 && selfInfo.libertyCount === 1) {
    nextKoPoint = capturedPoints[0];
  }

  const nextMoveNumbers = cloneMoveNumbers(state.moveNumbers);
  for (const cap of capturedPoints) {
    nextMoveNumbers[cap.y][cap.x] = null;
  }
  const nextMoveNumber = state.moveCount + 1;
  nextMoveNumbers[y][x] = nextMoveNumber;

  const nextCaptures = { ...state.captures };
  nextCaptures[color] += capturedPoints.length;

  const nextState: BoardState = {
    grid: nextGrid,
    turn: opponentOf(color),
    captures: nextCaptures,
    moveCount: nextMoveNumber,
    lastMove: { x, y },
    koPoint: nextKoPoint,
    previousBoardHash: currentHash,
    history: [
      ...state.history,
      {
        moveNumber: nextMoveNumber,
        color,
        coord: pointToCoord(point),
        point: { x, y },
        captured: capturedPoints.length,
        note: options?.note,
      },
    ],
    moveNumbers: nextMoveNumbers,
    consecutivePasses: 0,
  };

  return { ok: true, state: nextState, capturedPoints };
}

export function playPass(state: BoardState, note?: string): BoardState {
  const nextMoveNumber = state.moveCount + 1;
  return {
    ...state,
    grid: cloneGrid(state.grid),
    turn: opponentOf(state.turn),
    moveCount: nextMoveNumber,
    lastMove: null,
    koPoint: null,
    previousBoardHash: hashGrid(state.grid),
    history: [
      ...state.history,
      {
        moveNumber: nextMoveNumber,
        color: state.turn,
        coord: null,
        point: null,
        captured: 0,
        note: note ?? 'パス',
      },
    ],
    moveNumbers: cloneMoveNumbers(state.moveNumbers),
    consecutivePasses: state.consecutivePasses + 1,
  };
}

/** Replays a sequence of moves from an empty board up to `upToCount` (safe undo/rewind) */
export function replayMoves(
  moves: Array<{ color: StoneColor; coord: string | null; note?: string }>,
  upToCount?: number,
): BoardState {
  let state = createInitialBoardState();
  const limit = upToCount === undefined ? moves.length : Math.min(upToCount, moves.length);
  for (let i = 0; i < limit; i++) {
    const m = moves[i];
    if (!m.coord) {
      state = playPass(state, m.note);
      continue;
    }
    const pt = coordToPoint(m.coord);
    if (!pt) continue;
    const res = playMove(state, pt, { color: m.color, note: m.note });
    if (res.ok) {
      state = res.state;
    }
  }
  return state;
}

/** Computes line number (1..5) from the nearest board edge */
export function getEdgeLine(point: Point): number {
  const distX = Math.min(point.x, BOARD_SIZE - 1 - point.x) + 1;
  const distY = Math.min(point.y, BOARD_SIZE - 1 - point.y) + 1;
  return Math.min(distX, distY);
}

/** Classifies a 9x9 board intersection into corner / side / center region */
export function getBoardRegion(point: Point): '隅' | '辺' | '中央' {
  const distCenterX = Math.abs(point.x - 4);
  const distCenterY = Math.abs(point.y - 4);
  if (distCenterX + distCenterY <= 1) return '中央'; // E5 (天元) and adjacent cross points
  if (point.x === 4 || point.y === 4) return '辺';
  return '隅';
}

/** Measures geometric relationship from a stone to the nearest friendly stone */
export function describeShapeRelation(
  grid: IntersectionState[][],
  point: Point,
  color: StoneColor,
): { shape: string; distance: number | null; nearest: Point | null } {
  let bestDist = Infinity;
  let nearest: Point | null = null;
  let bestDx = 0;
  let bestDy = 0;

  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      if (x === point.x && y === point.y) continue;
      if (grid[y][x] !== color) continue;
      const dx = Math.abs(x - point.x);
      const dy = Math.abs(y - point.y);
      const dist = dx + dy;
      if (dist < bestDist) {
        bestDist = dist;
        nearest = { x, y };
        bestDx = Math.min(dx, dy);
        bestDy = Math.max(dx, dy);
      }
    }
  }

  if (!nearest) return { shape: '単独（大場への展開）', distance: null, nearest: null };
  if (bestDx === 0 && bestDy === 1) return { shape: 'ノビ・オサエ（密着）', distance: bestDist, nearest };
  if (bestDx === 1 && bestDy === 1) return { shape: 'コスミ（斜めの連絡）', distance: bestDist, nearest };
  if (bestDx === 0 && bestDy === 2) return { shape: '一間トビ（軽やかな間隔）', distance: bestDist, nearest };
  if (bestDx === 1 && bestDy === 2) return { shape: '小ゲイマ（バランス良い間隔）', distance: bestDist, nearest };
  if (bestDx === 0 && bestDy === 3) return { shape: '二間トビ・二間開き（安定の陣形）', distance: bestDist, nearest };
  if (bestDx === 1 && bestDy === 3) return { shape: '大ゲイマ（広めの連携）', distance: bestDist, nearest };
  if (bestDist <= 5) return { shape: '三間開き・連携圏内', distance: bestDist, nearest };
  return { shape: '新しい方面（大場）', distance: bestDist, nearest };
}

/** Counts how many stones are placed in each of the four corner quadrants */
export function getCornerOccupancy(grid: IntersectionState[][]): {
  topRight: number;
  topLeft: number;
  bottomRight: number;
  bottomLeft: number;
} {
  const countBox = (x0: number, x1: number, y0: number, y1: number) => {
    let n = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (grid[y][x] !== null) n++;
      }
    }
    return n;
  };
  return {
    topLeft: countBox(0, 3, 0, 3),
    topRight: countBox(5, 8, 0, 3),
    bottomLeft: countBox(0, 3, 5, 8),
    bottomRight: countBox(5, 8, 5, 8),
  };
}
