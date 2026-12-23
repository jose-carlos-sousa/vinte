import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FilePlus2,
  Info,
  ListChecks,
  Play,
  Search,
  Shuffle,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ExamPack, ExamQuestion, QuestionGroup } from '../../shared/types';
import { LibraryTabs } from '../components/LibraryTabs';
import { QuestionView } from '../components/QuestionView';
import { RichContent } from '../components/RichContent';
import { useMockTest, type MockQuestionRef } from '../lib/mock-test';
import { loadExamPack } from '../lib/offline';
import { metaFromQuestion } from '../lib/progress-model';
import { useProgress } from '../lib/progress';
import {
  createDraft,
  draftHasProgress,
  draftScore,
  formatPoints,
  kindLabel,
  parseQuestionNumber,
  type QuestionDraft,
} from '../lib/question-state';
import { topicLabel } from '../../shared/types';
import { useOnline } from '../lib/use-online';

interface LoadedTestItem {
  ref: MockQuestionRef;
  pack: ExamPack;
  question: ExamQuestion;
  group?: QuestionGroup;
}

type Phase = 'builder' | 'running' | 'finished';

function itemKey(ref: MockQuestionRef): string {
  return `${ref.examId}:${ref.questionId}`;
}

function shuffled<T>(list: T[]): T[] {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex]!, copy[index]!];
  }
  return copy;
}

