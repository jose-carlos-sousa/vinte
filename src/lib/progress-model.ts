import { masteryPercent } from '../../shared/scoring';
import type { ExamPack, ExamQuestion, QuickItem } from '../../shared/types';

export interface QuestionMeta {
  key: string;
  examId: string;
  questionId: string;
  examTitle: string;
  subjectSlug?: string;
  year: number;
  phaseLabel: string;
  number: string;
  topics: string[];
  points: number;
  kind: ExamQuestion['kind'];
}

export interface QuestionProgress {
  attempts: number;
  correct: number;
  lastAt: string;
  lastCorrect: boolean;
  saved: boolean;
  mistake: boolean;
  reviewStage: number;
  dueAt?: string;
}

export interface TopicProgress {
  attempts: number;
  correct: number;
  lastAt?: string;
}

export interface DayProgress {
  xp: number;
  questions: number;
}

export interface ProgressState {
  xp: number;
  dailyGoal: number;
  days: Record<string, DayProgress>;
  topics: Record<string, TopicProgress>;
  questions: Record<string, QuestionProgress>;
  meta: Record<string, QuestionMeta>;
  streak: { count: number; lastCompletedDate?: string };
  recentQuick: string[];
  totalAttempts: number;
  totalCorrect: number;
}

export interface AttemptInput {
  meta: QuestionMeta;
  correct: boolean;
  quick?: boolean;
}

export const DAILY_GOAL_OPTIONS = [20, 30, 50, 80] as const;

export function questionKey(examId: string, questionId: string): string {
  return `${examId}:${questionId}`;
}

export function defaultProgress(): ProgressState {
  return {
    xp: 0,
    dailyGoal: 30,
    days: {},
    topics: {},
    questions: {},
    meta: {},
    streak: { count: 0 },
    recentQuick: [],
    totalAttempts: 0,
    totalCorrect: 0,
  };
}

export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateFromKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function dayDifference(fromKey: string, toKey: string): number {
  const from = dateFromKey(fromKey).getTime();
  const to = dateFromKey(toKey).getTime();
  return Math.round((to - from) / 86_400_000);
}

function addDaysIso(now: Date, days: number): string {
  const next = new Date(now);
  next.setDate(next.getDate() + days);
  return next.toISOString();
}

export function clampProgress(stored: Partial<ProgressState> | null | undefined): ProgressState {
  if (!stored) return defaultProgress();
  return {
    ...defaultProgress(),
    ...stored,
    days: stored.days ?? {},
    topics: stored.topics ?? {},
    questions: stored.questions ?? {},
    meta: stored.meta ?? {},
    streak: stored.streak ?? { count: 0 },
    recentQuick: stored.recentQuick ?? [],
  };
}

export function metaFromQuick(item: QuickItem): QuestionMeta {
  return {
    key: questionKey(item.examId, item.questionId),
    examId: item.examId,
    questionId: item.questionId,
    examTitle: item.examTitle,
    subjectSlug: item.subjectSlug,
    year: item.year,
    phaseLabel: item.phaseLabel,
    number: item.number,
    topics: item.topics,
    points: item.points,
    kind: item.kind,
  };
}

export function metaFromQuestion(exam: ExamPack, question: ExamQuestion): QuestionMeta {
  return {
    key: questionKey(exam.id, question.id),
    examId: exam.id,
    questionId: question.id,
    examTitle: exam.title,
    subjectSlug: exam.subject.slug,
    year: exam.year,
    phaseLabel: exam.phaseLabel,
    number: question.number,
    topics: question.topics,
    points: question.points,
    kind: question.kind,
  };
}

export function attemptXp(previous: QuestionProgress | undefined, correct: boolean, today: string): number {
  if (!previous || previous.attempts === 0) return correct ? 10 : 2;
  const lastDay = localDateKey(new Date(previous.lastAt));
  if (lastDay !== today) return correct ? 6 : 1;
  return correct ? 2 : 0;
}

