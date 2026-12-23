# Content Scope and Multi-Subject Model

**Status:** authoritative content scope before adding earlier Matemática A years and other subjects
**Related:** `PLAN.md` (product plan), `shared/types.ts` and `shared/schema.ts` (current data model)

This document separates:

1. the **question, answer, rubric, and scoring types** the platform must support;
2. the **official document shapes** found in Matemática A 635 (including 2010–2019);
3. the **subject-agnostic model** required so Português, Matemática B, MACS, História, etc. can be added later without reworking the schema, API, storage, or UI; and
4. **reference-product ideas** worth keeping in future scope.

It does not add generated questions or production AI. Official exam and criteria documents remain the sole authority.

---

## 1. Current corpus inventory (2020–2026)

- 14 validated Matemática A 635 packs: 2020–2026, first and second phases, version 1, definitive criteria (`VD`).
- 258 questions total:
  - 170 `constructed`
  - 72 `multiple-choice`
  - 10 `short-answer`
  - 6 `multi-selection` (multi-part completion with per-part choices)
- 76 Quick items: 72 `multiple-choice` + 4 `short-answer`.
- Item points seen: 12, 14, 16, 20. Exam total is always 200.
- Scoring sections:
  - 2020: 4 mandatory slots (72 pts) + best 8 of 14 optional slots (128 pts).
  - 2021: 11 mandatory slots (144 pts) + best 4 of 7 optional slots (56 pts).
  - 2022–2026: 12 mandatory slots (158 pts) + best 3 of 6 optional slots (42 pts).
- Categories currently in `TOPICS` (global, Matemática A only): `combinatoria`, `funcoes`, `estatistica`, `complexos`, `geometria`, `sucessoes`, `trigonometria`, `primitivas`.
- Content blocks currently supported: `paragraph`, `math`, `image`, `list`, `table`, `quote`.
- 2026 packs contain 21 questions because three scoring slots hold alternative question variants (`questionIds` with two IDs); the scorer takes the best score in a slot.

---

## 2. Question types: what exists and how it is graded

### 2.1 Implemented question kinds

| `kind` | Official item family | Data fields | Grading | Quick eligible |
| --- | --- | --- | --- | --- |
| `multiple-choice` | Escolha múltipla (single correct option) | `options[]`, `correctOptionId` | Deterministic, full points or 0 | Yes |
| `multi-selection` | Multi-part completion: each part has its own options (e.g. "I ___, II ___") | `selectionParts[]` (each with `options[]`, `correctOptionId`), `scoreLevels[]` | Deterministic; score table by number of correct parts; cannot exceed item points | No (by design) |
| `short-answer` | Deterministic short response (numeric value, expression, percentage) | `correctAnswer` with `value`, optional `accepted[]`, optional `numericTolerance` | Deterministic after normalization; accepted equivalents or numeric tolerance | Yes, when self-contained and unambiguous |
| `constructed` | Resposta restrita/extensa or multi-step item | `officialSolution[]`, `rubric[]` (steps and/or levels) | Self-assessment checklist; step points or one level per rubric step | No |

Terminology note: the wire value `multi-selection` currently means **multi-part choice**, not "select N correct options from one list". Rename only with a schema-version migration; until then, document the behavior in code and UI copy.

### 2.2 Question kinds not present yet but within the flexible model

Add these only when official content actually requires them. They must not be used for existing Matemática A content.

| `kind` | Meaning | Grading model | Quick eligible |
| --- | --- | --- | --- |
| `multiple-response` | Select all correct options from one list (e.g. "Selecione duas opções") | Exact set match; optional official partial-credit table | Only if simple and deterministic; default No |
| `matching` | Associate items from two lists (e.g. colunas A/B) | Per-pair or per-group scoring, official table | No |
| `ordering` | Put steps/events/items in correct order | Exact or per-position scoring | No |
| `true-false` | Fixed set of assertions, each true/false (possibly with correction) | Per-assertion scoring or all-or-nothing | Only simple single-assertion or official table |
| `essay` (future subtype of `constructed`) | Extended written production with competence/dimension criteria | Rubric dimensions × levels, plus penalties/desqualificações | No |

Rules for adding a kind:
- Add to the `QuestionKind` union, Zod schema, validator, scorer, renderer registry, and tests in the same change.
- Do not fake a new kind with a constructed item if it is deterministically gradable; do not make a constructed item objective to inflate Quick.
- A kind is only in scope when a real official exam/criteria pair needs it.

### 2.3 Rubric shape (constructed responses)