export function MockTestPage() {
  const online = useOnline();
  const { selections, remove, clear } = useMockTest();
  const { ready, state, recordAttempt, toggleSaved } = useProgress();
  const [packs, setPacks] = useState<Record<string, ExamPack | null>>({});
  const [loadingPacks, setLoadingPacks] = useState(false);
  const [phase, setPhase] = useState<Phase>('builder');
  const [shuffle, setShuffle] = useState(false);
  const [order, setOrder] = useState<LoadedTestItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, QuestionDraft>>({});

  const uniqueExamIds = useMemo(
    () => [...new Set(selections.map((item) => item.examId))].sort(),
    [selections],
  );
  const examSignature = uniqueExamIds.join('|');

  useEffect(() => {
    let active = true;
    if (uniqueExamIds.length === 0) {
      setPacks({});
      setLoadingPacks(false);
      return;
    }
    setLoadingPacks(true);
    void Promise.all(
      uniqueExamIds.map(async (examId) => {
        const pack = await loadExamPack(examId, online);
        return [examId, pack] as const;
      }),
    ).then((entries) => {
      if (!active) return;
      setPacks(Object.fromEntries(entries));
      setLoadingPacks(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examSignature, online]);

  const unavailable = useMemo(
    () =>
      loadingPacks
        ? []
        : selections.filter((ref) => packs[ref.examId] === null),
    [loadingPacks, selections, packs],
  );

  const items = useMemo<LoadedTestItem[]>(() => {
    const loaded: LoadedTestItem[] = [];
    for (const ref of selections) {
      const pack = packs[ref.examId];
      if (!pack) continue;
      const question = pack.questions.find((candidate) => candidate.id === ref.questionId);
      if (!question) continue;
      const group = pack.groups.find((candidate) => candidate.questionIds.includes(question.id));
      loaded.push({ ref, pack, question, group });
    }
    return loaded;
  }, [selections, packs]);

  const totalPoints = useMemo(
    () => items.reduce((sum, item) => sum + item.question.points, 0),
    [items],
  );
  const openCount = items.filter((item) => item.question.kind === 'constructed').length;

  const startTest = () => {
    if (items.length === 0) return;
    const next = shuffle ? shuffled(items) : items;
    setOrder(next);
    setDrafts({});
    setCurrentIndex(0);
    setPhase('running');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const hasRunningProgress = useMemo(
    () =>
      order.some((item) => {
        const draft = drafts[itemKey(item.ref)];
        return draft ? draftHasProgress(item.question, draft) : false;
      }),
    [order, drafts],
  );

  const backToBuilder = () => {
    if (phase === 'running' && hasRunningProgress) {
      const confirmLeave = window.confirm(
        'Sair do teste? As respostas desta tentativa serão perdidas.',
      );
      if (!confirmLeave) return;
    }
    setPhase('builder');
    setOrder([]);
    setDrafts({});
    setCurrentIndex(0);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const finishTest = () => {
    setPhase('finished');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const restartTest = () => {
    setDrafts({});
    setCurrentIndex(0);
    setPhase('running');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const hardReset = () => {
    if (order.length > 0 && hasRunningProgress) {
      const confirmClear = window.confirm('Limpar o teste e todas as respostas desta tentativa?');
      if (!confirmClear) return;
    }
    clear();
    setOrder([]);
    setDrafts({});
    setCurrentIndex(0);
    setPhase('builder');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const removeUnavailable = () => {
    for (const ref of unavailable) remove(ref.examId, ref.questionId);
  };

  if (phase === 'running' && order.length > 0) {
    const current = order[currentIndex] ?? order[0]!;
    const key = itemKey(current.ref);
    const draft = drafts[key] ?? createDraft();
    const meta = metaFromQuestion(current.pack, current.question);
    const saved = Boolean(state.questions[meta.key]?.saved);
    const total = order.length;
    const positionPercent = total > 0 ? ((currentIndex + 1) / total) * 100 : 0;
    const answeredCount = order.filter((item) => {
      const itemDraft = drafts[itemKey(item.ref)];
      return itemDraft ? draftHasProgress(item.question, itemDraft) : false;
    }).length;
    const maxPoints = order.reduce((sum, item) => sum + item.question.points, 0);

    const selectQuestion = (index: number) => {
      setCurrentIndex(Math.min(total - 1, Math.max(0, index)));
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    const updateDraft = (questionKey: string, patch: Partial<QuestionDraft>) => {
      setDrafts((currentDrafts) => ({
        ...currentDrafts,
        [questionKey]: { ...(currentDrafts[questionKey] ?? createDraft()), ...patch },
      }));
    };

    return (
      <div className="page session-page mock-test-page">
        <div className="session-topbar">
          <button type="button" className="back-link" onClick={backToBuilder}>
            <ArrowLeft size={17} aria-hidden="true" /> Sair do teste
          </button>
          <button type="button" className="btn btn-accent btn-sm" onClick={finishTest}>
            <CheckCircle2 size={16} aria-hidden="true" /> Terminar teste
          </button>
        </div>

        <header className="session-heading">
          <div>
            <p className="eyebrow">Teste em curso</p>
            <h1>O meu teste</h1>
            <p>
              {total} {total === 1 ? 'pergunta' : 'perguntas'} ·{' '}
              <Trophy size={14} aria-hidden="true" /> {formatPoints(maxPoints)} pts
            </p>
          </div>
          <div className="session-answered">
            <strong>
              {answeredCount} / {total}
            </strong>
            <span>perguntas trabalhadas</span>
          </div>
        </header>

        <div className="test-map" role="group" aria-label="Mapa do teste">
          {order.map((item, index) => {
            const itemDraft = drafts[itemKey(item.ref)];
            const done = itemDraft ? draftHasProgress(item.question, itemDraft) : false;
            return (
              <button
                key={itemKey(item.ref)}
                type="button"
                className={`test-map-btn ${index === currentIndex ? 'is-active' : ''} ${done ? 'is-done' : ''}`}
                onClick={() => selectQuestion(index)}
                aria-label={`Pergunta ${index + 1}${done ? ', com progresso' : ''}`}
                aria-current={index === currentIndex ? 'step' : undefined}
              >
                {index + 1}
              </button>
            );
          })}
        </div>

        <div className="session-position">
          <div className="session-position-row">
            <span>
              Pergunta <strong>{currentIndex + 1}</strong> de {total}
            </span>
            <span>{draftHasProgress(current.question, draft) ? 'Com progresso' : 'Por responder'}</span>
          </div>
          <div className="progress-track progress-track-thin" aria-hidden="true">
            <span style={{ width: `${positionPercent}%` }} />
          </div>
        </div>

        <article className="card question-card" key={key}>
          <div className="mock-question-origin">
            <span className="tag">{current.pack.title}</span>
          </div>
          <QuestionView
            question={current.question}
            group={current.group}
            draft={draft}
            onChange={(patch) => updateDraft(key, patch)}
            onAttempt={(correct) => recordAttempt(meta, correct)}
            saved={saved}
            onToggleSaved={() => toggleSaved(meta)}
          />
          <div className="question-card-footer">
            <span className="question-score-live">
              Pontuação nesta pergunta:{' '}
              <strong>{formatPoints(draftScore(current.question, draft))}</strong> /{' '}
              {formatPoints(current.question.points)}
            </span>
          </div>
        </article>

        <div className="session-nav">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => selectQuestion(currentIndex - 1)}
            disabled={currentIndex === 0}
          >
            <ArrowLeft size={17} aria-hidden="true" /> Anterior
          </button>
          {currentIndex < total - 1 ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => selectQuestion(currentIndex + 1)}
            >
              Seguinte <ArrowRight size={17} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="btn btn-accent" onClick={finishTest}>
              <Check size={17} aria-hidden="true" /> Terminar e ver resultado
            </button>
          )}
        </div>
      </div>
    );
  }

  if (phase === 'finished' && order.length > 0) {
    const graded = order.map((item) => {
      const draft = drafts[itemKey(item.ref)] ?? createDraft();
      return {
        ...item,
        draft,
        score: draftScore(item.question, draft),
      };
    });
    const totalScore = graded.reduce((sum, item) => sum + item.score, 0);
    const totalMax = graded.reduce((sum, item) => sum + item.question.points, 0);
    const answered = graded.filter((item) => draftHasProgress(item.question, item.draft)).length;
    const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;

    return (
      <div className="page results-page mock-test-page">
        <div className="session-topbar">
          <button type="button" className="back-link" onClick={backToBuilder}>
            <ArrowLeft size={17} aria-hidden="true" /> Editar seleção
          </button>
        </div>

        <section className="results-hero">
          <div>
            <p className="eyebrow eyebrow-light">Resultado estimado</p>
            <h1>
              {formatPoints(totalScore)} <span>/ {formatPoints(totalMax)} pontos</span>
            </h1>
            <p className="results-lead">
              O meu teste · {answered} de {graded.length} perguntas trabalhadas.
            </p>
            <div className="results-bar" aria-hidden="true">
              <span style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }} />
            </div>
            <p className="results-disclaimer">
              <Info size={15} aria-hidden="true" /> A pontuação combina respostas fechadas e a tua
              autoavaliação nas perguntas abertas. Perguntas não avaliadas contam 0. É uma
              estimativa de estudo, não uma classificação oficial.
            </p>
          </div>
          <div className="results-score-badge" aria-label={`${percentage}% da pontuação máxima`}>
            <strong>{percentage}%</strong>
            <span>do total</span>
          </div>
        </section>

        <div className="results-actions">
          <button type="button" className="btn btn-primary" onClick={restartTest}>
            <Play size={17} aria-hidden="true" /> Repetir teste
          </button>
          <button type="button" className="btn btn-secondary" onClick={backToBuilder}>
            <ListChecks size={17} aria-hidden="true" /> Editar seleção
          </button>
          <button type="button" className="btn btn-ghost" onClick={hardReset}>
            <Trash2 size={16} aria-hidden="true" /> Limpar teste
          </button>
        </div>

        <section className="card result-questions-card">
          <div className="section-head">
            <div>
              <p className="eyebrow">Revisão</p>
              <h2>Perguntas do teste</h2>
            </div>
          </div>
          <div className="result-question-list">
            {graded.map((item, index) => {
              const number = parseQuestionNumber(item.question.number);
              const touched = draftHasProgress(item.question, item.draft);
              return (
                <Link
                  key={itemKey(item.ref)}
                  to={`/exams/${item.pack.id}/q/${item.question.id}`}
                  className="result-question-row"
                >
                  <span className="question-row-number">{index + 1}</span>
                  <span className="result-question-copy">
                    <strong>
                      {number.main} · {kindLabel(item.question)}
                    </strong>
                    <span>
                      {item.pack.title} ·{' '}
                      {item.question.topics
                        .map((entry) => topicLabel(entry, item.pack.subject.slug))
                        .join(' · ')}{' '}
                      · {touched ? 'trabalhada' : 'sem resposta'}
                    </span>
                  </span>
                  <span
                    className={`result-question-score ${item.score > 0 ? 'has-score' : ''}`}
                  >
                    {formatPoints(item.score)} / {formatPoints(item.question.points)}
                  </span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page mock-test-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Teste à medida</p>
          <h1>O meu teste</h1>
          <p className="page-lead">
            Escolhe perguntas de exames diferentes e responde num só teste, ao teu passo.
          </p>
        </div>
        {items.length > 0 ? (
          <div className="header-count" aria-label={`${items.length} perguntas no teste`}>
            <strong>{items.length}</strong>
            <span>{items.length === 1 ? 'pergunta' : 'perguntas'}</span>
          </div>
        ) : null}
      </header>

      <LibraryTabs />

      {!online && selections.length > 0 ? (
        <p className="offline-inline" role="status">
          <Info size={15} aria-hidden="true" /> Sem ligação: só podes usar perguntas de exames
          guardados neste dispositivo.
        </p>
      ) : null}

      {loadingPacks || !ready ? (
        <div className="test-builder-list" aria-label="A carregar o teste">
          {[0, 1].map((item) => (
            <div key={item} className="card search-result-card search-result-skeleton">
              <div className="skeleton-line skeleton-short" />
              <div className="skeleton-line" />
              <div className="skeleton-line skeleton-mid" />
            </div>
          ))}
        </div>
      ) : null}

      {!loadingPacks && ready && unavailable.length > 0 ? (
        <div className="page-notice" role="status">
          <Info size={16} aria-hidden="true" />
          <span>
            {unavailable.length}{' '}
            {unavailable.length === 1
              ? 'pergunta selecionada já não está disponível'
              : 'perguntas selecionadas já não estão disponíveis'}{' '}
            neste dispositivo.
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={removeUnavailable}>
            Remover
          </button>
        </div>
      ) : null}

      {!loadingPacks && ready && selections.length === 0 ? (
        <section className="empty-state card">
          <div className="empty-icon" aria-hidden="true">
            <FilePlus2 size={30} />
          </div>
          <h2>O teu teste está vazio</h2>
          <p>
            Pesquisa perguntas por enunciado, tópico ou ano e adiciona as que quiseres. Também podes
            adicionar uma pergunta enquanto praticas um item.
          </p>
          <div className="empty-actions">
            <Link to="/questions" className="btn btn-primary">
              <Search size={17} aria-hidden="true" /> Pesquisar perguntas
            </Link>
            <Link to="/exams" className="btn btn-secondary">
              Ver exames
            </Link>
          </div>
        </section>
      ) : null}

      {!loadingPacks && ready && items.length > 0 ? (
        <>
          <section className="card test-summary">
            <div className="test-summary-stats">
              <div>
                <strong>{items.length}</strong>
                <span>{items.length === 1 ? 'pergunta' : 'perguntas'}</span>
              </div>
              <div>
                <strong>{formatPoints(totalPoints)}</strong>
                <span>pontos</span>
              </div>
              <div>
                <strong>{openCount}</strong>
                <span>{openCount === 1 ? 'aberta' : 'abertas'}</span>
              </div>
            </div>
            <div className="test-summary-actions">
              <button
                type="button"
                className={`btn btn-secondary ${shuffle ? 'is-toggle-on' : ''}`}
                aria-pressed={shuffle}
                onClick={() => setShuffle((value) => !value)}
              >
                <Shuffle size={16} aria-hidden="true" />
                {shuffle ? 'Ordem aleatória ativa' : 'Baralhar perguntas'}
              </button>
              <button type="button" className="btn btn-primary" onClick={startTest}>
                <Play size={17} aria-hidden="true" /> Começar teste
              </button>
            </div>
          </section>

          <div className="section-head test-builder-head">
            <div>
              <p className="eyebrow">Seleção</p>
              <h2>Perguntas do teste</h2>
            </div>
            <Link to="/questions" className="btn btn-secondary btn-sm">
              <Search size={15} aria-hidden="true" /> Adicionar perguntas
            </Link>
          </div>

          <div className="test-builder-list">
            {items.map((item, index) => (
              <article key={itemKey(item.ref)} className="card test-builder-item">
                <span className="test-builder-index" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="test-builder-body">
                  <div className="test-builder-top">
                    <p className="test-builder-exam">
                      {item.pack.title} · Item {item.question.number}
                    </p>
                    <div className="exam-badge-row">
                      <span className="year-badge">{item.pack.year}</span>
                      <span className="tag">{kindLabel(item.question)}</span>
                      <span className="tag tag-points">
                        {formatPoints(item.question.points)} pts
                      </span>
                    </div>
                  </div>
                  <div className="test-builder-preview">
                    <RichContent blocks={item.question.statement} />
                  </div>
                  <div className="test-builder-foot">
                    <div className="topic-row">
                      {item.question.topics.map((entry) => (
                        <span key={entry} className="topic-pill">
                          {topicLabel(entry, item.pack.subject.slug)}
                        </span>
                      ))}
                    </div>
                    <div className="test-builder-actions">
                      <Link
                        to={`/exams/${item.pack.id}/q/${item.question.id}`}
                        className="text-link"
                      >
                        Abrir item <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => remove(item.ref.examId, item.ref.questionId)}
                        aria-label={`Remover pergunta ${index + 1} do teste`}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="test-bottom-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={hardReset}>
              <Trash2 size={15} aria-hidden="true" /> Limpar seleção
            </button>
            <button type="button" className="btn btn-primary" onClick={startTest}>
              <Play size={17} aria-hidden="true" /> Começar teste
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
