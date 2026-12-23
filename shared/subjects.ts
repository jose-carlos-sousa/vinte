export interface TopicInfo {
  id: string;
  label: string;
}

export interface SubjectConfig {
  slug: string;
  name: string;
  shortName: string;
  defaultExamCode?: string;
  topics: TopicInfo[];
  quickKinds: readonly string[];
}

export const MATEMATICA_A_TOPICS: TopicInfo[] = [
  { id: 'combinatoria', label: 'Probabilidades e combinatória' },
  { id: 'funcoes', label: 'Funções e cálculo diferencial' },
  { id: 'estatistica', label: 'Estatística' },
  { id: 'complexos', label: 'Números complexos' },
  { id: 'geometria', label: 'Geometria analítica' },
  { id: 'sucessoes', label: 'Sucessões' },
  { id: 'trigonometria', label: 'Trigonometria' },
  { id: 'primitivas', label: 'Primitivas e integrais' },
];

export const SUBJECTS: SubjectConfig[] = [
  {
    slug: 'matematica-a',
    name: 'Matemática A',
    shortName: 'Matemática A',
    defaultExamCode: '635',
    topics: MATEMATICA_A_TOPICS,
    quickKinds: ['multiple-choice', 'short-answer'],
  },
];

export const DEFAULT_SUBJECT_SLUG = 'matematica-a';
export const TOPICS = MATEMATICA_A_TOPICS;

const subjectBySlug = new Map(SUBJECTS.map((subject) => [subject.slug, subject]));
const topicLabelMaps = new Map(
  SUBJECTS.map((subject) => [
    subject.slug,
    new Map(subject.topics.map((topic) => [topic.id, topic.label])),
  ]),
);

export function getSubject(slug: string): SubjectConfig | undefined {
  return subjectBySlug.get(slug);
}

export function topicsForSubject(slug: string): TopicInfo[] {
  return getSubject(slug)?.topics ?? [];
}

export function isKnownTopic(subjectSlug: string, topicId: string): boolean {
  return topicLabelMaps.get(subjectSlug)?.has(topicId) ?? false;
}

export function topicLabel(id: string, subjectSlug: string = DEFAULT_SUBJECT_SLUG): string {
  return topicLabelMaps.get(subjectSlug)?.get(id) ?? id;
}
