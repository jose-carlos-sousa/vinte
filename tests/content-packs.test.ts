import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseExamPack } from '../shared/schema';
import { buildQuickItems } from '../shared/types';

const examsDir = resolve(process.cwd(), 'content/exams');
const files = readdirSync(examsDir).filter((file) => file.endsWith('.json')).sort();

function loadExam(file: string) {
  return parseExamPack(JSON.parse(readFileSync(resolve(examsDir, file), 'utf8')));
}

describe('published exam packs', () => {
  it('lists every source exam pack', () => {
    expect(files.length).toBeGreaterThanOrEqual(2);
  });

  for (const file of files) {
    it(`${file} validates with a 200-point scoring structure and linked answers`, () => {
      const exam = loadExam(file);
      expect(exam.totalPoints).toBe(200);
      expect(exam.scoring.totalPoints).toBe(200);
      expect(exam.scoring.sections.reduce((sum, section) => sum + section.subtotal, 0)).toBe(200);

      const optional = exam.scoring.sections.find((section) => section.pick !== undefined);
      if (optional) {
        expect(optional.pick).toBeGreaterThan(0);
        expect(optional.slots.length).toBeGreaterThanOrEqual(optional.pick!);
      }
      for (const section of exam.scoring.sections) {
        if (section.pick === undefined) {
          expect(section.subtotal).toBe(
            section.slots.reduce((sum, slot) => sum + slot.points, 0),
          );
        } else {
          expect(section.subtotal).toBeGreaterThan(0);
        }
      }

      for (const question of exam.questions) {
        if (question.kind === 'multiple-choice') {
          expect(question.correctOptionId).toBeTruthy();
        }
        if (question.kind === 'short-answer') {
          expect(question.correctAnswer?.value).toBeTruthy();
        }
        if (question.kind === 'constructed') {
          const rubricTotal = question.rubric.reduce((sum, step) => {
            if (step.levels) return sum + Math.max(...step.levels.map((level) => level.points));
            return sum + step.points;
          }, 0);
          expect(rubricTotal).toBe(question.points);
        }
      }

      const quick = buildQuickItems(exam);
      expect(quick.length).toBeGreaterThan(0);
      for (const item of quick) {
        expect(item.explanation.trim().endsWith('.')).toBe(true);
        expect(item.source.examUrl).toMatch(/^https:\/\//);
      }
    });
  }
});
