import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { readProgress, writeProgress } from './db';
import {
  applyAttempt,
  clampProgress,
  defaultProgress,
  setDailyGoal,
  setQuestionSaved,
  type ProgressState,
  type QuestionMeta,
} from './progress-model';

interface ProgressContextValue {
  ready: boolean;
  state: ProgressState;
  recordAttempt: (meta: QuestionMeta, correct: boolean, quick?: boolean) => number;
  toggleSaved: (meta: QuestionMeta) => boolean;
  setSaved: (meta: QuestionMeta, saved: boolean) => void;
  setGoal: (goal: number) => void;
  resetProgress: () => void;
}

const ProgressContext = createContext<ProgressContextValue | null>(null);

export function ProgressProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ProgressState>(defaultProgress);
  const stateRef = useRef(state);
  const [ready, setReady] = useState(false);

  const commit = useCallback((next: ProgressState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    let active = true;
    void readProgress().then((stored) => {
      if (!active) return;
      const loaded = clampProgress(stored);
      stateRef.current = loaded;
      setState(loaded);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    void writeProgress(state);
  }, [state, ready]);

  const recordAttempt = useCallback(
    (meta: QuestionMeta, correct: boolean, quick = false): number => {
      const result = applyAttempt(stateRef.current, { meta, correct, quick });
      commit(result.state);
      return result.xpAwarded;
    },
    [commit],
  );

  const toggleSaved = useCallback(
    (meta: QuestionMeta): boolean => {
      const nextSaved = !(stateRef.current.questions[meta.key]?.saved ?? false);
      commit(setQuestionSaved(stateRef.current, meta, nextSaved));
      return nextSaved;
    },
    [commit],
  );

  const setSaved = useCallback(
    (meta: QuestionMeta, saved: boolean) => {
      commit(setQuestionSaved(stateRef.current, meta, saved));
    },
    [commit],
  );

  const setGoal = useCallback(
    (goal: number) => {
      commit(setDailyGoal(stateRef.current, goal));
    },
    [commit],
  );

  const resetProgress = useCallback(() => {
    commit(defaultProgress());
  }, [commit]);

  const value = useMemo<ProgressContextValue>(
    () => ({ ready, state, recordAttempt, toggleSaved, setSaved, setGoal, resetProgress }),
    [ready, state, recordAttempt, toggleSaved, setSaved, setGoal, resetProgress],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const context = useContext(ProgressContext);
  if (!context) throw new Error('useProgress must be used inside ProgressProvider.');
  return context;
}
