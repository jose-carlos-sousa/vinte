import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  ListChecks,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  calculateExamScore,
  gradeObjectiveQuestion,
  scoreFromRubricSelections,
} from '../../shared/scoring';
import { topicLabel, type ExamPack } from '../../shared/types';
import { QuestionView } from '../components/QuestionView';
import { metaFromQuestion } from '../lib/progress-model';
import { useProgress } from '../lib/progress';
import {
  createDraft,
  draftHasProgress,
  draftScore,
  formatPoints,
  kindLabel,
  parseQuestionNumber,
  questionNumberLabel,
  type QuestionDraft,
} from '../lib/question-state';
import { useExamPack } from '../lib/use-exams';

type DraftMap = Record<string, QuestionDraft>;

function questionGroup(pack: ExamPack, questionId: string) {
  return pack.groups.find((group) => group.questionIds.includes(questionId));
}

function buildSectionQuestions(pack: ExamPack) {
  return pack.scoring.sections.map((section) => {
    const ids = new Set(section.slots.flatMap((slot) => slot.questionIds));
    return {
      section,
      questions: pack.questions.filter((question) => ids.has(question.id)),
    };
  });
}

function ExamMap({
  pack,
  drafts,
  currentIndex,
  answeredCount,
  onSelect,
}: {
  pack: ExamPack;
  drafts: DraftMap;
  currentIndex: number;
  answeredCount: number;
  onSelect: (index: number) => void;
}) {
  const sectionQuestions = useMemo(() => buildSectionQuestions(pack), [pack]);
  const indexByQuestion = useMemo(
    () => new Map(pack.questions.map((question, index) => [question.id, index])),
    [pack.questions],
  );

  return (
    <div className="exam-map-body">
      <div className="exam-map-progress">
        <div className="exam-map-progress-row">
          <span>Progresso</span>
          <strong>
            {answeredCount} / {pack.questions.length}
          </strong>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={pack.questions.length}
          aria-valuenow={answeredCount}
          aria-label="Itens respondidos"
        >
          <span
            style={{ width: `${pack.questions.length === 0 ? 0 : (answeredCount / pack.questions.length) * 100}%` }}
          />
        </div>
      </div>
      {sectionQuestions.map(({ section, questions }) => (
        <div key={section.id} className="exam-map-section">
          <div className="exam-map-section-head">
            <h3>{section.label}</h3>
            {section.pick !== undefined ? (
              <span>
                melhores {section.pick} de {section.slots.length}
              </span>
            ) : (
              <span>{formatPoints(section.subtotal)} pts</span>
            )}
          </div>
          <div className="exam-map-grid">
            {questions.map((question) => {
              const index = indexByQuestion.get(question.id) ?? 0;
              const draft = drafts[question.id] ?? createDraft();
              const done = draftHasProgress(question, draft);
              const number = parseQuestionNumber(question.number);
              return (
                <button
                  key={question.id}
                  type="button"
                  className={`map-btn ${index === currentIndex ? 'is-active' : ''} ${done ? 'is-done' : ''}`}
                  onClick={() => onSelect(index)}
                  aria-label={`Item ${questionNumberLabel(question.number)}${done ? ', com progresso' : ''}`}
                  aria-current={index === currentIndex ? 'step' : undefined}
                  title={`Item ${questionNumberLabel(question.number)}`}
                >
                  <span>{number.main}</span>
                  {number.curriculum ? (
                    <span className="map-btn-variant">{number.curriculum.replace('AE ', '')}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function SessionResults({
  pack,
  drafts,
  scoresByQuestionId,
  result,
  onReview,
  onRestart,
}: {
  pack: ExamPack;
  drafts: DraftMap;
  scoresByQuestionId: Record<string, number>;
  result: ReturnType<typeof calculateExamScore>;
  onReview: (index: number) => void;
  onRestart: () => void;
}) {
  const percentage = result.maxTotal > 0 ? Math.round((result.total / result.maxTotal) * 100) : 0;
  const answered = pack.questions.filter((question) =>
    draftHasProgress(question, drafts[question.id] ?? createDraft()),
  ).length;

  return (
    <div className="page results-page">
      <div className="session-topbar">
        <Link to={`/exams/${pack.id}`} className="back-link">
          <ArrowLeft size={17} aria-hidden="true" /> Voltar ao exame
        </Link>
      </div>

      <section className="results-hero">
        <div>
          <p className="eyebrow eyebrow-light">Resultado estimado</p>
          <h1>
            {formatPoints(result.total)} <span>/ {formatPoints(result.maxTotal)} pontos</span>
          </h1>
          <p className="results-lead">
            {pack.title} · {answered} de {pack.questions.length} itens trabalhados.
          </p>
          <div className="results-bar" aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }} />
          </div>
          <p className="results-disclaimer">
            <Info size={15} aria-hidden="true" /> A pontuação combina respostas fechadas e a tua
            autoavaliação nos itens de construção. Itens não avaliados contam 0. É uma estimativa de
            estudo, não uma classificação oficial.
          </p>
        </div>
        <div className="results-score-badge" aria-label={`${percentage}% da pontuação máxima`}>
          <strong>{percentage}%</strong>
          <span>do total</span>
        </div>
      </section>

      <div className="results-actions">
        <a href="#result-questions" className="btn btn-primary">
          <ListChecks size={17} aria-hidden="true" /> Rever por item
        </a>
        <button type="button" className="btn btn-secondary" onClick={onRestart}>
          <RotateCcw size={17} aria-hidden="true" /> Repetir exame
        </button>
      </div>

      <section className="results-sections">
        <div className="section-head">
          <div>
            <p className="eyebrow">Regras aplicadas</p>
            <h2>Pontuação por secção</h2>
          </div>
          <Trophy size={22} aria-hidden="true" />
        </div>
        <div className="result-section-grid">
          {result.sections.map((section) => (
            <article key={section.id} className="card result-section-card">
              <header>
                <div>
                  <h3>{section.label}</h3>
                  <p>
                    {section.max} pts possíveis
                    {pack.scoring.sections.find((item) => item.id === section.id)?.pick !== undefined
                      ? ' · melhores itens'
                      : ''}
                  </p>
                </div>
                <strong>
                  {formatPoints(section.score)} / {formatPoints(section.max)}
                </strong>
              </header>
              <div className="result-slot-list">
                {section.slots.map((slot) => {
                  const optional = pack.scoring.sections.find((item) => item.id === section.id)?.pick !== undefined;
                  const counted = slot.counted > 0;
                  const dropped = optional && slot.counted === 0;
                  return (
                    <div
                      key={slot.id}
                      className={`result-slot ${counted ? 'is-counted' : ''} ${dropped ? 'is-dropped' : ''}`}
                    >
                      <span className="result-slot-label">{slot.label}</span>
                      <div className="result-slot-track" aria-hidden="true">
                        <span style={{ width: `${slot.max > 0 ? (slot.raw / slot.max) * 100 : 0}%` }} />
                      </div>
                      <span className="result-slot-points">
                        {formatPoints(slot.raw)} / {formatPoints(slot.max)}
                      </span>
                      {optional ? (
                        <span className="result-slot-tag">{counted ? 'Conta' : 'Não conta'}</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="result-questions" className="card result-questions-card">
        <div className="section-head">
          <div>
            <p className="eyebrow">Revisão</p>
            <h2>Resultado item a item</h2>
          </div>
        </div>
        <p className="section-intro">
          Abre qualquer item para rever a resposta oficial, a solução e, nos itens abertos, ajustar a
          tua autoavaliação.
        </p>
        <div className="result-question-list">
          {pack.questions.map((question, index) => {
            const draft = drafts[question.id] ?? createDraft();
            const score = scoresByQuestionId[question.id] ?? 0;
            const touched = draftHasProgress(question, draft);
            const number = parseQuestionNumber(question.number);
            return (
              <button
                key={question.id}
                type="button"
                className="result-question-row"
                onClick={() => onReview(index)}
              >
                <span className="question-row-number">{number.main}</span>
                <span className="result-question-copy">
                  <strong>
                    {kindLabel(question)}
                    {number.curriculum ? (
                      <span className="tag tag-curriculum" title={number.curriculumLabel}>
                        {number.curriculum}
                      </span>
                    ) : null}
                  </strong>
                  <span>
                    {question.topics.map((topic) => topicLabel(topic, pack.subject.slug)).join(' · ')} · {touched ? 'trabalhado' : 'sem resposta'}
                  </span>
                </span>
                <span className={`result-question-score ${score > 0 ? 'has-score' : ''}`}>
                  {formatPoints(score)} / {formatPoints(question.points)}
                </span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function ExamSessionPage() {
  const { examId } = useParams();
  const { pack, loading, online } = useExamPack(examId);
  const { ready, state, recordAttempt, toggleSaved } = useProgress();
  const [drafts, setDrafts] = useState<DraftMap>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const mobileMapRef = useRef<HTMLDetailsElement>(null);
  const packId = pack?.id;

  useEffect(() => {
    setDrafts({});
    setCurrentIndex(0);
    setFinished(false);
  }, [packId]);

  const graded = useMemo(() => {
    if (!pack) return null;
    const scoresByQuestionId: Record<string, number> = {};
    for (const question of pack.questions) {
      const draft = drafts[question.id];
      scoresByQuestionId[question.id] =
        question.kind === 'constructed'
          ? scoreFromRubricSelections(question, draft?.rubric ?? {})
          : gradeObjectiveQuestion(question, draft?.response ?? {}).score;
    }
    return {
      scoresByQuestionId,
      result: calculateExamScore(pack, scoresByQuestionId),
    };
  }, [pack, drafts]);

  if (loading || !ready) {
    return (
      <div className="page">
        <div className="skeleton-line skeleton-short" />
        <div className="skeleton-line" />
        <div className="card question-card">
          <div className="skeleton-line" />
          <div className="skeleton-line skeleton-mid" />
          <div className="skeleton-option" />
          <div className="skeleton-option" />
        </div>
      </div>
    );
  }

  if (!pack || !graded) {
    return (
      <div className="page">
        <Link to="/exams" className="back-link">
          <ArrowLeft size={17} aria-hidden="true" /> Exames
        </Link>
        <section className="empty-state card">
          <div className="empty-icon" aria-hidden="true">
            <BookOpen size={30} />
          </div>
          <h2>Exame não disponível</h2>
          <p>
            {online
              ? 'Não foi possível abrir este exame.'
              : 'Este exame não está guardado neste dispositivo. Liga-te à Internet para o abrir e descarregar.'}
          </p>
          <Link to="/exams" className="btn btn-primary">
            Voltar aos exames
          </Link>
        </section>
      </div>
    );
  }

  const answeredCount = pack.questions.filter((question) =>
    draftHasProgress(question, drafts[question.id] ?? createDraft()),
  ).length;

  const selectQuestion = (index: number) => {
    setCurrentIndex(Math.min(pack.questions.length - 1, Math.max(0, index)));
    setFinished(false);
    if (mobileMapRef.current) mobileMapRef.current.open = false;
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const updateDraft = (questionId: string, patch: Partial<QuestionDraft>) => {
    setDrafts((current) => ({
      ...current,
      [questionId]: { ...(current[questionId] ?? createDraft()), ...patch },
    }));
  };

  const finishExam = () => {
    if (!pack) return;
    const updatedDrafts: DraftMap = { ...drafts };
    for (const question of pack.questions) {
      const draft = drafts[question.id];
      if (!draft || draft.recorded) continue;
      const score = graded.scoresByQuestionId[question.id] ?? 0;
      let hasEvidence = false;
      let correct = false;
      if (question.kind === 'constructed') {
        hasEvidence = Object.keys(draft.rubric).length > 0;
        correct = score >= question.points / 2;
      } else {
        const result = gradeObjectiveQuestion(question, draft.response);
        hasEvidence = result.answered;
        correct = result.correct;
      }
      if (!hasEvidence) continue;
      updatedDrafts[question.id] = { ...draft, recorded: true };
      recordAttempt(metaFromQuestion(pack, question), correct);
    }
    setDrafts(updatedDrafts);
    setFinished(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const restartExam = () => {
    setDrafts({});
    setCurrentIndex(0);
    setFinished(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  if (finished) {
    return (
      <SessionResults
        pack={pack}
        drafts={drafts}
        scoresByQuestionId={graded.scoresByQuestionId}
        result={graded.result}
        onReview={selectQuestion}
        onRestart={restartExam}
      />
    );
  }

  const question = pack.questions[currentIndex] ?? pack.questions[0];
  const draft = drafts[question.id] ?? createDraft();
  const meta = metaFromQuestion(pack, question);
  const group = questionGroup(pack, question.id);
  const saved = Boolean(state.questions[meta.key]?.saved);
  const total = pack.questions.length;
  const positionPercent = total > 0 ? ((currentIndex + 1) / total) * 100 : 0;

  const currentQuestionScore = draftScore(question, draft);

  return (
    <div className="page session-page">
      <div className="session-topbar">
        <Link to={`/exams/${pack.id}`} className="back-link">
          <ArrowLeft size={17} aria-hidden="true" /> Sair do exame
        </Link>
        <button type="button" className="btn btn-accent btn-sm" onClick={finishExam}>
          <CheckCircle2 size={16} aria-hidden="true" /> Terminar exame
        </button>
      </div>

      <header className="session-heading">
        <div>
          <p className="eyebrow">Exame em curso</p>
          <h1>{pack.title}</h1>
          <p>
            {pack.year} · {pack.phaseLabel} · {pack.version} · <Clock size={14} aria-hidden="true" />{' '}
            {pack.durationMinutes} min · <Trophy size={14} aria-hidden="true" /> {pack.totalPoints}{' '}
            pts
          </p>
        </div>
        <div className="session-answered">
          <strong>
            {answeredCount} / {total}
          </strong>
          <span>itens trabalhados</span>
        </div>
      </header>

      <div className="session-layout">
        <aside className="session-sidebar card">
          <div className="session-sidebar-head">
            <h2>Mapa do exame</h2>
            <span>{answeredCount} feitos</span>
          </div>
          <ExamMap
            pack={pack}
            drafts={drafts}
            currentIndex={currentIndex}
            answeredCount={answeredCount}
            onSelect={selectQuestion}
          />
        </aside>

        <div className="session-main">
          <details className="session-map-mobile card" ref={mobileMapRef}>
            <summary>
              <span>
                <ListChecks size={17} aria-hidden="true" /> Mapa do exame
              </span>
              <span className="mobile-map-count">
                {answeredCount}/{total} <ChevronDown size={17} aria-hidden="true" />
              </span>
            </summary>
            <ExamMap
              pack={pack}
              drafts={drafts}
              currentIndex={currentIndex}
              answeredCount={answeredCount}
              onSelect={selectQuestion}
            />
          </details>

          <div className="session-position">
            <div className="session-position-row">
              <span>
                Item <strong>{currentIndex + 1}</strong> de {total}
              </span>
              <span>{draftHasProgress(question, draft) ? 'Com progresso' : 'Por responder'}</span>
            </div>
            <div className="progress-track progress-track-thin" aria-hidden="true">
              <span style={{ width: `${positionPercent}%` }} />
            </div>
          </div>

          <article className="card question-card" key={question.id}>
            <QuestionView
              question={question}
              group={group}
              draft={draft}
              onChange={(patch) => updateDraft(question.id, patch)}
              onAttempt={(correct) => recordAttempt(meta, correct)}
              saved={saved}
              onToggleSaved={() => toggleSaved(meta)}
            />
            <div className="question-card-footer">
              <span className="question-score-live">
                Pontuação neste item: <strong>{formatPoints(currentQuestionScore)}</strong> /{' '}
                {formatPoints(question.points)}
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
              <button type="button" className="btn btn-accent" onClick={finishExam}>
                <Check size={17} aria-hidden="true" /> Terminar e ver resultado
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
