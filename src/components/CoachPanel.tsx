import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Circle,
  Compass,
  Loader2,
  MessageSquare,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  AppMode,
  BoardState,
  ClearMark,
  CoachApiResponse,
  CoachFeedback,
  GamePhase,
  JosekiBranch,
  JosekiLesson,
  JosekiStep,
  QuizCandidate,
} from '../types/go.ts';

interface CoachPanelProps {
  mode: AppMode;
  board: BoardState;
  lesson: JosekiLesson;
  phase: GamePhase;
  currentStep: JosekiStep | null;
  nextStep: JosekiStep | null;
  activeBranch: JosekiBranch | null;
  showBranches: boolean;
  onToggleBranches: () => void;
  // Guide controls
  onGuideFirst: () => void;
  onGuidePrev: () => void;
  onGuideNext: () => void;
  onGuideLast: () => void;
  // Quiz state & controls
  quizStep: JosekiStep | null;
  quizIndex: number;
  quizTotal: number;
  quizCompleted: boolean;
  quizScore: { best: number; attempts: number };
  quizClearMark: ClearMark | null;
  quizSelectedCandidate: QuizCandidate | null;
  quizCustomFeedback: string | null;
  quizWaitingReply: boolean;
  onSelectQuizCandidate: (candidate: QuizCandidate) => void;
  onQuizAdvance: () => void;
  onQuizRetry: () => void;
  onNextLesson: () => void;
  onSwitchMode: (mode: AppMode) => void;
  // Rule-based & AI coach
  moveFeedback: CoachFeedback;
  coachAdvice: CoachApiResponse | null;
  coachLoading: boolean;
  onAskCoach: () => void;
}

const PHASES: GamePhase[] = ['布石', '定石', '中盤への展開'];

