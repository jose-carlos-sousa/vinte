import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  CircleCheck,
  ClipboardCheck,
  Eye,
  Info,
  X,
} from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import {
  gradeObjectiveQuestion,
  scoreFromRubricSelections,
} from '../../shared/scoring';
import { topicLabel, type ExamQuestion, type QuestionGroup } from '../../shared/types';
import {
  formatPoints,
  kindLabel,
  officialAnswerSummary,
  parseQuestionNumber,
  type QuestionDraft,
} from '../lib/question-state';
import { InlineText, RichContent } from './RichContent';

interface QuestionViewProps {
  question: ExamQuestion;
  group?: QuestionGroup;
  draft: QuestionDraft;
  onChange: (patch: Partial<QuestionDraft>) => void;
  onAttempt?: (correct: boolean, score: number) => void;
  saved?: boolean;
  onToggleSaved?: () => void;
}

function OptionMark({ state }: { state: 'correct' | 'wrong' | 'selected' }) {
  if (state === 'correct') {
    return (
      <span className="option-mark option-mark-correct" aria-hidden="true">
        <Check size={17} strokeWidth={3} />
      </span>
    );
  }
  if (state === 'wrong') {
    return (
      <span className="option-mark option-mark-wrong" aria-hidden="true">
        <X size={17} strokeWidth={3} />
      </span>
    );
  }
  return <span className="option-mark option-mark-selected" aria-hidden="true" />;
}

