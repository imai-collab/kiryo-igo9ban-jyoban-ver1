import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  RotateCcw,
  SkipForward,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GoBoard } from './components/GoBoard.tsx';
import { CoachPanel } from './components/CoachPanel.tsx';
import {
  DEFAULT_LESSON_ID,
  JOSEKI_LESSONS,
  getLessonById,
  getLessonPlayerColor,
} from './data/josekiData.ts';
import {
  coordToPoint,
  createInitialBoardState,
  playMove,
  playPass,
  pointToCoord,
  replayMoves,
} from './lib/goEngine.ts';
import {
  buildFallbackCoachAdvice,
  detectGamePhase,
  evaluateMoveFeedback,
  suggestBigPoints,
} from './lib/coachEngine.ts';
import { playFeedbackTone, playStoneSound } from './lib/sound.ts';
import type {
  AppMode,
  BoardState,
  ClearMark,
  CoachApiResponse,
  Difficulty,
  JosekiLesson,
  Point,
  QuizCandidate,
} from './types/go.ts';

type DifficultyFilter = 'all' | Difficulty;
type ColorFilter = 'all' | 'B' | 'W';

const PREFS_KEY = 'goban_dojo_9x9_prefs_v1';

interface SavedPrefs {
  soundEnabled?: boolean;
  showCoords?: boolean;
  showMoveNumbers?: boolean;
  showHints?: boolean;
  showBranches?: boolean;
  completedIds?: string[];
  clearMarks?: Record<string, ClearMark>;
}

function loadPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedPrefs;
  } catch {
    return {};
  }
}

function loadInitialClearMarks(saved: SavedPrefs): Record<string, ClearMark> {
  if (saved.clearMarks && typeof saved.clearMarks === 'object') {
    return saved.clearMarks;
  }
  const migrated: Record<string, ClearMark> = {};
  if (Array.isArray(saved.completedIds)) {
    for (const id of saved.completedIds) {
      migrated[id] = '✓';
    }
  }
  return migrated;
}

function computeClearMark(usedHints: boolean, hadMistake: boolean): ClearMark {
  if (!usedHints) {
    return hadMistake ? '▲' : '⭕️';
  }
  return hadMistake ? '△' : '✓';
}

function getQuizStepIndices(lesson: JosekiLesson): number[] {
  const indices: number[] = [];
  lesson.steps.forEach((step, idx) => {
    if (step.quizPrompt && step.candidates && step.candidates.length > 0) {
      indices.push(idx);
    }
  });
  return indices;
}

function createInitialQuizBoard(lesson: JosekiLesson): BoardState {
  const quizIndices = getQuizStepIndices(lesson);
  const startCount = quizIndices.length > 0 ? quizIndices[0] : 0;
  return replayMoves(lesson.steps, startCount);
}

