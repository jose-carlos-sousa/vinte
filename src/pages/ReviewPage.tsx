import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { topicLabel } from '../../shared/types';
import { isDue, type QuestionMeta, type QuestionProgress } from '../lib/progress-model';
import { useProgress } from '../lib/progress';
import { parseQuestionNumber } from '../lib/question-state';
import { useOnline } from '../lib/use-online';

interface ReviewEntry {
  meta: QuestionMeta;
  progress: QuestionProgress;
  due: boolean;
}

type ReviewTab = 'due' | 'mistakes' | 'saved';

function dueLabel(entry: ReviewEntry): string {
  if (!entry.progress.mistake) return 'Guardada';
  if (entry.due) return 'Para rever';
  if (!entry.progress.dueAt) return 'Disponível';
  const days = Math.ceil((new Date(entry.progress.dueAt).getTime() - Date.now()) / 86_400_000);
  if (days <= 1) return 'Amanhã';
  return `Dentro de ${days} dias`;
}

function ReviewList({ entries, emptyTitle, emptyText }: { entries: ReviewEntry[]; emptyTitle: string; emptyText: string }) {
  if (entries.length === 0) {
    return (
      <div className="empty-state card empty-compact">
        <h2>{emptyTitle}</h2>
        <p>{emptyText}</p>
      </div>
    );
  }
  return (
    <div className="review-list">
      {entries.map((entry) => {
        const number = parseQuestionNumber(entry.meta.number);
        return (
          <Link
            key={entry.meta.key}
            to={`/exams/${entry.meta.examId}/q/${entry.meta.questionId}`}
            className="review-row card"
          >
            <span className="review-number">{number.main}</span>
            <div className="review-copy">
              <span className="review-exam">
                {entry.meta.year} · {entry.meta.phaseLabel} · {entry.meta.examTitle.replace(/^Matemática A [·-] /, '')}
              </span>
              <strong>
                Item {number.main}
                {number.curriculum ? (
                  <span className="tag tag-curriculum" title={number.curriculumLabel}>
                    {number.curriculum}
                  </span>
                ) : null}{' '}
                · {entry.meta.topics.map((topic) => topicLabel(topic, entry.meta.subjectSlug)).join(' · ')}
              </strong>
              <span className={`review-status ${entry.due ? 'is-due' : ''} ${entry.progress.saved ? 'is-saved' : ''}`}>
                {entry.progress.saved ? <Bookmark size={13} aria-hidden="true" /> : null}
                {entry.progress.mistake ? <RotateCcw size={13} aria-hidden="true" /> : null}
                {dueLabel(entry)}
              </span>
            </div>
            <span className="round-arrow" aria-hidden="true">
              <ArrowRight size={17} />
            </span>
          </Link>
        );
      })}
    </div>
  );
}

