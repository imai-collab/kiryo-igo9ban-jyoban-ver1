import type {
  BoardState,
  CoachApiResponse,
  CoachFeedback,
  GamePhase,
  JosekiLesson,
  Point,
} from '../types/go.ts';
import {
  BOARD_SIZE,
  describeShapeRelation,
  getBoardRegion,
  getCornerOccupancy,
  getEdgeLine,
  pointToCoord,
} from './goEngine.ts';

/** Determines current game phase from move count and joseki completion (faster on 9x9) */
export function detectGamePhase(
  state: BoardState,
  activeLesson?: JosekiLesson | null,
): GamePhase {
  if (activeLesson) {
    const step = activeLesson.steps[state.moveCount - 1];
    if (step) return step.phase;
    if (state.moveCount >= activeLesson.steps.length) return '中盤への展開';
  }
  if (state.moveCount <= 3) return '布石';
  if (state.moveCount <= 7) return '定石';
  return '中盤への展開';
}

/** Suggests unplayed big points (要所) on 9x9 using board occupancy (Tengen & 4-4 quadrants first) */
export function suggestBigPoints(state: BoardState): string[] {
  const candidates: string[] = [];

  // On 9x9, Tengen (E5) is one of the strongest opening points
  if (state.grid[4][4] === null && state.moveCount <= 6) {
    candidates.push('E5');
  }

  const corners = getCornerOccupancy(state.grid);
  if (corners.topRight === 0) candidates.push('F6');
  if (corners.topLeft === 0) candidates.push('D6');
  if (corners.bottomRight === 0) candidates.push('F4');
  if (corners.bottomLeft === 0) candidates.push('D4');

  if (candidates.length === 0) {
    // All quadrants occupied -> suggest open side midpoints (3rd line)
    const sidePoints: Array<{ coord: string; x: number; y: number }> = [
      { coord: 'G5', x: 6, y: 4 },
      { coord: 'C5', x: 2, y: 4 },
      { coord: 'E7', x: 4, y: 2 },
      { coord: 'E3', x: 4, y: 6 },
    ];
    for (const sp of sidePoints) {
      if (state.grid[sp.y][sp.x] === null) {
        let nearby = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = sp.x + dx;
            const ny = sp.y + dy;
            if (nx >= 0 && nx < BOARD_SIZE && ny >= 0 && ny < BOARD_SIZE && state.grid[ny][nx] !== null) {
              nearby++;
            }
          }
        }
        if (nearby === 0) candidates.push(sp.coord);
      }
    }
  }

  return candidates.slice(0, 3);
}

