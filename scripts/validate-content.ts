import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyExamOverride, type ExamOverride } from '../shared/overrides';
import { examPackSchema, formatValidationError } from '../shared/schema';
import { getSubject, isKnownTopic } from '../shared/subjects';
import {
  buildQuickItem,
  isQuickEligible,
  type ExamPack,
  type RichBlock,
} from '../shared/types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const examsDir = path.join(root, 'content', 'exams');
const overridesDir = path.join(root, 'content', 'overrides');
const assetsDir = path.join(root, 'content', 'assets');
const publicAssetsDir = path.join(root, 'public', 'assets', 'content');

function blocksOf(value: unknown, pathLabel: string, output: Array<{ block: RichBlock; where: string }>): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (item && typeof item === 'object' && 'type' in item) {
        output.push({ block: item as RichBlock, where: `${pathLabel}[${index}]` });
      } else {
        blocksOf(item, `${pathLabel}[${index}]`, output);
      }
    });
  } else if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      blocksOf(nested, `${pathLabel}.${key}`, output);
    }
  }
}

function delimiterIssues(text: string): string | null {
  const unescaped = text.replace(/\\\$/g, '');
  let dollars = 0;
  for (const char of unescaped) if (char === '$') dollars += 1;
  if (dollars % 2 !== 0) return 'unbalanced $ math delimiters';
  if (/\\\(|\\\)|\\\[|\\\]/.test(text)) return 'use $ / $$ delimiters instead of \\( \\) or \\[ \\]';
  return null;
}

async function loadOverrides(examId: string): Promise<ExamOverride[]> {
  const file = path.join(overridesDir, `${examId}.json`);
  try {
    const parsed: unknown = JSON.parse(await readFile(file, 'utf8'));
    return Array.isArray(parsed) ? (parsed as ExamOverride[]) : [parsed as ExamOverride];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function main(): Promise<void> {
  const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
  const only = onlyArg
    ?.slice('--only='.length)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  const files = (await readdir(examsDir))
    .filter((file) => file.endsWith('.json'))
    .filter((file) => !only || only.includes(file.replace(/\.json$/, '')))
    .sort();
  if (files.length === 0) throw new Error('No exam packs found in content/exams.');

  await mkdir(publicAssetsDir, { recursive: true });
  const assetNames = new Set(await readdir(assetsDir));
  for (const asset of assetNames) {
    await copyFile(path.join(assetsDir, asset), path.join(publicAssetsDir, asset));
  }

  let failures = 0;
  let validated = 0;
  const seenIds = new Set<string>();

  for (const file of files) {
    const source = JSON.parse(await readFile(path.join(examsDir, file), 'utf8')) as ExamPack;
    if (seenIds.has(source.id)) throw new Error(`Duplicate exam ID: ${source.id}`);
    seenIds.add(source.id);

    let pack = source;
    for (const override of await loadOverrides(source.id)) {
      pack = applyExamOverride(pack, override);
    }

    const parsed = examPackSchema.safeParse(pack);
    if (!parsed.success) {
      failures += 1;
      console.error(`✗ ${file}\n${formatValidationError(parsed.error)}`);
      continue;
    }
    const exam = parsed.data;
    const problems: string[] = [];
    const subject = getSubject(exam.subject.slug);
    if (!subject) {
      problems.push(`Unknown subject "${exam.subject.slug}".`);
    } else {
      if (subject.name !== exam.subject.name) problems.push(`Subject name does not match registry.`);
      if (subject.shortName !== exam.subject.shortName) problems.push(`Subject shortName does not match registry.`);
    }

    for (const topic of exam.topics) {
      if (!isKnownTopic(exam.subject.slug, topic)) problems.push(`Unknown exam topic "${topic}".`);
    }
    for (const question of exam.questions) {
      for (const topic of question.topics) {
        if (!isKnownTopic(exam.subject.slug, topic)) problems.push(`Question ${question.id} has unknown topic "${topic}".`);
      }
      if (question.quick) {
        if (!isQuickEligible(question)) {
          problems.push(`Question ${question.id} is marked quick but its type is not eligible.`);
        }
        const quick = buildQuickItem(exam, question);
        if (!quick) problems.push(`Question ${question.id} could not be converted into a Quick item.`);
        if (!question.quick.explanation.trim().endsWith('.')) {
          problems.push(`Question ${question.id} Quick explanation must be a complete sentence.`);
        }
      }
    }

    const allBlocks: Array<{ block: RichBlock; where: string }> = [];
    blocksOf(exam.groups, 'groups', allBlocks);
    blocksOf(exam.questions, 'questions', allBlocks);
    for (const { block, where } of allBlocks) {
      if (block.type === 'paragraph' || block.type === 'quote') {
        const issue = delimiterIssues(block.text);
        if (issue) problems.push(`${where}: ${issue}.`);
        if (block.type === 'paragraph' && /\\(?:frac|sqrt|begin|end|left|right|mathbb|operatorname|text|dfrac)/.test(block.text) && !block.text.includes('$')) {
          problems.push(`${where}: LaTeX command outside math delimiters.`);
        }
      }
      if (block.type === 'math') {
        if (block.tex.includes('$')) problems.push(`${where}: math block TeX must not include $ delimiters.`);
        if (/<\/?[a-z][^>]*>/i.test(block.tex)) problems.push(`${where}: HTML found inside math block.`);
      }
      if (block.type === 'image') {
        if (!assetNames.has(block.assetId)) problems.push(`${where}: missing asset content/assets/${block.assetId}.`);
        if (!block.alt.trim()) problems.push(`${where}: image is missing alt text.`);
      }
      if (block.type === 'list' && block.items.some((item) => !item.trim())) {
        problems.push(`${where}: list contains an empty item.`);
      }
    }

    if (problems.length > 0) {
      failures += 1;
      console.error(`✗ ${exam.id}\n  - ${problems.join('\n  - ')}`);
      continue;
    }

    validated += 1;
    console.log(
      `✓ ${exam.id}: ${exam.questions.length} questions, ${exam.scoring.sections.reduce((n, s) => n + s.slots.length, 0)} scoring slots, ${exam.totalPoints} points, ${exam.questions.filter((q) => q.quick).length} Quick, status=${exam.content.status}`,
    );
  }

  if (failures > 0) {
    console.error(`\n${failures} content file(s) failed validation.`);
    process.exit(1);
  }
  console.log(`\n${validated} exam pack(s) passed deterministic validation.`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