export function ReviewPage() {
  const { state, ready } = useProgress();
  const online = useOnline();
  const [tab, setTab] = useState<ReviewTab>('due');

  const { allMistakes, due, saved } = useMemo(() => {
    const mistakes: ReviewEntry[] = [];
    const dueEntries: ReviewEntry[] = [];
    const savedEntries: ReviewEntry[] = [];
    for (const [key, progress] of Object.entries(state.questions)) {
      const meta = state.meta[key];
      if (!meta) continue;
      const entry: ReviewEntry = { meta, progress, due: isDue(state, key) };
      if (progress.mistake) {
        mistakes.push(entry);
        if (entry.due) dueEntries.push(entry);
      }
      if (progress.saved) savedEntries.push(entry);
    }
    const byDue = (a: ReviewEntry, b: ReviewEntry) =>
      new Date(a.progress.dueAt ?? 0).getTime() - new Date(b.progress.dueAt ?? 0).getTime();
    mistakes.sort(byDue);
    dueEntries.sort(byDue);
    savedEntries.sort(
      (a, b) => new Date(b.progress.lastAt).getTime() - new Date(a.progress.lastAt).getTime(),
    );
    return { allMistakes: mistakes, due: dueEntries, saved: savedEntries };
  }, [state]);

  const tabs: { id: ReviewTab; label: string; count: number }[] = [
    { id: 'due', label: 'Para rever', count: due.length },
    { id: 'mistakes', label: 'Erradas', count: allMistakes.length },
    { id: 'saved', label: 'Guardadas', count: saved.length },
  ];
  const visible = tab === 'due' ? due : tab === 'mistakes' ? allMistakes : saved;

  return (
    <div className="page review-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Memória de longo prazo</p>
          <h1>Revisão</h1>
          <p className="page-lead">
            Os erros voltam na altura certa e os itens guardados ficam à mão. Repetição espaçada
            simples, sem complicações.
          </p>
        </div>
      </header>

      {!online ? (
        <p className="offline-inline" role="status">
          <WifiOff size={16} aria-hidden="true" /> Estás offline. Só os exames guardados podem ser
          abertos para revisão.
        </p>
      ) : null}

      <section className={`review-callout ${due.length === 0 && ready ? 'is-clear' : ''}`}>
        <div className="review-callout-icon" aria-hidden="true">
          {due.length > 0 ? <RotateCcw size={26} /> : <CheckCircle2 size={26} />}
        </div>
        <div className="review-callout-copy">
          <p className="eyebrow">{due.length > 0 ? 'Toca a rever' : 'Revisão em dia'}</p>
          <h2>
            {!ready
              ? 'A carregar a tua revisão…'
              : due.length > 0
                ? `Tens ${due.length} ${due.length === 1 ? 'item para rever' : 'itens para rever'} hoje.`
                : allMistakes.length > 0
                  ? 'Nada para rever neste momento.'
                  : 'Ainda não há erros para revisar.'}
          </h2>
          <p>
            {due.length > 0
              ? 'Começa pelo mais antigo. Se acertares, o próximo intervalo aumenta: 1, 3 e 7 dias.'
              : allMistakes.length > 0
                ? 'Os próximos erros aparecem aqui quando chegar a data da revisão. Podes treinar entretanto.'
                : 'Quando errares uma pergunta, ela entra automaticamente na fila de revisão.'}
          </p>
        </div>
        {due.length > 0 ? (
          <Link
            to={`/exams/${due[0].meta.examId}/q/${due[0].meta.questionId}`}
            className="btn btn-cream"
          >
            Rever agora <ArrowRight size={17} aria-hidden="true" />
          </Link>
        ) : (
          <Link to="/" className="btn btn-cream">
            Continuar Quick <ArrowRight size={17} aria-hidden="true" />
          </Link>
        )}
      </section>

      <div className="review-tabs" role="tablist" aria-label="Listas de revisão">
        {tabs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            id={`review-tab-${entry.id}`}
            aria-selected={tab === entry.id}
            aria-controls="review-panel"
            className={`review-tab ${tab === entry.id ? 'is-active' : ''}`}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
            <span className="tab-count">{entry.count}</span>
          </button>
        ))}
      </div>

      <div id="review-panel" role="tabpanel" aria-labelledby={`review-tab-${tab}`}>
        {tab === 'due' ? (
          <ReviewList
            entries={visible}
            emptyTitle="Nada para rever hoje"
            emptyText={
              allMistakes.length > 0
                ? 'Os próximos itens só aparecem quando chegar a data programada.'
                : 'Os erros de Quick e dos exames aparecem aqui para voltares a tentar.'
            }
          />
        ) : null}
        {tab === 'mistakes' ? (
          <ReviewList
            entries={visible}
            emptyTitle="Sem erros registados"
            emptyText="Responde no Quick ou pratica um exame para começares a construir a tua revisão."
          />
        ) : null}
        {tab === 'saved' ? (
          <ReviewList
            entries={visible}
            emptyTitle="Ainda não guardaste itens"
            emptyText="Usa o marcador em qualquer pergunta para a teres sempre à mão."
          />
        ) : null}
      </div>

      <section className="review-tip">
        <Sparkles size={18} aria-hidden="true" />
        <div>
          <strong>Como funciona</strong>
          <p>
            Errar marca o item para revisão no próprio dia. Cada acerto seguinte adia-o cerca de 1, 3
            e 7 dias. Ao quarto acerto, sai da fila de erros.
          </p>
        </div>
      </section>
    </div>
  );
}