export const CoachPanel: React.FC<CoachPanelProps> = ({
  mode,
  board,
  lesson,
  phase,
  currentStep,
  nextStep,
  activeBranch,
  showBranches,
  onToggleBranches,
  onGuideFirst,
  onGuidePrev,
  onGuideNext,
  onGuideLast,
  quizStep,
  quizIndex,
  quizTotal,
  quizCompleted,
  quizScore,
  quizClearMark,
  quizSelectedCandidate,
  quizCustomFeedback,
  quizWaitingReply,
  onSelectQuizCandidate,
  onQuizAdvance,
  onQuizRetry,
  onNextLesson,
  onSwitchMode,
  moveFeedback,
  coachAdvice,
  coachLoading,
  onAskCoach,
}) => {
  const phaseIndex = PHASES.indexOf(phase);
  const totalSteps = lesson.steps.length;
  const hideQuizSpoilers =
    mode === 'quiz' && !quizCompleted && quizSelectedCandidate === null;

  const displayedCandidates = React.useMemo(() => {
    const list = quizStep?.candidates ?? [];
    if (list.length <= 1 || !quizStep) return list;
    // Deterministic hash per lesson+step so correct move isn't always first
    const key = `${lesson.id}:${quizStep.moveNumber}`;
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      hash = (hash * 1664525 + 1013904223) >>> 0;
      const j = hash % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [lesson.id, quizStep]);

  return (
    <aside className="flex flex-col gap-5">
      {/* Main Study / Practice Card */}
      <section className="rounded-[6px] border border-[#E2DDD3] bg-white p-5 shadow-[0_1px_2px_rgba(30,28,26,0.03)]">
        {/* Phase Progression Header (clean unboxed metadata) */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#EDE9E1] pb-3">
          <div className="flex items-center gap-2 text-xs text-[#615C55]">
            <span className="font-medium text-[#1E1C1A]">現在のフェーズ</span>
            <span aria-hidden="true">·</span>
            <div className="flex items-center gap-1.5">
              {PHASES.map((p, idx) => (
                <React.Fragment key={p}>
                  <span
                    className={
                      idx === phaseIndex
                        ? 'font-semibold text-[#2B4C6F]'
                        : idx < phaseIndex
                          ? 'text-[#615C55]'
                          : 'text-[#A6A096]'
                    }
                  >
                    {p}
                  </span>
                  {idx < PHASES.length - 1 && (
                    <span className="text-[#C9C3B8]" aria-hidden="true">
                      →
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
          <span className="font-mono text-xs text-[#615C55] tabular-nums">
            {lesson.category} · {lesson.playerColor === 'W' ? '白番' : '黒番'} · {lesson.difficulty === 'beginner' ? '入門' : '初級'}
          </span>
        </div>

        {/* Lesson Title (masked in Quiz mode until answered so title never spoils the move) */}
        <h2
          className="text-xl font-semibold tracking-tight text-[#1E1C1A]"
          style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
        >
          {hideQuizSpoilers ? `第 ${quizIndex + 1} 問` : lesson.title}
        </h2>
        {hideQuizSpoilers ? (
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6E685F]">
            テーマ名と解説は回答後に表示されます。
          </p>
        ) : (
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#57524B]">{lesson.summary}</p>
        )}

        {/* ================= GUIDE MODE ================= */}
        {mode === 'guide' && (
          <div className="panel-fade mt-5 space-y-4">
            {/* Step playback controls */}
            <div className="flex items-center justify-between rounded-[5px] border border-[#E5E0D7] bg-[#F8F6F2] p-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onGuideFirst}
                  disabled={board.moveCount === 0}
                  aria-label="初手へ戻る"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[4px] text-[#3B3732] transition-colors hover:bg-white disabled:opacity-35"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onGuidePrev}
                  disabled={board.moveCount === 0}
                  className="inline-flex h-9 items-center gap-1 rounded-[4px] px-2.5 text-xs font-medium text-[#3B3732] transition-colors hover:bg-white disabled:opacity-35 whitespace-nowrap shrink-0"
                >
                  <ChevronLeft className="h-4 w-4" />
                  戻る
                </button>
              </div>

              <span className="font-mono text-xs font-medium text-[#1E1C1A] tabular-nums whitespace-nowrap">
                {board.moveCount} / {totalSteps} 手
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onGuideNext}
                  disabled={board.moveCount >= totalSteps}
                  className="inline-flex h-9 items-center gap-1 rounded-[4px] bg-[#2B4C6F] px-3 text-xs font-medium text-white transition-colors hover:bg-[#233E5B] disabled:opacity-35 whitespace-nowrap shrink-0"
                >
                  次へ
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onGuideLast}
                  disabled={board.moveCount >= totalSteps}
                  aria-label="最後の手へ"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[4px] text-[#3B3732] transition-colors hover:bg-white disabled:opacity-35"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Active step commentary */}
            {currentStep ? (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`inline-block h-3.5 w-3.5 rounded-full border ${
                        currentStep.color === 'B'
                          ? 'border-[#1E1C1A] bg-[#1E1C1A]'
                          : 'border-[#9C9282] bg-[#FAF8F4]'
                      }`}
                    />
                    <span className="text-sm font-semibold text-[#1E1C1A]">
                      {currentStep.moveNumber}手目：{currentStep.shapeName}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#2B4C6F] tabular-nums">
                    {currentStep.coord}
                  </span>
                </div>

                <p className="text-[13.5px] font-medium leading-relaxed text-[#1E1C1A]">
                  {currentStep.summary}
                </p>

                <dl className="space-y-2.5 border-t border-[#EDE9E1] pt-3 text-[13px] leading-relaxed">
                  <div>
                    <dt className="text-xs font-semibold text-[#615C55]">この手の狙い</dt>
                    <dd className="mt-0.5 text-[#302D29]">{currentStep.purpose}</dd>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="rounded-[4px] bg-[#F5F8F6] p-2.5">
                      <dt className="text-xs font-semibold text-[#2E6F4E]">メリット</dt>
                      <dd className="mt-0.5 text-[#2E3832]">{currentStep.merit}</dd>
                    </div>
                    <div className="rounded-[4px] bg-[#FAF5F4] p-2.5">
                      <dt className="text-xs font-semibold text-[#A1362A]">注意点</dt>
                      <dd className="mt-0.5 text-[#3D2E2C]">{currentStep.demerit}</dd>
                    </div>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="rounded-[5px] bg-[#F8F6F2] p-3.5 text-[13px] leading-relaxed text-[#47423C]">
                <p className="font-semibold text-[#1E1C1A]">学習のポイント</p>
                <p className="mt-1">{lesson.keyPrinciple}</p>
                <p className="mt-2 text-xs text-[#615C55]">
                  「次へ」を押すと、1手ずつ形と狙いを確認できます。盤上の★印が次の手順です。
                </p>
              </div>
            )}

            {/* Next move preview cue */}
            {nextStep && (
              <div className="flex items-center justify-between border-t border-[#EDE9E1] pt-3 text-xs text-[#615C55]">
                <span>
                  次の手：{nextStep.color === 'B' ? '黒' : '白'} {nextStep.coord}（{nextStep.shapeName}）
                </span>
                <button
                  type="button"
                  onClick={() => onSwitchMode('quiz')}
                  className="font-medium text-[#2B4C6F] underline-offset-4 hover:underline whitespace-nowrap shrink-0"
                >
                  クイズで練習する
                </button>
              </div>
            )}

            {board.moveCount >= totalSteps && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDE9E1] pt-3">
                <span className="text-xs font-medium text-[#2E6F4E]">
                  全手順を確認しました
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSwitchMode('quiz')}
                    className="rounded-[4px] bg-[#2B4C6F] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#233E5B] whitespace-nowrap shrink-0"
                  >
                    実践クイズへ
                  </button>
                  <button
                    type="button"
                    onClick={onNextLesson}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-[#D8D2C7] px-3 py-1.5 text-xs font-medium text-[#302D29] transition-colors hover:bg-[#F5F2EC] whitespace-nowrap shrink-0"
                  >
                    次の定石
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= QUIZ MODE ================= */}
        {mode === 'quiz' && (
          <div className="panel-fade mt-5 space-y-4">
            {quizCompleted ? (
              <div className="space-y-4 rounded-[5px] border border-[#D5E2DA] bg-[#F5F8F6] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#2E6F4E]">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <span className="text-sm font-semibold">この定石の練習をクリアしました</span>
                  </div>
                  {quizClearMark && (
                    <span className="font-mono text-sm font-semibold text-[#1E1C1A]">
                      記録：{quizClearMark}
                    </span>
                  )}
                </div>
                <p className="text-[13.5px] leading-relaxed text-[#2C332F]">
                  {lesson.keyPrinciple}
                </p>
                <div className="text-xs text-[#4F5D55] tabular-nums">
                  初回の正解数：{quizScore.best} / {quizTotal} 問 · 回答回数：{quizScore.attempts} 回
                  {quizClearMark && (
                    <>
                      {' · '}
                      {quizClearMark === '⭕️'
                        ? 'おすすめ候補OFF・全問正解'
                        : quizClearMark === '▲'
                          ? 'おすすめ候補OFF・途中ミスあり'
                          : quizClearMark === '✓'
                            ? 'おすすめ候補ON・全問正解'
                            : 'おすすめ候補ON・途中ミスあり'}
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onQuizRetry}
                    className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#C6D2CB] bg-white px-3.5 py-2 text-xs font-medium text-[#1E1C1A] transition-colors hover:bg-[#F0F4F1] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    もう一度練習
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchMode('guide')}
                    className="rounded-[4px] border border-[#C6D2CB] bg-white px-3.5 py-2 text-xs font-medium text-[#1E1C1A] transition-colors hover:bg-[#F0F4F1] whitespace-nowrap shrink-0"
                  >
                    全手順を確認
                  </button>
                  <button
                    type="button"
                    onClick={onNextLesson}
                    className="inline-flex items-center gap-1 rounded-[4px] bg-[#2B4C6F] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#233E5B] whitespace-nowrap shrink-0"
                  >
                    次の定石へ
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : quizStep ? (
              <>
                <div className="flex items-center justify-between text-xs text-[#615C55]">
                  <span className="font-semibold text-[#1E1C1A] tabular-nums">
                    第 {quizIndex + 1} / {quizTotal} 問 · {quizStep.moveNumber}手目（{quizStep.color === 'B' ? '黒番' : '白番'}）
                  </span>
                  <span className="tabular-nums">
                    {quizWaitingReply ? '相手が応手しています…' : '碁盤か下の候補から選択'}
                  </span>
                </div>

                <p className="text-[14px] font-medium leading-relaxed text-[#1E1C1A]">
                  {quizStep.quizPrompt}
                </p>

                {/* Candidate choices list (shuffled deterministically) */}
                <div className="space-y-2">
                  {displayedCandidates.map((cand) => {
                    const isSelected = quizSelectedCandidate?.coord === cand.coord;
                    const showOutcome = quizSelectedCandidate !== null;
                    const borderColor =
                      showOutcome && isSelected
                        ? cand.grade === 'best'
                          ? 'border-[#2E6F4E] bg-[#F3F8F5]'
                          : cand.grade === 'good'
                            ? 'border-[#2B4C6F] bg-[#F3F6FA]'
                            : 'border-[#B83B2E] bg-[#FBF4F3]'
                        : showOutcome && cand.grade === 'best'
                          ? 'border-[#2E6F4E]/50 bg-[#F7FAF8]'
                          : 'border-[#E2DDD3] bg-[#FBFAF8] hover:border-[#2B4C6F]/60 hover:bg-white';

                    return (
                      <button
                        key={cand.coord}
                        type="button"
                        disabled={quizWaitingReply}
                        onClick={() => onSelectQuizCandidate(cand)}
                        className={`flex w-full items-start justify-between gap-3 rounded-[5px] border px-3.5 py-2.5 text-left transition-colors ${borderColor} disabled:opacity-60`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#2B4C6F] tabular-nums">
                              {cand.coord}
                            </span>
                            <span className="text-[13px] font-medium text-[#1E1C1A]">
                              {showOutcome
                                ? cand.label
                                : `${cand.shapeName ?? '候補手'}`}
                            </span>
                          </div>
                          {showOutcome && (isSelected || cand.grade === 'best') && (
                            <p className="mt-1 text-xs leading-relaxed text-[#47423C]">
                              {cand.reason}
                            </p>
                          )}
                        </div>
                        <span className="mt-0.5 shrink-0">
                          {showOutcome ? (
                            cand.grade === 'best' ? (
                              <CheckCircle2 className="h-4 w-4 text-[#2E6F4E]" />
                            ) : cand.grade === 'good' ? (
                              <Circle className="h-4 w-4 text-[#2B4C6F]" />
                            ) : (
                              <XCircle className="h-4 w-4 text-[#B83B2E]" />
                            )
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5 text-[#9C968B]" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom feedback if user clicked a non-candidate intersection */}
                {quizCustomFeedback && (
                  <div className="rounded-[5px] border border-[#E5DEC9] bg-[#FAF7EF] p-3 text-xs leading-relaxed text-[#4E4632]">
                    {quizCustomFeedback}
                  </div>
                )}

                {/* Advance / Retry controls after answering */}
                {quizSelectedCandidate && !quizWaitingReply && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDE9E1] pt-3">
                    <span
                      className={`text-xs font-semibold ${
                        quizSelectedCandidate.grade === 'best'
                          ? 'text-[#2E6F4E]'
                          : quizSelectedCandidate.grade === 'good'
                            ? 'text-[#2B4C6F]'
                            : 'text-[#B83B2E]'
                      }`}
                    >
                      {quizSelectedCandidate.grade === 'best'
                        ? '★ 正解です。次の局面へ進みましょう。'
                        : quizSelectedCandidate.grade === 'good'
                          ? '○ 有力な次善手です。おすすめ手（★）も確認してみましょう。'
                          : '× この手は危険があります。理由を確認して選び直せます。'}
                    </span>
                    <button
                      type="button"
                      onClick={onQuizAdvance}
                      className="inline-flex items-center gap-1 rounded-[4px] bg-[#2B4C6F] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#233E5B] whitespace-nowrap shrink-0"
                    >
                      {quizSelectedCandidate.grade === 'best' ? '次へ進む' : '正解の手で進む'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}

        {/* ================= FREE PRACTICE MODE ================= */}
        {mode === 'free' && (
          <div className="panel-fade mt-5 space-y-3">
            <p className="text-[13px] leading-relaxed text-[#4A4640]">
              9路盤の好きな場所に交互に石を置けます。着手のたびに「優先度・形・次の要所」を下にフィードバックします。
            </p>
            {board.history.length > 0 && (
              <div className="border-t border-[#EDE9E1] pt-3">
                <div className="mb-1.5 text-xs font-semibold text-[#615C55]">直近の手順</div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-[#3D3934] tabular-nums">
                  {board.history.slice(-12).map((h) => (
                    <span key={h.moveNumber}>
                      {h.moveNumber}.{h.color === 'B' ? '黒' : '白'}
                      {h.coord ?? 'パス'}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Active Reference Branch (参考図) info — hidden until quiz answer is revealed */}
        {activeBranch && !hideQuizSpoilers && (
          <div className="mt-4 border-t border-[#EDE9E1] pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1E1C1A]">{activeBranch.title}</span>
              <button
                type="button"
                onClick={onToggleBranches}
                className="text-xs font-medium text-[#2B4C6F] underline-offset-4 hover:underline whitespace-nowrap shrink-0"
              >
                {showBranches ? '盤面表示を隠す' : '盤面に表示'}
              </button>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#57524B]">{activeBranch.description}</p>
            {showBranches && (
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#3D3934]">
                {activeBranch.stones.map((s) => (
                  <span key={`${s.coord}-${s.label}`} className="tabular-nums">
                    <span className="font-mono font-semibold text-[#2B4C6F]">{s.label}</span>{' '}
                    {s.coord}：{s.note}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Opening / Midgame Coach Card */}
      <section className="rounded-[6px] border border-[#E2DDD3] bg-white p-5 shadow-[0_1px_2px_rgba(30,28,26,0.03)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[#2B4C6F]" />
            <h3 className="text-sm font-semibold text-[#1E1C1A]">序盤〜中盤の指南</h3>
          </div>
          {coachAdvice && (
            <span className="text-[11px] text-[#615C55] whitespace-nowrap">
              {coachAdvice.source === 'gemini' ? 'AIコーチ解説' : '内蔵コーチ（ルールベース）'}
            </span>
          )}
        </div>

        {/* Rule-based instant feedback on the latest move */}
        <dl className="mt-3 space-y-2.5 text-[12.5px] leading-relaxed">
          <div>
            <dt className="font-semibold text-[#615C55]">1. 中央・隅・辺の優先度</dt>
            <dd className="mt-0.5 text-[#2E2B27]">
              {hideQuizSpoilers
                ? '回答後に優先度の評価を表示します。'
                : moveFeedback.priorityCheck}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-[#615C55]">2. 石の間隔・つながり</dt>
            <dd className="mt-0.5 text-[#2E2B27]">{moveFeedback.shapeCheck}</dd>
          </div>
          <div>
            <dt className="font-semibold text-[#615C55]">3. 次の要所ヒント</dt>
            <dd className="mt-0.5 text-[#2E2B27]">
              {hideQuizSpoilers
                ? '回答後に要所候補のヒントを表示します。'
                : moveFeedback.nextStepHint}
            </dd>
          </div>
        </dl>

        {/* On-demand "Ask next move thinking" button */}
        <div className="mt-4 border-t border-[#EDE9E1] pt-3.5">
          <button
            type="button"
            onClick={onAskCoach}
            disabled={coachLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[5px] border border-[#2B4C6F]/30 bg-[#F4F7FA] px-4 py-2.5 text-[13px] font-medium text-[#2B4C6F] transition-colors hover:bg-[#EBF1F6] disabled:opacity-60 whitespace-nowrap"
          >
            {coachLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                考え方をまとめています…
              </>
            ) : (
              <>
                <MessageSquare className="h-4 w-4" />
                次の1手の考え方を聞く
              </>
            )}
          </button>

          {coachAdvice && (
            <div className="panel-fade mt-3 space-y-2 rounded-[5px] bg-[#F8F6F2] p-3.5 text-[12.5px] leading-relaxed text-[#2C2925]">
              <p className="font-semibold text-[#1E1C1A]">{coachAdvice.headline}</p>
              <p>{coachAdvice.reasoning}</p>
              <p className="text-[#4F4A44]">{coachAdvice.bigPointAdvice}</p>
              {coachAdvice.suggestedCoords.length > 0 && (
                <p className="font-mono text-[11.5px] text-[#2B4C6F] tabular-nums">
                  盤面マーク中の候補：{coachAdvice.suggestedCoords.join(' · ')}
                </p>
              )}
              {coachAdvice.source === 'fallback' && coachAdvice.fallbackReason === 'missing_key' && (
                <p className="pt-1 text-[11px] text-[#7A746A]">
                  ※ 内蔵の定石辞書・局所評価ロジックによる解説です。
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Quiet secondary guide hint */}
      {mode === 'guide' && board.moveCount > 0 && (
        <button
          type="button"
          onClick={onGuidePrev}
          className="inline-flex items-center justify-center gap-1.5 text-xs text-[#615C55] transition-colors hover:text-[#1E1C1A] lg:hidden"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          1手戻して確認
        </button>
      )}
    </aside>
  );
};
