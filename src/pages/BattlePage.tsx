import {
  BookOpen,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  LogIn,
  RotateCcw,
  Swords,
  TrendingUp,
  Trophy,
  UserPlus,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BATTLE_QUESTION_TIME_MS,
  otherBattleSlot,
  type AnswerAckPayload,
  type BattleAnswerReveal,
  type BattleAnswerView,
  type BattleCurrentQuestionSnapshot,
  type BattleMeResponse,
  type BattleResultResponse,
  type BattleReviewQuestion,
  type BattleServerMessage,
  type BattleSlot,
  type BattleSnapshot,
  type PublicBattleQuestion,
} from '../../shared/battle-types';
import { InlineText, RichContent } from '../components/RichContent';
import { useAuth } from '../lib/auth';
import {
  battleWebSocketUrl,
  cancelPrivateInvite,
  createPrivateInvite,
  fetchBattleMe,
  fetchBattleQueue,
  fetchBattleResult,
  fetchPrivateInvite,
  joinBattleQueue,
  joinPrivateInvite,
  leaveBattleQueue,
} from '../lib/battles';
import { useOnline } from '../lib/use-online';

type Phase = 'idle' | 'starting' | 'queued' | 'invite' | 'battle' | 'result';
type ConnectionState = 'connecting' | 'connected' | 'reconnecting';