export default function App() {
  const saved = useMemo(() => loadPrefs(), []);

  const [mode, setMode] = useState<AppMode>('quiz');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [colorFilter, setColorFilter] = useState<ColorFilter>('all');
  const [lessonId, setLessonId] = useState<string>(DEFAULT_LESSON_ID);
  const [clearMarks, setClearMarks] = useState<Record<string, ClearMark>>(() =>
    loadInitialClearMarks(saved),
  );
  const [confirmClearReset, setConfirmClearReset] = useState<boolean>(false);

  // Display preferences
  const [showCoords, setShowCoords] = useState<boolean>(saved.showCoords ?? true);
  const [showMoveNumbers, setShowMoveNumbers] = useState<boolean>(saved.showMoveNumbers ?? true);
  const [showHints, setShowHints] = useState<boolean>(saved.showHints ?? true);
  const [showBranches, setShowBranches] = useState<boolean>(saved.showBranches ?? false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(saved.soundEnabled ?? true);

  const lesson = useMemo(() => getLessonById(lessonId), [lessonId]);
  const quizIndices = useMemo(() => getQuizStepIndices(lesson), [lesson]);

  // Board state starts immediately ready to practice 星のシマリ〜基本定石
  const [board, setBoard] = useState<BoardState>(() =>
    createInitialQuizBoard(getLessonById(DEFAULT_LESSON_ID)),
  );
  // Separate move log for free-mode undo without corrupting captures/ko
  const [freeHistoryMoves, setFreeHistoryMoves] = useState<
    Array<{ color: 'B' | 'W'; coord: string | null; note?: string }>
  >([]);

  // Quiz state
  const [quizPos, setQuizPos] = useState<number>(0);
  const [quizSelected, setQuizSelected] = useState<QuizCandidate | null>(null);
  const [quizCustomFeedback, setQuizCustomFeedback] = useState<string | null>(null);
  const [quizWaitingReply, setQuizWaitingReply] = useState<boolean>(false);
  const [quizCompleted, setQuizCompleted] = useState<boolean>(false);
  const [quizScore, setQuizScore] = useState<{ best: number; attempts: number }>({
    best: 0,
    attempts: 0,
  });
  const [answeredFirstTry, setAnsweredFirstTry] = useState<Record<number, boolean>>({});
  const [lastRunClearMark, setLastRunClearMark] = useState<ClearMark | null>(null);

  // Status toast / inline notice in bottom bar
  const [coachNotice, setCoachNotice] = useState<string | null>(null);
  const [coachAdvice, setCoachAdvice] = useState<CoachApiResponse | null>(null);
  const [coachLoading, setCoachLoading] = useState<boolean>(false);

  const replyTimerRef = useRef<number | null>(null);
  const usedHintsInRunRef = useRef<boolean>(saved.showHints ?? true);
  const hadMistakeInRunRef = useRef<boolean>(false);

  const clearPendingTimer = useCallback(() => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    setQuizWaitingReply(false);
  }, []);

  useEffect(() => {
    return () => clearPendingTimer();
  }, [clearPendingTimer]);

  // If user turns hints ON at any point during an active quiz run, mark this run as hint-assisted
  useEffect(() => {
    if (mode === 'quiz' && !quizCompleted && showHints) {
      usedHintsInRunRef.current = true;
    }
  }, [mode, quizCompleted, showHints]);

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          soundEnabled,
          showCoords,
          showMoveNumbers,
          showHints,
          showBranches,
          clearMarks,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [soundEnabled, showCoords, showMoveNumbers, showHints, showBranches, clearMarks]);

  const filteredLessons = useMemo(() => {
    return JOSEKI_LESSONS.filter((l) => {
      if (difficultyFilter !== 'all' && l.difficulty !== difficultyFilter) return false;
      if (colorFilter !== 'all' && getLessonPlayerColor(l) !== colorFilter) return false;
      return true;
    });
  }, [difficultyFilter, colorFilter]);

  const currentStep = useMemo(() => {
    if (mode === 'free') return null;
    return board.moveCount > 0 ? lesson.steps[board.moveCount - 1] ?? null : null;
  }, [mode, lesson, board.moveCount]);

  const nextGuideStep = useMemo(() => {
    if (mode !== 'guide') return null;
    return lesson.steps[board.moveCount] ?? null;
  }, [mode, lesson, board.moveCount]);

  const currentQuizStepIndex = quizIndices[quizPos] ?? null;
  const currentQuizStep =
    mode === 'quiz' && !quizCompleted && currentQuizStepIndex !== null
      ? lesson.steps[currentQuizStepIndex] ?? null
      : null;

  const activeBranch = useMemo(() => {
    if (mode === 'free') return null;
    const exact = lesson.branches.find((b) => b.atStep === board.moveCount);
    if (exact) return exact;
    // Show nearest earlier branch if none matches exact step
    const earlier = [...lesson.branches]
      .filter((b) => b.atStep <= board.moveCount)
      .sort((a, b) => b.atStep - a.atStep);
    return earlier[0] ?? lesson.branches[0] ?? null;
  }, [mode, lesson, board.moveCount]);

  const phase = useMemo(
    () => detectGamePhase(board, mode === 'free' ? null : lesson),
    [board, mode, lesson],
  );

  const moveFeedback = useMemo(
    () =>
      evaluateMoveFeedback(
        board,
        board.lastMove,
        mode === 'free' ? null : lesson,
      ),
    [board, mode, lesson],
  );

  const resetForLessonAndMode = useCallback(
    (targetLesson: JosekiLesson, targetMode: AppMode) => {
      clearPendingTimer();
      setCoachAdvice(null);
      setCoachNotice(null);
      setQuizSelected(null);
      setQuizCustomFeedback(null);
      setQuizCompleted(false);
      setQuizScore({ best: 0, attempts: 0 });
      setAnsweredFirstTry({});
      setLastRunClearMark(null);
      setQuizPos(0);
      usedHintsInRunRef.current = showHints;
      hadMistakeInRunRef.current = false;

      if (targetMode === 'quiz') {
        setBoard(createInitialQuizBoard(targetLesson));
      } else if (targetMode === 'guide') {
        setBoard(createInitialBoardState());
      } else {
        setFreeHistoryMoves([]);
        setBoard(createInitialBoardState());
      }
    },
    [clearPendingTimer, showHints],
  );

  const handleModeChange = useCallback(
    (nextMode: AppMode) => {
      if (nextMode === mode) return;
      setMode(nextMode);
      resetForLessonAndMode(lesson, nextMode);
    },
    [mode, lesson, resetForLessonAndMode],
  );

  const handleLessonChange = useCallback(
    (nextId: string) => {
      const nextLesson = getLessonById(nextId);
      setLessonId(nextLesson.id);
      if (mode === 'free') {
        setMode('quiz');
        resetForLessonAndMode(nextLesson, 'quiz');
      } else {
        resetForLessonAndMode(nextLesson, mode);
      }
    },
    [mode, resetForLessonAndMode],
  );

  const handleDifficultyChange = useCallback(
    (nextDiff: DifficultyFilter) => {
      setDifficultyFilter(nextDiff);
      const matches = JOSEKI_LESSONS.filter((l) => {
        if (nextDiff !== 'all' && l.difficulty !== nextDiff) return false;
        if (colorFilter !== 'all' && getLessonPlayerColor(l) !== colorFilter) return false;
        return true;
      });
      if (!matches.some((l) => l.id === lesson.id) && matches.length > 0) {
        setLessonId(matches[0].id);
        resetForLessonAndMode(matches[0], mode === 'free' ? 'quiz' : mode);
        if (mode === 'free') setMode('quiz');
      }
    },
    [colorFilter, lesson.id, mode, resetForLessonAndMode],
  );

  const handleColorFilterChange = useCallback(
    (nextColor: ColorFilter) => {
      setColorFilter(nextColor);
      const matches = JOSEKI_LESSONS.filter((l) => {
        if (difficultyFilter !== 'all' && l.difficulty !== difficultyFilter) return false;
        if (nextColor !== 'all' && getLessonPlayerColor(l) !== nextColor) return false;
        return true;
      });
      if (!matches.some((l) => l.id === lesson.id) && matches.length > 0) {
        setLessonId(matches[0].id);
        resetForLessonAndMode(matches[0], mode === 'free' ? 'quiz' : mode);
        if (mode === 'free') setMode('quiz');
      }
    },
    [difficultyFilter, lesson.id, mode, resetForLessonAndMode],
  );

  const handleNextLesson = useCallback(() => {
    const pool = filteredLessons.length > 0 ? filteredLessons : JOSEKI_LESSONS;
    const idx = pool.findIndex((l) => l.id === lesson.id);
    const next = pool[(idx + 1) % pool.length];
    setLessonId(next.id);
    resetForLessonAndMode(next, mode === 'free' ? 'quiz' : mode);
  }, [filteredLessons, lesson.id, mode, resetForLessonAndMode]);

  // Guide navigation
  const jumpToGuideStep = useCallback(
    (stepCount: number) => {
      const clamped = Math.max(0, Math.min(lesson.steps.length, stepCount));
      if (clamped > board.moveCount && soundEnabled) {
        playStoneSound(false);
      }
      setBoard(replayMoves(lesson.steps, clamped));
      setCoachAdvice(null);
      setCoachNotice(null);
    },
    [lesson.steps, board.moveCount, soundEnabled],
  );

  // Keyboard shortcuts in Guide mode
  useEffect(() => {
    if (mode !== 'guide') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        jumpToGuideStep(board.moveCount + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        jumpToGuideStep(board.moveCount - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, board.moveCount, jumpToGuideStep]);

  // Quiz advancement helper (plays the correct move + auto-plays opponent moves until next quiz)
  const advanceQuizFromCurrent = useCallback(() => {
    if (!currentQuizStep || currentQuizStepIndex === null) return;
    clearPendingTimer();
    setQuizSelected(null);
    setQuizCustomFeedback(null);

    const nextQuizPos = quizPos + 1;
    const targetStepCount =
      nextQuizPos < quizIndices.length ? quizIndices[nextQuizPos] : lesson.steps.length;

    // Immediately show user's correct move on board
    const afterUserCount = currentQuizStepIndex + 1;
    setBoard(replayMoves(lesson.steps, afterUserCount));
    if (soundEnabled) playStoneSound(false);

    if (afterUserCount < targetStepCount) {
      setQuizWaitingReply(true);
      let cursor = afterUserCount;
      const playNextAuto = () => {
        cursor += 1;
        setBoard(replayMoves(lesson.steps, cursor));
        if (soundEnabled) playStoneSound(false);
        if (cursor < targetStepCount) {
          replyTimerRef.current = window.setTimeout(playNextAuto, 480);
        } else {
          setQuizWaitingReply(false);
          if (nextQuizPos < quizIndices.length) {
            setQuizPos(nextQuizPos);
            setCoachNotice('次の問題です。形のつながりと優先度を意識して選びましょう。');
          } else {
            const mark = computeClearMark(
              usedHintsInRunRef.current,
              hadMistakeInRunRef.current,
            );
            setLastRunClearMark(mark);
            setQuizCompleted(true);
            setClearMarks((prev) => ({
              ...prev,
              [lesson.id]: mark,
            }));
            setCoachNotice(`この定石の練習をすべて完了しました！（記録：${mark}）`);
          }
          replyTimerRef.current = null;
        }
      };
      replyTimerRef.current = window.setTimeout(playNextAuto, 520);
    } else if (nextQuizPos < quizIndices.length) {
      setQuizPos(nextQuizPos);
    } else {
      const mark = computeClearMark(
        usedHintsInRunRef.current,
        hadMistakeInRunRef.current,
      );
      setLastRunClearMark(mark);
      setQuizCompleted(true);
      setClearMarks((prev) => ({
        ...prev,
        [lesson.id]: mark,
      }));
      setCoachNotice(`この定石の練習をすべて完了しました！（記録：${mark}）`);
    }
  }, [
    currentQuizStep,
    currentQuizStepIndex,
    clearPendingTimer,
    quizPos,
    quizIndices,
    lesson.steps,
    lesson.id,
    soundEnabled,
  ]);

  const handleSelectQuizCandidate = useCallback(
    (candidate: QuizCandidate) => {
      if (!currentQuizStep || currentQuizStepIndex === null || quizWaitingReply) return;
      setQuizCustomFeedback(null);
      setQuizSelected(candidate);
      setCoachAdvice(null);

      const alreadyTried = answeredFirstTry[currentQuizStepIndex] !== undefined;
      if (candidate.grade !== 'best') {
        hadMistakeInRunRef.current = true;
      }
      setQuizScore((prev) => ({
        best:
          !alreadyTried && candidate.grade === 'best' ? prev.best + 1 : prev.best,
        attempts: prev.attempts + 1,
      }));
      if (!alreadyTried) {
        setAnsweredFirstTry((prev) => ({
          ...prev,
          [currentQuizStepIndex]: candidate.grade === 'best',
        }));
      }

      if (soundEnabled) {
        playFeedbackTone(candidate.grade);
      }

      if (candidate.grade === 'best') {
        setCoachNotice(`★ 正解：${candidate.coord}（${candidate.shapeName ?? '好手'}）— ${candidate.reason}`);
      } else if (candidate.grade === 'good') {
        setCoachNotice(`○ 次善手：${candidate.coord} — ${candidate.reason}`);
      } else {
        setCoachNotice(`× 悪手：${candidate.coord} — ${candidate.reason}`);
      }
    },
    [currentQuizStep, currentQuizStepIndex, quizWaitingReply, answeredFirstTry, soundEnabled],
  );

  // Main board intersection click handler
  const handlePlayPoint = useCallback(
    (point: Point) => {
      const coord = pointToCoord(point);

      if (mode === 'guide') {
        if (nextGuideStep && nextGuideStep.coord.toUpperCase() === coord) {
          jumpToGuideStep(board.moveCount + 1);
        } else if (board.grid[point.y][point.x] === null && nextGuideStep) {
          setCoachNotice(
            `ガイド閲覧中は「次へ」ボタンか、盤上の★印（${nextGuideStep.coord}）を押してください。`,
          );
        }
        return;
      }

      if (mode === 'quiz') {
        if (quizCompleted || quizWaitingReply || !currentQuizStep) return;
        const match = currentQuizStep.candidates?.find(
          (c) => c.coord.toUpperCase() === coord,
        );
        if (match) {
          handleSelectQuizCandidate(match);
          return;
        }
        if (board.grid[point.y][point.x] !== null) {
          setCoachNotice('すでに石が置かれている場所です。');
          return;
        }
        const previewRes = playMove(board, point);
        if (!previewRes.ok) {
          setCoachNotice(previewRes.message);
          if (soundEnabled) playFeedbackTone('bad');
          return;
        }
        hadMistakeInRunRef.current = true;
        if (soundEnabled) playFeedbackTone('good');
        const evalFb = evaluateMoveFeedback(previewRes.state, point, lesson);
        const hintCoords = currentQuizStep.candidates?.map((c) => c.coord).join('・') ?? '';
        setQuizCustomFeedback(
          `${coord}は候補外の着手です。${evalFb.priorityCheck} 今回の定石では「${hintCoords}」を比較してみてください。`,
        );
        setCoachNotice(`${coord}は定石の候補外です。「おすすめ候補」をONにすると場所が表示されます。`);
        return;
      }

      // Free Practice Mode (full Go rule validation)
      const result = playMove(board, point);
      if (!result.ok) {
        setCoachNotice(result.message);
        if (soundEnabled) playFeedbackTone('bad');
        return;
      }

      const colorPlayed = board.turn;
      setFreeHistoryMoves((prev) => [...prev, { color: colorPlayed, coord }]);
      setBoard(result.state);
      setCoachAdvice(null);
      if (soundEnabled) playStoneSound(result.capturedPoints.length > 0);

      if (result.capturedPoints.length > 0) {
        setCoachNotice(
          `${coord}で相手の石を${result.capturedPoints.length}子取りました！（アゲハマ加算）`,
        );
      } else {
        const fb = evaluateMoveFeedback(result.state, point, null);
        setCoachNotice(fb.headline);
      }
    },
    [
      mode,
      nextGuideStep,
      jumpToGuideStep,
      board,
      quizCompleted,
      quizWaitingReply,
      currentQuizStep,
      handleSelectQuizCandidate,
      soundEnabled,
      lesson,
    ],
  );

  // Undo action
  const handleUndo = useCallback(() => {
    if (mode === 'guide') {
      jumpToGuideStep(board.moveCount - 1);
      return;
    }
    if (mode === 'quiz') {
      clearPendingTimer();
      setQuizSelected(null);
      setQuizCustomFeedback(null);
      if (quizPos > 0) {
        const prevPos = quizPos - 1;
        setQuizCompleted(false);
        setQuizPos(prevPos);
        setBoard(replayMoves(lesson.steps, quizIndices[prevPos]));
        setCoachNotice('1問前の状態へ戻りました。');
      } else {
        setBoard(createInitialQuizBoard(lesson));
        setCoachNotice('最初の問題の状態へ戻りました。');
      }
      return;
    }
    // Free practice undo
    if (freeHistoryMoves.length === 0) return;
    const trimmed = freeHistoryMoves.slice(0, -1);
    setFreeHistoryMoves(trimmed);
    setBoard(replayMoves(trimmed));
    setCoachAdvice(null);
    setCoachNotice('1手戻しました。');
  }, [
    mode,
    jumpToGuideStep,
    board.moveCount,
    clearPendingTimer,
    quizPos,
    lesson,
    quizIndices,
    freeHistoryMoves,
  ]);

  const handlePass = useCallback(() => {
    if (mode !== 'free') {
      setCoachNotice('パスは「自由練習」モードで使用できます。');
      return;
    }
    const nextColor = board.turn;
    setFreeHistoryMoves((prev) => [...prev, { color: nextColor, coord: null, note: 'パス' }]);
    const nextBoard = playPass(board);
    setBoard(nextBoard);
    if (nextBoard.consecutivePasses >= 2) {
      setCoachNotice('両者パスとなりました。お疲れさまでした（リセットで新規対局できます）。');
    } else {
      setCoachNotice(`${nextColor === 'B' ? '黒番' : '白番'}がパスしました。`);
    }
  }, [mode, board]);

  const handleReset = useCallback(() => {
    resetForLessonAndMode(lesson, mode);
  }, [lesson, mode, resetForLessonAndMode]);

  const handleResetClearProgress = useCallback(() => {
    setClearMarks({});
    setLastRunClearMark(null);
    setConfirmClearReset(false);
    setCoachNotice('クリア問題数と記録マークをリセットしました。');
  }, []);

  const handleAskCoach = useCallback(async () => {
    setCoachLoading(true);
    const activeLessonRef = mode === 'free' ? null : lesson;
    const fallbackCoords =
      mode === 'quiz' && currentQuizStep
        ? [currentQuizStep.coord]
        : mode === 'guide' && nextGuideStep
          ? [nextGuideStep.coord]
          : suggestBigPoints(board);

    try {
      const response = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          phase,
          turn: board.turn,
          moveCount: board.moveCount,
          lessonTitle: activeLessonRef?.title,
          lessonPrinciple: activeLessonRef?.keyPrinciple,
          recentMoves: board.history.slice(-16).map((h) => ({
            moveNumber: h.moveNumber,
            color: h.color,
            coord: h.coord,
          })),
          suggestedCoords: fallbackCoords,
          difficulty: activeLessonRef?.difficulty ?? 'beginner',
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        configured?: boolean;
        reason?: 'missing_key' | 'upstream_error';
        source?: 'gemini';
        phase?: string;
        headline?: string;
        reasoning?: string;
        priorityAdvice?: string;
        shapeAdvice?: string;
        bigPointAdvice?: string;
        suggestedCoords?: string[];
      };

      if (data.configured && data.source === 'gemini' && data.headline && data.reasoning) {
        setCoachAdvice({
          source: 'gemini',
          phase,
          headline: data.headline,
          reasoning: data.reasoning,
          priorityAdvice: data.priorityAdvice ?? moveFeedback.priorityCheck,
          shapeAdvice: data.shapeAdvice ?? moveFeedback.shapeCheck,
          bigPointAdvice: data.bigPointAdvice ?? moveFeedback.nextStepHint,
          suggestedCoords: (data.suggestedCoords ?? fallbackCoords).filter((c) =>
            Boolean(coordToPoint(c)),
          ),
        });
        setCoachNotice(`AIコーチ：${data.headline}`);
      } else {
        const fb = buildFallbackCoachAdvice(
          board,
          activeLessonRef,
          data.reason ?? 'missing_key',
        );
        setCoachAdvice(fb);
        setCoachNotice(fb.headline);
      }
    } catch {
      const fb = buildFallbackCoachAdvice(board, activeLessonRef, 'upstream_error');
      setCoachAdvice(fb);
      setCoachNotice(fb.headline);
    } finally {
      setCoachLoading(false);
    }
  }, [mode, lesson, phase, board, currentQuizStep, nextGuideStep, moveFeedback]);

  const footerComment = useMemo(() => {
    if (coachNotice) return coachNotice;
    if (mode === 'quiz' && currentQuizStep) {
      return `考え中：${currentQuizStep.moveNumber}手目（${currentQuizStep.color === 'B' ? '黒番' : '白番'}）— ${currentQuizStep.quizPrompt}`;
    }
    if (mode === 'guide' && currentStep) {
      return `${currentStep.moveNumber}手目 ${currentStep.coord}：${currentStep.summary}`;
    }
    return moveFeedback.headline;
  }, [coachNotice, mode, currentQuizStep, currentStep, moveFeedback.headline]);

  const boardCoachCoords = useMemo(() => {
    // Only overlay coach suggestions when not spoiling an unanswered quiz
    if (mode === 'quiz' && !quizSelected && !quizCompleted) return [];
    return coachAdvice?.suggestedCoords ?? [];
  }, [mode, quizSelected, quizCompleted, coachAdvice]);

  return (
    <div className="min-h-screen bg-[#F4F2EE] text-[#1E1C1A]">
      {/* Zone 1/2/3 Single-row Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#DDD7CC] bg-[#FAF9F6]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => {
              setLessonId(DEFAULT_LESSON_ID);
              setMode('quiz');
              resetForLessonAndMode(getLessonById(DEFAULT_LESSON_ID), 'quiz');
            }}
            className="text-xl font-semibold tracking-tight text-[#1E1C1A] whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            碁盤道場
          </button>

          {/* Zone 2: Primary mode navigation */}
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="学習モード">
            {(
              [
                { id: 'quiz', label: '定石クイズ' },
                { id: 'guide', label: 'ガイド閲覧' },
                { id: 'free', label: '自由練習' },
              ] as Array<{ id: AppMode; label: string }>
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleModeChange(tab.id)}
                  className={`rounded-[4px] px-2.5 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3.5 ${
                    active
                      ? 'bg-[#2B4C6F] text-white'
                      : 'text-[#524D46] hover:bg-[#ECE8E0] hover:text-[#1E1C1A]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Sound toggle + Reset action */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? '効果音をオフにする' : '効果音をオンにする'}
              className="inline-flex h-9 items-center gap-1.5 rounded-[4px] border border-[#DBD5CA] bg-white px-2.5 text-xs font-medium text-[#3D3934] transition-colors hover:bg-[#F1EDE6] whitespace-nowrap shrink-0"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#2B4C6F]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-[#8A847A]" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? '音あり' : '音なし'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Control Bar (joseki selector, difficulty, board overlay toggles) */}
      <div className="border-b border-[#E3DDD2] bg-[#F7F5F1]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Left: Lesson selector (grouped by category) + Difficulty filter + Progress */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-[#615C55]">
              <span className="whitespace-nowrap font-medium text-[#3D3934]">テーマ</span>
              <select
                value={lessonId}
                onChange={(e) => handleLessonChange(e.target.value)}
                className="h-9 max-w-[250px] rounded-[4px] border border-[#D4CEC2] bg-white px-2.5 text-[13px] font-medium text-[#1E1C1A] focus:border-[#2B4C6F] focus:outline-none focus:ring-2 focus:ring-[#2B4C6F]/15"
              >
                {(['星', '小目', '布石', '中盤'] as const).map((cat) => {
                  const items = filteredLessons.filter((l) => l.category === cat);
                  if (items.length === 0) return null;
                  const groupLabel =
                    cat === '星'
                      ? '星の定石'
                      : cat === '小目'
                        ? '小目の定石'
                        : cat === '布石'
                          ? '序盤・布石'
                          : '中盤の基本';
                  return (
                    <optgroup key={cat} label={groupLabel}>
                      {items.map((item) => {
                        const sideLabel = getLessonPlayerColor(item) === 'W' ? '白番' : '黒番';
                        const mark = clearMarks[item.id];
                        return (
                          <option key={item.id} value={item.id}>
                            {mark ? `${mark} ` : ''}
                            {item.shortTitle}（{sideLabel}・{item.difficulty === 'beginner' ? '入門' : '初級'}）
                          </option>
                        );
                      })}
                    </optgroup>
                  );
                })}
              </select>
            </label>

            <div className="flex items-center gap-0.5 rounded-[4px] border border-[#D9D3C8] bg-[#ECE8E1] p-0.5" role="group" aria-label="手番フィルター">
              {(
                [
                  { id: 'all', label: '全手番' },
                  { id: 'B', label: '黒番' },
                  { id: 'W', label: '白番' },
                ] as Array<{ id: ColorFilter; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleColorFilterChange(opt.id)}
                  className={`inline-flex items-center gap-1 rounded-[3px] px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    colorFilter === opt.id
                      ? 'bg-white text-[#1E1C1A] shadow-xs'
                      : 'text-[#5C564E] hover:text-[#1E1C1A]'
                  }`}
                >
                  {opt.id !== 'all' && (
                    <span
                      aria-hidden="true"
                      className={`inline-block h-2.5 w-2.5 rounded-full border ${
                        opt.id === 'B'
                          ? 'border-[#1E1C1A] bg-[#1E1C1A]'
                          : 'border-[#9C9282] bg-[#FAF8F4]'
                      }`}
                    />
                  )}
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 rounded-[4px] border border-[#D9D3C8] bg-[#ECE8E1] p-0.5" role="group" aria-label="難易度フィルター">
              {(
                [
                  { id: 'all', label: 'すべて' },
                  { id: 'beginner', label: '入門' },
                  { id: 'elementary', label: '初級' },
                ] as Array<{ id: DifficultyFilter; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleDifficultyChange(opt.id)}
                  className={`rounded-[3px] px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    difficultyFilter === opt.id
                      ? 'bg-white text-[#1E1C1A] shadow-xs'
                      : 'text-[#5C564E] hover:text-[#1E1C1A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-[#615C55] tabular-nums whitespace-nowrap">
                クリア {JOSEKI_LESSONS.filter((l) => Boolean(clearMarks[l.id])).length} / {JOSEKI_LESSONS.length}
              </span>
              {confirmClearReset ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleResetClearProgress}
                    className="h-7 rounded-[4px] bg-[#B83B2E] px-2 text-[11px] font-medium text-white transition-colors hover:bg-[#9D3025] whitespace-nowrap shrink-0"
                  >
                    リセットする
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearReset(false)}
                    className="h-7 rounded-[4px] border border-[#D4CEC2] bg-white px-2 text-[11px] font-medium text-[#524D46] transition-colors hover:bg-[#F3F0EA] whitespace-nowrap shrink-0"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={JOSEKI_LESSONS.filter((l) => Boolean(clearMarks[l.id])).length === 0}
                  onClick={() => setConfirmClearReset(true)}
                  className="h-7 rounded-[4px] border border-[#D4CEC2] bg-white px-2 text-[11px] font-medium text-[#524D46] transition-colors hover:bg-[#F3F0EA] disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  クリアリセット
                </button>
              )}
            </div>
          </div>

          {/* Right: Board overlay toggles */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  active: showCoords,
                  toggle: () => setShowCoords((v) => !v),
                  label: '座標',
                },
                {
                  active: showMoveNumbers,
                  toggle: () => setShowMoveNumbers((v) => !v),
                  label: '手数',
                },
                {
                  active: showHints,
                  toggle: () => setShowHints((v) => !v),
                  label: 'おすすめ候補',
                },
                {
                  active: showBranches,
                  toggle: () => setShowBranches((v) => !v),
                  label: '参考図',
                },
              ] as Array<{ active: boolean; toggle: () => void; label: string }>
            ).map((btn) => (
              <button
                key={btn.label}
                type="button"
                aria-pressed={btn.active}
                onClick={btn.toggle}
                className={`h-8 rounded-[4px] border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  btn.active
                    ? 'border-[#2B4C6F]/45 bg-[#EDF2F7] text-[#2B4C6F]'
                    : 'border-[#D9D3C8] bg-white text-[#57524B] hover:bg-[#F3F0EA]'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <main className="mx-auto max-w-[1360px] px-4 py-5 sm:px-6 lg:py-6">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.22fr)_minmax(340px,0.78fr)] xl:gap-8">
          {/* Left Column: 9x9 Interactive Go Board + Bottom Board Controls */}
          <div className="flex flex-col gap-3">
            <div className="mx-auto w-full max-w-[660px]">
              <GoBoard
                board={board}
                mode={mode}
                showCoords={showCoords}
                showMoveNumbers={showMoveNumbers}
                showHints={showHints}
                showBranches={showBranches}
                guideNextMove={nextGuideStep}
                quizCandidates={currentQuizStep?.candidates}
                quizAnswered={quizSelected !== null}
                selectedCandidateCoord={quizSelected?.coord ?? null}
                branchStones={
                  mode === 'quiz' && !quizSelected && !quizCompleted
                    ? []
                    : (activeBranch?.stones ?? [])
                }
                coachCoords={boardCoachCoords}
                onPlayPoint={handlePlayPoint}
                disabled={quizWaitingReply}
              />
            </div>

            {/* Bottom Board Status & Controls */}
            <div className="mx-auto w-full max-w-[660px] rounded-[6px] border border-[#E2DDD3] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(30,28,26,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDE9E1] pb-2.5">
                {/* Turn / Moves / Captures (clean unboxed metadata) */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#524D46] tabular-nums">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#1E1C1A]">
                    <span
                      aria-hidden="true"
                      className={`inline-block h-3 w-3 rounded-full border ${
                        board.turn === 'B'
                          ? 'border-[#1E1C1A] bg-[#1E1C1A]'
                          : 'border-[#9C9282] bg-[#FAF8F4]'
                      }`}
                    />
                    {board.turn === 'B' ? '黒番' : '白番'}
                  </span>
                  <span aria-hidden="true" className="text-[#CBC5BA]">
                    ·
                  </span>
                  <span>
                    手数 <strong className="font-mono text-[#1E1C1A]">{board.moveCount}</strong>
                  </span>
                  <span aria-hidden="true" className="text-[#CBC5BA]">
                    ·
                  </span>
                  <span>
                    アゲハマ 黒 <strong className="font-mono text-[#1E1C1A]">{board.captures.B}</strong> / 白{' '}
                    <strong className="font-mono text-[#1E1C1A]">{board.captures.W}</strong>
                  </span>
                  {mode === 'quiz' &&
                    !quizCompleted &&
                    !quizWaitingReply &&
                    quizSelected?.grade === 'best' && (
                      <button
                        type="button"
                        onClick={advanceQuizFromCurrent}
                        className="inline-flex h-8 items-center gap-1 rounded-[4px] bg-[#2B4C6F] px-3 text-xs font-medium text-white transition-colors hover:bg-[#233E5B] whitespace-nowrap shrink-0"
                      >
                        次へ進む
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  {mode === 'quiz' && quizCompleted && !quizWaitingReply && (
                    <button
                      type="button"
                      onClick={handleNextLesson}
                      className="inline-flex h-8 items-center gap-1 rounded-[4px] bg-[#2B4C6F] px-3 text-xs font-medium text-white transition-colors hover:bg-[#233E5B] whitespace-nowrap shrink-0"
                    >
                      次の定石へ
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={
                      mode === 'free'
                        ? freeHistoryMoves.length === 0
                        : mode === 'guide'
                          ? board.moveCount === 0
                          : quizPos === 0 && !quizSelected && !quizCompleted
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-[4px] border border-[#D8D2C7] bg-white px-2.5 text-xs font-medium text-[#302D29] transition-colors hover:bg-[#F5F2EC] disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    1手戻す
                  </button>
                  <button
                    type="button"
                    onClick={handlePass}
                    disabled={mode !== 'free'}
                    className="inline-flex h-8 items-center gap-1 rounded-[4px] border border-[#D8D2C7] bg-white px-2.5 text-xs font-medium text-[#302D29] transition-colors hover:bg-[#F5F2EC] disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    パス
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex h-8 items-center gap-1 rounded-[4px] border border-[#D8D2C7] bg-white px-2.5 text-xs font-medium text-[#302D29] transition-colors hover:bg-[#F5F2EC] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    リセット
                  </button>
                </div>
              </div>

              {/* Coach's short comment */}
              <div className="pt-2.5 text-[13px] leading-relaxed text-[#2D2A26]">
                <span className="mr-2 font-semibold text-[#2B4C6F]">ひとこと</span>
                <span>{footerComment}</span>
              </div>
            </div>
          </div>

          {/* Right Column: Joseki Guide / Quiz / Opening-Midgame Coach */}
          <CoachPanel
            mode={mode}
            board={board}
            lesson={lesson}
            phase={phase}
            currentStep={currentStep}
            nextStep={nextGuideStep}
            activeBranch={activeBranch}
            showBranches={showBranches}
            onToggleBranches={() => setShowBranches((v) => !v)}
            onGuideFirst={() => jumpToGuideStep(0)}
            onGuidePrev={() => jumpToGuideStep(board.moveCount - 1)}
            onGuideNext={() => jumpToGuideStep(board.moveCount + 1)}
            onGuideLast={() => jumpToGuideStep(lesson.steps.length)}
            quizStep={currentQuizStep}
            quizIndex={quizPos}
            quizTotal={quizIndices.length}
            quizCompleted={quizCompleted}
            quizScore={quizScore}
            quizClearMark={lastRunClearMark ?? clearMarks[lesson.id] ?? null}
            quizSelectedCandidate={quizSelected}
            quizCustomFeedback={quizCustomFeedback}
            quizWaitingReply={quizWaitingReply}
            onSelectQuizCandidate={handleSelectQuizCandidate}
            onQuizAdvance={advanceQuizFromCurrent}
            onQuizRetry={() => resetForLessonAndMode(lesson, 'quiz')}
            onNextLesson={handleNextLesson}
            onSwitchMode={handleModeChange}
            moveFeedback={moveFeedback}
            coachAdvice={coachAdvice}
            coachLoading={coachLoading}
            onAskCoach={handleAskCoach}
          />
        </div>
      </main>
    </div>
  );
}
