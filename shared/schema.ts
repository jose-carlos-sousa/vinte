import { z } from 'zod';
import type { ExamPack } from './types';

const richBlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('paragraph'), text: z.string().min(1) }),
  z.object({ type: z.literal('math'), tex: z.string().min(1) }),
  z.object({
    type: z.literal('image'),
    assetId: z.string().min(1),
    alt: z.string().min(1),
    caption: z.string().optional(),
    sourcePage: z.number().int().positive().optional(),
  }),
  z.object({
    type: z.literal('list'),
    items: z.array(z.string().min(1)).min(1),
    ordered: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('table'),
    headers: z.array(z.string().min(1)).min(1),
    rows: z.array(z.array(z.string())).min(1),
  }),
  z.object({ type: z.literal('quote'), text: z.string().min(1) }),
]);

const documentSourceSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['exam', 'criteria', 'annex', 'formula', 'audio']),
  title: z.string().min(1),
  url: z.url(),
  archiveUrl: z.url().optional(),
  fetchedAt: z.string().optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  pageCount: z.number().int().positive().optional(),
  version: z.enum(['VD', 'unknown']),
  partId: z.string().min(1).optional(),
});

const examPartSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  documentIds: z.array(z.string().min(1)).min(1),
  durationMinutes: z.number().int().positive().optional(),
  toleranceMinutes: z.number().int().nonnegative().optional(),
  calculator: z.enum(['allowed', 'forbidden', 'unspecified']).optional(),
});

const optionSchema = z.object({
  id: z.string().min(1),
  content: z.array(richBlockSchema).min(1),
});

const selectionPartSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1).optional(),
    options: z.array(optionSchema).min(2),
    correctOptionId: z.string().min(1),
  })
  .superRefine((part, ctx) => {
    if (!part.options.some((option) => option.id === part.correctOptionId)) {
      ctx.addIssue({ code: 'custom', path: ['correctOptionId'], message: 'Correct option must exist.' });
    }
  });

const rubricLevelSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  points: z.number().nonnegative(),
  detail: z.string().min(1).optional(),
});

