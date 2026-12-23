import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Filter,
  ListChecks,
  RotateCcw,
  Search,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TOPICS, topicLabel, type ExamPhase } from '../../shared/types';
import { LibraryTabs } from '../components/LibraryTabs';
import { getSavedPacks } from '../lib/db';
import { useExamSummaries } from '../lib/use-exams';

const PHASE_ORDER: Record<ExamPhase, number> = { first: 1, second: 2, special: 3 };

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function ExamsPage() {
  const { summaries, reload, online } = useExamSummaries();
  const [year, setYear] = useState('all');
  const [phase, setPhase] = useState('all');
  const [topic, setTopic] = useState('all');
  const [query, setQuery] = useState('');
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    void getSavedPacks().then((packs) => {
      if (active) setSavedIds(new Set(packs.map((pack) => pack.id)));
    });
    return () => {
      active = false;
    };
  }, [summaries]);

  const years = useMemo(
    () => [...new Set((summaries ?? []).map((exam) => exam.year))].sort((a, b) => b - a),
    [summaries],
  );
  const phases = useMemo(() => {
    const map = new Map<string, string>();
    for (const exam of summaries ?? []) map.set(exam.phaseLabel, exam.phaseLabel);
    return [...map.values()];
  }, [summaries]);
  const availableTopics = useMemo(() => {
    const present = new Set((summaries ?? []).flatMap((exam) => exam.topics));
    return TOPICS.filter((entry) => present.has(entry.id));
  }, [summaries]);

  const filtered = useMemo(
    () =>
      (summaries ?? []).filter((exam) => {
        if (year !== 'all' && String(exam.year) !== year) return false;
        if (phase !== 'all' && exam.phaseLabel !== phase) return false;
        if (topic !== 'all' && !exam.topics.includes(topic)) return false;
        if (query.trim()) {
          const haystack = normalize(
            [
              exam.title,
              String(exam.year),
              exam.phaseLabel,
              exam.subject.name,
              ...exam.topics.map((entry) => topicLabel(entry)),
            ].join(' '),
          );
          if (!haystack.includes(normalize(query.trim()))) return false;
        }
        return true;
      }),
    [summaries, year, phase, topic, query],
  );

  const hasFilters = year !== 'all' || phase !== 'all' || topic !== 'all' || query.trim().length > 0;
  const clearFilters = () => {
    setYear('all');
    setPhase('all');
    setTopic('all');
    setQuery('');
  };

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Biblioteca oficial</p>
          <h1>Exames nacionais</h1>
          <p className="page-lead">
            Prova completa, critérios definitivos e figuras originais. Treina por itens ou faz o
            exame de ponta a ponta.
          </p>
        </div>
        {summaries && summaries.length > 0 ? (
          <div className="header-count" aria-label={`${summaries.length} exames disponíveis`}>
            <strong>{summaries.length}</strong>
            <span>{summaries.length === 1 ? 'exame' : 'exames'}</span>
          </div>
        ) : null}
      </header>

      <LibraryTabs />

      <section className="filter-card card" aria-label="Filtrar exames">
        <div className="filter-title">
          <Filter size={17} aria-hidden="true" />
          <span>Filtrar provas</span>
        </div>
        <div className="filter-grid">
          <label className="field-group field-group-search">
            <span>Pesquisar</span>
            <span className="filter-search-wrap">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                className="text-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Ano, fase ou título…"
                aria-label="Pesquisar exames"
              />
            </span>
          </label>
          <label className="field-group">
            <span>Ano</span>
            <select value={year} onChange={(event) => setYear(event.target.value)}>
              <option value="all">Todos os anos</option>
              {years.map((option) => (
                <option key={option} value={String(option)}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="field-group">
            <span>Fase</span>
            <select value={phase} onChange={(event) => setPhase(event.target.value)}>
              <option value="all">Todas as fases</option>
              {phases.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="field-group field-group-wide">
            <span>Tema</span>
            <select value={topic} onChange={(event) => setTopic(event.target.value)}>
              <option value="all">Todos os temas</option>
              {availableTopics.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          {hasFilters ? (
            <button type="button" className="btn btn-ghost btn-sm filter-clear" onClick={clearFilters}>
              <RotateCcw size={15} aria-hidden="true" /> Limpar
            </button>
          ) : null}
        </div>
      </section>

      {summaries === null ? (
        <div className="exam-grid" aria-label="A carregar exames">
          {[0, 1, 2].map((item) => (
            <div key={item} className="exam-card card exam-card-skeleton">
              <div className="skeleton-line skeleton-short" />
              <div className="skeleton-line" />
              <div className="skeleton-line skeleton-mid" />
            </div>
          ))}
        </div>
      ) : null}

      {summaries && summaries.length === 0 ? (
        <section className="empty-state card">
          <div className="empty-icon" aria-hidden="true">
            <BookOpen size={30} />
          </div>
          <h2>Sem exames disponíveis</h2>
          <p>
            {online
              ? 'Não foi possível obter a biblioteca agora. Tenta novamente ou explora as perguntas Quick já guardadas.'
              : 'Não há exames descarregados neste dispositivo. Liga-te à Internet para os consultar e guardar.'}
          </p>
          <div className="empty-actions">
            <button type="button" className="btn btn-primary" onClick={reload}>
              <RotateCcw size={16} aria-hidden="true" /> Tentar novamente
            </button>
            <Link to="/" className="btn btn-secondary">
              Ir para Quick
            </Link>
          </div>
        </section>
      ) : null}

      {summaries && summaries.length > 0 ? (
        <>
          <div className="results-row">
            <p>
              {filtered.length} de {summaries.length}{' '}
              {summaries.length === 1 ? 'exame' : 'exames'}
            </p>
            {hasFilters ? (
              <button type="button" className="text-link" onClick={clearFilters}>
                Limpar filtros
              </button>
            ) : null}
          </div>

          {filtered.length === 0 ? (
            <section className="empty-state card empty-compact">
              <h2>Nenhum exame corresponde aos filtros</h2>
              <p>Experimenta outro ano, fase ou tema.</p>
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                Limpar filtros
              </button>
            </section>
          ) : (
            <div className="exam-grid">
              {[...filtered]
                .sort(
                  (a, b) =>
                    b.year - a.year ||
                    PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase] ||
                    a.title.localeCompare(b.title),
                )
                .map((exam) => (
                  <Link
                    key={exam.id}
                    to={`/exams/${exam.id}`}
                    className="exam-card card"
                    aria-label={`Abrir ${exam.title}`}
                  >
                    <div className="exam-card-top">
                      <div className="exam-badge-row">
                        <span className="year-badge">{exam.year}</span>
                        <span className="phase-badge">{exam.phaseLabel}</span>
                      </div>
                      {savedIds.has(exam.id) ? (
                        <span className="saved-badge">
                          <CheckCircle2 size={14} aria-hidden="true" /> Offline
                        </span>
                      ) : null}
                    </div>
                    <h2>{exam.title}</h2>
                    <p className="exam-subtitle">
                      Prova {exam.subject.code} · {exam.version} · {exam.subject.name}
                    </p>
                    <div className="exam-meta-row">
                      <span>
                        <ListChecks size={15} aria-hidden="true" /> {exam.questionCount} itens
                      </span>
                      <span>
                        <Clock size={15} aria-hidden="true" /> {exam.durationMinutes} min
                      </span>
                      <span>
                        <Trophy size={15} aria-hidden="true" /> {exam.totalPoints} pts
                      </span>
                    </div>
                    <div className="exam-card-footer">
                      <span>
                        {exam.quickCount > 0
                          ? `${exam.quickCount} em Quick`
                          : 'Prática item a item'}
                      </span>
                      <span className="round-arrow" aria-hidden="true">
                        <ArrowRight size={18} />
                      </span>
                    </div>
                  </Link>
                ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
