import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export interface MockQuestionRef {
  examId: string;
  questionId: string;
}

interface MockTestContextValue {
  selections: MockQuestionRef[];
  count: number;
  has: (examId: string, questionId: string) => boolean;
  add: (examId: string, questionId: string) => void;
  remove: (examId: string, questionId: string) => void;
  toggle: (examId: string, questionId: string) => boolean;
  clear: () => void;
}

const STORAGE_KEY = 'vinte.mock-selections.v1';

const MockTestContext = createContext<MockTestContextValue | null>(null);

function refKey(examId: string, questionId: string): string {
  return `${examId}:${questionId}`;
}

function readStored(): MockQuestionRef[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const valid: MockQuestionRef[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as { examId?: unknown; questionId?: unknown };
      if (typeof candidate.examId !== 'string' || typeof candidate.questionId !== 'string') continue;
      if (!candidate.examId || !candidate.questionId) continue;
      const key = refKey(candidate.examId, candidate.questionId);
      if (seen.has(key)) continue;
      seen.add(key);
      valid.push({ examId: candidate.examId, questionId: candidate.questionId });
    }
    return valid;
  } catch {
    return [];
  }
}

export function MockTestProvider({ children }: { children: ReactNode }) {
  const [selections, setSelections] = useState<MockQuestionRef[]>(readStored);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(selections));
    } catch {
      // Private browsing can block storage; the selection still works for this session.
    }
  }, [selections]);

  const add = useCallback((examId: string, questionId: string) => {
    setSelections((current) =>
      current.some((item) => item.examId === examId && item.questionId === questionId)
        ? current
        : [...current, { examId, questionId }],
    );
  }, []);

  const remove = useCallback((examId: string, questionId: string) => {
    setSelections((current) =>
      current.filter((item) => !(item.examId === examId && item.questionId === questionId)),
    );
  }, []);

  const toggle = useCallback((examId: string, questionId: string): boolean => {
    let added = false;
    setSelections((current) => {
      const exists = current.some((item) => item.examId === examId && item.questionId === questionId);
      if (exists) {
        added = false;
        return current.filter((item) => !(item.examId === examId && item.questionId === questionId));
      }
      added = true;
      return [...current, { examId, questionId }];
    });
    return added;
  }, []);

  const clear = useCallback(() => setSelections([]), []);

  const value = useMemo<MockTestContextValue>(() => {
    const keys = new Set(selections.map((item) => refKey(item.examId, item.questionId)));
    return {
      selections,
      count: selections.length,
      has: (examId, questionId) => keys.has(refKey(examId, questionId)),
      add,
      remove,
      toggle,
      clear,
    };
  }, [selections, add, remove, toggle, clear]);

  return <MockTestContext.Provider value={value}>{children}</MockTestContext.Provider>;
}

export function useMockTest(): MockTestContextValue {
  const context = useContext(MockTestContext);
  if (!context) throw new Error('useMockTest must be used inside MockTestProvider.');
  return context;
}
