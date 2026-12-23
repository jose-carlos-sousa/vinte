import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Info,
  ListChecks,
  Play,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  isQuickEligible,
  topicLabel,
  type ExamQuestion,
  type ScoringSection,
} from '../../shared/types';
import { downloadExamPack, isExamSaved, removeExamDownload } from '../lib/offline';
import { useExamPack } from '../lib/use-exams';
import { formatPoints, parseQuestionNumber, shortKindLabel } from '../lib/question-state';

interface SlotContext {
  section: ScoringSection;
  alternative: boolean;
}

function buildSlotIndex(pack: NonNullable<ReturnType<typeof useExamPack>['pack']>) {
  const index = new Map<string, SlotContext>();
  for (const section of pack.scoring.sections) {
    for (const slot of section.slots) {
      for (const questionId of slot.questionIds) {
        index.set(questionId, { section, alternative: slot.questionIds.length > 1 });
      }
    }
  }
  return index;
}

function QuestionRow({
  examId,
  question,
  slot,
}: {
  examId: string;
  question: ExamQuestion;
  slot?: SlotContext;
}) {
  const number = parseQuestionNumber(question.number);
  return (
    <Link to={`/exams/${examId}/q/${question.id}`} className="question-row">
      <span className="question-row-number">{number.main}</span>
      <div className="question-row-body">
        <div className="question-row-tags">
          <span className="tag">{shortKindLabel(question)}</span>
          {number.curriculum ? (
            <span className="tag tag-curriculum" title={number.curriculumLabel}>
              {number.curriculum}
            </span>
          ) : null}
          <span className="tag tag-points">{formatPoints(question.points)} pts</span>
          {slot?.section.pick !== undefined ? (
            <span className="tag tag-optional">Opcional</span>
          ) : (
            <span className="tag tag-mandatory">Obrigatório</span>
          )}
          {slot?.alternative ? <span className="tag">Alternativa</span> : null}
          {isQuickEligible(question) ? <span className="tag tag-quick">Quick</span> : null}
        </div>
        {question.topics.length > 0 ? (
          <p className="question-row-topics">{question.topics.map((topic) => topicLabel(topic)).join(' · ')}</p>
        ) : null}
      </div>
      <span className="round-arrow" aria-hidden="true">
        <ArrowRight size={17} />
      </span>
    </Link>
  );
}