function deltaText(value: number): string {
  return `${value > 0 ? '+' : ''}${value}`;
}

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('pt-PT', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function answerSummary(question: PublicBattleQuestion, answer: BattleAnswerReveal): string[] {
  if (question.kind === 'multiple-choice') {
    return [`Opção ${answer.correctOptionId ?? '-'}`];
  }
  const accepted = answer.correctAnswer?.accepted ?? [];
  const alternatives = accepted.filter((value) => value !== answer.correctAnswer?.value);
  return [
    `Resposta: ${answer.correctAnswer?.value ?? '-'}`,
    ...(alternatives.length > 0 ? [`Também aceite: ${alternatives.join(', ')}`] : []),
  ];
}

function scoreForSlot(scores: { a: number; b: number }, slot: BattleSlot): number {
  return slot === 'a' ? scores.a : scores.b;
}

function describeAnswer(view: BattleAnswerView): string {
  if (!view.answered) return 'Não respondeu';
  if (view.timedOut) return 'Tempo esgotado';
  return view.correct ? 'Certa' : 'Errada';
}

function ResultReview({
  review,
  ownSlot,
}: {
  review: BattleReviewQuestion[];
  ownSlot: BattleSlot;
}) {
  if (review.length === 0) return null;
  return (
    <section className="card battle-review">
      <div className="section-head">
        <div>
          <p className="eyebrow">Pergunta a pergunta</p>
          <h2>Revisão da batalha</h2>
        </div>
        <BookOpen size={22} aria-hidden="true" />
      </div>
      <ol className="battle-review-list">
        {review.map((round) => {
          const own = round.submissions[ownSlot];
          const opponent = round.submissions[otherBattleSlot(ownSlot)];
          return (
            <li key={round.questionIndex} className="battle-review-round">
              <div className="battle-review-head">
                <span className="battle-review-index">Pergunta {round.questionIndex + 1}</span>
                <span
                  className={`battle-reveal-badge ${own.correct ? 'is-win' : own.answered ? 'is-loss' : 'is-draw'}`}
                >
                  {own.timedOut
                    ? 'Tempo esgotado'
                    : !own.answered
                      ? 'Sem resposta'
                      : own.correct
                        ? 'Certa'
                        : 'Errada'}
                </span>
              </div>
              <p className="battle-review-question">
                {round.question.examTitle} · Item {round.question.number}
                {round.question.kind === 'multiple-choice' ? ' · Escolha múltipla' : ' · Resposta curta'}
              </p>
              <div className="battle-review-submissions">
                <span className={own.correct ? 'is-right' : 'is-wrong'}>
                  Tu: {describeAnswer(own)}
                </span>
                <span className={opponent.correct ? 'is-right' : 'is-wrong'}>
                  Adversário: {describeAnswer(opponent)}
                </span>
              </div>
              <ul className="official-answer-list">
                {answerSummary(round.question, round.answer).map((line) => (
                  <li key={line}>
                    <InlineText text={line} />
                  </li>
                ))}
              </ul>
              <p className="battle-review-explanation">
                <InlineText text={round.answer.explanation} />
              </p>
              <div className="battle-review-links">
                <Link
                  to={`/exams/${round.question.examId}/q/${round.question.questionId}`}
                  className="text-link"
                >
                  <BookOpen size={15} aria-hidden="true" /> Abrir no exame completo
                </Link>
                {round.answer.source.examUrl ? (
                  <a
                    className="text-link"
                    href={round.answer.source.examUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={15} aria-hidden="true" /> Enunciado, p.{' '}
                    {round.answer.source.examPage}
                  </a>
                ) : null}
                {round.answer.source.criteriaUrl && round.answer.source.criteriaPage ? (
                  <a
                    className="text-link"
                    href={round.answer.source.criteriaUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={15} aria-hidden="true" /> Critérios, p.{' '}
                    {round.answer.source.criteriaPage}
                  </a>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function BattlePage() {
  const online = useOnline();
  const { user, loading: authLoading, googleEnabled } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const authError = searchParams.get('auth') === 'error';
  const initialInvite = (() => {
    const raw = searchParams.get('invite')?.trim().toUpperCase() ?? '';
    return /^[A-F0-9]{8}$/.test(raw) ? raw : '';
  })();
  const [phase, setPhase] = useState<Phase>('idle');
  const [profile, setProfile] = useState<BattleMeResponse | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [error, setError] = useState('');
  const [queueError, setQueueError] = useState('');
  const [queuedAt, setQueuedAt] = useState(0);
  const [battleId, setBattleId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<BattleSnapshot | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<BattleCurrentQuestionSnapshot | null>(null);
  const [lastAck, setLastAck] = useState<AnswerAckPayload | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [presence, setPresence] = useState<{
    connected: { a: boolean; b: boolean };
    graceDeadline: number | null;
  }>({ connected: { a: true, b: true }, graceDeadline: null });
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [result, setResult] = useState<BattleResultResponse | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [forfeitConfirm, setForfeitConfirm] = useState(false);
  const [forfeiting, setForfeiting] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [invite, setInvite] = useState<{ code: string; expiresAt: number } | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [pendingInvite, setPendingInvite] = useState(initialInvite);
  const pendingAttemptedRef = useRef(false);

  const serverOffsetRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const finishedRef = useRef(false);
  const queueActiveRef = useRef(false);

  const refreshProfile = useCallback(async () => {
    if (!online || !user) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    setProfileLoading(true);
    try {
      const me = await fetchBattleMe();
      setProfile(me);
      setProfileError('');
    } catch {
      setProfileError('Não foi possível carregar a tua classificação.');
    } finally {
      setProfileLoading(false);
    }
  }, [online, user]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  useEffect(() => {
    if (!user && phase !== 'idle') {
      queueActiveRef.current = false;
      finishedRef.current = true;
      setPhase('idle');
      setBattleId(null);
      setSnapshot(null);
      setCurrentQuestion(null);
      setLastAck(null);
      setResult(null);
      setInvite(null);
      setInviteError('');
      setError('');
      setActionMessage('');
      setQueueError('');
    }
  }, [user, phase]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!user || pendingInvite) return;
    try {
      const stored = window.sessionStorage.getItem('vinte.pendingInvite');
      if (stored && /^[a-f0-9]{8}$/i.test(stored)) {
        setPendingInvite(stored.toUpperCase());
        window.sessionStorage.removeItem('vinte.pendingInvite');
      }
    } catch {
      // Ignore session storage failures.
    }
  }, [user, pendingInvite]);

  useEffect(() => {
    if (!user || !pendingInvite || pendingAttemptedRef.current) return;
    if (phase !== 'idle') return;
    pendingAttemptedRef.current = true;
    let cancelled = false;
    setError('');
    setInviteError('');
    setPhase('starting');
    void joinPrivateInvite(pendingInvite)
      .then((response) => {
        if (cancelled) return;
        setPendingInvite('');
        setSearchParams({}, { replace: true });
        if (response.status === 'matched' && response.battleId) {
          setBattleId(response.battleId);
          setSnapshot(null);
          setCurrentQuestion(null);
          setLastAck(null);
          setConnection('connecting');
          setPhase('battle');
        } else {
          setPhase('idle');
        }
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        pendingAttemptedRef.current = false;
        setPendingInvite('');
        setSearchParams({}, { replace: true });
        setPhase('idle');
        setError(
          caught instanceof Error ? caught.message : 'Não foi possível entrar no convite.',
        );
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, pendingInvite, setSearchParams]);

  useEffect(() => {
    if (phase !== 'invite' || !invite) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetchPrivateInvite(invite.code);
        if (cancelled) return;
        setInviteError('');
        if (response.status === 'matched' && response.battleId) {
          setInvite(null);
          setInviteCopied(false);
          setBattleId(response.battleId);
          setSnapshot(null);
          setCurrentQuestion(null);
          setLastAck(null);
          setConnection('connecting');
          setPhase('battle');
        }
      } catch (caught) {
        if (cancelled) return;
        const status = (caught as Error & { status?: number }).status;
        if (status === 404 || status === 410) {
          setInvite(null);
          setInviteCopied(false);
          setPhase('idle');
          setError('Este convite expirou ou já não existe. Cria um novo.');
        } else {
          setInviteError('Sem ligação ao servidor. A tentar novamente…');
        }
      }
    };
    const timer = window.setInterval(() => void poll(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase, invite]);

  useEffect(() => {
    if (phase !== 'queued') return;
    let cancelled = false;
    const poll = async () => {
      if (cancelled || !queueActiveRef.current) return;
      try {
        const response = await fetchBattleQueue();
        if (cancelled || !queueActiveRef.current) return;
        setQueueError('');
        if (response.status === 'matched' && response.battleId) {
          queueActiveRef.current = false;
          setBattleId(response.battleId);
          setSnapshot(null);
          setCurrentQuestion(null);
          setLastAck(null);
          setConnection('connecting');
          setPhase('battle');
        } else if (response.status === 'idle') {
          const joined = await joinBattleQueue();
          if (cancelled || !queueActiveRef.current) return;
          if (joined.status === 'matched' && joined.battleId) {
            queueActiveRef.current = false;
            setBattleId(joined.battleId);
            setSnapshot(null);
            setCurrentQuestion(null);
            setLastAck(null);
            setConnection('connecting');
            setPhase('battle');
          }
        }
      } catch (caught) {
        if (!cancelled) {
          const status = (caught as Error & { status?: number }).status;
          if (status === 401) {
            queueActiveRef.current = false;
            setPhase('idle');
            setError('Inicia sessão para jogar batalhas.');
          } else {
            setQueueError('Sem ligação ao servidor. A tentar novamente…');
          }
        }
      }
    };
    const timer = window.setInterval(() => void poll(), 1200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'battle' || !battleId) return;
    let active = true;
    let reconnectTimer: number | null = null;
    let attempts = 0;
    finishedRef.current = false;

    const applyResult = (nextResult: BattleResultResponse) => {
      if (!active) return;
      finishedRef.current = true;
      setResult(nextResult);
      setSnapshot(null);
      setCurrentQuestion(null);
      setLastAck(null);
      setForfeitConfirm(false);
      setForfeiting(false);
      setSubmitting(false);
      setInvite(null);
      setInviteCopied(false);
      setInviteError('');
      setBattleId(null);
      setPhase('result');
      void refreshProfile();
    };

    const handleMessage = (message: BattleServerMessage) => {
      if (!active) return;
      switch (message.type) {
        case 'state': {
          const next = message.snapshot;
          serverOffsetRef.current = next.serverNow - Date.now();
          setSnapshot(next);
          setPresence({ connected: next.connected, graceDeadline: next.graceDeadline });
          setLastAck(null);
          setSelectedOptionId(null);
          setText('');
          setActionMessage('');
          if (next.status === 'finished' && next.result) {
            applyResult(next.result);
            return;
          }
          if (next.status === 'active') {
            setCurrentQuestion(next.currentQuestion);
            setSubmitting(false);
          } else {
            setCurrentQuestion(null);
            setSubmitting(false);
          }
          break;
        }
        case 'question_start': {
          const payload = message.payload;
          serverOffsetRef.current = payload.serverNow - Date.now();
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  status: 'active',
                  ownCorrect: payload.ownCorrect,
                  ownAnswered: payload.answeredCount,
                  ownFinished: false,
                  currentQuestion: {
                    questionIndex: payload.questionIndex,
                    question: payload.question,
                    startedAt: payload.startedAt,
                    deadline: payload.deadline,
                    ownCorrect: payload.ownCorrect,
                    answeredCount: payload.answeredCount,
                  },
                }
              : previous,
          );
          setCurrentQuestion({
            questionIndex: payload.questionIndex,
            question: payload.question,
            startedAt: payload.startedAt,
            deadline: payload.deadline,
            ownCorrect: payload.ownCorrect,
            answeredCount: payload.answeredCount,
          });
          setSelectedOptionId(null);
          setText('');
          setSubmitting(false);
          setActionMessage('');
          break;
        }
        case 'answer_ack': {
          const payload = message.payload;
          serverOffsetRef.current = payload.serverNow - Date.now();
          setLastAck(payload);
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  ownCorrect: payload.ownCorrect,
                  ownAnswered: payload.answeredCount,
                  ownFinished: payload.finished,
                  currentQuestion: payload.finished ? null : previous.currentQuestion,
                }
              : previous,
          );
          if (payload.finished) {
            setCurrentQuestion(null);
            setSubmitting(false);
          }
          break;
        }
        case 'progress': {
          const payload = message.payload;
          serverOffsetRef.current = payload.serverNow - Date.now();
          setSnapshot((previous) => {
            if (!previous) return previous;
            const own = previous.slot === 'a' ? payload.a : payload.b;
            const opponent = previous.slot === 'a' ? payload.b : payload.a;
            return {
              ...previous,
              ownAnswered: own.answered,
              ownFinished: own.finished,
              opponentAnswered: opponent.answered,
              opponentFinished: opponent.finished,
            };
          });
          break;
        }
        case 'presence': {
          const payload = message.payload;
          setPresence({ connected: payload.connected, graceDeadline: payload.graceDeadline });
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  connected: payload.connected,
                  graceDeadline: payload.graceDeadline,
                }
              : previous,
          );
          break;
        }
        case 'battle_end': {
          applyResult(message.payload.result);
          break;
        }
        case 'error': {
          setActionMessage(message.payload.message);
          if (
            message.payload.code === 'empty_answer' ||
            message.payload.code === 'invalid_option' ||
            message.payload.code === 'timeout'
          ) {
            setSubmitting(false);
          }
          break;
        }
        default:
          break;
      }
    };

    const connect = () => {
      if (!active || !battleId) return;
      setConnection(attempts === 0 ? 'connecting' : 'reconnecting');
      let socket: WebSocket;
      try {
        socket = new WebSocket(battleWebSocketUrl(battleId));
      } catch {
        setConnection('reconnecting');
        return;
      }
      wsRef.current = socket;
      socket.onopen = () => {
        if (!active) {
          socket.close();
          return;
        }
        attempts = 0;
        setConnection('connected');
      };
      socket.onmessage = (event) => {
        try {
          handleMessage(JSON.parse(String(event.data)) as BattleServerMessage);
        } catch {
          setActionMessage('Mensagem inesperada do servidor.');
        }
      };
      socket.onclose = () => {
        if (!active || finishedRef.current) return;
        attempts += 1;
        setConnection('reconnecting');
        if (attempts <= 15) {
          reconnectTimer = window.setTimeout(connect, 1500);
        } else {
          setActionMessage('Não foi possível restabelecer a ligação à batalha.');
        }
      };
      socket.onerror = () => {
        // onclose handles reconnection.
      };
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      const socket = wsRef.current;
      wsRef.current = null;
      if (
        socket &&
        (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
      ) {
        socket.close();
      }
    };
  }, [phase, battleId, refreshProfile]);

  const resetToIdle = () => {
    finishedRef.current = true;
    setPhase('idle');
    setBattleId(null);
    setSnapshot(null);
    setCurrentQuestion(null);
    setLastAck(null);
    setSelectedOptionId(null);
    setText('');
    setSubmitting(false);
    setResult(null);
    setError('');
    setActionMessage('');
    setQueueError('');
    setInvite(null);
    setInviteError('');
    setInviteCopied(false);
    setForfeitConfirm(false);
    setForfeiting(false);
    void refreshProfile();
  };

  const startQueue = async () => {
    if (!online || !user || phase === 'starting' || phase === 'queued' || phase === 'battle') return;
    setError('');
    setQueueError('');
    setActionMessage('');
    setResult(null);
    setSnapshot(null);
    setCurrentQuestion(null);
    setLastAck(null);
    setInvite(null);
    setInviteError('');
    setBattleId(null);
    setPhase('starting');
    try {
      const response = await joinBattleQueue();
      if (response.status === 'matched' && response.battleId) {
        queueActiveRef.current = false;
        setBattleId(response.battleId);
        setConnection('connecting');
        setPhase('battle');
      } else {
        queueActiveRef.current = true;
        setQueuedAt(Date.now());
        setPhase('queued');
      }
    } catch (caught) {
      queueActiveRef.current = false;
      setPhase('idle');
      const status = (caught as Error & { status?: number }).status;
      setError(
        status === 401
          ? 'A tua sessão terminou. Inicia sessão novamente para jogar.'
          : caught instanceof Error
            ? caught.message
            : 'Não foi possível entrar na fila.',
      );
    }
  };

  const cancelQueue = async () => {
    queueActiveRef.current = false;
    setPhase('idle');
    setQueueError('');
    try {
      await leaveBattleQueue();
    } catch {
      // The queue entry expires on its own.
    }
  };

  const startPrivateInvite = async () => {
    if (!online || !user || phase === 'starting' || phase === 'battle') return;
    setError('');
    setInviteError('');
    setActionMessage('');
    if (phase === 'queued') {
      queueActiveRef.current = false;
      try {
        await leaveBattleQueue();
      } catch {
        // The queue entry expires on its own.
      }
    }
    setPhase('starting');
    try {
      const created = await createPrivateInvite();
      setInvite({ code: created.code, expiresAt: created.expiresAt });
      setInviteCopied(false);
      setPhase('invite');
    } catch (caught) {
      setPhase('idle');
      const status = (caught as Error & { status?: number }).status;
      setError(
        status === 401
          ? 'A tua sessão terminou. Inicia sessão novamente para criar um convite.'
          : caught instanceof Error
            ? caught.message
            : 'Não foi possível criar o convite.',
      );
    }
  };

  const cancelInvite = async () => {
    if (!invite) {
      setPhase('idle');
      return;
    }
    const code = invite.code;
    setInvite(null);
    setInviteCopied(false);
    setInviteError('');
    setPhase('idle');
    try {
      await cancelPrivateInvite(code);
    } catch {
      // The invite expires on its own.
    }
  };

  const copyInviteLink = async () => {
    if (!invite) return;
    const link = `${window.location.origin}/battles?invite=${invite.code}`;
    try {
      await navigator.clipboard.writeText(link);
      setInviteCopied(true);
      setInviteError('');
      window.setTimeout(() => setInviteCopied(false), 2500);
    } catch {
      setInviteError('Não foi possível copiar automaticamente. Seleciona o link e copia-o.');
    }
  };

  const viewHistoryBattle = async (id: string) => {
    if (!online) {
      setError('Sem ligação. As batalhas anteriores precisam de rede para abrir.');
      return;
    }
    setError('');
    try {
      const nextResult = await fetchBattleResult(id);
      finishedRef.current = true;
      setResult(nextResult);
      setSnapshot(null);
      setCurrentQuestion(null);
      setLastAck(null);
      setBattleId(null);
      setPhase('result');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível abrir a batalha.');
    }
  };

  const inviteLink = invite
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/battles?invite=${invite.code}`
    : '';
  const inviteMinutesLeft = invite
    ? Math.max(1, Math.ceil((invite.expiresAt - clock) / 60_000))
    : 0;
  const afterLoginTarget = pendingInvite
    ? `/battles?invite=${pendingInvite}`
    : '/battles';
  const nowServer = clock + serverOffsetRef.current;
  const remainingMs = currentQuestion
    ? Math.max(0, currentQuestion.deadline - nowServer)
    : 0;
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const timePercent = currentQuestion
    ? Math.min(100, Math.max(0, (remainingMs / BATTLE_QUESTION_TIME_MS) * 100))
    : 0;
  const queuedSeconds = Math.max(0, Math.floor((clock - queuedAt) / 1000));

  const submitAnswer = () => {
    if (!currentQuestion || submitting || !user) return;
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setActionMessage('Sem ligação ao servidor. A tentar restabelecer…');
      return;
    }
    if (Date.now() + serverOffsetRef.current >= currentQuestion.deadline) {
      setActionMessage('O tempo desta pergunta terminou.');
      return;
    }
    const question = currentQuestion.question;
    if (question.kind === 'multiple-choice') {
      if (!selectedOptionId) {
        setActionMessage('Escolhe uma opção antes de responder.');
        return;
      }
      setActionMessage('');
      setSubmitting(true);
      socket.send(
        JSON.stringify({
          type: 'submit',
          questionIndex: currentQuestion.questionIndex,
          selectedOptionId,
        }),
      );
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) {
      setActionMessage('Escreve a tua resposta antes de responder.');
      return;
    }
    setActionMessage('');
    setSubmitting(true);
    socket.send(
      JSON.stringify({
        type: 'submit',
        questionIndex: currentQuestion.questionIndex,
        text: trimmed,
      }),
    );
  };

  const requestForfeit = () => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setActionMessage('Sem ligação ao servidor. Tenta novamente dentro de momentos.');
      return;
    }
    setForfeiting(true);
    setActionMessage('');
    socket.send(JSON.stringify({ type: 'forfeit' }));
  };

  const ownSlot: BattleSlot = result?.slot ?? snapshot?.slot ?? 'a';
  const opponentSlot = otherBattleSlot(ownSlot);
  const ownScore = snapshot ? snapshot.ownCorrect : 0;
  const ownAnswered = snapshot?.ownAnswered ?? 0;
  const ownFinished = snapshot?.ownFinished ?? false;
  const opponentAnswered = snapshot?.opponentAnswered ?? 0;
  const opponentFinished = snapshot?.opponentFinished ?? false;
  const totalQuestions = snapshot?.totalQuestions ?? 10;
  const opponentConnected = presence.connected[opponentSlot];
  const graceRemainingSeconds = presence.graceDeadline
    ? Math.max(0, Math.ceil((presence.graceDeadline - nowServer) / 1000))
    : 0;
  const questionNumber = currentQuestion
    ? currentQuestion.questionIndex + 1
    : Math.min(totalQuestions, ownAnswered + 1);

  return (
    <div className="page battle-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Duelo 1v1</p>
          <h1>Batalhas Quick</h1>
          <p className="page-lead">
            10 perguntas oficiais Quick ao teu ritmo. Cada pergunta tem 30 segundos; quem acertar
            mais sobe na classificação Glicko-2.
          </p>
        </div>
      </header>

      {error ? (
        <p className="page-notice battle-error" role="alert">
          <Info size={16} aria-hidden="true" /> {error}
        </p>
      ) : null}

      {!online ? (
        <p className="offline-inline" role="status">
          <WifiOff size={16} aria-hidden="true" /> As batalhas precisam de ligação à Internet. O
          Quick offline continua disponível.
        </p>
      ) : null}

      {authLoading ? (
        <section className="card battle-wait-card" role="status">
          <Loader2 size={32} className="spin" aria-hidden="true" />
          <h2>A verificar a tua conta…</h2>
        </section>
      ) : !user ? (
        <section className="card battle-gate">
          <div className="battle-gate-icon" aria-hidden="true">
            <Swords size={30} />
          </div>
          <p className="eyebrow">Conta necessária</p>
          <h2>Entra para jogar batalhas</h2>
          <p className="battle-gate-lead">
            Cria uma conta ou inicia sessão para entrares na fila, manteres a tua classificação
            Glicko-2 e vires o teu histórico. O Quick e os exames continuam disponíveis sem conta.
          </p>
          {authError ? (
            <p className="battle-inline-error" role="alert">
              <Info size={15} aria-hidden="true" /> Não foi possível entrar com Google. Tenta
              novamente.
            </p>
          ) : null}
          {pendingInvite ? (
            <p className="battle-gate-invite">Tens um convite para uma batalha privada. Entra para aceitares.</p>
          ) : null}
          <div className="battle-gate-actions">
            <Link
              to={`/account?next=${encodeURIComponent(afterLoginTarget)}`}
              className="btn btn-primary"
            >
              <LogIn size={18} aria-hidden="true" /> Entrar ou criar conta
            </Link>
            {googleEnabled ? (
              <a
                href="/api/auth/google/start"
                className="btn btn-secondary"
                onClick={() => {
                  if (!pendingInvite) return;
                  try {
                    window.sessionStorage.setItem('vinte.pendingInvite', pendingInvite);
                  } catch {
                    // Ignore session storage failures.
                  }
                }}
              >
                Continuar com Google
              </a>
            ) : null}
          </div>
        </section>
      ) : phase === 'idle' ? (
        <>
          <section className="battle-hero card">
            <div className="battle-rating-block">
              <p className="eyebrow">A tua classificação</p>
              {profileLoading && !profile ? (
                <>
                  <div className="skeleton-line skeleton-short" />
                  <div className="skeleton-line skeleton-mid" />
                </>
              ) : profile ? (
                <>
                  <div className="battle-rating-number">
                    <strong>{profile.player.rating}</strong>
                    {profile.player.provisional ? (
                      <span
                        className="battle-provisional"
                        title="A classificação fica provisional até pelo menos 10 partidas classificadas e até a incerteza baixar."
                      >
                        Provisional
                      </span>
                    ) : null}
                  </div>
                  <p className="battle-rating-note">
                    {profile.player.provisional
                      ? 'As primeiras partidas ajustam a tua classificação mais depressa.'
                      : 'Classificação estabelecida pelo sistema Glicko-2.'}
                  </p>
                  <div className="battle-mini-stats">
                    <span>{profile.player.ratedGames} classificadas</span>
                    <span>
                      {profile.player.wins}V · {profile.player.losses}D · {profile.player.draws}E
                    </span>
                  </div>
                </>
              ) : (
                <p className="battle-rating-note">
                  {profileError || 'A classificação aparece assim que houver ligação.'}
                </p>
              )}
            </div>
            <div className="battle-cta">
              <button
                type="button"
                className="btn btn-accent btn-wide battle-play-btn"
                onClick={() => void startQueue()}
                disabled={!online || profileLoading}
              >
                {profileLoading ? (
                  <Loader2 size={20} className="spin" aria-hidden="true" />
                ) : (
                  <Swords size={20} aria-hidden="true" />
                )}
                Procurar adversário
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-wide"
                onClick={() => void startPrivateInvite()}
                disabled={!online || profileLoading}
              >
                <UserPlus size={18} aria-hidden="true" /> Jogar com um amigo
              </button>
              <p className="battle-cta-note">
                10 perguntas · 30s por pergunta · cada um ao seu ritmo · Glicko-2
              </p>
              {profileError && online ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void refreshProfile()}
                >
                  <RotateCcw size={15} aria-hidden="true" /> Tentar carregar classificação
                </button>
              ) : null}
            </div>
          </section>

          <div className="battle-info-grid">
            <section className="card battle-info-card">
              <h2>
                <Swords size={19} aria-hidden="true" /> Como funciona
              </h2>
              <ul>
                <li>Os dois jogadores recebem as mesmas 10 perguntas oficiais Quick, sem respostas.</li>
                <li>Cada um avança ao seu ritmo; cada pergunta tem um limite de 30 segundos.</li>
                <li>Quem acertar mais perguntas ganha; em caso de empate, a partida é nula.</li>
                <li>Desistir ou ficar sem ligação durante 20 segundos conta como derrota.</li>
              </ul>
            </section>
            <section className="card battle-info-card">
              <h2>
                <TrendingUp size={19} aria-hidden="true" /> Classificação
              </h2>
              <ul>
                <li>Começas em 1200 pontos com classificação provisional.</li>
                <li>
                  Usamos Glicko-2, como o sistema de xadrez: além da classificação, o servidor
                  acompanha a incerteza e a volatilidade.
                </li>
                <li>Enquanto provisional, cada vitória ou derrota mexe mais a classificação.</li>
                <li>Após inatividade, a incerteza sobe e o próximo resultado pesa mais.</li>
              </ul>
            </section>
          </div>

          <section className="card battle-history">
            <div className="section-head">
              <div>
                <p className="eyebrow">Últimas partidas</p>
                <h2>Histórico</h2>
              </div>
              <Trophy size={22} aria-hidden="true" />
            </div>
            {profile && profile.battles.length > 0 ? (
              <ul className="battle-history-list">
                {profile.battles.map((battle) => (
                  <li key={battle.id} className="battle-history-row">
                    <span
                      className={`battle-history-outcome ${
                        battle.outcome === 'win'
                          ? 'is-win'
                          : battle.outcome === 'draw'
                            ? 'is-draw'
                            : 'is-loss'
                      }`}
                    >
                      {battle.outcome === 'win' ? 'Vitória' : battle.outcome === 'draw' ? 'Empate' : 'Derrota'}
                    </span>
                    <div className="battle-history-copy">
                      <strong>
                        {battle.ownScore} - {battle.opponentScore}{' '}
                        <span className="battle-history-opponent">
                          vs {battle.opponent.rating}
                          {battle.opponent.provisional ? '?' : ''}
                        </span>
                      </strong>
                      <span>
                        {formatDate(battle.playedAt)}
                        {battle.reason === 'forfeit' ? ' · por desistência' : ''}
                      </span>
                    </div>
                    <span
                      className={`battle-history-delta ${
                        battle.ratingDelta > 0
                          ? 'is-positive'
                          : battle.ratingDelta < 0
                            ? 'is-negative'
                            : ''
                      }`}
                    >
                      {deltaText(battle.ratingDelta)}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void viewHistoryBattle(battle.id)}
                      disabled={!online}
                    >
                      Ver
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="battle-empty-copy">
                Ainda não há batalhas classificadas. Entra na fila para jogar a primeira.
              </p>
            )}
          </section>
        </>
      ) : phase === 'starting' ? (
        <section className="card battle-wait-card" role="status">
          <Loader2 size={34} className="spin" aria-hidden="true" />
          <h2>A entrar na fila…</h2>
          <p className="battle-wait-lead">A preparar a tua classificação e a procura de adversário.</p>
        </section>
      ) : phase === 'queued' ? (
        <section className="card battle-wait-card" role="status">
          <div className="battle-pulse" aria-hidden="true">
            <Swords size={30} />
          </div>
          <p className="eyebrow">Matchmaking</p>
          <h2>À procura de adversário…</h2>
          <p className="battle-wait-lead">
            À procura de alguém com uma classificação próxima. O intervalo alarga com o tempo de
            espera.
          </p>
          <div className="battle-wait-stats">
            <div>
              <span>Classificação</span>
              <strong>{profile?.player.rating ?? '-'}</strong>
            </div>
            <div>
              <span>Em espera</span>
              <strong>{queuedSeconds}s</strong>
            </div>
            <div>
              <span>Formato</span>
              <strong>10 perguntas</strong>
            </div>
          </div>
          {queuedSeconds >= 20 ? (
            <p className="battle-hint">
              <Info size={15} aria-hidden="true" /> Ainda sem adversário disponível. Podes
              continuar à espera ou cancelar e tentar mais tarde.
            </p>
          ) : null}
          {queueError ? (
            <p className="battle-inline-error" role="alert">
              {queueError}
            </p>
          ) : null}
          {queuedSeconds >= 8 ? (
            <div className="battle-queue-alt">
              <p>Não encontras ninguém? Cria um convite privado para um amigo.</p>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => void startPrivateInvite()}
              >
                <UserPlus size={17} aria-hidden="true" /> Convidar um amigo
              </button>
            </div>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={() => void cancelQueue()}>
            <X size={17} aria-hidden="true" /> Cancelar procura
          </button>
        </section>
      ) : phase === 'invite' && invite ? (
        <section className="card battle-wait-card battle-invite-card">
          <div className="battle-pulse" aria-hidden="true">
            <UserPlus size={30} />
          </div>
          <p className="eyebrow">Batalha privada</p>
          <h2>Convida um amigo</h2>
          <p className="battle-wait-lead">
            Partilha o link ou o código. Quando alguém entrar, a batalha começa automaticamente para
            os dois.
          </p>
          <div className="battle-invite-code" aria-label={`Código do convite ${invite.code}`}>
            {invite.code}
          </div>
          <div className="battle-invite-link-row">
            <input
              className="text-input"
              readOnly
              value={inviteLink}
              aria-label="Link do convite"
              onFocus={(event) => event.currentTarget.select()}
            />
            <button type="button" className="btn btn-primary" onClick={() => void copyInviteLink()}>
              {inviteCopied ? (
                <>
                  <Check size={17} aria-hidden="true" /> Copiado
                </>
              ) : (
                <>
                  <Copy size={17} aria-hidden="true" /> Copiar link
                </>
              )}
            </button>
          </div>
          <a
            className="btn btn-secondary btn-sm"
            href={`https://wa.me/?text=${encodeURIComponent(
              `${user?.displayName ?? 'Alguém'} desafiou-te para uma batalha de Matemática A no Vinte: ${inviteLink}`,
            )}`}
            target="_blank"
            rel="noreferrer"
          >
            Partilhar no WhatsApp
          </a>
          {inviteError ? (
            <p className="battle-inline-error" role="alert">
              {inviteError}
            </p>
          ) : null}
          <p className="battle-hint" role="status">
            <Loader2 size={15} className="spin" aria-hidden="true" /> À espera que alguém entre
            pelo link… · expira em {inviteMinutesLeft} min
          </p>
          <button type="button" className="btn btn-secondary" onClick={() => void cancelInvite()}>
            <X size={17} aria-hidden="true" /> Cancelar convite
          </button>
        </section>
      ) : phase === 'battle' ? (
        <>
          {!snapshot ? (
            <section className="card battle-wait-card" role="status">
              <Loader2 size={34} className="spin" aria-hidden="true" />
              <h2>A ligar à batalha…</h2>
              <p className="battle-wait-lead">A receber o estado da partida.</p>
              {actionMessage ? (
                <p className="battle-inline-error" role="alert">
                  {actionMessage}
                </p>
              ) : null}
            </section>
          ) : (
            <>
              <section className="battle-scoreboard card" aria-label="Estado da batalha">
                <div className="battle-side is-own">
                  <span>Tu</span>
                  <strong>{ownScore}</strong>
                  <small>
                    certas · {ownAnswered}/{totalQuestions} respondidas
                  </small>
                </div>
                <div className="battle-score-mid">
                  <span>
                    {snapshot.status === 'waiting'
                      ? 'A preparar'
                      : ownFinished
                        ? 'Concluído'
                        : `Pergunta ${questionNumber} de ${totalQuestions}`}
                  </span>
                  <strong>1v1 Quick</strong>
                  <small>30s por pergunta</small>
                </div>
                <div className={`battle-side ${opponentConnected ? '' : 'is-offline'}`}>
                  <span>Adversário</span>
                  <strong>{opponentAnswered}</strong>
                  <small>
                    {opponentFinished
                      ? `terminou · ${opponentAnswered}/${totalQuestions}`
                      : `respondidas · ${opponentFinished ? 'terminou' : opponentConnected ? 'em jogo' : 'sem ligação'}`}
                  </small>
                </div>
              </section>

              {connection !== 'connected' ? (
                <div className="battle-banner battle-banner-warn" role="status">
                  <Loader2 size={17} className="spin" aria-hidden="true" />
                  <span>Sem ligação. A tentar novamente…</span>
                </div>
              ) : null}
              {!opponentConnected && snapshot.status === 'active' ? (
                <div className="battle-banner battle-banner-warn" role="status">
                  <WifiOff size={17} aria-hidden="true" />
                  <span>
                    O adversário perdeu a ligação.{' '}
                    {graceRemainingSeconds > 0
                      ? `Tem ${graceRemainingSeconds}s para voltar.`
                      : 'A verificar a partida…'}
                  </span>
                </div>
              ) : null}
              {opponentFinished && !ownFinished ? (
                <div className="battle-banner battle-banner-info" role="status">
                  <Info size={17} aria-hidden="true" />
                  <span>O adversário já terminou. Continua ao teu ritmo.</span>
                </div>
              ) : null}

              {lastAck && !ownFinished ? (
                <div
                  className={`battle-banner ${
                    lastAck.timedOut || !lastAck.correct ? 'battle-banner-warn' : 'battle-banner-success'
                  }`}
                  role="status"
                >
                  {lastAck.timedOut ? (
                    <Clock size={17} aria-hidden="true" />
                  ) : lastAck.correct ? (
                    <Check size={17} aria-hidden="true" />
                  ) : (
                    <X size={17} aria-hidden="true" />
                  )}
                  <span>
                    Pergunta anterior:{' '}
                    {lastAck.timedOut
                      ? 'tempo esgotado.'
                      : lastAck.correct
                        ? 'certa.'
                        : 'errada.'}
                  </span>
                </div>
              ) : null}

              {snapshot.status === 'waiting' ? (
                <section className="card battle-wait-card" role="status">
                  <Loader2 size={30} className="spin" aria-hidden="true" />
                  <h2>À espera que o adversário entre…</h2>
                  <p className="battle-wait-lead">
                    A batalha começa assim que os dois estiverem ligados.
                  </p>
                </section>
              ) : null}

              {snapshot.status === 'active' && ownFinished ? (
                <section className="card battle-wait-card" role="status">
                  <Trophy size={34} aria-hidden="true" />
                  <p className="eyebrow">Terminaste</p>
                  <h2>
                    {ownScore} de {totalQuestions} certas
                  </h2>
                  <p className="battle-wait-lead">
                    {opponentFinished
                      ? 'A fechar a batalha…'
                      : `A aguardar o adversário (${opponentAnswered}/${totalQuestions} respondidas). Podes acompanhar aqui.`}
                  </p>
                  {!opponentConnected ? (
                    <p className="battle-hint">
                      <WifiOff size={15} aria-hidden="true" /> O adversário está sem ligação.
                      {graceRemainingSeconds > 0
                        ? ` Tem ${graceRemainingSeconds}s para voltar.`
                        : ''}
                    </p>
                  ) : (
                    <Loader2 size={22} className="spin" aria-hidden="true" />
                  )}
                </section>
              ) : null}

              {snapshot.status === 'active' && !ownFinished && currentQuestion ? (
                <article
                  className="battle-question-card card"
                  data-question-id={currentQuestion.question.id}
                  data-question-index={currentQuestion.questionIndex}
                >
                  <div className="battle-question-top">
                    <div>
                      <p className="quick-exam-name">{currentQuestion.question.examTitle}</p>
                      <div className="question-tags">
                        <span className="question-number">
                          Item {currentQuestion.question.number}
                        </span>
                        <span className="tag tag-points">{currentQuestion.question.points} pts</span>
                      </div>
                    </div>
                    <div
                      className={`battle-timer ${remainingMs <= 5000 ? 'is-low' : ''}`}
                      role="timer"
                      aria-label={`${remainingSeconds} segundos restantes`}
                    >
                      <Clock size={16} aria-hidden="true" />
                      <strong>{remainingSeconds}s</strong>
                    </div>
                  </div>
                  <div
                    className="battle-timer-track"
                    role="progressbar"
                    aria-label="Tempo restante da pergunta"
                    aria-valuemin={0}
                    aria-valuemax={30}
                    aria-valuenow={Math.max(0, remainingSeconds)}
                  >
                    <span
                      className={remainingMs <= 5000 ? 'is-low' : ''}
                      style={{ width: `${timePercent}%` }}
                    />
                  </div>

                  {currentQuestion.question.context.length > 0 ? (
                    <details className="context-panel quick-context" open>
                      <summary>
                        <span>Contexto necessário</span>
                        <Info size={16} aria-hidden="true" />
                      </summary>
                      <RichContent blocks={currentQuestion.question.context} className="context-content" />
                    </details>
                  ) : null}

                  <RichContent blocks={currentQuestion.question.statement} className="question-statement" />

                  {currentQuestion.question.kind === 'multiple-choice' ? (
                    <div className="options-list" role="radiogroup" aria-label="Opções de resposta">
                      {(currentQuestion.question.options ?? []).map((option) => {
                        const selected = selectedOptionId === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={`option-btn ${selected ? 'is-selected' : ''}`}
                            disabled={
                              submitting ||
                              remainingMs <= 0 ||
                              connection !== 'connected' ||
                              !online
                            }
                            onClick={() => {
                              setSelectedOptionId(option.id);
                              setActionMessage('');
                            }}
                          >
                            <span className="option-letter" aria-hidden="true">
                              {option.id}
                            </span>
                            <span className="option-content">
                              <RichContent blocks={option.content} zoomable={false} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <form
                      className="short-answer-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        submitAnswer();
                      }}
                    >
                      <label className="field-label" htmlFor="battle-short-answer">
                        A tua resposta
                      </label>
                      <div className="short-answer-row">
                        <input
                          id="battle-short-answer"
                          className="text-input"
                          type="text"
                          value={text}
                          onChange={(event) => {
                            setText(event.target.value);
                            setActionMessage('');
                          }}
                          disabled={
                            submitting ||
                            remainingMs <= 0 ||
                            connection !== 'connected' ||
                            !online
                          }
                          autoComplete="off"
                          autoCapitalize="off"
                          autoCorrect="off"
                          spellCheck={false}
                          placeholder="Resposta final"
                        />
                      </div>
                    </form>
                  )}

                  {actionMessage ? (
                    <p className="battle-inline-error" role="alert">
                      <Info size={15} aria-hidden="true" /> {actionMessage}
                    </p>
                  ) : null}

                  <div className="battle-question-actions">
                    {submitting ? (
                      <p className="battle-waiting-answer" role="status">
                        <Loader2 size={16} className="spin" aria-hidden="true" /> A enviar
                        resposta…
                      </p>
                    ) : remainingMs <= 0 ? (
                      <p className="battle-waiting-answer" role="status">
                        <Clock size={16} aria-hidden="true" /> Tempo esgotado. A passar à próxima…
                      </p>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-wide"
                        onClick={submitAnswer}
                        disabled={connection !== 'connected' || !online}
                      >
                        <Check size={18} aria-hidden="true" /> Responder
                      </button>
                    )}
                  </div>
                </article>
              ) : null}

              {snapshot.status === 'active' && !ownFinished && !currentQuestion ? (
                <section className="card battle-wait-card" role="status">
                  <Loader2 size={30} className="spin" aria-hidden="true" />
                  <h2>A carregar a pergunta…</h2>
                </section>
              ) : null}

              {!ownFinished ? (
                <div className="battle-footer">
                  {forfeitConfirm ? (
                    <div
                      className="battle-forfeit-confirm"
                      role="group"
                      aria-label="Confirmar desistência"
                    >
                      <span>Desistir conta como derrota. Tens a certeza?</span>
                      <div>
                        <button
                          type="button"
                          className="btn btn-accent btn-sm"
                          onClick={requestForfeit}
                          disabled={forfeiting}
                        >
                          {forfeiting ? 'A desistir…' : 'Sim, desistir'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setForfeitConfirm(false)}
                          disabled={forfeiting}
                        >
                          Continuar a jogar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setForfeitConfirm(true)}
                      disabled={forfeiting}
                    >
                      Desistir da batalha
                    </button>
                  )}
                </div>
              ) : null}
            </>
          )}
        </>
      ) : phase === 'result' && result ? (
        <>
          <section
            className={`card battle-result-hero ${
              result.isDraw ? 'is-draw' : result.winnerSlot === result.slot ? 'is-win' : 'is-loss'
            }`}
          >
            <div className="battle-result-headline">
              <p className="eyebrow">
                {result.rated ? 'Partida classificada' : 'Partida não classificada'}
              </p>
              <h2>
                {result.reason === 'abandoned'
                  ? 'Partida cancelada'
                  : result.isDraw
                    ? 'Empate'
                    : result.winnerSlot === result.slot
                      ? 'Vitória!'
                      : 'Derrota'}
              </h2>
              <p className="battle-result-reason">
                {result.reason === 'abandoned'
                  ? 'A partida não chegou a começar, por isso a classificação não mudou.'
                  : result.reason === 'forfeit'
                    ? result.winnerSlot === result.slot
                      ? 'O adversário desistiu ou ficou sem ligação.'
                      : 'A partida terminou por desistência ou perda de ligação.'
                    : 'Partida concluída.'}
              </p>
            </div>
            <div className="battle-result-score">
              <div>
                <span>Tu</span>
                <strong>{scoreForSlot(result.scores, result.slot)}</strong>
              </div>
              <span className="battle-result-colon">:</span>
              <div>
                <span>Adversário</span>
                <strong>{scoreForSlot(result.scores, otherBattleSlot(result.slot))}</strong>
              </div>
            </div>
            <div className="battle-result-rating">
              {result.rated ? (
                <>
                  <span className="battle-result-rating-label">Classificação Glicko-2</span>
                  <div className="battle-result-rating-line">
                    <strong>{result.rating.after}</strong>
                    <span
                      className={`battle-delta ${
                        result.rating.delta > 0
                          ? 'is-positive'
                          : result.rating.delta < 0
                            ? 'is-negative'
                            : ''
                      }`}
                    >
                      {deltaText(result.rating.delta)}
                    </span>
                  </div>
                  <span className="battle-result-rating-before">
                    {result.rating.before} → {result.rating.after}
                    {result.rating.provisionalAfter ? ' · Provisional' : ''}
                  </span>
                  <span className="battle-result-opponent-rating">
                    Adversário: {result.opponent.ratingBefore} → {result.opponent.ratingAfter}
                    {result.opponent.provisionalAfter ? '?' : ''}
                  </span>
                </>
              ) : (
                <span className="battle-result-rating-label">Sem alteração de classificação</span>
              )}
            </div>
          </section>

          <ResultReview review={result.review} ownSlot={result.slot} />

          <div className="battle-result-actions">
            <button type="button" className="btn btn-primary" onClick={resetToIdle}>
              <Swords size={18} aria-hidden="true" /> Jogar novamente
            </button>
            <Link to="/progress" className="btn btn-secondary">
              <TrendingUp size={17} aria-hidden="true" /> Ver progresso
            </Link>
            <Link to="/" className="btn btn-ghost">
              <Zap size={17} aria-hidden="true" /> Ir para Quick
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