export function QuestionView({
  question,
  group,
  draft,
  onChange,
  onAttempt,
  saved = false,
  onToggleSaved,
}: QuestionViewProps) {
  const idPrefix = useId();
  const [inputNotice, setInputNotice] = useState('');
  const number = parseQuestionNumber(question.number);
  const objective = question.kind !== 'constructed';
  const result = objective ? gradeObjectiveQuestion(question, draft.response) : null;
  const rubricScore = objective ? 0 : scoreFromRubricSelections(question, draft.rubric);
  const revealed = draft.revealed;

  const checkObjective = () => {
    if (!objective || revealed) return;
    const graded = gradeObjectiveQuestion(question, draft.response);
    if (!graded.answered) {
      setInputNotice(
        question.kind === 'short-answer'
          ? 'Escreve a tua resposta antes de verificar.'
          : 'Escolhe uma opção antes de verificar.',
      );
      return;
    }
    setInputNotice('');
    onChange({ revealed: true, recorded: true });
    if (!draft.recorded) onAttempt?.(graded.correct, graded.score);
  };

  const submitShortAnswer = (event: FormEvent) => {
    event.preventDefault();
    checkObjective();
  };

  const changeRubric = (stepId: string, value: string | boolean) => {
    const nextRubric = { ...draft.rubric, [stepId]: value };
    const nextScore = scoreFromRubricSelections(question, nextRubric);
    const patch: Partial<QuestionDraft> = { rubric: nextRubric };
    if (!draft.recorded) {
      patch.recorded = true;
      onAttempt?.(nextScore >= question.points / 2, nextScore);
    }
    onChange(patch);
  };

  const feedbackTone = result
    ? result.correct
      ? 'success'
      : result.score > 0
        ? 'partial'
        : 'error'
    : 'success';
  const feedbackTitle = result
    ? result.correct
      ? 'Resposta certa.'
      : result.score > 0
        ? 'Quase lá.'
        : 'Não foi desta.'
    : '';
  const feedbackDetail = result
    ? result.score > 0 && !result.correct && result.totalParts
      ? `Acertaste em ${result.correctParts} de ${result.totalParts} partes. A pontuação oficial deste nível é ${formatPoints(result.score)} pontos.`
      : result.correct
        ? 'Muito bem. Compara o teu raciocínio com a resposta oficial antes de avançar.'
        : 'Lê a resposta oficial e os critérios para perceber onde divergiu.'
    : '';

  return (
    <div className="question-view">
      <div className="question-topline">
        <div className="question-tags">
          <span className="question-number">Item {number.main}</span>
          {number.curriculum ? (
            <span className="tag tag-curriculum" title={number.curriculumLabel}>
              {number.curriculum}
            </span>
          ) : null}
          <span className="tag">{kindLabel(question)}</span>
          <span className="tag tag-points">{formatPoints(question.points)} pts</span>
        </div>
        {onToggleSaved ? (
          <button
            type="button"
            className={`icon-btn save-btn ${saved ? 'is-saved' : ''}`}
            onClick={onToggleSaved}
            aria-pressed={saved}
            aria-label={saved ? 'Remover dos itens guardados' : 'Guardar este item'}
            title={saved ? 'Remover dos guardados' : 'Guardar item'}
          >
            {saved ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
          </button>
        ) : null}
      </div>

      {question.topics.length > 0 ? (
        <div className="topic-row" aria-label="Temas">
          {question.topics.map((topic) => (
            <span key={topic} className="topic-pill">
              {topicLabel(topic)}
            </span>
          ))}
        </div>
      ) : null}

      {group && group.context.length > 0 ? (
        <details className="context-panel" open>
          <summary>
            <span>{group.label ? `${group.label} · contexto` : 'Contexto do item'}</span>
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <RichContent blocks={group.context} className="context-content" />
        </details>
      ) : null}

      <RichContent blocks={question.statement} className="question-statement" />

      {question.kind === 'multiple-choice' ? (
        <div className="options-list" role="radiogroup" aria-label="Opções de resposta">
          {(question.options ?? []).map((option) => {
            const selected = draft.response.selectedOptionId === option.id;
            const correct = revealed && option.id === question.correctOptionId;
            const wrong = revealed && selected && option.id !== question.correctOptionId;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`option-btn ${selected ? 'is-selected' : ''} ${correct ? 'is-correct' : ''} ${wrong ? 'is-wrong' : ''}`}
                disabled={revealed}
                onClick={() =>
                  onChange({ response: { ...draft.response, selectedOptionId: option.id } })
                }
              >
                <span className="option-letter" aria-hidden="true">
                  {option.id}
                </span>
                <span className="option-content">
                  <RichContent blocks={option.content} zoomable={false} />
                </span>
                {correct ? <OptionMark state="correct" /> : null}
                {wrong ? <OptionMark state="wrong" /> : null}
                {selected && !revealed ? <OptionMark state="selected" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {question.kind === 'multi-selection' ? (
        <div className="selection-parts">
          {(question.selectionParts ?? []).map((part) => (
            <fieldset key={part.id} className="selection-part">
              <legend>{part.label ?? part.id}</legend>
              <div className="selection-options">
                {part.options.map((option) => {
                  const selected = draft.response.selections?.[part.id] === option.id;
                  const correct = revealed && option.id === part.correctOptionId;
                  const wrong = revealed && selected && option.id !== part.correctOptionId;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      className={`selection-chip ${selected ? 'is-selected' : ''} ${correct ? 'is-correct' : ''} ${wrong ? 'is-wrong' : ''}`}
                      aria-pressed={selected}
                      disabled={revealed}
                      onClick={() =>
                        onChange({
                          response: {
                            ...draft.response,
                            selections: {
                              ...(draft.response.selections ?? {}),
                              [part.id]: option.id,
                            },
                          },
                        })
                      }
                    >
                      <span className="selection-id">{option.id}</span>
                      <span className="selection-text">
                        <RichContent blocks={option.content} zoomable={false} />
                      </span>
                      {correct ? <OptionMark state="correct" /> : null}
                      {wrong ? <OptionMark state="wrong" /> : null}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {question.scoreLevels && question.scoreLevels.length > 0 ? (
            <p className="score-scale">
              Tabela oficial:{' '}
              {question.scoreLevels
                .map(
                  (level) =>
                    `${level.correct} ${level.correct === 1 ? 'certa' : 'certas'} = ${formatPoints(level.points)} pts`,
                )
                .join(' · ')}
            </p>
          ) : null}
        </div>
      ) : null}

      {question.kind === 'short-answer' ? (
        <form className="short-answer-form" onSubmit={submitShortAnswer}>
          <label className="field-label" htmlFor={`${idPrefix}-short-answer`}>
            A tua resposta
          </label>
          <div className="short-answer-row">
            <input
              id={`${idPrefix}-short-answer`}
              className="text-input"
              type="text"
              value={draft.response.text ?? ''}
              onChange={(event) => {
                setInputNotice('');
                onChange({ response: { ...draft.response, text: event.target.value } });
              }}
              disabled={revealed}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Escreve a resposta final"
            />
            {!revealed ? (
              <button type="submit" className="btn btn-primary">
                Verificar
              </button>
            ) : null}
          </div>
          <p className="field-hint">Comparação automática com as formas oficialmente aceites.</p>
        </form>
      ) : null}

      {question.kind === 'constructed' ? (
        <div className="constructed-draft">
          <label className="field-label" htmlFor={`${idPrefix}-draft`}>
            Esboço da resposta <span className="optional-label">(opcional)</span>
          </label>
          <textarea
            id={`${idPrefix}-draft`}
            className="textarea-input"
            rows={4}
            value={draft.response.text ?? ''}
            onChange={(event) =>
              onChange({ response: { ...draft.response, text: event.target.value } })
            }
            disabled={revealed}
            placeholder="Organiza aqui a tua resolução. Este texto fica apenas neste dispositivo e não é avaliado automaticamente."
          />
          <p className="field-hint">
            A avaliação é feita por ti, critério a critério, com a solução e a grelha oficiais.
          </p>
        </div>
      ) : null}

      {inputNotice ? (
        <p className="inline-notice" role="alert">
          <Info size={16} aria-hidden="true" /> {inputNotice}
        </p>
      ) : null}

      {objective && !revealed && question.kind !== 'short-answer' ? (
        <div className="question-actions">
          <button type="button" className="btn btn-primary btn-wide" onClick={checkObjective}>
            <ClipboardCheck size={18} aria-hidden="true" />
            Verificar resposta
          </button>
        </div>
      ) : null}

      {objective && revealed && result ? (
        <div className="solution-stack" aria-live="polite">
          <section className={`feedback-panel feedback-${feedbackTone}`}>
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
              <strong>{feedbackTitle}</strong>
              <p>{feedbackDetail}</p>
            </div>
            <div className="feedback-score">
              <strong>{formatPoints(result.score)}</strong>
              <span>de {formatPoints(result.maxPoints)} pts</span>
            </div>
          </section>

          <section className="solution-panel">
            <h3 className="section-kicker">
              <CircleCheck size={17} aria-hidden="true" /> Resposta oficial
            </h3>
            <ul className="official-answer-list">
              {officialAnswerSummary(question).map((line) => (
                <li key={line}>
                  <InlineText text={line} />
                </li>
              ))}
            </ul>
            {question.officialSolution.length > 0 ? (
              <RichContent blocks={question.officialSolution} className="solution-content" />
            ) : null}
          </section>

          {question.rubric.length > 0 ? (
            <details className="criteria-details">
              <summary>
                <span>Critérios oficiais de classificação</span>
                <span className="criteria-points">{formatPoints(question.points)} pts</span>
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <ol className="criteria-list">
                {question.rubric.map((step) => (
                  <li key={step.id}>
                    <span>
                      <InlineText text={step.label} />
                    </span>
                    <strong>{formatPoints(step.points)} pts</strong>
                    {step.detail ? (
                      <p>
                        <InlineText text={step.detail} />
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </div>
      ) : null}

      {question.kind === 'constructed' && !revealed ? (
        <div className="question-actions">
          <button
            type="button"
            className="btn btn-primary btn-wide"
            onClick={() => onChange({ revealed: true })}
          >
            <Eye size={18} aria-hidden="true" />
            Ver solução e autoavaliar
          </button>
        </div>
      ) : null}

      {question.kind === 'constructed' && revealed ? (
        <div className="solution-stack">
          <section className="solution-panel">
            <h3 className="section-kicker">
              <CircleCheck size={17} aria-hidden="true" /> Solução oficial
            </h3>
            <RichContent blocks={question.officialSolution} className="solution-content" />
          </section>

          <section className="rubric-panel">
            <div className="rubric-head">
              <div>
                <h3 className="section-kicker">Avalia-te pelos critérios oficiais</h3>
                <p className="rubric-help">
                  Marca apenas o que a tua resolução mostra ter cumprido. A pontuação é atualizada à
                  medida que selecionas.
                </p>
              </div>
              <div className="rubric-score" aria-live="polite">
                <strong>{formatPoints(rubricScore)}</strong>
                <span>de {formatPoints(question.points)} pts</span>
              </div>
            </div>

            <div className="rubric-steps">
              {question.rubric.map((step) => {
                if (step.levels) {
                  const selectedLevel = draft.rubric[step.id];
                  return (
                    <fieldset key={step.id} className="rubric-levels">
                      <legend>
                        <span>
                          <InlineText text={step.label} />
                        </span>
                        <span className="rubric-max">{formatPoints(step.points)} pts</span>
                      </legend>
                      {step.detail ? (
                        <p className="rubric-step-detail">
                          <InlineText text={step.detail} />
                        </p>
                      ) : null}
                      <div className="level-options">
                        {step.levels.map((level) => {
                          const checked = selectedLevel === level.id;
                          return (
                            <label
                              key={level.id}
                              className={`level-option ${checked ? 'is-checked' : ''}`}
                            >
                              <input
                                type="radio"
                                name={`${idPrefix}-${step.id}`}
                                checked={checked}
                                onChange={() => changeRubric(step.id, level.id)}
                              />
                              <span className="level-radio" aria-hidden="true" />
                              <span className="level-copy">
                                <strong>
                                  <InlineText text={level.label ?? `Nível ${level.id}`} /> ·{' '}
                                  {formatPoints(level.points)} pts
                                </strong>
                                {level.detail ? (
                                  <span>
                                    <InlineText text={level.detail} />
                                  </span>
                                ) : null}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  );
                }

                const checked = draft.rubric[step.id] === true;
                return (
                  <button
                    key={step.id}
                    type="button"
                    className={`rubric-check ${checked ? 'is-checked' : ''}`}
                    aria-pressed={checked}
                    onClick={() => changeRubric(step.id, !checked)}
                  >
                    <span className="rubric-box" aria-hidden="true">
                      {checked ? <Check size={16} strokeWidth={3} /> : null}
                    </span>
                    <span className="rubric-copy">
                      <strong>
                        <InlineText text={step.label} />
                      </strong>
                      {step.detail ? (
                        <span>
                          <InlineText text={step.detail} />
                        </span>
                      ) : null}
                    </span>
                    <span className="rubric-points">+{formatPoints(step.points)} pts</span>
                  </button>
                );
              })}
            </div>
            <p className="rubric-footnote">
              <Info size={15} aria-hidden="true" /> Autoavaliação estimada com a grelha oficial. Não
              substitui a classificação de um professor ou examinador.
            </p>
          </section>
        </div>
      ) : null}

      <p className="source-line">
        Fonte oficial: enunciado, p. {question.source.examPage}
        {question.source.criteriaPage ? ` · critérios, p. ${question.source.criteriaPage}` : ''}.
      </p>
    </div>
  );
}