Existing `rubric[]` supports:
- **Step-based items:** additive `label`, `points`, optional `detail`, optional `sourcePage`.
- **Level-based items:** `levels[]` with `id`, optional `label`, `points`, and `detail`; the selected level awards its points.
- Official notes/warnings live in `detail` rather than rewriting the step text.
- The sum of step maxima (or each step's max level) must equal `question.points`.

Future needs (keep as extension points, not implemented yet):
- Criteria dimensions (e.g. "Tema e estrutura", "Língua") with independent levels and weights.
- Global penalties/desvalorizações and non-additive scoring rules ("if X then 0").
- Short-answer-like official alternatives inside constructed rubrics (equivalent methods are already handled by alternatives in the official solution/rubric text).

---

## 3. Other "stuff": scope of the content model

### 3.1 Answers and equivalence

- `multiple-choice`: exactly one correct option ID; options are official content blocks.
- `short-answer`: `value` plus optional `accepted[]` equivalents and optional `numericTolerance`; normalization handles case/whitespace/Unicode minus/PT decimal comma; every accepted form must be grounded in official criteria.
- `multi-selection`: per-part correct option; `scoreLevels` maps number of correct parts to points.
- `constructed`: no objective answer fields; official solution plus rubric only.
- No question may have both a selection answer and an objective short answer.

### 3.2 Exam scoring rules

Current `scoring.sections[]` + `slots[]` supports:
- **Mandatory items:** section without `pick`.
- **Best-N-of-M:** section with `pick = N`; only best N slot scores count; `subtotal` is computed from the top-N slot maxima.
- **Alternative items (choose one):** one slot with multiple `questionIds`; the scorer takes the maximum score among them. All IDs must have the same points as the slot.
- **Total:** sections must sum exactly to `exam.totalPoints` and `exam.scoring.totalPoints`.

Future scoring extensions (add only when an official format requires them):
- Slot-level alternative groups with unequal maxima, if official rules permit; normalize or reject explicitly in validator.
- Weighted groups / section-level minimums / rounding or grade conversion rules.
- Global penalties deducted after section scoring; record them as explicit rules, never baked into question points silently.

### 3.3 Answer-key isolation and source authority

- Each answer/rubric must link to official exam and criteria documents (SHA-256, retrieval time, page).
- Public client bundles must not expose answer keys before submission where a graded mode applies (battle API serves answer-free questions; exam packs intentionally include answers for study).
- Manual fixes live in `content/overrides/` and are applied after parsing; reparsing never erases overrides.
- An item with missing/ambiguous criteria, unmatched answer, missing asset, or invalid scoring stays out of publication.

### 3.4 Documents, parts, and source references

Today a pack has `documents[]` with roles `exam` and `criteria`; questions reference `examPage` / `criteriaPage`. This is insufficient for 2018–2019 Matemática A, which has:
- **Caderno 1 and Caderno 2** as two separate exam PDFs (75 min each, calculator allowed only in Caderno 1);
- a separate criteria PDF;
- items whose pages belong to a specific caderno, with page numbers restarting per document.

Required additive model:
- `ExamDocument.role`: `exam` | `criteria` | (future) `annex` | `formula` | `audio`.
- `ExamPart` (or caderno/component):
  - `id`, `label` ("Caderno 1", "Caderno 2", "Grupo I"), optional `kind`
  - `documentIds[]`, `durationMinutes?`, `toleranceMinutes?`, `calculator: allowed | forbidden | unspecified`
  - ordering and optional description.
- `question.source`: optional `examDocumentId`, `criteriaDocumentId`; if a pack has more than one document with a role, `documentId` is required by validation. Existing single-document packs remain valid using the first document of each role.
- `question.partId` or `group.partId` to place items in a caderno/component.
- A pack may have multiple documents with role `exam`; never assume exactly one.

### 3.4b Shared roots, subitems, and question dependencies

Other subjects frequently present a root stem/source with several dependent items, or an item whose answer is needed to solve a later item. Matemática A mostly avoids this, but the model must represent it explicitly:

- **Shared root material:** `QuestionGroup` owns the shared context (texts, sources, maps, images, tables) and an ordered `questionIds[]`. A group may only show its context together with all its items. For subitems, the root stem stays in `group.context` or is a `rootQuestionId`; child items reference `parentQuestionId` in addition to `parentNumber`.
- **Cross-question dependency:** `dependsOn[]` lists earlier question IDs whose answer/result is required (e.g. "Com base na resposta anterior..."). Validation requires dependencies to exist and appear earlier in the exam. A dependent item may be practiced only after or together with its prerequisites.
- **Bundle semantics:** Groups with shared context or dependencies are displayed as a bundle in Exams/practice. Individual items can still be attempted, but the bundle UI must carry all prior stems and any official source material needed.
- **Quick rule:** a Quick item must be fully self-contained; any item with `dependsOn[]` is never Quick-eligible, and group context is copied into the Quick card. Shared-context items without `dependsOn` can be Quick only if the entire required context is included and short enough for mobile.
- **Validation:** parent/dependency references must exist, point backward, avoid self-reference, and stay inside the exam; groups must list every question exactly once; multi-document sources use `sourceDocumentIds` / question-level document IDs.
- **Not required for older Matemática A:** these fields are optional; existing maths packs remain valid without groups of dependent items.

### 3.5 Content blocks

Keep the discriminated union small and renderer-driven. Current: paragraph, math (KaTeX), image (R2/content asset), list, table, quote. Future blocks, added only when a subject needs them: `audio` (listening/language exams), `source`/`citation` if a formal block is needed, and richer inline formatting if official text requires it. Every block must be renderable offline and accessibility-checked (alt text, table headers, horizontal scroll).

### 3.6 Topics and taxonomy

Topics are subject-specific. Current `TOPICS` is a global Matemática A list and must move to a per-subject registry:
- `{ subjectId, topics: [{ id, label, parentId?, order? }] }`.
- Question/exam topics validate against their own subject's taxonomy.
- Progress topic keys must be subject-scoped (`subjectSlug:topicId`) so two subjects can share short IDs such as `geometria` without colliding.
- Quick topic filter (`?tema=`), Progress, Review, and Exams filters operate within the selected subject.

### 3.7 Phases, versions, and exclusions

- Phases in scope: first (`1.ª Fase`), second (`2.ª Fase`). `special` remains in the enum but is out of corpus scope.
- Versions: use normal Version 1 (`V1`) where the paper has versions. For papers with no version (2018–2019 caderno format), record an explicit version value/label (e.g. `"1"` with a display rule); do not silently imply a V1 that is not printed.
- Exclude adapted exams (`Adp`), special-season exams (`EE`), accessibility-adapted variants, and missing documents unless a later explicit scope says otherwise.
- If only a non-V1 variant exists in an official archive, either skip that year/phase or record its actual version explicitly. Proposed rule: skip V2-only years until a V1 source is located, except where a product decision accepts V2.

### 3.8 Quick eligibility

A question is Quick-eligible only when all are true:
- official, unchanged, self-contained (including group context);
- readable at narrow mobile width with limited reading/calculation;
- one unambiguous official answer;
- deterministically gradable by the implemented kind (currently `multiple-choice` or `short-answer`);
- concise explanation grounded in official answer/criteria with source reference.

`constructed`, multi-part completion, and any future multi-step matching/ordering/essay items remain in Exams mode. Subject onboarding must document its Quick policy; no AI-generated replacement questions.

---

## 4. Historical Matemática A 635 formats (2010–2019)

The archive index exposes earlier Matemática A 635 papers. Formats differ meaningfully from 2020–2026.

### 4.1 2018–2019: Caderno 1 + Caderno 2, no printed version

- Two exam PDFs: Caderno 1 (75 min, calculator allowed) + Caderno 2 (75 min, calculator forbidden); combined duration 150 min, tolerance 30 min.
- One criteria PDF with definitive criteria; total 200 points, all items mandatory except explicit alternative pairs.
- Item weights vary: 8, 10, 12, 13, 14 points.
- Question types: 4-option `multiple-choice` and `constructed` with step-based rubrics; no multi-part completion/short-answer found.
- **Alternative items** ("Os dois itens que se apresentam a seguir são itens em alternativa", one P2001/2002 and one PMC2015, same item number, 8 points each, both multiple-choice):
  - 2018 F1: 1.1/1.2, 8.1/8.2, 10.1/10.2
  - 2018 F2: 1.1/1.2, 9.1/9.2, 12.1/12.2
  - 2019 F1: 2.1/2.2, 9.1/9.2, 12.1/12.2
  - 2019 F2: 3.1/3.2, 9.1/9.2, 11.1/11.2
- These map to one scoring slot per pair containing both question IDs (best score counts). UI should clearly say "responda apenas a um destes itens".
- Source pages must reference the specific caderno document, because page numbers restart per caderno.
- Archive quirks:
  - 2018 second phase is filed under `Secundário/2018/Matemática - 635/2-f/` (no "A").
  - 2018 criteria for F1 is `.../EX-MatA635-F1-2018-CC_VD.pdf`; F2 criteria is `.../EX-MatA635-F2-2018-CC-VD_net.pdf`.
  - 2019 criteria files are `...-CC-VD_net.pdf`.

### 4.2 2010–2017: Grupo I + Grupo II, printed versions

- One exam PDF + one criteria PDF per phase; version 1 preferred (V1); versions 1 and 2 exist but duplicate content with different ordering.
- 150 min + 30 min tolerance; total 200 points, all items mandatory.
- **Grupo I:** 8 multiple-choice items (`1. a 8.`), 5 points each = 40 points, 4 options.
- **Grupo II:** constructed items with step-based rubrics, 160 points total. Typical weights: 10, 15 (5/10/15); subitems numbered (e.g. 2.1, 2.2).
- No optional best-N-of-M, no alternative P2001/PMC2015 pairs, no cadernos.
- Rubric notes include official deductions/desvalorizações; preserve them in `detail`.
- Archive quirks: folder naming alternates between `Matemática A - 635` and `Matemática - 635` (e.g. 2013 F1); some files lack the `_net` suffix; 2010 F2 visible archive entry is version 2 only.

### 4.3 2006–2009 legacy (defer unless "all math" explicitly includes it)

- 2006–2007 use older point split: Grupo I 63 points (each correct 9, wrong/unanswered 0) + Grupo II 137 points; 2006 duration 120 min.
- 2009 uses Grupo I 40 + Grupo II 160, 150 min.
- Some archive years only expose V2 exam PDFs; numbering/wording are older.
- Treat as a later legacy phase after 2010–2019 validation; model can represent it (sections/slots with different points) once complete official pairs are confirmed.

### 4.4 Proposed expansion order

1. **2019 and 2018, both phases** (4 packs): first need multi-document/pages, caderno metadata, alternative-item UI/scoring test.
2. **2017–2015, both phases** (6 packs): Grupo I/II format; validates all-mandatory scoring.
3. **2014–2010** (remaining available complete pairs): same format with older rubric notes.
4. **2006–2009** only after the above and after confirming V1/complete criteria availability.

---

## 5. Multi-subject model: required changes for flexibility

### 5.1 Identity and registry

- Introduce a subject registry (code + content file/table): `subjectId`/slug, `name`, `shortName`, optional default exam code(s), topic taxonomy, display defaults, and enabled features.
- Identify subjects by slug (e.g. `mat-a`, `mat-b`, `macs`, `port`, `hist`, ...), not by display name or code alone. Keep the official exam code on the exam/document (`635`, `639`, ...) because a subject may have multiple codes/modalities.
- Exam IDs/slugs stay globally unique and prefixed by subject slug (`mat-a-635-2026-f1`). Assets and document IDs must also be globally unique; keep per-subject namespacing/prefixes.
- Keep packs flat in `content/exams/` initially (IDs already carry subject); optionally allow `content/subjects/<slug>/...` later without changing schema.

### 5.2 Data model additions/changes (additive first)

Proposed additive fields (schema v1 backward-compatible; bump to v2 only if a required field or enum rename is needed):
- `exam.subjectId` (or resolve from registry by slug) and `exam.examCode`; keep cached `subject` object for display.
- `exam.parts[]` (caderno/component metadata) and `question.partId?` / `group.partId?`.
- Multi-document source references (`examDocumentId?`, `criteriaDocumentId?` on `question.source`; `documentIds[]` on parts/groups).
- `documents[].partId?`, extended document roles.
- Optional `scoring` extensions only when needed (penalties, weighted groups); preserve current sections/slots/pick semantics.
- Per-subject topics registry and subject-scoped progress keys.
- Optional `exam.rounding`/grade-conversion rules if a subject requires them; not added speculatively.

Validation must enforce:
- subject exists and pack subject metadata matches registry;
- every topic exists in that subject's taxonomy;
- every document ID referenced exists; multi-document roles require explicit references;
- every question belongs to exactly one part (if parts are used) and one scoring slot;
- alternative slots have equal point maxima and explicit labels;
- all current rules (total 200 or configured total, rubric sums, answer linkage, assets, delimiters).

### 5.3 API and storage

- `GET /api/exams` accepts optional `subject`, `year`, `phase`, `topic` filters; response includes subject metadata and code.
- `GET /api/quick` accepts optional `subject` and `topic`; Quick selection never mixes subjects by accident.
- Add `GET /api/subjects` (registry + topics) for UI filters; cached/public.
- IndexedDB packs/quick/progress and D1 rows already key by exam/item ID, so multi-subject does not require a schema rewrite. Progress topic keys must be namespaced by subject. Saved packs remain per exam ID.
- Battle: question selection and invite copy/UI must use the pack's subject name rather than hardcoded "Matemática A"; ratings remain global or per-subject as a later product decision (document the choice before adding other subjects).

### 5.4 UI and copy

Remove hardcoded assumptions:
- `AppShell` tagline "Matemática A · Prova 635",
- `ReviewPage` title regex stripping "Matemática A — ",
- `BattlePage` WhatsApp copy "batalha de Matemática A",
- global topic chips/filters (`QuickPage`, `ExamsPage`, `ProgressPage`) must reflect the active subject's topics.
Add subject filter/switcher on Exams and Quick; keep subject context visible in headers, review, progress, and battles. All existing screens remain usable offline with cached subject metadata.

### 5.5 Content pipeline and validation

- Split manifests per subject or add a `subject` reference to each manifest; scripts iterate all subjects and filter by subject where argument supplied.
- `extract-figures.py` hardcodes Matemática A exam IDs and boxes; move crop definitions into per-exam content metadata or a data file, with subject-agnostic page/asset handling. Assets must distinguish caderno/document when page numbers repeat.
- Validator loads subject registry and validates topics per subject, multi-document references, parts, alternative slots, and scoring totals.
- Seed/generate scripts already iterate packs; ensure D1/quick records carry subject metadata for filters and API responses.
- Tests: add fixtures for multi-subject registry, caderno source refs, alternative slots, subject-scoped progress topics, and a non-math fixture (e.g. Português-style text/essay rubric) to prove the schema does not assume math.

### 5.6 Subject onboarding checklist (future)

1. Add subject registry entry + topic taxonomy + capabilities (Quick kinds, default totals/durations).
2. Discover and record official exam + definitive criteria documents with checksums.
3. Map each item to an existing kind or propose a schema extension with scorer + renderer + tests.
4. Add content blocks/assets only if needed; update offline caching and accessibility.
5. Run deterministic validation and golden tests; publish only if validated.

---

## 6. Reference-product ideas (MestrePanda, StudentHub)

Public pages inspected on 2026-12-22:
- **StudentHub — "O Meu Hub"** (login-gated): visible modules are **Calendário**, **Atividade**, **As minhas notas**, **Análises**, plus study helpers ("Explica-me a matéria", "Faz-me um resumo da matéria", "Esclarece-me uma dúvida", "Faz-me exercícios"), quiz and flashcards.
- **MestrePanda** (public): tutoring marketplace landing/sign-in ("Encontrar explicador", "Quero ser explicador", school/teacher discovery). Account-gated; no further feature detail visible without signing in.

Ideas that fit Vinte without violating the no-production-AI or local-first constraints:
- **Study calendar / planner:** exam dates, planned practice sessions, daily goal, upcoming due reviews; local-first and subject-aware. Could become a "Calendário" view under Progress.
- **Activity timeline:** compact log of Quick attempts, exam sessions, saved packs, review clears, streaks.
- **My grades / attempt history:** record self-assessed and objective scores per exam session and show trends per subject. (Progress already stores attempts; add session-level score records if adopted.)
- **Insights / analytics:** per-subject and per-topic mastery, accuracy, time since last practice, weak-topic suggestions; keep rule-based, no AI.
- **Subject switcher** across Quick, Exams, Progress, Review, and future Battle pools.
- **Flashcards/quizzes:** already close to Quick/Review; treat as later UI modes over the same official-question pool, not new content types.
- **Not adopted now:** AI tutor/summary/exercise generation (out of production scope per `PLAN.md`), paid tutoring marketplace (MestrePanda model) — note as future integration only if product direction changes.

Keep progress storage extensible (subject + exam-session IDs, timestamps) so calendar, grade history, and analytics can be added without breaking existing local progress.

---

## 7. Open decisions / proposed defaults

| Decision | Proposed default |
| --- | --- |
| Wire name `multi-selection` | Keep until a v2 migration; document as multi-part choice in UI and new code; add separate `multiple-response` only when needed |
| Alternative-item UX | Show both alternatives with a clear "responda a apenas um" notice; both can be practiced but scoring counts max one slot; exam map shows them as a paired group |
| Version rule | Prefer V1; skip V2-only phases until a deliberate decision. Record exact printed version; 2018–2019 have no printed version |
| Historical scope | 2018–2019 → 2017–2015 → 2014–2010; 2006–2009 deferred |
| Subject ID vs exam code | Subject slug is identity; exam code is per-exam metadata; keep display code compatible |
| Battles across subjects | Global rating for now; per-subject pools/ratings only if added later |
| Quick across subjects | Quick is scoped by subject filter; never mix subjects in one feed unintentionally |
| Storage layout | Keep flat `content/exams/` with prefixed IDs for now; split folders later if needed |
