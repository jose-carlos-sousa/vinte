import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  Flame,
  Info,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Swords,
  Target,
  Trophy,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { BattleMeResponse } from '../../shared/battle-types';
import { TOPICS } from '../../shared/types';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { useAuth } from '../lib/auth';
import { fetchBattleMe } from '../lib/battles';
import { getSavedPacks } from '../lib/db';
import {
  downloadQuickPack,
  isQuickSaved,
  loadQuickItems,
} from '../lib/offline';
import {
  DAILY_GOAL_OPTIONS,
  isDue,
  localDateKey,
  topicMastery,
} from '../lib/progress-model';
import { useProgress } from '../lib/progress';
import { usePwa } from '../lib/pwa';
import { useOnline } from '../lib/use-online';

function masteryLabel(value: number, attempts: number): string {
  if (attempts === 0) return 'Sem tentativas';
  if (value >= 80) return 'Sólido';
  if (value >= 55) return 'Em consolidação';
  return 'A construir';
}

export function ProgressPage() {
  const { state, ready, setGoal } = useProgress();
  const { user } = useAuth();
  const online = useOnline();
  const { canInstall, installApp, isStandalone, updateReady, applyUpdate } = usePwa();
  const [quickOffline, setQuickOffline] = useState(false);
  const [quickBusy, setQuickBusy] = useState(false);
  const [pwaFeedback, setPwaFeedback] = useState('');
  const [savedExams, setSavedExams] = useState<{ id: string; title: string }[]>([]);
  const [battleMe, setBattleMe] = useState<BattleMeResponse | null>(null);

  useEffect(() => {
    let active = true;
    void isQuickSaved().then((value) => {
      if (active) setQuickOffline(value);
    });
    void getSavedPacks().then((packs) => {
      if (active) setSavedExams(packs.map((pack) => ({ id: pack.id, title: pack.title })));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!online || !user) {
      setBattleMe(null);
      return;
    }
    let active = true;
    void fetchBattleMe()
      .then((me) => {
        if (active) setBattleMe(me);
      })
      .catch(() => {
        if (active) setBattleMe(null);
      });
    return () => {
      active = false;
    };
  }, [online, user]);

  const todayKey = localDateKey();
  const todayXp = state.days[todayKey]?.xp ?? 0;
  const goalPercent = Math.min(100, Math.round((todayXp / state.dailyGoal) * 100));
  const accuracy = state.totalAttempts > 0 ? Math.round((state.totalCorrect / state.totalAttempts) * 100) : 0;

  const dueCount = useMemo(
    () => Object.keys(state.questions).filter((key) => isDue(state, key)).length,
    [state],
  );
  const mastery = useMemo(
    () =>
      TOPICS.map((topic) => ({
        ...topic,
        attempts: state.topics[topic.id]?.attempts ?? 0,
        value: topicMastery(state, topic.id),
      })),
    [state],
  );

  const handleQuickDownload = async () => {
    if (quickBusy) return;
    if (!online) {
      setPwaFeedback('Sem ligação. Liga-te à Internet para atualizar o pacote Quick.');
      return;
    }
    setQuickBusy(true);
    setPwaFeedback('');
    try {
      const items = await loadQuickItems(true);
      if (items.length === 0) throw new Error('empty');
      const { failedAssets } = await downloadQuickPack(items);
      setQuickOffline(true);
      setPwaFeedback(
        failedAssets.length > 0
          ? `Quick guardado, mas ${failedAssets.length} figura(s) não ficaram em cache.`
          : `Quick guardado com ${items.length} ${items.length === 1 ? 'pergunta' : 'perguntas'} para usar offline.`,
      );
    } catch {
      setPwaFeedback('Não foi possível guardar o Quick agora. Tenta novamente.');
    } finally {
      setQuickBusy(false);
    }
  };

  const handleInstall = async () => {
    const accepted = await installApp();
    setPwaFeedback(accepted ? 'Aplicação instalada.' : 'Instalação cancelada.');
  };

  if (!ready) {
    return (
      <div className="page">
        <div className="skeleton-line skeleton-short" />
        <div className="skeleton-line" />
        <div className="progress-hero skeleton-hero" />
      </div>
    );
  }

  return (
    <div className="page progress-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">O teu percurso</p>
          <h1>Progresso</h1>
          <p className="page-lead">
            O que treinas fica guardado neste dispositivo. Vê o teu progresso de hoje, a consistência e os
            temas que pedem mais atenção.
          </p>
        </div>
      </header>

      <section className="progress-hero">
        <div className="progress-hero-top">
          <div>
            <p className="eyebrow eyebrow-light">Hoje</p>
            <h2>
              {todayXp} <span>/ {state.dailyGoal} XP</span>
            </h2>
            <p>
              {goalPercent >= 100
                ? 'Objetivo diário cumprido. A sequência está feita.'
                : 'Cada resposta conta para o objetivo diário. Avança ao teu passo.'}
            </p>
          </div>
          <div className="streak-badge" aria-label={`${state.streak.count} dias de sequência`}>
            <Flame size={22} aria-hidden="true" />
            <strong>{state.streak.count}</strong>
            <span>{state.streak.count === 1 ? 'dia' : 'dias'}</span>
          </div>
        </div>
        <div
          className="goal-track"
          role="progressbar"
          aria-label="Progresso do objetivo diário"
          aria-valuemin={0}
          aria-valuemax={state.dailyGoal}
          aria-valuenow={Math.min(todayXp, state.dailyGoal)}
        >
          <span style={{ width: `${goalPercent}%` }} />
        </div>
        <div className="goal-controls">
          <span>Objetivo diário</span>
          <div className="goal-options" role="group" aria-label="Escolher objetivo diário">
            {DAILY_GOAL_OPTIONS.map((goal) => (
              <button
                key={goal}
                type="button"
                className={`goal-option ${state.dailyGoal === goal ? 'is-active' : ''}`}
                aria-pressed={state.dailyGoal === goal}
                onClick={() => setGoal(goal)}
              >
                {goal} XP
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="stats-grid">
        <div className="card stat-card">
          <span className="stat-icon" aria-hidden="true">
            <Zap size={20} />
          </span>
          <strong>{state.xp}</strong>
          <span>XP total</span>
        </div>
        <div className="card stat-card">
          <span className="stat-icon" aria-hidden="true">
            <Target size={20} />
          </span>
          <strong>{accuracy}%</strong>
          <span>Acertos ({state.totalCorrect}/{state.totalAttempts})</span>
        </div>
        <div className="card stat-card">
          <span className="stat-icon" aria-hidden="true">
            <RotateCcw size={20} />
          </span>
          <strong>{dueCount}</strong>
          <span>Para rever</span>
        </div>
        <div className="card stat-card">
          <span className="stat-icon" aria-hidden="true">
            <Trophy size={20} />
          </span>
          <strong>{state.totalAttempts}</strong>
          <span>Respostas dadas</span>
        </div>
      </div>

      <ActivityHeatmap days={state.days} />

      {dueCount > 0 ? (
        <Link to="/review" className="progress-callout card">
          <span className="stat-icon" aria-hidden="true">
            <RotateCcw size={20} />
          </span>
          <span>
            <strong>Tens {dueCount} {dueCount === 1 ? 'item à espera' : 'itens à espera'} de revisão.</strong>{' '}
            Volta a tentar enquanto está fresco.
          </span>
          <span className="text-link">Abrir revisão</span>
        </Link>
      ) : null}

      <div className="progress-columns">
        <section className="card mastery-card">
          <div className="section-head">
            <div>
              <p className="eyebrow">Domínio por tema</p>
              <h2>Temas</h2>
            </div>
            <BarChart3 size={22} aria-hidden="true" />
          </div>
          <p className="section-intro">
            Combinamos precisão, número de tentativas e atualidade. Praticar com regularidade faz
            subir cada barra.
          </p>
          <div className="mastery-list">
            {mastery.map((topic) => (
              <div key={topic.id} className="mastery-row">
                <div className="mastery-row-head">
                  <span>{topic.label}</span>
                  <span className="mastery-value">
                    {topic.attempts === 0 ? '-' : `${topic.value}%`}
                  </span>
                </div>
                <div className="mastery-track" aria-hidden="true">
                  <span style={{ width: `${topic.value}%` }} />
                </div>
                <div className="mastery-meta">
                  <span>{masteryLabel(topic.value, topic.attempts)}</span>
                  <span>
                    {topic.attempts} {topic.attempts === 1 ? 'tentativa' : 'tentativas'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="progress-side">
          <section className="card pwa-card battle-progress-card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Duelo 1v1</p>
                <h2>Classificação Glicko-2</h2>
              </div>
              <Swords size={22} aria-hidden="true" />
            </div>
            {battleMe ? (
              <div className="battle-progress-body">
                <div className="battle-progress-rating">
                  <strong>{battleMe.player.rating}</strong>
                  {battleMe.player.provisional ? (
                    <span className="battle-provisional battle-provisional-light">Provisional</span>
                  ) : null}
                </div>
                <span className="battle-progress-meta">
                  {battleMe.player.ratedGames} classificadas · {battleMe.player.wins}V{' '}
                  {battleMe.player.losses}D {battleMe.player.draws}E
                </span>
              </div>
            ) : (
              <p className="battle-progress-copy">
                {!user
                  ? 'Entra na tua conta para jogares batalhas 1v1 e guardares a classificação.'
                  : online
                    ? 'A carregar a tua classificação…'
                    : 'Liga-te à Internet para veres a tua classificação e jogares 1v1.'}
              </p>
            )}
            <Link
              to={user ? '/battles' : '/account?next=/progress'}
              className="btn btn-secondary btn-sm"
            >
              {user ? <Swords size={15} aria-hidden="true" /> : null}{' '}
              {battleMe ? 'Entrar em batalha' : user ? 'Ver batalhas' : 'Entrar na conta'}
            </Link>
          </section>

          <section className="card pwa-card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Estudo sem rede</p>
                <h2>Offline e instalação</h2>
              </div>
              <Smartphone size={22} aria-hidden="true" />
            </div>

            <div className="offline-item">
              <div className={`offline-item-icon ${quickOffline ? 'is-ready' : ''}`} aria-hidden="true">
                {quickOffline ? <CheckCircle2 size={21} /> : <Download size={21} />}
              </div>
              <div className="offline-item-copy">
                <strong>Pacote Quick</strong>
                <span>
                  {quickOffline
                    ? 'Perguntas e figuras disponíveis sem ligação.'
                    : 'Guarda as perguntas Quick para estudares sem rede.'}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleQuickDownload}
                disabled={quickBusy || !online}
              >
                {quickBusy ? 'A guardar…' : quickOffline ? 'Atualizar' : 'Guardar'}
              </button>
            </div>

            <div className="offline-item">
              <div className={`offline-item-icon ${savedExams.length > 0 ? 'is-ready' : ''}`} aria-hidden="true">
                {savedExams.length > 0 ? <BookOpen size={21} /> : <Download size={21} />}
              </div>
              <div className="offline-item-copy">
                <strong>{savedExams.length} {savedExams.length === 1 ? 'exame guardado' : 'exames guardados'}</strong>
                <span>
                  {savedExams.length > 0
                    ? savedExams.map((exam) => exam.title).join(' · ')
                    : 'Descarrega um exame na biblioteca para o abrires offline.'}
                </span>
              </div>
              <Link to="/exams" className="btn btn-secondary btn-sm">
                Escolher
              </Link>
            </div>

            <div className="offline-item">
              <div className={`offline-item-icon ${isStandalone ? 'is-ready' : ''}`} aria-hidden="true">
                <Smartphone size={21} />
              </div>
              <div className="offline-item-copy">
                <strong>{isStandalone ? 'App instalada' : 'Instalar no dispositivo'}</strong>
                <span>
                  {isStandalone
                    ? 'Estás a usar o Vinte em modo aplicação.'
                    : canInstall
                      ? 'Adiciona o Vinte ao ecrã principal para o abrires num toque.'
                      : 'No menu do navegador, escolhe «Instalar aplicação» ou «Adicionar ao ecrã principal».'}
                </span>
              </div>
              {canInstall && !isStandalone ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={handleInstall}>
                  Instalar
                </button>
              ) : null}
            </div>

            {updateReady ? (
              <div className="update-inline" role="status">
                <RefreshCw size={16} aria-hidden="true" />
                <span>Há uma atualização pronta.</span>
                <button type="button" className="btn btn-primary btn-sm" onClick={applyUpdate}>
                  Atualizar
                </button>
              </div>
            ) : null}

            {pwaFeedback ? (
              <p className="page-notice" role="status">
                <Info size={16} aria-hidden="true" /> {pwaFeedback}
              </p>
            ) : null}

            {!online ? (
              <p className="offline-inline">
                <WifiOff size={15} aria-hidden="true" /> Sem ligação neste momento.
              </p>
            ) : null}
          </section>

          <p className="local-note">
            <Info size={15} aria-hidden="true" /> O progresso de estudo fica neste dispositivo. As
            batalhas 1v1 usam a tua conta e a classificação fica guardada no servidor.
          </p>
        </div>
      </div>
    </div>
  );
}
