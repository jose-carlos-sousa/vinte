import { ArrowRight, Check, Loader2, Plus, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { QuestionSearchFilters, QuestionSearchRecord } from '../../shared/question-search';
import { TOPICS, topicLabel, type QuestionKind } from '../../shared/types';
import { LibraryTabs } from '../components/LibraryTabs';
import { RichContent } from '../components/RichContent';
import { useMockTest } from '../lib/mock-test';
import { loadQuestionSearch } from '../lib/offline';
import { formatPoints, kindLabel } from '../lib/question-state';
import { useExamSummaries } from '../lib/use-exams';
import { useOnline } from '../lib/use-online';

const PAGE_SIZE = 15;

const KIND_OPTIONS: Array<{ value: '' | QuestionKind; label: string }> = [
  { value: '', label: 'Todos os tipos' },
  { value: 'multiple-choice', label: 'Escolha múltipla' },
  { value: 'short-answer', label: 'Resposta curta' },
  { value: 'multi-selection', label: 'Seleção múltipla' },
  { value: 'constructed', label: 'Resposta aberta' },
];

interface ActiveFilters {
  query: string;
  topic: string;
  year: string;
  kind: string;
}

export function QuestionSearchPage() {
  const online = useOnline();
  const [searchParams, setSearchParams] = useSearchParams();
  const { summaries } = useExamSummaries();
  const { has, toggle } = useMockTest();

  const query = searchParams.get('q') ?? '';
  const topic = searchParams.get('tema') ?? '';
  const year = searchParams.get('ano') ?? '';
  const kind = searchParams.get('tipo') ?? '';

  const [active, setActive] = useState<ActiveFilters>({ query, topic, year, kind });
  const [items, setItems] = useState<QuestionSearchRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setActive({ query, topic, year, kind });
    }, query !== active.query ? 180 : 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, topic, year, kind]);

  const years = useMemo(
    () => [...new Set((summaries ?? []).map((exam) => exam.year))].sort((a, b) => b - a),
    [summaries],
  );

  const filters = useMemo<QuestionSearchFilters>(
    () => ({
      topic: active.topic || undefined,
      year: active.year ? Number(active.year) : undefined,
      kind: (active.kind as QuestionKind) || undefined,
    }),
    [active.topic, active.year, active.kind],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void loadQuestionSearch(online, active.query, filters, { limit: PAGE_SIZE, offset: 0 })
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setTotal(result.total);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [online, active.query, filters]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const hasFilters = Boolean(query || topic || year || kind);

  const clearFilters = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
    setActive({ query: '', topic: '', year: '', kind: '' });
  };

  const loadMore = async () => {
    if (loadingMore || items.length >= total) return;
    setLoadingMore(true);
    try {
      const result = await loadQuestionSearch(online, active.query, filters, {
        limit: PAGE_SIZE,
        offset: items.length,
      });
      setItems((current) => [...current, ...result.items]);
      setTotal(result.total);
    } finally {
      setLoadingMore(false);
    }
  };

  const showInitialSkeleton = loading && items.length === 0;

  return (
    <div className="page search-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Biblioteca oficial</p>
          <h1>Perguntas</h1>
          <p className="page-lead">
            Pesquisa enunciados, tópicos e anos. Junta perguntas de exames diferentes num teste
            teu.
          </p>
        </div>
      </header>

      <LibraryTabs />

      {!online ? (
        <p className="offline-inline" role="status">
          <RotateCcw size={15} aria-hidden="true" /> Sem ligação: a pesquisa usa apenas os exames
          guardados neste dispositivo.
        </p>
      ) : null}

      <section className="card search-card" aria-label="Pesquisar perguntas">
        <label className="search-input-wrap" htmlFor="question-search">
          <Search size={19} aria-hidden="true" />
          <input
            id="question-search"
            type="search"
            value={query}
            onChange={(event) => updateParam('q', event.target.value)}
            placeholder="Pesquisa por enunciado, tópico ou palavra…"
            autoComplete="off"
            spellCheck={false}
          />
          {loading && items.length > 0 ? (
            <Loader2 size={17} className="spin search-spinner" aria-label="A atualizar resultados" />
          ) : null}
        </label>
        <div className="search-filters">
          <label className="field-group">
            <span>Tema</span>
            <select value={topic} onChange={(event) => updateParam('tema', event.target.value)}>
              <option value="">Todos os temas</option>
              {TOPICS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-group">
            <span>Ano</span>
            <select value={year} onChange={(event) => updateParam('ano', event.target.value)}>
              <option value="">Todos os anos</option>
              {years.map((option) => (
                <option key={option} value={String(option)}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="field-group">
            <span>Tipo</span>
            <select value={kind} onChange={(event) => updateParam('tipo', event.target.value)}>
              {KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {hasFilters ? (
            <button type="button" className="btn btn-ghost btn-sm search-clear" onClick={clearFilters}>
              <RotateCcw size={15} aria-hidden="true" /> Limpar
            </button>
          ) : null}
        </div>
      </section>

      <div className="results-row search-results-row" aria-live="polite">
        <p>
          {loading && items.length === 0
            ? 'A procurar perguntas…'
            : `${total} ${total === 1 ? 'pergunta encontrada' : 'perguntas encontradas'}`}
          {!loading && items.length > 0 && items.length < total
            ? ` · a mostrar ${items.length}`
            : ''}
        </p>
      </div>

      {showInitialSkeleton ? (
        <div className="search-results" aria-label="A carregar perguntas">
          {[0, 1, 2].map((item) => (
            <div key={item} className="card search-result-card search-result-skeleton">
              <div className="skeleton-line skeleton-short" />
              <div className="skeleton-line" />
              <div className="skeleton-line skeleton-mid" />
            </div>
          ))}
        </div>
      ) : null}

      {!showInitialSkeleton && items.length === 0 ? (
        <section className="empty-state card">
          <div className="empty-icon" aria-hidden="true">
            <Search size={28} />
          </div>
          <h2>Sem perguntas para esta pesquisa</h2>
          <p>
            {online
              ? 'Tenta outra palavra, tópico ou ano. Também podes limpar os filtros.'
              : 'Não há exames guardados com esta pesquisa. Liga-te à Internet para pesquisar em todos os exames.'}
          </p>
          {hasFilters ? (
            <button type="button" className="btn btn-secondary" onClick={clearFilters}>
              <RotateCcw size={16} aria-hidden="true" /> Limpar pesquisa
            </button>
          ) : (
            <Link to="/exams" className="btn btn-primary">
              Ver exames
            </Link>
          )}
        </section>
      ) : null}

      {items.length > 0 ? (
        <div className={`search-results ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
          {items.map((record) => {
            const inTest = has(record.examId, record.questionId);
            return (
              <article
                key={record.id}
                className={`card search-result-card ${inTest ? 'is-selected' : ''}`}
              >
                <div className="search-result-top">
                  <div className="exam-badge-row">
                    <span className="year-badge">{record.examYear}</span>
                    <span className="phase-badge">{record.phaseLabel}</span>
                    <span className="tag">{kindLabel({ kind: record.kind })}</span>
                    <span className="tag tag-points">{formatPoints(record.points)} pts</span>
                    {record.quick ? <span className="tag tag-quick">Quick</span> : null}
                  </div>
                  <span className="search-result-number">Item {record.number}</span>
                </div>
                <p className="search-result-exam">{record.examTitle}</p>
                {record.preview.length > 0 ? (
                  <div className="search-result-preview">
                    <RichContent blocks={record.preview} />
                  </div>
                ) : null}
                <div className="search-result-foot">
                  <div className="topic-row">
                    {record.topics.map((entry) => (
                      <span key={entry} className="topic-pill">
                        {topicLabel(entry, record.subjectSlug)}
                      </span>
                    ))}
                  </div>
                  <div className="search-result-actions">
                    <Link
                      to={`/exams/${record.examId}/q/${record.questionId}`}
                      className="btn btn-ghost btn-sm"
                    >
                      Abrir item <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      className={`btn btn-sm ${inTest ? 'btn-secondary' : 'btn-primary'}`}
                      aria-pressed={inTest}
                      onClick={() => toggle(record.examId, record.questionId)}
                    >
                      {inTest ? (
                        <Check size={15} aria-hidden="true" />
                      ) : (
                        <Plus size={15} aria-hidden="true" />
                      )}
                      {inTest ? 'No teste' : 'Adicionar ao teste'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
          {items.length < total ? (
            <button
              type="button"
              className="btn btn-secondary search-more"
              onClick={() => void loadMore()}
              disabled={loadingMore}
            >
              {loadingMore ? <Loader2 size={16} className="spin" aria-hidden="true" /> : null}
              {loadingMore ? 'A carregar…' : 'Mostrar mais perguntas'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