export function applyAttempt(
  state: ProgressState,
  input: AttemptInput,
  now: Date = new Date(),
): { state: ProgressState; xpAwarded: number } {
  const today = localDateKey(now);
  const todayIso = now.toISOString();
  const key = input.meta.key;
  const previous = state.questions[key];
  const earned = attemptXp(previous, input.correct, today);
  const day = state.days[today] ?? { xp: 0, questions: 0 };
  const nextDay = { xp: day.xp + earned, questions: day.questions + 1 };

  let streak = state.streak;
  if (streak.lastCompletedDate !== today && nextDay.xp >= state.dailyGoal) {
    if (!streak.lastCompletedDate) {
      streak = { count: 1, lastCompletedDate: today };
    } else if (dayDifference(streak.lastCompletedDate, today) === 1) {
      streak = { count: streak.count + 1, lastCompletedDate: today };
    } else {
      streak = { count: 1, lastCompletedDate: today };
    }
  }

  let question: QuestionProgress = {
    attempts: (previous?.attempts ?? 0) + 1,
    correct: (previous?.correct ?? 0) + (input.correct ? 1 : 0),
    lastAt: todayIso,
    lastCorrect: input.correct,
    saved: previous?.saved ?? false,
    mistake: previous?.mistake ?? false,
    reviewStage: previous?.reviewStage ?? 0,
    dueAt: previous?.dueAt,
  };

  if (!input.correct) {
    question = { ...question, mistake: true, reviewStage: 0, dueAt: todayIso };
  } else if (previous?.mistake) {
    const nextStage = (previous.reviewStage ?? 0) + 1;
    if (nextStage > 3) {
      question = { ...question, mistake: false, reviewStage: 3, dueAt: undefined };
    } else {
      const delays = [1, 3, 7];
      question = {
        ...question,
        mistake: true,
        reviewStage: nextStage,
        dueAt: addDaysIso(now, delays[nextStage - 1] ?? 7),
      };
    }
  }

  const topics = { ...state.topics };
  for (const topic of input.meta.topics) {
    const topicProgress = topics[topic] ?? { attempts: 0, correct: 0 };
    topics[topic] = {
      attempts: topicProgress.attempts + 1,
      correct: topicProgress.correct + (input.correct ? 1 : 0),
      lastAt: todayIso,
    };
  }

  const recentQuick = input.quick
    ? [key, ...state.recentQuick.filter((candidate) => candidate !== key)].slice(0, 12)
    : state.recentQuick;

  return {
    xpAwarded: earned,
    state: {
      ...state,
      xp: state.xp + earned,
      days: { ...state.days, [today]: nextDay },
      questions: { ...state.questions, [key]: question },
      meta: { ...state.meta, [key]: input.meta },
      topics,
      streak,
      recentQuick,
      totalAttempts: state.totalAttempts + 1,
      totalCorrect: state.totalCorrect + (input.correct ? 1 : 0),
    },
  };
}

export function setQuestionSaved(
  state: ProgressState,
  meta: QuestionMeta,
  saved: boolean,
): ProgressState {
  const previous = state.questions[meta.key];
  return {
    ...state,
    meta: { ...state.meta, [meta.key]: meta },
    questions: {
      ...state.questions,
      [meta.key]: {
        attempts: previous?.attempts ?? 0,
        correct: previous?.correct ?? 0,
        lastAt: previous?.lastAt ?? new Date(0).toISOString(),
        lastCorrect: previous?.lastCorrect ?? false,
        saved,
        mistake: previous?.mistake ?? false,
        reviewStage: previous?.reviewStage ?? 0,
        dueAt: previous?.dueAt,
      },
    },
  };
}

export function setDailyGoal(state: ProgressState, dailyGoal: number): ProgressState {
  return { ...state, dailyGoal };
}

export function topicMastery(state: ProgressState, topic: string, now: Date = new Date()): number {
  const topicProgress = state.topics[topic];
  if (!topicProgress) return 0;
  const lastAt = topicProgress.lastAt ? new Date(topicProgress.lastAt) : undefined;
  const days = lastAt
    ? Math.max(0, Math.floor((now.getTime() - lastAt.getTime()) / 86_400_000))
    : undefined;
  return masteryPercent(topicProgress.attempts, topicProgress.correct, days);
}

export function isDue(state: ProgressState, key: string, now: Date = new Date()): boolean {
  const question = state.questions[key];
  if (!question?.mistake) return false;
  return !question.dueAt || new Date(question.dueAt).getTime() <= now.getTime();
}

