import { ArrowLeft, ArrowRight, BookOpen, Check, ListPlus, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QuestionView } from '../components/QuestionView';
import { useMockTest } from '../lib/mock-test';
import { metaFromQuestion } from '../lib/progress-model';
import { useProgress } from '../lib/progress';
import { createDraft, questionNumberLabel, type QuestionDraft } from '../lib/question-state';
import { useExamPack } from '../lib/use-exams';

export function PracticePage() {
  const { examId, questionId } = useParams();
  const { pack, loading, online } = useExamPack(examId);
  const { ready, state, recordAttempt, toggleSaved } = useProgress();
  const { has: inMockTest, toggle: toggleMockTest } = useMockTest();
  const [draft, setDraft] = useState<QuestionDraft>(createDraft);

  useEffect(() => {
    setDraft(createDraft());
  }, [examId, questionId]);

  if (loading || !ready) {
    return (
      <div className="page">
        <div className="skeleton-line skeleton-short" />
        <div className="card question-card">
          <div className="skeleton-line" />
          <div className="skeleton-line skeleton-mid" />
          <div className="skeleton-option" />
          <div className="skeleton-option" />
        </div>
      </div>
    );
  }

  if (!pack) {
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

  const index = pack.questions.findIndex((question) => question.id === questionId);
  const question = index >= 0 ? pack.questions[index] : undefined;

  if (!question) {
    return (
      <div className="page">
        <Link to={`/exams/${pack.id}`} className="back-link">
          <ArrowLeft size={17} aria-hidden="true" /> {pack.title}
        </Link>
        <section className="empty-state card">
          <h2>Item não encontrado</h2>
          <p>Este item não existe neste exame.</p>
          <Link to={`/exams/${pack.id}`} className="btn btn-primary">
            Ver itens do exame
          </Link>
        </section>
      </div>
    );
  }

  const group = pack.groups.find((candidate) => candidate.questionIds.includes(question.id));
  const meta = metaFromQuestion(pack, question);
  const saved = Boolean(state.questions[meta.key]?.saved);
  const previous = index > 0 ? pack.questions[index - 1] : undefined;
  const next = index < pack.questions.length - 1 ? pack.questions[index + 1] : undefined;
  const examDoc = pack.documents.find((doc) => doc.role === 'exam');
  const criteriaDoc = pack.documents.find((doc) => doc.role === 'criteria');
  const selectedForTest = inMockTest(pack.id, question.id);

  return (
    <div className="page practice-page">
      <div className="practice-topbar">
        <Link to={`/exams/${pack.id}`} className="back-link">
          <ArrowLeft size={17} aria-hidden="true" /> Voltar ao exame
        </Link>
        <div className="practice-nav">
          {previous ? (
            <Link
              to={`/exams/${pack.id}/q/${previous.id}`}
              className="btn btn-secondary btn-sm"
              aria-label={`Item anterior: ${questionNumberLabel(previous.number)}`}
            >
              <ArrowLeft size={16} aria-hidden="true" /> Anterior
            </Link>
          ) : (
            <span className="btn btn-secondary btn-sm is-disabled" aria-disabled="true">
              <ArrowLeft size={16} aria-hidden="true" /> Anterior
            </span>
          )}
          <span className="practice-position">
            {index + 1} / {pack.questions.length}
          </span>
          {next ? (
            <Link
              to={`/exams/${pack.id}/q/${next.id}`}
              className="btn btn-secondary btn-sm"
              aria-label={`Item seguinte: ${questionNumberLabel(next.number)}`}
            >
              Seguinte <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ) : (
            <span className="btn btn-secondary btn-sm is-disabled" aria-disabled="true">
              Seguinte <ArrowRight size={16} aria-hidden="true" />
            </span>
          )}
        </div>
      </div>

      <header className="practice-heading">
        <p className="eyebrow">Prática por item</p>
        <h1>{pack.title}</h1>
        <p>
          {pack.year} · {pack.phaseLabel} · {pack.version} · {pack.durationMinutes} min
        </p>
      </header>

      <article className="card question-card">
        <QuestionView
          question={question}
          group={group}
          draft={draft}
          onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
          onAttempt={(correct) => recordAttempt(meta, correct)}
          saved={saved}
          onToggleSaved={() => toggleSaved(meta)}
        />
        <div className="question-card-footer">
          <div className="question-card-tools">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setDraft(createDraft())}
            >
              <RotateCcw size={15} aria-hidden="true" /> Limpar resposta
            </button>
            <button
              type="button"
              className={`btn btn-sm ${selectedForTest ? 'btn-secondary' : 'btn-ghost'}`}
              aria-pressed={selectedForTest}
              onClick={() => toggleMockTest(pack.id, question.id)}
            >
              {selectedForTest ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <ListPlus size={15} aria-hidden="true" />
              )}
              {selectedForTest ? 'No teste' : 'Adicionar ao teste'}
            </button>
          </div>
          <div className="question-card-docs">
            {examDoc ? (
              <a href={examDoc.url} target="_blank" rel="noreferrer" className="text-link">
                Enunciado oficial
              </a>
            ) : null}
            {criteriaDoc ? (
              <a href={criteriaDoc.url} target="_blank" rel="noreferrer" className="text-link">
                Critérios definitivos
              </a>
            ) : null}
          </div>
        </div>
      </article>

      <div className="practice-bottom-nav">
        {previous ? (
          <Link to={`/exams/${pack.id}/q/${previous.id}`} className="btn btn-secondary">
            <ArrowLeft size={17} aria-hidden="true" /> Item {questionNumberLabel(previous.number)}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link to={`/exams/${pack.id}/q/${next.id}`} className="btn btn-primary">
            Item {questionNumberLabel(next.number)} <ArrowRight size={17} aria-hidden="true" />
          </Link>
        ) : (
          <Link to={`/exams/${pack.id}`} className="btn btn-primary">
            Voltar ao exame
          </Link>
        )}
      </div>
    </div>
  );
}