export function ExamDetailPage() {
  const { examId } = useParams();
  const { pack, loading, online } = useExamPack(examId);
  const [saved, setSaved] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState('');

  useEffect(() => {
    if (!pack) return;
    let active = true;
    void isExamSaved(pack.id).then((value) => {
      if (active) setSaved(value);
    });
    return () => {
      active = false;
    };
  }, [pack]);

  const slotIndex = useMemo(() => (pack ? buildSlotIndex(pack) : new Map<string, SlotContext>()), [pack]);

  const handleDownload = async () => {
    if (!pack || downloading) return;
    setDownloading(true);
    setDownloadMessage('');
    try {
      const { failedAssets } = await downloadExamPack(pack);
      setSaved(true);
      setDownloadMessage(
        failedAssets.length > 0
          ? `Exame guardado, mas ${failedAssets.length} figura(s) não ficaram em cache.`
          : 'Exame guardado para consulta e prática offline.',
      );
    } catch {
      setDownloadMessage('Não foi possível guardar o exame neste dispositivo.');
    } finally {
      setDownloading(false);
    }
  };

  const handleRemoveDownload = async () => {
    if (!pack) return;
    await removeExamDownload(pack.id);
    setSaved(false);
    setDownloadMessage('Descarregamento removido deste dispositivo.');
  };

  if (loading) {
    return (
      <div className="page">
        <div className="skeleton-line skeleton-short" />
        <div className="detail-hero skeleton-hero" />
        <div className="skeleton-line" />
        <div className="skeleton-line skeleton-mid" />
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
              ? 'Não encontrámos este exame na biblioteca. Pode ter sido removido ou o endereço está incorreto.'
              : 'Este exame ainda não foi descarregado neste dispositivo. Liga-te à Internet para o abrir e guardar.'}
          </p>
          <Link to="/exams" className="btn btn-primary">
            Voltar à biblioteca
          </Link>
        </section>
      </div>
    );
  }

  const optionalCount = pack.scoring.sections.flatMap((section) =>
    section.pick !== undefined ? section.slots : [],
  ).length;

  return (
    <div className="page">
      <Link to="/exams" className="back-link">
        <ArrowLeft size={17} aria-hidden="true" /> Biblioteca de exames
      </Link>

      <section className="detail-hero">
        <div className="detail-hero-copy">
          <p className="eyebrow eyebrow-light">
            {pack.subject.name} · Prova {pack.subject.code} · {pack.year}
          </p>
          <h1>{pack.title}</h1>
          <p className="detail-subtitle">
            {pack.subtitle} · {pack.phaseLabel} · {pack.version}
          </p>
          {pack.summary ? <p className="detail-summary">{pack.summary}</p> : null}
          <div className="topic-row topic-row-light">
            {pack.topics.map((topic) => (
              <span key={topic} className="topic-pill topic-pill-light">
                {topicLabel(topic)}
              </span>
            ))}
          </div>
          <div className="detail-actions">
            <Link to={`/exams/${pack.id}/take`} className="btn btn-cream">
              <Play size={18} fill="currentColor" aria-hidden="true" /> Fazer exame
            </Link>
            {saved ? (
              <>
                <span className="offline-pill">
                  <CheckCircle2 size={16} aria-hidden="true" /> Disponível offline
                </span>
                <button
                  type="button"
                  className="btn btn-outline-light btn-icon-text"
                  onClick={handleRemoveDownload}
                >
                  <Trash2 size={16} aria-hidden="true" /> Remover
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-outline-light"
                onClick={handleDownload}
                disabled={downloading}
              >
                <Download size={17} aria-hidden="true" />
                {downloading ? 'A guardar…' : 'Guardar offline'}
              </button>
            )}
          </div>
          {downloadMessage ? (
            <p className="hero-notice" role="status">
              <Info size={16} aria-hidden="true" /> {downloadMessage}
            </p>
          ) : null}
        </div>

        <div className="detail-hero-stats">
          <div className="hero-stat">
            <Trophy size={20} aria-hidden="true" />
            <strong>{pack.totalPoints}</strong>
            <span>pontos</span>
          </div>
          <div className="hero-stat">
            <ListChecks size={20} aria-hidden="true" />
            <strong>{pack.questions.length}</strong>
            <span>itens</span>
          </div>
          <div className="hero-stat">
            <Clock size={20} aria-hidden="true" />
            <strong>{pack.durationMinutes}</strong>
            <span>minutos</span>
          </div>
        </div>
      </section>

      <div className="detail-layout">
        <div className="detail-main">
          <section className="card questions-card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Prática item a item</p>
                <h2>Itens da prova</h2>
              </div>
              <span className="section-count">{pack.questions.length}</span>
            </div>
            <p className="section-intro">
              Abre qualquer item para responder, consultar a solução oficial e, nos itens de
              construção, fazer a tua autoavaliação pelos critérios. Os itens marcados como{' '}
              <strong>Alternativa</strong> têm mais do que uma versão curricular; responde apenas a
              uma.
            </p>
            <div className="question-list">
              {pack.questions.map((question) => (
                <QuestionRow
                  key={question.id}
                  examId={pack.id}
                  question={question}
                  slot={slotIndex.get(question.id)}
                />
              ))}
            </div>
          </section>
        </div>

        <aside className="detail-aside">
          <section className="card scoring-card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Regras oficiais</p>
                <h2>Classificação</h2>
              </div>
              <span className="total-pill">{pack.totalPoints} pts</span>
            </div>
            {pack.scoring.sections.map((section) => (
              <div key={section.id} className="scoring-section">
                <div className="scoring-section-head">
                  <h3>{section.label}</h3>
                  <span>{formatPoints(section.subtotal)} pts</span>
                </div>
                {section.description ? <p>{section.description}</p> : null}
                {section.pick !== undefined ? (
                  <p className="pick-note">
                    Contam apenas os <strong>{section.pick}</strong> melhores de {section.slots.length}{' '}
                    {section.slots.length === 1 ? 'item' : 'itens'} desta secção.
                  </p>
                ) : null}
                <div className="slot-grid">
                  {section.slots.map((slot) => (
                    <div key={slot.id} className="slot-chip">
                      <span>{slot.label.replace(/\.$/, '')}</span>
                      <strong>{formatPoints(slot.points)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {optionalCount > 0 ? (
              <p className="scoring-footnote">
                Itens em alternativa contam apenas uma vez, pela melhor pontuação.
              </p>
            ) : null}
          </section>

          <section className="card sources-card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Proveniência</p>
                <h2>Fontes oficiais</h2>
              </div>
            </div>
            <div className="source-link-list">
              {pack.documents.map((doc) => (
                <a
                  key={doc.id}
                  href={doc.url}
                  target="_blank"
                  rel="noreferrer"
                  className="source-doc"
                >
                  <span className="source-doc-icon" aria-hidden="true">
                    <FileText size={19} />
                  </span>
                  <span className="source-doc-copy">
                    <strong>{doc.role === 'exam' ? 'Enunciado oficial' : 'Critérios definitivos'}</strong>
                    <span>
                      PDF · {doc.version}
                      {doc.pageCount ? ` · ${doc.pageCount} p.` : ''}
                    </span>
                  </span>
                  <ExternalLink size={16} aria-hidden="true" />
                </a>
              ))}
            </div>
            <p className="validated-note">
              <CheckCircle2 size={15} aria-hidden="true" /> Conteúdo validado · revisão{' '}
              {pack.content.revision} · {pack.content.updatedAt.slice(0, 10)}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
