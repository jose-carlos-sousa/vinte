import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  Flame,
  Info,
  ListPlus,
  RotateCcw,
  Sparkles,
  Trophy,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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
import { useMockTest } from '../lib/mock-test';
import { useMediaQuery } from '../lib/use-media-query';
import { useOnline } from '../lib/use-online';
import { formatPoints, officialAnswerSummary, parseQuestionNumber } from '../lib/question-state';
import { InlineText, RichContent } from '../components/RichContent';
import { RewardBurst, type Reward } from '../components/Celebration';
import { Sheet } from '../components/Sheet';
import { ThemeButton } from '../components/ThemeButton';
import { celebrationFor, nextCombo } from '../lib/celebrate';
import { playDing } from '../lib/sound';

interface QuickAnswer {
  selectedOptionId?: string;
  text?: string;
}

interface QuickCardProps {
  item: QuickItem;
  answered?: QuickAnswer;
  onGraded: (correct: boolean, answer: QuickAnswer) => void;
  onNext: () => void;
  isLast: boolean;
}

function QuickCard({ item, answered, onGraded, onNext, isLast }: QuickCardProps) {
  const [selectedOptionId, setSelectedOptionId] = useState(answered?.selectedOptionId);
  const [text, setText] = useState(answered?.text ?? '');
  const [result, setResult] = useState(() =>
    answered ? gradeObjectiveQuestion(item, answered) : null,
  );
  const [whyOpen, setWhyOpen] = useState(false);
  const gradedRef = useRef(Boolean(answered));
  const [notice, setNotice] = useState('');
  const isDesktop = useMediaQuery('(min-width: 961px)');
  const [contextOpen, setContextOpen] = useState(isDesktop);
  const [fitLevel, setFitLevel] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const hasImageOptions = Boolean(
    item.options?.some((option) => option.content.some((block) => block.type === 'image')),
  );
  const contextHasImage = item.context.some((block) => block.type === 'image');

  useLayoutEffect(() => {
    if (fitLevel >= 2) return;
    const scroll = scrollRef.current;
    if (scroll && scroll.scrollHeight > scroll.clientHeight + 2) {
      setFitLevel((level) => level + 1);
    }
  }, [fitLevel, result, selectedOptionId]);

  useEffect(() => {
    setContextOpen(isDesktop);
  }, [isDesktop]);

  const grade = (answer: QuickAnswer) => {
    if (gradedRef.current) return;
    const graded = gradeObjectiveQuestion(item, answer);
    if (!graded.answered) {
      setNotice('Escreve a tua resposta antes de verificar.');
      return;
    }
    gradedRef.current = true;
    setNotice('');
    setResult(graded);
    if ('vibrate' in navigator) navigator.vibrate(graded.correct ? [10, 30, 10] : 40);
    onGraded(graded.correct, answer);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    grade({ text });
  };

  const tone = result ? (result.correct ? 'success' : result.score > 0 ? 'partial' : 'error') : 'success';

  return (
    <article
      className={`quick-slide-content quick-card ${fitLevel >= 1 ? 'is-tight' : ''} ${fitLevel >= 2 ? 'is-ultra' : ''}`.trim()}
    >
      <div className="quick-card-scroll" ref={scrollRef}>
        <div className="quick-card-inner">
      <div className="quick-card-top">
        <div>
          <p className="quick-exam-name">
            {item.subjectName} · {item.year} · {item.phaseLabel}
          </p>
          <div className="question-tags">
            <span className="question-number">Item {parseQuestionNumber(item.number).main}</span>
            <span className="tag tag-points">{formatPoints(item.points)} pts</span>
            {item.topics[0] ? (
              <span className="topic-pill quick-inline-topic">{topicLabel(item.topics[0])}</span>
            ) : null}
          </div>
        </div>
      </div>

      {item.context.length > 0 ? (
        <details
          className="context-panel quick-context"
          open={contextOpen}
          onToggle={(event) => setContextOpen(event.currentTarget.open)}
        >
          <summary>
            <span>
              {contextOpen
                ? contextHasImage
                  ? 'Ocultar figura e contexto'
                  : 'Ocultar contexto'
                : contextHasImage
                  ? 'Ver figura e contexto'
                  : 'Ver contexto'}
            </span>
            <Info size={16} aria-hidden="true" />
          </summary>
          <RichContent blocks={item.context} className="context-content" />
        </details>
      ) : null}

      <RichContent
        blocks={item.statement}
        className="question-statement"
        compactFigures={!isDesktop}
      />

      {item.kind === 'multiple-choice' ? (
        <div
          className={`options-list ${hasImageOptions ? 'options-grid' : ''}`}
          role="radiogroup"
          aria-label="Opções de resposta"
        >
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
                  grade({ selectedOptionId: option.id });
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
            </div>
            <div className="feedback-score">
              <strong>{formatPoints(result.score)}</strong>
              <span>de {formatPoints(result.maxPoints)} pts</span>
            </div>
          </section>
          <div className="quick-result-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setWhyOpen(true)}>
              <Sparkles size={17} aria-hidden="true" /> Porquê?
            </button>
            <button type="button" className="btn btn-primary" onClick={onNext}>
              {isLast ? 'Ver resumo' : 'Seguinte'}
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {result ? (
        <Sheet open={whyOpen} title="Porquê?" onClose={() => setWhyOpen(false)}>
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
        </Sheet>
      ) : null}

        </div>
      </div>
    </article>
  );
}

function QuickCardGhost({ item }: { item: QuickItem }) {
  return (
    <article className="quick-slide-content quick-card-ghost" aria-hidden="true">
      <div className="quick-card-scroll">
        <div className="quick-card-inner">
          <div className="quick-card-top">
            <div>
              <p className="quick-exam-name">
                {item.subjectName} · {item.year} · {item.phaseLabel}
              </p>
              <div className="question-tags">
                <span className="question-number">Item {parseQuestionNumber(item.number).main}</span>
                <span className="tag tag-points">{formatPoints(item.points)} pts</span>
                {item.topics[0] ? (
                  <span className="topic-pill quick-inline-topic">
                    {topicLabel(item.topics[0])}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <RichContent blocks={item.statement} className="question-statement" compactFigures />
          {item.kind === 'multiple-choice' ? (
            <div className="options-list">
              {(item.options ?? []).map((option) => (
                <div key={option.id} className="option-btn">
                  <span className="option-letter">{option.id}</span>
                  <span className="option-content">
                    <RichContent blocks={option.content} zoomable={false} />
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function QuickPage() {
  const { state, ready, recordAttempt, toggleSaved } = useProgress();
  const { has: inTest, toggle: toggleTest } = useMockTest();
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
  const [answers, setAnswers] = useState<Record<string, QuickAnswer>>({});
  const [reward, setReward] = useState<Reward | null>(null);
  const [topicsOpen, setTopicsOpen] = useState(false);
  const comboRef = useRef(0);
  const feedRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    document.body.classList.add('quick-immersive');
    return () => document.body.classList.remove('quick-immersive');
  }, []);

  useEffect(() => {
    const feed = feedRef.current;
    if (feed) feed.scrollTop = 0;
  }, [queue]);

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
    setAnswers({});
    setReward(null);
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

  const pickTopic = (topic: string) => {
    selectTopic(topic);
    setTopicsOpen(false);
  };

  const goToSlide = (nextIndex: number) => {
    const feed = feedRef.current;
    if (!feed || queue.length === 0) return;
    const clamped = Math.max(0, Math.min(queue.length, nextIndex));
    feed.scrollTo({ top: clamped * feed.clientHeight, behavior: 'smooth' });
  };

  const handleFeedScroll = () => {
    const feed = feedRef.current;
    if (!feed || queue.length === 0) return;
    const height = feed.clientHeight || 1;
    const nextIndex = Math.max(0, Math.min(queue.length, Math.round(feed.scrollTop / height)));
    setIndex((currentIndex) => {
      if (currentIndex === nextIndex) return currentIndex;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(6);
      setReward(null);
      return nextIndex;
    });
  };

  const currentSaved = current ? Boolean(state.questions[metaFromQuick(current).key]?.saved) : false;
  const currentInTest = current ? inTest(current.examId, current.questionId) : false;

  const handleGraded = (meta: QuestionMeta, correct: boolean) => {
    const earned = recordAttempt(meta, correct, true);
    comboRef.current = nextCombo(comboRef.current, correct);
    if (correct) {
      playDing();
      setReward({
        id: Date.now(),
        xp: earned,
        combo: comboRef.current,
        celebration: celebrationFor({
          combo: comboRef.current,
          xpBefore: todayXp,
          xpAfter: todayXp + earned,
          goal: state.dailyGoal,
        }),
      });
    } else {
      setReward(null);
    }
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
    setAnswers({});
    setReward(null);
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

  return (
    <div className="quick-page quick-feed-page">
      <header className="quick-topbar">
        <div className="quick-topbar-row">
          <span
            className="quick-stat-pill"
            aria-label={`${state.streak.count} ${state.streak.count === 1 ? 'dia' : 'dias'} de sequência`}
          >
            <Flame size={15} aria-hidden="true" />
            <strong>{state.streak.count}</strong>
          </span>
          <div className="quick-xp">
            <span className="quick-xp-fill" style={{ width: `${Math.min(100, (todayXp / state.dailyGoal) * 100)}%` }} />
            <span className="quick-xp-label">
              <Zap size={13} aria-hidden="true" /> {todayXp}/{state.dailyGoal} XP
            </span>
          </div>
          <ThemeButton />
          <button type="button" className="quick-stat-pill" onClick={() => setTopicsOpen(true)}>
            Temas <ChevronDown size={15} aria-hidden="true" />
          </button>
        </div>
        {activeTopic !== 'all' ? (
          <p className="quick-topic-summary">
            {topicLabel(activeTopic)} · {filteredItems?.length ?? 0}{' '}
            {(filteredItems?.length ?? 0) === 1 ? 'pergunta' : 'perguntas'}
          </p>
        ) : null}
        {queue.length > 0 ? (
          <div className="quick-progress-row">
            <span>
              Pergunta <strong>{Math.min(index + 1, queue.length)}</strong> de {queue.length}
            </span>
            <div
              className="quick-progress-track"
              role="progressbar"
              aria-label={`Pergunta ${Math.min(index + 1, queue.length)} de ${queue.length}`}
              aria-valuemin={1}
              aria-valuemax={queue.length}
              aria-valuenow={Math.min(index + 1, queue.length)}
            >
              <span
                style={{
                  width: `${(Math.min(index + 1, queue.length) / queue.length) * 100}%`,
                }}
              />
            </div>
          </div>
        ) : null}
      </header>

      <Sheet open={topicsOpen} title="Temas" onClose={() => setTopicsOpen(false)}>
        <div className="quick-topic-filter" role="group" aria-label="Filtrar perguntas Quick por tema">
          <div className="quick-topic-chips">
            <button
              type="button"
              className={`quick-topic-chip ${activeTopic === 'all' ? 'is-active' : ''}`}
              aria-pressed={activeTopic === 'all'}
              onClick={() => pickTopic('all')}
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
                  onClick={() => pickTopic(topic.id)}
                >
                  {topic.label} <span className="quick-topic-count">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-wide"
          onClick={handleDownloadQuick}
          disabled={downloading || !online}
        >
          {quickSaved ? <CheckCircle2 size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}
          {downloading ? 'A guardar Quick…' : quickSaved ? 'Quick offline' : 'Guardar Quick'}
        </button>
        {downloadMessage ? <p role="status">{downloadMessage}</p> : null}
      </Sheet>

      {reward ? <RewardBurst reward={reward} /> : null}

      {!online ? (
        <div className="quick-toasts">
          {!online ? (
            <p className="offline-inline quick-toast" role="status">
              <WifiOff size={15} aria-hidden="true" /> Sem ligação: a mostrar apenas conteúdo
              guardado.
            </p>
          ) : null}
        </div>
      ) : null}

      {current ? (
        <div className="quick-rail" aria-label="Ações da pergunta atual">
          <button
            type="button"
            className={`quick-rail-btn ${currentSaved ? 'is-active' : ''}`}
            onClick={() => toggleSaved(metaFromQuick(current))}
            aria-pressed={currentSaved}
            aria-label={currentSaved ? 'Remover dos itens guardados' : 'Guardar esta pergunta'}
          >
            <span className="quick-rail-circle">
              {currentSaved ? (
                <BookmarkCheck size={21} aria-hidden="true" />
              ) : (
                <Bookmark size={21} aria-hidden="true" />
              )}
            </span>
            <span>{currentSaved ? 'Guardada' : 'Guardar'}</span>
          </button>
          <button
            type="button"
            className={`quick-rail-btn ${currentInTest ? 'is-active' : ''}`}
            onClick={() => toggleTest(current.examId, current.questionId)}
            aria-pressed={currentInTest}
            aria-label={currentInTest ? 'Remover do meu teste' : 'Adicionar ao meu teste'}
          >
            <span className="quick-rail-circle">
              <ListPlus size={21} aria-hidden="true" />
            </span>
            <span>{currentInTest ? 'No teste' : 'Teste'}</span>
          </button>
          <Link
            to={`/exams/${current.examId}/q/${current.questionId}`}
            className="quick-rail-btn"
            aria-label="Abrir item no exame completo"
          >
            <span className="quick-rail-circle">
              <BookOpen size={21} aria-hidden="true" />
            </span>
            <span>Item</span>
          </Link>
        </div>
      ) : null}

      {loading ? (
        <div className="quick-state-layer">
          <div className="quick-skeleton card" aria-label="A carregar perguntas">
            <div className="skeleton-line skeleton-short" />
            <div className="skeleton-line" />
            <div className="skeleton-line skeleton-mid" />
            <div className="skeleton-option" />
            <div className="skeleton-option" />
            <div className="skeleton-option" />
          </div>
        </div>
      ) : null}

      {!loading && items && items.length === 0 ? (
        <div className="quick-state-layer">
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
        </div>
      ) : null}

      {!loading && items && items.length > 0 && filteredItems && filteredItems.length === 0 ? (
        <div className="quick-state-layer">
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
        </div>
      ) : null}

      {!loading && queue.length > 0 ? (
        <div className="quick-feed" ref={feedRef} onScroll={handleFeedScroll}>
          {queue.map((entry, slideIndex) => {
            const active = slideIndex === index;
            const near = Math.abs(slideIndex - index) <= 1;
            return (
              <section
                key={entry.id}
                className={`quick-slide ${active ? 'is-active' : ''}`}
                aria-label={`Pergunta ${slideIndex + 1} de ${queue.length}`}
                aria-hidden={active ? undefined : true}
              >
                {near ? (
                  active ? (
                    <QuickCard
                      item={entry}
                      answered={answers[entry.id]}
                      onGraded={(correct, answer) => {
                        setAnswers((all) => ({ ...all, [entry.id]: answer }));
                        handleGraded(metaFromQuick(entry), correct);
                      }}
                      onNext={() => goToSlide(slideIndex + 1)}
                      isLast={slideIndex === queue.length - 1}
                    />
                  ) : (
                    <QuickCardGhost item={entry} />
                  )
                ) : null}
              </section>
            );
          })}
          <section
            className={`quick-slide quick-recap-slide ${index >= queue.length ? 'is-active' : ''}`}
            aria-label="Resumo da ronda"
            aria-hidden={index >= queue.length ? undefined : true}
          >
            <div className="quick-recap-wrap">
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
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
