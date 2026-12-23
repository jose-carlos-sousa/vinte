import { useCallback, useEffect, useState } from 'react';
import type { ExamPack, ExamSummary } from '../../shared/types';
import { loadExamPack, loadExamSummaries } from './offline';
import { useOnline } from './use-online';

export function useExamSummaries() {
  const online = useOnline();
  const [summaries, setSummaries] = useState<ExamSummary[] | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let active = true;
    setSummaries(null);
    void loadExamSummaries(online).then((loaded) => {
      if (active) setSummaries(loaded);
    });
    return () => {
      active = false;
    };
  }, [online, reloadToken]);

  const reload = useCallback(() => setReloadToken((value) => value + 1), []);
  return { summaries, reload, online };
}

export function useExamPack(idOrSlug: string | undefined) {
  const online = useOnline();
  const [pack, setPack] = useState<ExamPack | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let active = true;
    if (!idOrSlug) {
      setPack(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    void loadExamPack(idOrSlug, online).then((loaded) => {
      if (!active) return;
      setPack(loaded);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [idOrSlug, online, reloadToken]);

  const reload = useCallback(() => setReloadToken((value) => value + 1), []);
  return { pack, loading, reload, online };
}