const questionSchema = z
  .object({
    id: z.string().min(1),
    number: z.string().min(1),
    parentNumber: z.string().optional(),
    parentQuestionId: z.string().min(1).optional(),
    dependsOn: z.array(z.string().min(1)).optional(),
    partId: z.string().min(1).optional(),
    kind: z.enum(['multiple-choice', 'multi-selection', 'short-answer', 'constructed']),
    statement: z.array(richBlockSchema).min(1),
    options: z.array(optionSchema).optional(),
    correctOptionId: z.string().optional(),
    selectionParts: z.array(selectionPartSchema).optional(),
    scoreLevels: z
      .array(
        z.object({
          correct: z.number().int().nonnegative(),
          points: z.number().nonnegative(),
        }),
      )
      .optional(),
    correctAnswer: z
      .object({
        value: z.string().min(1),
        accepted: z.array(z.string().min(1)).optional(),
        numericTolerance: z.number().nonnegative().optional(),
      })
      .optional(),
    officialSolution: z.array(richBlockSchema),
    rubric: z.array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        points: z.number().positive(),
        detail: z.string().optional(),
        sourcePage: z.number().int().positive().optional(),
        levels: z.array(rubricLevelSchema).min(2).optional(),
      }),
    ),
    points: z.number().positive(),
    topics: z.array(z.string().min(1)).min(1),
    source: z.object({
      examPage: z.number().int().positive(),
      criteriaPage: z.number().int().positive().optional(),
      examDocumentId: z.string().min(1).optional(),
      criteriaDocumentId: z.string().min(1).optional(),
    }),
    quick: z
      .object({
        estimatedSeconds: z.number().int().min(5).max(120),
        explanation: z.string().min(1),
      })
      .optional(),
  })
  .superRefine((question, ctx) => {
    if (question.kind === 'multiple-choice') {
      if (!question.options || question.options.length < 2) {
        ctx.addIssue({ code: 'custom', path: ['options'], message: 'Multiple choice requires options.' });
      }
      if (!question.correctOptionId) {
        ctx.addIssue({ code: 'custom', path: ['correctOptionId'], message: 'Correct option is required.' });
      }
      if (question.options && !question.options.some((option) => option.id === question.correctOptionId)) {
        ctx.addIssue({ code: 'custom', path: ['correctOptionId'], message: 'Correct option must exist.' });
      }
      if (question.correctAnswer) {
        ctx.addIssue({ code: 'custom', path: ['correctAnswer'], message: 'Selection items do not use a short answer.' });
      }
    }
    if (question.kind === 'multi-selection') {
      const parts = question.selectionParts ?? [];
      if (parts.length < 2) {
        ctx.addIssue({ code: 'custom', path: ['selectionParts'], message: 'Multi-selection requires at least two parts.' });
      }
      if (new Set(parts.map((part) => part.id)).size !== parts.length) {
        ctx.addIssue({ code: 'custom', path: ['selectionParts'], message: 'Selection part IDs must be unique.' });
      }
      if (question.correctOptionId || question.correctAnswer) {
        ctx.addIssue({ code: 'custom', path: ['kind'], message: 'Multi-selection stores answers per part.' });
      }
      const levels = question.scoreLevels ?? [];
      if (levels.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['scoreLevels'], message: 'Multi-selection requires a score table.' });
      }
      if (new Set(levels.map((level) => level.correct)).size !== levels.length) {
        ctx.addIssue({ code: 'custom', path: ['scoreLevels'], message: 'Score table correct counts must be unique.' });
      }
      for (const level of levels) {
        if (level.correct > parts.length) {
          ctx.addIssue({ code: 'custom', path: ['scoreLevels'], message: 'Score level exceeds the number of parts.' });
        }
        if (level.points > question.points) {
          ctx.addIssue({ code: 'custom', path: ['scoreLevels'], message: 'Score level exceeds item points.' });
        }
      }
      const full = levels.find((level) => level.correct === parts.length);
      if (!full || Math.abs(full.points - question.points) > 1e-6) {
        ctx.addIssue({ code: 'custom', path: ['scoreLevels'], message: 'Score table must award full points for all parts correct.' });
      }
    } else if (question.selectionParts || question.scoreLevels) {
      ctx.addIssue({ code: 'custom', path: ['kind'], message: 'Only multi-selection questions use selection parts and score levels.' });
    }
    if (question.kind === 'short-answer' && !question.correctAnswer) {
      ctx.addIssue({ code: 'custom', path: ['correctAnswer'], message: 'Short answer requires an accepted answer.' });
    }
    if (question.kind === 'short-answer' && (question.options || question.correctOptionId)) {
      ctx.addIssue({ code: 'custom', path: ['kind'], message: 'Short answer does not use options.' });
    }
    if (question.kind === 'constructed' && (question.correctAnswer || question.options || question.correctOptionId)) {
      ctx.addIssue({ code: 'custom', path: ['kind'], message: 'Constructed responses use a rubric, not an objective answer.' });
    }
    if (question.kind === 'constructed' || question.rubric.length > 0) {
      let rubricTotal = 0;
      const rubricIds = new Set<string>();
      for (const step of question.rubric) {
        if (rubricIds.has(step.id)) {
          ctx.addIssue({ code: 'custom', path: ['rubric'], message: `Duplicate rubric ID ${step.id}.` });
        }
        rubricIds.add(step.id);
        if (step.levels) {
          const maxLevel = Math.max(...step.levels.map((level) => level.points));
          if (Math.abs(maxLevel - step.points) > 1e-6) {
            ctx.addIssue({
              code: 'custom',
              path: ['rubric'],
              message: `Rubric step ${step.id} levels must reach ${step.points} points.`,
            });
          }
          if (new Set(step.levels.map((level) => level.id)).size !== step.levels.length) {
            ctx.addIssue({ code: 'custom', path: ['rubric'], message: `Rubric step ${step.id} has duplicate level IDs.` });
          }
          rubricTotal += maxLevel;
        } else {
          rubricTotal += step.points;
        }
      }
      if (question.kind === 'constructed' && (rubricTotal <= 0 || Math.abs(rubricTotal - question.points) > 1e-6)) {
        ctx.addIssue({
          code: 'custom',
          path: ['rubric'],
          message: `Rubric must total ${question.points} points (got ${rubricTotal}).`,
        });
      }
      if (question.kind !== 'constructed' && Math.abs(rubricTotal - question.points) > 1e-6) {
        ctx.addIssue({
          code: 'custom',
          path: ['rubric'],
          message: `Rubric must total ${question.points} points (got ${rubricTotal}).`,
        });
      }
    }
  });

const scoringSlotSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  questionIds: z.array(z.string().min(1)).min(1),
  points: z.number().positive(),
});

const scoringSectionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().optional(),
  pick: z.number().int().positive().optional(),
  slots: z.array(scoringSlotSchema).min(1),
  subtotal: z.number().positive(),
});