/** Generates immediate rule-based coach feedback for the latest user move on 9x9 */
export function evaluateMoveFeedback(
  state: BoardState,
  lastPoint: Point | null,
  activeLesson?: JosekiLesson | null,
): CoachFeedback {
  const phase = detectGamePhase(state, activeLesson);
  const bigPoints = suggestBigPoints(state);

  if (!lastPoint) {
    return {
      phase,
      headline:
        state.moveCount === 0
          ? '9路盤では天元（E5）や4-4（F6・D6・F4・D4）が王道の初手です。'
          : 'パスが選ばれました。盤上の広い場所を確認してみましょう。',
      priorityCheck: '9路盤では中央（天元）がそのまま全方向とつながる一等地の要所になります。',
      shapeCheck: '石同士の間隔は「一間トビ」「コスミ」「小ゲイマ」が基本の好形です。',
      nextStepHint:
        bigPoints.length > 0
          ? `次のおすすめ要所候補：${bigPoints.join('・')}`
          : '切り離されないように、一間トビやコスミで石の連絡を意識して打ちましょう。',
    };
  }

  const lastColor = state.history[state.history.length - 1]?.color ?? 'B';
  const coord = pointToCoord(lastPoint);
  const region = getBoardRegion(lastPoint);
  const line = getEdgeLine(lastPoint);
  const shapeInfo = describeShapeRelation(state.grid, lastPoint, lastColor);
  const corners = getCornerOccupancy(state.grid);
  const emptyCorners = [
    corners.topRight === 0 ? 'F6' : null,
    corners.topLeft === 0 ? 'D6' : null,
    corners.bottomRight === 0 ? 'F4' : null,
    corners.bottomLeft === 0 ? 'D4' : null,
  ].filter((c): c is string => c !== null);

  let priorityCheck = '';
  if (coord === 'E5') {
    priorityCheck = '天元（E5）への着手です。9路盤では盤面全体に影響し、隅にも辺にも素早く対応できる最有力の一手です。';
  } else if (region === '隅' && line <= 2 && state.moveCount <= 6) {
    priorityCheck = `${coord}は${line}線（かなり低い位置）です。9路盤の序盤は3線・4線・天元から打つ方が効率的です。`;
  } else if (region === '辺' && line <= 2 && state.moveCount <= 6) {
    priorityCheck = `${coord}は辺の${line}線で低めです。9路盤はすぐ中央の戦いが始まるため、3〜4線が基本です。`;
  } else if (region === '隅') {
    priorityCheck = `隅方面の${line}線への着手です。${line === 4 ? '4-4は中央と隅を両立できる好バランス' : line === 3 ? '3線は実利（地）をまとめやすい位置' : 'しっかりした位置'}です。`;
  } else if (region === '中央') {
    priorityCheck = '中央付近への着手です。9路盤では中央を制した側が主導権を握りやすく、自然な方向です。';
  } else {
    priorityCheck = `辺の${line}線への着手です。${emptyCorners.length > 0 ? `空いている方面（${emptyCorners[0]}など）や中央とのバランスも意識しましょう。` : '全体の石が切られないよう連携しましょう。'}`;
  }

  const shapeCheck =
    shapeInfo.distance === null
      ? 'この方面の最初の石です。ここから周囲へコスミ・一間トビで形を整えていけます。'
      : `近くの味方の石との関係は「${shapeInfo.shape}」です。`;

  const nextStepHint =
    bigPoints.length > 0
      ? `局所が落ち着いたら、盤上の要所候補（${bigPoints.join('・')}）へ目を向けてみましょう。`
      : '9路盤は1手の価値が大きいので、弱い石を放っておかず一間トビやコスミで連絡を保ちましょう。';

  const headline =
    coord === 'E5'
      ? 'E5（天元）：9路盤で最も影響力の大きい中央の要所'
      : line <= 2 && state.moveCount <= 6
        ? `${coord}（${line}線）は少し低め。序盤は3〜4線や天元が有力です。`
        : `${coord}（${region}・${line}線）：${shapeInfo.shape.split('（')[0]}`;

  return {
    phase,
    headline,
    priorityCheck,
    shapeCheck,
    nextStepHint,
    moveCoord: coord,
  };
}

/** Rule-based fallback response matching CoachApiResponse shape */
export function buildFallbackCoachAdvice(
  state: BoardState,
  activeLesson: JosekiLesson | null,
  fallbackReason?: 'missing_key' | 'upstream_error',
): CoachApiResponse {
  const phase = detectGamePhase(state, activeLesson);
  const nextStep = activeLesson ? activeLesson.steps[state.moveCount] : undefined;
  const bigPoints = suggestBigPoints(state);
  const lastMove = state.history[state.history.length - 1];
  const lastFeedback = evaluateMoveFeedback(state, lastMove?.point ?? null, activeLesson);

  if (nextStep) {
    return {
      source: 'fallback',
      fallbackReason,
      phase: nextStep.phase,
      headline: `次は「${nextStep.shapeName}」の考え方です`,
      reasoning: nextStep.purpose,
      priorityAdvice: lastFeedback.priorityCheck,
      shapeAdvice: `${nextStep.merit} 一方で、${nextStep.demerit}`,
      bigPointAdvice: nextStep.bigPointHint ?? (bigPoints.length > 0 ? `他の要所候補：${bigPoints.join('・')}` : '局所が落ち着いたら中央や広い方面へ展開しましょう。'),
      suggestedCoords: [nextStep.coord, ...bigPoints.filter((c) => c !== nextStep.coord)].slice(0, 2),
    };
  }

  const nextColorLabel = state.turn === 'B' ? '黒番' : '白番';
  return {
    source: 'fallback',
    fallbackReason,
    phase,
    headline: `${nextColorLabel}：${bigPoints.length > 0 ? '天元・広い方面の要所を意識' : '石の連絡と中央の主導権'}`,
    reasoning:
      bigPoints.length > 0
        ? `9路盤は盤面がコンパクトなので、まだ空いている要所（${bigPoints.join('・')}）を押さえることで全体を有利に進められます。`
        : '各所に石が並び始めました。切られないよう「コスミ」や「一間トビ」で軽やかに連絡しながら、地の境目を意識しましょう。',
    priorityAdvice: lastFeedback.priorityCheck,
    shapeAdvice: lastFeedback.shapeCheck,
    bigPointAdvice:
      bigPoints.length > 0
        ? `おすすめ候補：${bigPoints.join('・')}（天元・3〜4線の要所）`
        : '無理に相手の石へくっつけるツケより、少しゆとりを持った「トビ」や「コスミ」が形崩れを防ぎます。',
    suggestedCoords: bigPoints,
  };
}

