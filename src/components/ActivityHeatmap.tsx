import { CheckCircle2, Flame, Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import {
  activityLevel,
  activityStats,
  buildActivityCalendar,
  type DayProgress,
} from '../lib/progress-model';

const WEEKDAYS = ['Seg', '', 'Qua', '', 'Sex', '', ''];

function formatDateLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  try {
    return new Intl.DateTimeFormat('pt-PT', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(date);
  } catch {
    return dateKey;
  }
}

export function ActivityHeatmap({ days }: { days: Record<string, DayProgress> }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stats = useMemo(() => activityStats(days), [days]);
  const calendar = useMemo(() => buildActivityCalendar(days), [days]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [calendar.weeks.length]);

  const summary = `${stats.activeDays} ${stats.activeDays === 1 ? 'dia' : 'dias'} com prática; ${calendar.totalQuestions} ${calendar.totalQuestions === 1 ? 'pergunta respondida' : 'perguntas respondidas'} no último ano; ${stats.currentStreak} ${stats.currentStreak === 1 ? 'dia' : 'dias'} seguidos; melhor sequência de ${stats.bestStreak} ${stats.bestStreak === 1 ? 'dia' : 'dias'}.`;

  return (
    <section className="card activity-card" aria-labelledby="activity-title">
      <div className="activity-head">
        <div>
          <p className="eyebrow">Constância</p>
          <h2 id="activity-title">Atividade</h2>
          <p className="section-intro">
            Cada quadrado é um dia. Quanto mais escuro, mais perguntas resolveste.
          </p>
        </div>
        <div className="activity-stats">
          <div className={`activity-stat ${stats.currentStreak > 0 ? 'is-hot' : ''}`}>
            <span className="activity-stat-icon" aria-hidden="true">
              <Flame size={17} />
            </span>
            <strong>{stats.currentStreak}</strong>
            <span>{stats.currentStreak === 1 ? 'dia seguido' : 'dias seguidos'}</span>
          </div>
          <div className="activity-stat">
            <span className="activity-stat-icon" aria-hidden="true">
              <Trophy size={17} />
            </span>
            <strong>{stats.bestStreak}</strong>
            <span>melhor sequência</span>
          </div>
          <div className="activity-stat">
            <span className="activity-stat-icon" aria-hidden="true">
              <CheckCircle2 size={17} />
            </span>
            <strong>{stats.activeDays}</strong>
            <span>{stats.activeDays === 1 ? 'dia ativo' : 'dias ativos'}</span>
          </div>
        </div>
      </div>

      <div className="activity-scroll" ref={scrollRef}>
        <div className="activity-calendar">
          <div
            className="activity-months"
            style={{ gridTemplateColumns: `repeat(${calendar.weeks.length}, 12px)` }}
            aria-hidden="true"
          >
            {calendar.monthLabels.map((label) => (
              <span
                key={`${label.weekIndex}-${label.label}`}
                style={{ gridColumn: `${label.weekIndex + 1} / span 2` }}
              >
                {label.label}
              </span>
            ))}
          </div>
          <div className="activity-body">
            <div className="activity-weekdays" aria-hidden="true">
              {WEEKDAYS.map((label, index) => (
                <span key={index}>{label}</span>
              ))}
            </div>
            <div
              className="activity-grid"
              role="img"
              aria-label={summary}
              style={{ gridTemplateColumns: `repeat(${calendar.weeks.length}, 12px)` }}
            >
              {calendar.weeks.flatMap((week) =>
                week.days.map((cell, dayIndex) =>
                  cell ? (
                    <span
                      key={cell.date}
                      className={`activity-cell level-${activityLevel(cell.questions)}`}
                      title={`${formatDateLabel(cell.date)}: ${cell.questions} ${cell.questions === 1 ? 'pergunta' : 'perguntas'}`}
                      aria-hidden="true"
                    />
                  ) : (
                    <span key={`blank-${dayIndex}`} className="activity-cell is-blank" aria-hidden="true" />
                  ),
                ),
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="activity-foot">
        <span className="activity-summary">
          <strong>{calendar.totalQuestions}</strong>{' '}
          {calendar.totalQuestions === 1 ? 'pergunta' : 'perguntas'} nos últimos 12 meses
        </span>
        <div className="activity-legend" aria-hidden="true">
          <span>Menos</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <span key={level} className={`activity-cell level-${level}`} />
          ))}
          <span>Mais</span>
        </div>
      </div>
    </section>
  );
}