export const examPackSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().min(1),
    slug: z.string().min(1),
    title: z.string().min(1),
    subtitle: z.string().optional(),
    subject: z.object({
      name: z.string().min(1),
      code: z.string().min(1),
      shortName: z.string().min(1),
      slug: z.string().min(1),
    }),
    examCode: z.string().min(1).optional(),
    year: z.number().int().min(2000).max(2100),
    phase: z.enum(['first', 'second', 'special']),
    phaseLabel: z.string().min(1),
    version: z.string().min(1),
    durationMinutes: z.number().int().positive(),
    toleranceMinutes: z.number().int().nonnegative().optional(),
    totalPoints: z.number().positive(),
    summary: z.string().optional(),
    topics: z.array(z.string().min(1)).min(1),
    documents: z.array(documentSourceSchema),
    parts: z.array(examPartSchema).optional(),
    scoring: z.object({
      sections: z.array(scoringSectionSchema).min(1),
      totalPoints: z.number().positive(),
    }),
    groups: z.array(
      z.object({
        id: z.string().min(1),
        label: z.string().optional(),
        context: z.array(richBlockSchema),
        questionIds: z.array(z.string().min(1)).min(1),
        sourcePages: z.array(z.number().int().positive()).optional(),
        sourceDocumentIds: z.array(z.string().min(1)).optional(),
        rootQuestionId: z.string().min(1).optional(),
        dependsOn: z.array(z.string().min(1)).optional(),
        partId: z.string().min(1).optional(),
      }),
    ),
    questions: z.array(questionSchema).min(1),
    content: z.object({
      status: z.enum(['validated', 'draft']),
      revision: z.number().int().positive(),
      updatedAt: z.string().min(1),
      overridesApplied: z.array(z.string()).optional(),
    }),
  })
  .superRefine((exam, ctx) => {
    const questionIds = new Set(exam.questions.map((question) => question.id));
    if (questionIds.size !== exam.questions.length) {
      ctx.addIssue({ code: 'custom', path: ['questions'], message: 'Question IDs must be unique.' });
    }

    const groupQuestionIds = exam.groups.flatMap((group) => group.questionIds);
    if (new Set(groupQuestionIds).size !== groupQuestionIds.length) {
      ctx.addIssue({ code: 'custom', path: ['groups'], message: 'A question cannot appear in multiple groups.' });
    }
    for (const id of groupQuestionIds) {
      if (!questionIds.has(id)) {
        ctx.addIssue({ code: 'custom', path: ['groups'], message: `Unknown question ${id} in group.` });
      }
    }
    for (const id of questionIds) {
      if (!groupQuestionIds.includes(id)) {
        ctx.addIssue({ code: 'custom', path: ['groups'], message: `Question ${id} is not assigned to a group.` });
      }
    }

    const docById = new Map(exam.documents.map((doc) => [doc.id, doc]));
    if (docById.size !== exam.documents.length) {
      ctx.addIssue({ code: 'custom', path: ['documents'], message: 'Document IDs must be unique.' });
    }
    const partIds = new Set<string>();
    for (const part of exam.parts ?? []) {
      if (partIds.has(part.id)) {
        ctx.addIssue({ code: 'custom', path: ['parts'], message: `Duplicate part ID ${part.id}.` });
      }
      partIds.add(part.id);
      for (const documentId of part.documentIds) {
        if (!docById.has(documentId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['parts'],
            message: `Part ${part.id} references unknown document ${documentId}.`,
          });
        }
      }
    }
    for (const doc of exam.documents) {
      if (doc.partId && !partIds.has(doc.partId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['documents'],
          message: `Document ${doc.id} references unknown part ${doc.partId}.`,
        });
      }
    }

    const questionIndex = new Map(exam.questions.map((question, index) => [question.id, index]));
    const examDocCount = exam.documents.filter((doc) => doc.role === 'exam').length;
    for (const question of exam.questions) {
      if (question.source.examDocumentId) {
        const doc = docById.get(question.source.examDocumentId);
        if (!doc || doc.role !== 'exam') {
          ctx.addIssue({
            code: 'custom',
            path: ['questions'],
            message: `Question ${question.id} references an invalid exam document.`,
          });
        }
      } else if (examDocCount > 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions'],
          message: `Question ${question.id} must identify its exam document when the pack has multiple exam documents.`,
        });
      }
      if (question.source.criteriaDocumentId) {
        const doc = docById.get(question.source.criteriaDocumentId);
        if (!doc || doc.role !== 'criteria') {
          ctx.addIssue({
            code: 'custom',
            path: ['questions'],
            message: `Question ${question.id} references an invalid criteria document.`,
          });
        }
      }
      if (question.partId) {
        const part = (exam.parts ?? []).find((candidate) => candidate.id === question.partId);
        if (!part) {
          ctx.addIssue({
            code: 'custom',
            path: ['questions'],
            message: `Question ${question.id} references unknown part ${question.partId}.`,
          });
        } else if (
          question.source.examDocumentId &&
          !part.documentIds.includes(question.source.examDocumentId)
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['questions'],
            message: `Question ${question.id} source document is not part of ${part.id}.`,
          });
        }
      }
      if (question.parentQuestionId) {
        if (question.parentQuestionId === question.id || !questionIds.has(question.parentQuestionId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['questions'],
            message: `Question ${question.id} has an invalid parentQuestionId.`,
          });
        } else if (
          (questionIndex.get(question.parentQuestionId) ?? 0) > (questionIndex.get(question.id) ?? 0)
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['questions'],
            message: `Question ${question.id} parent must appear before it.`,
          });
        }
      }
      for (const dependency of question.dependsOn ?? []) {
        if (dependency === question.id || !questionIds.has(dependency)) {
          ctx.addIssue({
            code: 'custom',
            path: ['questions'],
            message: `Question ${question.id} depends on unknown question ${dependency}.`,
          });
        } else if (
          (questionIndex.get(dependency) ?? 0) > (questionIndex.get(question.id) ?? 0)
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['questions'],
            message: `Question ${question.id} depends on a later question ${dependency}.`,
          });
        }
      }
      if (question.quick && question.dependsOn && question.dependsOn.length > 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions'],
          message: `Quick question ${question.id} cannot depend on another question.`,
        });
      }
    }

    for (const group of exam.groups) {
      if (group.partId && !partIds.has(group.partId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['groups'],
          message: `Group ${group.id} references unknown part ${group.partId}.`,
        });
      }
      for (const documentId of group.sourceDocumentIds ?? []) {
        if (!docById.has(documentId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['groups'],
            message: `Group ${group.id} references unknown document ${documentId}.`,
          });
        }
      }
      if (group.rootQuestionId && !group.questionIds.includes(group.rootQuestionId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['groups'],
          message: `Group ${group.id} root question must belong to the group.`,
        });
      }
      for (const dependency of group.dependsOn ?? []) {
        if (!questionIds.has(dependency)) {
          ctx.addIssue({
            code: 'custom',
            path: ['groups'],
            message: `Group ${group.id} depends on unknown question ${dependency}.`,
          });
        }
      }
    }

    const slotQuestionIds = exam.scoring.sections.flatMap((section) =>
      section.slots.flatMap((slot) => slot.questionIds),
    );
    if (new Set(slotQuestionIds).size !== slotQuestionIds.length) {
      ctx.addIssue({ code: 'custom', path: ['scoring'], message: 'A question can belong to only one scoring slot.' });
    }
    for (const id of slotQuestionIds) {
      if (!questionIds.has(id)) {
        ctx.addIssue({ code: 'custom', path: ['scoring'], message: `Unknown question ${id} in scoring.` });
      }
    }
    for (const id of questionIds) {
      if (!slotQuestionIds.includes(id)) {
        ctx.addIssue({ code: 'custom', path: ['scoring'], message: `Question ${id} has no scoring slot.` });
      }
    }

    let computedTotal = 0;
    for (const section of exam.scoring.sections) {
      for (const slot of section.slots) {
        for (const questionId of slot.questionIds) {
          const question = exam.questions.find((candidate) => candidate.id === questionId);
          if (question && Math.abs(question.points - slot.points) > 1e-6) {
            ctx.addIssue({
              code: 'custom',
              path: ['scoring'],
              message: `Question ${questionId} has ${question.points} points but slot ${slot.id} expects ${slot.points}.`,
            });
          }
        }
      }
      const slotPoints = section.slots.reduce((sum, slot) => sum + slot.points, 0);
      const applicableSlots =
        section.pick === undefined
          ? section.slots
          : [...section.slots].sort((a, b) => b.points - a.points).slice(0, section.pick);
      const expectedSubtotal =
        section.pick === undefined
          ? slotPoints
          : applicableSlots.reduce((sum, slot) => sum + slot.points, 0);
      if (Math.abs(expectedSubtotal - section.subtotal) > 1e-6) {
        ctx.addIssue({
          code: 'custom',
          path: ['scoring'],
          message: `Section ${section.id} subtotal should be ${expectedSubtotal}.`,
        });
      }
      if (section.pick !== undefined && section.pick > section.slots.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['scoring'],
          message: `Section ${section.id} picks more slots than it contains.`,
        });
      }
      computedTotal += expectedSubtotal;
    }

    if (Math.abs(computedTotal - exam.totalPoints) > 1e-6) {
      ctx.addIssue({
        code: 'custom',
        path: ['totalPoints'],
        message: `Exam total is ${exam.totalPoints}, scoring maximum is ${computedTotal}.`,
      });
    }
    if (Math.abs(exam.scoring.totalPoints - exam.totalPoints) > 1e-6) {
      ctx.addIssue({ code: 'custom', path: ['scoring', 'totalPoints'], message: 'Scoring total does not match exam total.' });
    }

    for (const docRole of ['exam', 'criteria'] as const) {
      if (!exam.documents.some((doc) => doc.role === docRole)) {
        ctx.addIssue({ code: 'custom', path: ['documents'], message: `Missing ${docRole} document.` });
      }
    }
  });

export function parseExamPack(input: unknown): ExamPack {
  return examPackSchema.parse(input) as ExamPack;
}

export function formatValidationError(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
}