export function prioritizeQuick(
  items: QuickItem[],
  state: ProgressState,
  now: Date = new Date(),
): QuickItem[] {
  const recent = new Map(state.recentQuick.map((key, index) => [key, index]));
  const weakTopics = new Map<string, boolean>();
  const isWeak = (topic: string) => {
    const cached = weakTopics.get(topic);
    if (cached !== undefined) return cached;
    const topicProgress = state.topics[topic];
    const weak = Boolean(topicProgress && topicMastery(state, topic, now) < 60);
    weakTopics.set(topic, weak);
    return weak;
  };

  const score = (item: QuickItem): number => {
    const key = questionKey(item.examId, item.questionId);
    const progress = state.questions[key];
    const recency = recent.get(key);
    const penalty = recency === undefined ? 0 : (12 - recency) * 90;
    if (progress?.mistake && isDue(state, key, now)) return 5000 - penalty;
    if (progress?.mistake) return 3200 - penalty;
    if (item.topics.some(isWeak)) return 2500 - penalty;
    if (!progress) return 2000 - penalty;
    return 1000 - penalty;
  };

  return [...items].sort(
    (a, b) => score(b) - score(a) || b.year - a.year || a.id.localeCompare(b.id),
  );
}

export interface ActivityStats {
  activeDays: number;
  currentStreak: number;
  bestStreak: number;
}

export function activityStats(
  days: Record<string, DayProgress>,
  now: Date = new Date(),
): ActivityStats {
  const activeDates = Object.entries(days)
    .filter(([, entry]) => entry.questions > 0)
    .map(([key]) => key)
    .sort();
  const activeSet = new Set(activeDates);

  const today = localDateKey(now);
  const cursorDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!activeSet.has(today)) cursorDate.setDate(cursorDate.getDate() - 1);

  let currentStreak = 0;
  let cursor = localDateKey(cursorDate);
  while (activeSet.has(cursor)) {
    currentStreak += 1;
    const [year, month, day] = cursor.split('-').map(Number);
    const previous = new Date(year, month - 1, day);
    previous.setDate(previous.getDate() - 1);
    cursor = localDateKey(previous);
  }

  let bestStreak = 0;
  let run = 0;
  let previousKey: string | undefined;
  for (const key of activeDates) {
    run = previousKey && dayDifference(previousKey, key) === 1 ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    previousKey = key;
  }

  return { activeDays: activeDates.length, currentStreak, bestStreak };
}

export interface ActivityCell {
  date: string;
  questions: number;
  xp: number;
}

export interface ActivityWeek {
  days: Array<ActivityCell | null>;
}

export interface ActivityCalendar {
  weeks: ActivityWeek[];
  monthLabels: Array<{ weekIndex: number; label: string }>;
  totalQuestions: number;
}

const MONTH_LABELS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function activityLevel(questions: number): 0 | 1 | 2 | 3 | 4 {
  if (questions <= 0) return 0;
  if (questions <= 2) return 1;
  if (questions <= 5) return 2;
  if (questions <= 9) return 3;
  return 4;
}

export function buildActivityCalendar(
  days: Record<string, DayProgress>,
  now: Date = new Date(),
  weekCount = 53,
): ActivityCalendar {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = localDateKey(today);
  const mondayOffset = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(start.getDate() - mondayOffset - (weekCount - 1) * 7);

  const weeks: ActivityWeek[] = [];
  const monthLabels: Array<{ weekIndex: number; label: string }> = [];
  let previousMonth = -1;
  let totalQuestions = 0;

  for (let weekIndex = 0; weekIndex < weekCount; weekIndex += 1) {
    const weekDays: Array<ActivityCell | null> = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = new Date(start);
      date.setDate(start.getDate() + weekIndex * 7 + dayIndex);
      const dateKey = localDateKey(date);
      if (dateKey > todayKey) {
        weekDays.push(null);
        continue;
      }
      const entry = days[dateKey];
      const questions = entry?.questions ?? 0;
      const xp = entry?.xp ?? 0;
      totalQuestions += questions;
      weekDays.push({ date: dateKey, questions, xp });

      const month = date.getMonth();
      if (month !== previousMonth && date.getDate() <= 7) {
        if (monthLabels[monthLabels.length - 1]?.weekIndex !== weekIndex) {
          monthLabels.push({ weekIndex, label: MONTH_LABELS[month] ?? '' });
        }
      }
      previousMonth = month;
    }
    weeks.push({ days: weekDays });
  }

  if (monthLabels.length > 0 && monthLabels[0].weekIndex > 0) {
    monthLabels[0] = { ...monthLabels[0], weekIndex: 0 };
  }

  return { weeks, monthLabels, totalQuestions };
}
