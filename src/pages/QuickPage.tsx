import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Flame,
  Info,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type TouchEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { gradeObjectiveQuestion } from '../../shared/scoring';
import { TOPICS, topicLabel, type QuickItem } from '../../shared/types';
import {
  downloadQuickPack,
  isQuickSaved,
  loadQuickItems,
} from '../lib/offline';
import {
  localDateKey,
  metaFromQuick,
  prioritizeQuick,
  type QuestionMeta,
} from '../lib/progress-model';
import { useProgress } from '../lib/progress';
import { useOnline } from '../lib/use-online';
import { formatPoints, officialAnswerSummary } from '../lib/question-state';
import { InlineText, RichContent } from '../components/RichContent';

interface QuickCardProps {
  item: QuickItem;
  saved: boolean;
  onToggleSaved: () => void;
  onGraded: (correct: boolean) => void;
  onNext: () => void;
  isLast: boolean;
}

function QuickCard({ item, saved, onToggleSaved, onGraded, onNext, isLast }: QuickCardProps) {
  const [selectedOptionId, setSelectedOptionId] = useState<string | undefined>();
  const [text, setText] = useState('');
  const [result, setResult] = useState<ReturnType<typeof gradeObjectiveQuestion> | null>(null);
  const [notice, setNotice] = useState('');

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (result) return;
    const response =
      item.kind === 'multiple-choice' ? { selectedOptionId } : { text };
    const graded = gradeObjectiveQuestion(item, response);
    if (!graded.answered) {
      setNotice(
        item.kind === 'short-answer'
          ? 'Escreve a tua resposta antes de verificar.'
          : 'Escolhe uma opção antes de verificar.',
      );
      return;
    }
    setNotice('');
    setResult(graded);
    onGraded(graded.correct);
  };

  const tone = result ? (result.correct ? 'success' : result.score > 0 ? 'partial' : 'error') : 'success';

  return (
    <article className="quick-card">
      <div className="quick-card-top">
        <div>
          <p className="quick-exam-name">{item.examTitle}</p>
          <div className="question-tags">
            <span className="question-number">Item {item.number}</span>
            <span className="tag tag-points">{formatPoints(item.points)} pts</span>
            <span className="tag">
              <Clock size={13} aria-hidden="true" /> ~{item.estimatedSeconds}s
            </span>
          </div>
        </div>
        <button
          type="button"
          className={`icon-btn save-btn ${saved ? 'is-saved' : ''}`}
          onClick={onToggleSaved}
          aria-pressed={saved}
          aria-label={saved ? 'Remover dos itens guardados' : 'Guardar esta pergunta'}
        >
          {saved ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
        </button>
      </div>

      <div className="topic-row">
        {item.topics.map((topic) => (
          <span key={topic} className="topic-pill">
            {topicLabel(topic)}
          </span>
        ))}
      </div>

      {item.context.length > 0 ? (
        <details className="context-panel quick-context" open>
          <summary>
            <span>Contexto necessário</span>
            <Info size={16} aria-hidden="true" />
          </summary>
          <RichContent blocks={item.context} className="context-content" />
        </details>
      ) : null}

      <RichContent blocks={item.statement} className="question-statement" />

      {item.kind === 'multiple-choice' ? (
        <div className="options-list" role="radiogroup" aria-label="Opções de resposta">
          {(item.options ?? []).map((option) => {
            const selected = selectedOptionId === option.id;
            const correct = result !== null && option.id === item.correctOptionId;
            const wrong = result !== null && selected && option.id !== item.correctOptionId;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`option-btn ${selected ? 'is-selected' : ''} ${correct ? 'is-correct' : ''} ${wrong ? 'is-wrong' : ''}`}
                disabled={result !== null}
                onClick={() => {
                  setSelectedOptionId(option.id);
                  setNotice('');
                }}
              >
                <span className="option-letter" aria-hidden="true">
                  {option.id}
                </span>
                <span className="option-content">
                  <RichContent blocks={option.content} zoomable={false} />
                </span>
                {correct ? (
                  <span className="option-mark option-mark-correct" aria-hidden="true">
                    <Check size={17} strokeWidth={3} />
                  </span>
                ) : null}
                {wrong ? (
                  <span className="option-mark option-mark-wrong" aria-hidden="true">
                    <X size={17} strokeWidth={3} />
                  </span>
                ) : null}
                {selected && result === null ? (
                  <span className="option-mark option-mark-selected" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : (
        <form className="short-answer-form" onSubmit={submit}>
          <label className="field-label" htmlFor={`quick-answer-${item.id}`}>
            A tua resposta
          </label>
          <div className="short-answer-row">
            <input
              id={`quick-answer-${item.id}`}
              className="text-input"
              type="text"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setNotice('');
              }}
              disabled={result !== null}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Resposta final"
            />
            {result === null ? (
              <button type="submit" className="btn btn-primary">
                Verificar
              </button>
            ) : null}
          </div>
          <p className="field-hint">Aceita as formas de resposta previstas nos critérios oficiais.</p>
        </form>
      )}

      {notice ? (
        <p className="inline-notice" role="alert">
          <Info size={16} aria-hidden="true" /> {notice}
        </p>
      ) : null}

      {result === null ? (
        <div className="quick-actions">
          <button type="button" className="btn btn-primary btn-wide" onClick={() => submit()}>
            <CheckCircle2 size={18} aria-hidden="true" />
            Verificar resposta
          </button>
          <button type="button" className="btn btn-ghost" onClick={onNext}>
            Saltar <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="quick-result" aria-live="polite">
          <section className={`feedback-panel feedback-${tone}`}>
            <div className="feedback-icon" aria-hidden="true">
              {result.correct ? (
                <Check size={22} strokeWidth={3} />
              ) : result.score > 0 ? (
                <Info size={22} />
              ) : (
                <X size={22} strokeWidth={3} />
              )}
            </div>
            <div className="feedback-copy">
              <strong>
                {result.correct ? 'Certa!' : result.score > 0 ? 'Quase lá.' : 'Não foi desta.'}
              </strong>
              <p>
                {result.correct
                  ? 'Boa leitura. Guarda o raciocínio e segue para a próxima.'
                  : 'Fica marcada para revisão. Vê a explicação e tenta outra vez mais tarde.'}
              </p>
            </div>
            <div className="feedback-score">
              <strong>{formatPoints(result.score)}</strong>
              <span>de {formatPoints(result.maxPoints)} pts</span>
            </div>
          </section>

          <section className="quick-explanation">
            <h3>
              <Sparkles size={17} aria-hidden="true" /> Porquê?
            </h3>
            <p>
              <InlineText text={item.explanation} />
            </p>
            <ul className="official-answer-list">
              {officialAnswerSummary(item).map((line) => (
                <li key={line}>
                  <InlineText text={line} />
                </li>
              ))}
            </ul>
          </section>

          <div className="quick-source-links">
            <Link
              to={`/exams/${item.examId}/q/${item.questionId}`}
              className="text-link"
            >
              <BookOpen size={15} aria-hidden="true" /> Abrir no exame completo
            </Link>
            {item.source.examUrl ? (
              <a
                className="text-link"
                href={item.source.examUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} aria-hidden="true" /> Enunciado oficial, p.{' '}
                {item.source.examPage}
              </a>
            ) : null}
            {item.source.criteriaUrl && item.source.criteriaPage ? (
              <a
                className="text-link"
                href={item.source.criteriaUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} aria-hidden="true" /> Critérios, p.{' '}
                {item.source.criteriaPage}
              </a>
            ) : null}
          </div>

          <div className="quick-actions">
            <button type="button" className="btn btn-primary btn-wide" onClick={onNext}>
              {isLast ? 'Ver resumo' : 'Próxima pergunta'}
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <p className="swipe-hint">Desliza para cima no cartão para avançar. Os botões fazem o mesmo.</p>
    </article>
  );
}

export function QuickPage() {
  const { state, ready, recordAttempt, toggleSaved } = useProgress();
  const online = useOnline();
  const [searchParams, setSearchParams] = useSearchParams();
  const topicParam = searchParams.get('tema') ?? 'all';
  const activeTopic = TOPICS.some((topic) => topic.id === topicParam) ? topicParam : 'all';
  const [items, setItems] = useState<QuickItem[] | null>(null);
  const [queue, setQueue] = useState<QuickItem[]>([]);
  const [index, setIndex] = useState(0);
  const [sessionXp, setSessionXp] = useState(0);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionAnswered, setSessionAnswered] = useState(0);
  const [quickSaved, setQuickSaved] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number; atBottom: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    setItems(null);
    void loadQuickItems(online).then((loaded) => {
      if (!active) return;
      setItems(loaded);
    });
    void isQuickSaved().then((saved) => {
      if (active) setQuickSaved(saved);
    });
    return () => {
      active = false;
    };
  }, [online, refreshToken]);

  const topicCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items ?? []) {
      for (const topic of item.topics) counts.set(topic, (counts.get(topic) ?? 0) + 1);
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    if (!items) return null;
    if (activeTopic === 'all') return items;
    return items.filter((item) => item.topics.includes(activeTopic));
  }, [items, activeTopic]);

  const selectTopic = (topic: string) => {
    const next = new URLSearchParams(searchParams);
    if (topic === 'all') next.delete('tema');
    else next.set('tema', topic);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (!ready || !filteredItems) return;
    setQueue(filteredItems.length > 0 ? prioritizeQuick(filteredItems, state) : []);
    setIndex(0);
    setSessionXp(0);
    setSessionCorrect(0);
    setSessionAnswered(0);
    // A new queue is intentionally built only when the source list or topic filter changes,
    // not after each answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredItems, ready]);

  const todayXp = state.days[localDateKey()]?.xp ?? 0;
  const current = queue[index];
  const loading =
    !ready ||
    items === null ||
    (filteredItems !== null && filteredItems.length > 0 && queue.length === 0);

  const goNext = () => setIndex((value) => value + 1);

  const handleGraded = (meta: QuestionMeta, correct: boolean) => {
    const earned = recordAttempt(meta, correct, true);
    setSessionXp((value) => value + earned);
    setSessionCorrect((value) => value + (correct ? 1 : 0));
    setSessionAnswered((value) => value + 1);
  };

  const startNewRound = () => {
    if (!filteredItems || filteredItems.length === 0) return;
    setQueue(prioritizeQuick(filteredItems, state));
    setIndex(0);
    setSessionXp(0);
    setSessionCorrect(0);
    setSessionAnswered(0);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const handleDownloadQuick = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadMessage('');
    try {
      if (!online) throw new Error('offline');
      const source = items && items.length > 0 ? items : await loadQuickItems(true);
      if (source.length === 0) throw new Error('empty');
      const { failedAssets } = await downloadQuickPack(source);
      setQuickSaved(true);
      setDownloadMessage(
        failedAssets.length > 0
          ? `Perguntas guardadas, mas ${failedAssets.length} figura(s) não ficaram em cache.`
          : 'Quick disponível offline neste dispositivo.',
      );
    } catch {
      setDownloadMessage('Não foi possível guardar o Quick. Confirma a ligação e tenta novamente.');
    } finally {
      setDownloading(false);
    }
  };

  const swipeHandlers = useMemo(
    () => ({
      onTouchStart: (event: TouchEvent<HTMLDivElement>) => {
        if (event.touches.length !== 1) {
          touchStart.current = null;
          return;
        }
        const el = scrollRef.current;
        if (!el || el.scrollHeight <= el.clientHeight + 8) return;
        const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 16;
        touchStart.current = {
          x: event.touches[0].clientX,
          y: event.touches[0].clientY,
          atBottom,
        };
      },
      onTouchEnd: (event: TouchEvent<HTMLDivElement>) => {
        const start = touchStart.current;
        touchStart.current = null;
        const el = scrollRef.current;
        if (!start || !start.atBottom || !el || el.scrollHeight <= el.clientHeight + 8) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        const target = event.target as HTMLElement | null;
        if (target?.closest('button, a, input, textarea, select, summary')) return;
        if (dy < -70 && Math.abs(dx) < 60) goNext();
      },
    }),
    [],
  );

  return (
    <div className="page quick-page">
      <header className="page-header quick-page-header">
        <div>
          <p className="eyebrow">Sessão de hoje</p>
          <h1>Quick</h1>
          <p className="page-lead">
            Perguntas oficiais, uma de cada vez.
          </p>
        </div>
        <div className="quick-header-side">
          <div className="stat-chips">
            <span className="stat-chip">
              <Flame size={16} aria-hidden="true" /> {state.streak.count}{' '}
              {state.streak.count === 1 ? 'dia' : 'dias'}
            </span>
            <span className="stat-chip">
              <Zap size={16} aria-hidden="true" /> {todayXp}/{state.dailyGoal} XP hoje
            </span>
          </div>
          <div className="quick-header-actions">
            <Link to="/battles" className="btn btn-accent btn-sm">
              <Swords size={16} aria-hidden="true" /> Jogar 1v1
            </Link>
            <button
              type="button"
              className={`btn btn-secondary btn-sm ${quickSaved ? 'is-saved-btn' : ''}`}
              onClick={handleDownloadQuick}
              disabled={downloading || !online}
              title={!online ? 'Liga-te à Internet para descarregar' : undefined}
            >
              {quickSaved ? <CheckCircle2 size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
              {downloading ? 'A guardar…' : quickSaved ? 'Quick offline' : 'Guardar Quick'}
            </button>
          </div>
        </div>
      </header>

      <div className="quick-topic-filter" role="group" aria-label="Filtrar perguntas Quick por tema">
        <div className="quick-topic-filter-head">
          <span className="quick-topic-filter-label">Praticar por tema</span>
          {activeTopic !== 'all' ? (
            <span className="quick-topic-summary">
              {topicLabel(activeTopic)} · {filteredItems?.length ?? 0}{' '}
              {(filteredItems?.length ?? 0) === 1 ? 'pergunta' : 'perguntas'}
            </span>
          ) : null}
        </div>
        <div className="quick-topic-chips">
          <button
            type="button"
            className={`quick-topic-chip ${activeTopic === 'all' ? 'is-active' : ''}`}
            aria-pressed={activeTopic === 'all'}
            onClick={() => selectTopic('all')}
          >
            Todos <span className="quick-topic-count">{items?.length ?? 0}</span>
          </button>
          {TOPICS.filter((topic) => (topicCounts.get(topic.id) ?? 0) > 0).map((topic) => {
            const count = topicCounts.get(topic.id) ?? 0;
            const active = activeTopic === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                className={`quick-topic-chip ${active ? 'is-active' : ''}`}
                aria-pressed={active}
                onClick={() => selectTopic(topic.id)}
              >
                {topic.label} <span className="quick-topic-count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {downloadMessage ? (
        <p className="page-notice" role="status">
          <Info size={16} aria-hidden="true" /> {downloadMessage}
        </p>
      ) : null}

      {!online ? (
        <p className="offline-inline" role="status">
          <WifiOff size={16} aria-hidden="true" /> Sem ligação: a mostrar apenas conteúdo guardado.
        </p>
      ) : null}

      {loading ? (
        <div className="quick-skeleton card" aria-label="A carregar perguntas">
          <div className="skeleton-line skeleton-short" />
          <div className="skeleton-line" />
          <div className="skeleton-line skeleton-mid" />
          <div className="skeleton-option" />
          <div className="skeleton-option" />
          <div className="skeleton-option" />
        </div>
      ) : null}

      {!loading && items && items.length === 0 ? (
        <section className="empty-state card">
          <div className="empty-icon" aria-hidden="true">
            <BookOpen size={30} />
          </div>
          <h2>Sem perguntas Quick disponíveis</h2>
          <p>
            {online
              ? 'Não foi possível carregar o feed agora. Tenta novamente daqui a pouco ou estuda por um exame completo.'
              : 'Ainda não guardaste o feed Quick neste dispositivo. Liga-te à Internet e escolhe «Guardar Quick».'}
          </p>
          <div className="empty-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRefreshToken((value) => value + 1)}
            >
              <RotateCcw size={16} aria-hidden="true" /> Tentar novamente
            </button>
            <Link to="/exams" className="btn btn-primary">
              Ver exames
            </Link>
          </div>
        </section>
      ) : null}

      {!loading && items && items.length > 0 && filteredItems && filteredItems.length === 0 ? (
        <section className="empty-state card">
          <div className="empty-icon" aria-hidden="true">
            <BookOpen size={30} />
          </div>
          <h2>Ainda sem perguntas neste tema</h2>
          <p>
            Não há perguntas Quick de {topicLabel(activeTopic)} no conteúdo disponível neste
            dispositivo.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn btn-secondary" onClick={() => selectTopic('all')}>
              <RotateCcw size={16} aria-hidden="true" /> Ver todos os temas
            </button>
          </div>
        </section>
      ) : null}

      {!loading && current ? (
        <>
          <div className="quick-progress-row">
            <span>
              Pergunta <strong>{index + 1}</strong> de {queue.length}
            </span>
            <div
              className="quick-progress-track"
              role="progressbar"
              aria-label={`Pergunta ${index + 1} de ${queue.length}`}
              aria-valuemin={1}
              aria-valuemax={queue.length}
              aria-valuenow={index + 1}
            >
              <span style={{ width: `${((index + 1) / queue.length) * 100}%` }} />
            </div>
          </div>
          <div className="quick-viewport" ref={scrollRef} {...swipeHandlers}>
            <QuickCard
              key={current.id}
              item={current}
              saved={Boolean(state.questions[metaFromQuick(current).key]?.saved)}
              onToggleSaved={() => toggleSaved(metaFromQuick(current))}
              onGraded={(correct) => handleGraded(metaFromQuick(current), correct)}
              onNext={goNext}
              isLast={index === queue.length - 1}
            />
          </div>
        </>
      ) : null}

      {!loading &&
      filteredItems &&
      filteredItems.length > 0 &&
      queue.length > 0 &&
      !current ? (
        <section className="quick-recap card">
          <div className="recap-badge" aria-hidden="true">
            <Trophy size={30} />
          </div>
          <p className="eyebrow">Ronda concluída</p>
          <h2>Boa sessão.</h2>
          <p className="recap-lead">
            Respondeste a {sessionAnswered} de {queue.length}{' '}
            {queue.length === 1 ? 'pergunta' : 'perguntas'} nesta ronda.
          </p>
          <div className="recap-stats">
            <div>
              <span>Certas</span>
              <strong>{sessionCorrect}</strong>
            </div>
            <div>
              <span>XP ganho</span>
              <strong>+{sessionXp}</strong>
            </div>
            <div>
              <span>Respondidas</span>
              <strong>{sessionAnswered}</strong>
            </div>
          </div>
          <div className="empty-actions">
            <button type="button" className="btn btn-primary" onClick={startNewRound}>
              <RotateCcw size={17} aria-hidden="true" /> Nova ronda
            </button>
            <Link to="/progress" className="btn btn-secondary">
              Ver progresso
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
