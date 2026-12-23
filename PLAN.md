# Exam Study PWA — Implementation Plan

**Status:** 14-exam corpus, topic-filtered Quick, accounts, private-invite battles, and Glicko-2 implemented locally; Cloudflare preview/deployment pending  
**Date:** 2026-12-19  
**Project root:** `/home/nowayjose/Documents/main/random/secundario`

## 1. Objective

Build an original, mobile-first study PWA for Portuguese national exams. It is inspired by StudentHub's exam-study functionality but differentiated by a rapid **Quick** question feed and lightweight **Duolingo-style progression**.

The first subject is **Matemática A — Prova 635**. The product must present complete, structured official exams, grade what can be graded deterministically, and use official marking criteria for solutions and self-assessment. It must work offline after downloading an exam or Quick pack.

This is not a clone and must use its own name, visual identity, copy, and interface design.

## 2. Confirmed product decisions

| Area | Decision |
| --- | --- |
| Initial platform | Installable mobile-first PWA; Capacitor packaging can be added later |
| Frontend | React, TypeScript, Vite |
| Hosting/API | One Cloudflare Worker using Static Assets and a Hono API |
| Structured data | Cloudflare D1 |
| Visual assets | Cloudflare R2 |
| Mathematics | KaTeX |
| PDF extraction | PDF.js running locally in headless Chromium |
| AI during content preparation | OpenCode CLI run locally |
| AI in the deployed application | None |
| Initial content | Matemática A, Prova 635, first and second phases, normal Version 1, 2024–2026 |
| Official document sources | IAVE and EduQA |
| Answer authority | Definitive official *Critérios de Classificação/Avaliação* |
| Quick questions | Official exam questions only; never AI-generated questions |
| Quick explanations | Concise local-AI text grounded in the official question, answer, and criteria |
| Progress | Study progress stored locally on the device; battle rating and history tied to an account |
| Accounts | Email/password and Google OAuth accounts; required for Quick battles, optional for study features |
| Payments | Out of scope |
| Quick battles | Post-MVP online 1v1, 10 questions at each player's own rhythm (30s cap per question), Chess.com-style Glicko-2 rating, detailed in Phase 8 |
| Expected hosting cost | Within Cloudflare free tiers |

## 3. Scope

### MVP

- Browse and filter national exams by year, phase, and topic.
- Read complete exams with formatted mathematics and source figures.
- Practice individual questions or take a complete exam digitally.
- Grade multiple-choice and deterministic short answers automatically.
- Show official answers, worked solutions, and marking rubrics.
- Support step-by-step self-assessment for constructed responses.
- Apply mandatory, optional, and best-*N*-of-*M* scoring rules correctly.
- Provide a Quick feed using only self-contained official questions.
- Generate concise, grounded explanations locally during content preparation.
- Track XP, daily goals, streaks, topic mastery, saved questions, and mistakes locally.
- Download exams and Quick packs for offline use.
- Install on Android and iOS home screens as a PWA.

### Non-goals for the MVP

- Cloud synchronization of study progress, subscriptions, or payments (accounts are limited to battles in Phase 8)
- User uploads or an admin/import interface
- Production AI tutoring or automatic AI grading of constructed responses
- Generated Quick questions
- Hearts, energy systems, advertisements, leaderboards, or leagues
- Videos, live classes, or other subjects
- Native App Store or Google Play releases
- Automatic scheduled synchronization with IAVE or EduQA
- Online multiplayer Quick battles, accounts, Glicko-2 ratings, and matchmaking (post-MVP, see Phase 8)

## 4. Initial content corpus

The corpus now contains 14 exam/criteria pairs covering Matemática A, Prova 635, normal Version 1, definitive criteria (`VD`):

- 2020–2026, first and second phases
- 2020/2021 use their official mandatory + best-N-of-M scoring rules (4 mandatory + best 8 of 14; 11 mandatory + best 4 of 7)
- 2022–2026 use 12 mandatory + best 3 of 6 (200 points total)
- Adapted exams and Época Especial remain excluded

If the initial corpus produces too small a Quick pool, add earlier official first- and second-phase exams working backwards only as needed. Do not lower eligibility standards or create replacement questions to fill the feed.

Known official entry points include:

- IAVE archive: `https://iave.pt/provas-e-exames/arquivo/arquivo-provas-e-exames-finais-nacionais-es?ano=2024`
- Example 2026 F1 exam: `https://iave.pt/wp-content/uploads/2026/06/EX-MatA635-F1-2026_net.pdf`
- Example 2026 F2 exam: `https://eduqa.pt/wp-content/uploads/2026/07/EX-MatA635-F2-2026_net.pdf`
- Provided archive index: `https://arquivo-provas.s3.eu-west-1.amazonaws.com/index.html#/Secund%C3%A1rio` (PDFs resolve directly at `archiveBaseUrl + archiveKey`)

Exact documents for every pair must be discovered and recorded in the source manifest before processing.

## 5. Repository and application layout

Use a single repository and one primary application unless tooling later requires separation:

```text
src/                    React application
src/features/           Quick, exams, review, progress
worker/                 Hono API and Worker entry point
shared/                 Shared TypeScript schemas and scoring logic
content/                Source manifest, overrides, generated content metadata
scripts/                Retrieval, extraction, validation, and seed scripts
migrations/             D1 schema migrations
tests/                  Unit, integration, and end-to-end tests
public/                 Icons, manifest, and static assets
PLAN.md                 This plan
CONTENT_SCOPE.md        Question/answer/rubric/scoring scope and multi-subject model
```

Official PDFs and intermediate extraction artifacts should be cached locally and excluded from version control where appropriate. Commit source metadata, checksums, validated structured content, overrides, and assets needed for reproducible builds.

## 6. Data model

One exam is represented as a complete, versioned document with metadata, document provenance, scoring rules, groups, questions, answers, solutions, and rubrics.

### Core records

- **Subject:** name, code, and metadata.
- **Exam:** year, phase, version, duration, total points, source references, and scoring rules.
- **Document:** type, official URL, retrieval date, SHA-256 checksum, and version label.
- **Group:** shared context, asset references, and ordered questions.
- **Question:** official number, parent/subitem relationship, statement blocks, points, topics, and source page references.
- **Content block:** text, inline LaTeX, display LaTeX, image, table, or other validated rich-content type.
- **Option:** label and original option content.
- **Answer:** correct option, accepted short answer, or reference to the official solution.
- **Solution:** official worked solution and source criteria page.
- **Rubric:** scoring steps, point allocations, accepted alternatives, performance levels, and descriptors.
- **Scoring rule:** mandatory items, optional best-*N*-of-*M*, and alternative-item groups.

Scoring must be evaluated from explicit rules rather than summing every item. For example, the 2026 Matemática A structure includes mandatory items and a best-3-of-6 optional section, giving a total of 200 points.

Manual corrections live in `content/overrides/` and are applied after parsing. Reparsing source content must never erase reviewed overrides.

## 7. Content pipeline

### 7.1 Official source manifest

Create a manifest entry for each exam/criteria pair containing:

- Year, phase, exam code, version, and document type
- Official URL
- Retrieval timestamp
- SHA-256 checksum
- Processing status and validation status

Download and cache each PDF once and verify its checksum. Retrieval currently requires working network access.

### 7.2 PDF extraction

Use PDF.js locally in headless Chromium to:

- Extract positioned text and page numbers
- Reconstruct reading order
- Render pages for transcription checks
- Crop figures, graphs, geometry, and tables into WebP assets
- Preserve source page mappings for every extracted block

PDF.js is Apache-2.0 licensed. Do not use PyMuPDF in the application pipeline.

### 7.3 Structured exam extraction

Run OpenCode locally over manageable groups of extracted content and page images. It should produce schema-validated structured records containing:

- Exam metadata and groups
- Verbatim official statements and answer choices
- LaTeX and visual references
- Questions, subitems, points, and topic tags
- Source page and document references

Do not rewrite or simplify official question statements.

### 7.4 Criteria extraction and answer matching

Treat the definitive official marking criteria as the sole authority for answers and scoring.

Extract:

- Correct multiple-choice options
- Worked solutions
- Accepted alternatives
- Scoring steps and their points
- Performance levels and descriptors
- General and item-specific marking instructions
- Criteria page references

Match every answer and rubric to its group, item, subitem, and exam version. An item with missing, ambiguous, or unmatched criteria blocks publication.

OpenCode may format and structure criteria, but it must not independently choose or invent answers.

### 7.5 Validation and publication gate

Deterministic validators must check:

- Schema validity
- Unique, complete item numbering
- Valid parent/subitem relationships
- Valid answer labels and answer/rubric linkage
- Existing assets and source references
- Point values, section subtotals, and a valid attainable total of 200
- Mandatory, optional, and alternative-item scoring rules
- Math delimiters and renderable content
- Missing or duplicated content

Content that passes validation is eligible to publish automatically. Manual corrections are supplied through overrides. Any unresolved structural or answer problem keeps the item or exam out of the published corpus.

### 7.6 Quick eligibility and explanations

A question enters Quick mode only when:

- Its statement and necessary context are official and unchanged
- It is self-contained and readable at a narrow mobile width
- It requires limited reading, calculation, and visual interpretation
- It has an unambiguous official answer
- It can be graded deterministically from official criteria
- It can reasonably be answered in a short interaction

Large multi-page stimuli, long constructed responses, and ambiguous answers remain in Exams mode.

For eligible questions, OpenCode may write a concise explanation grounded in the official question, answer, and marking criteria. Store the explanation with source references and validate it against the official answer/criteria before publication. Never show generated question text as official content.

## 8. Application features

### 8.1 Navigation

- **Quick:** default mobile home screen
- **Exams:** complete exam library and practice
- **Review:** mistakes and saved questions
- **Progress:** XP, daily goal, streak, and topic mastery

Use responsive layouts for desktop and mobile.

### 8.2 Quick

- One question per card in a vertical feed
- Swipe up or use an explicit **Next** button
- Immediate correct/incorrect feedback
- Concise explanation and official source reference
- Link to the complete original exam question
- Save and mark-for-review actions
- Multiple choice and deterministic short-answer interactions only
- No gesture-only controls

Select questions using local rules:

1. Due mistakes
2. Weak topics
3. Unseen questions
4. General revision

Suppress recently shown questions to avoid immediate repetition. No production AI is used for selection.

### 8.3 Progression and review

- Configurable daily goal
- XP for first attempts, with reduced rewards for repeated questions
- Daily streak based on the device's local date
- Topic mastery using accuracy, attempts, and recency
- A simple review schedule: retry mistakes in the same session, then review after approximately 1, 3, and 7 days

All progress remains usable offline and persists across restarts.

### 8.4 Exams

- Filter by year, phase, and topic
- Take full exams or practice single items
- Render KaTeX mathematics offline
- Zoom and pan figures on small screens
- Show multiple-choice and deterministic short-answer grading
- Show official answers, worked solutions, and rubrics
- Provide a criterion-by-criterion self-assessment checklist for constructed responses
- Calculate self-assessed scores using the exam's actual scoring rules

### 8.5 API surface

- `GET /api/exams` — summaries and filters
- `GET /api/exams/:id/pack` — complete exam, answers, rubrics, and asset references
- `GET /api/quick` — Quick-eligible questions and explanations
- `GET /api/exams/:id/pack` — complete exam, answers, rubrics, and asset references
- R2-backed routes for figures and visual assets
- `POST /api/battles/queue` — enter or leave matchmaking (post-MVP)
- `GET /api/battles/:id/ws` — WebSocket upgrade for an active battle (post-MVP)
- `GET /api/battles/me` — guest rating and recent battle history (post-MVP)

### 8.6 Quick battles, accounts, and ratings (post-MVP)

Add an optional online 1v1 mode where two signed-in players answer the same 10 official Quick questions, each advancing at their own rhythm. The offline Quick feed, XP, streaks, and topic mastery remain unchanged and fully functional without an account or connection. Ratings follow Chess.com's model: a Glicko-2 rating shown as a single integer, with rating deviation and volatility tracked server-side.

**Rules and match flow**

- Only unchanged, self-contained, deterministic official Quick questions are used; no generated questions.
- A battle uses 10 distinct questions. Both players receive the same questions in the same order, without answer keys; the server grades every submission.
- Both players are matched and connect at the same time, then progress independently: each player's per-question 30-second timer starts when they reach that question. There is no waiting for the opponent between questions and no first-answer round race.
- Submitting an answer immediately grades it and moves that player to the next question. When the 30-second cap expires, the question is recorded as timed out and the player advances automatically. A small correct/incorrect acknowledgement is shown immediately; official answers and explanations are revealed only at the end.
- After all 10 questions, a player waits for the opponent to finish. The winner is whoever has more correct answers; a tie is a completed draw.
- Disconnects and forfeits: an unfinished player who disconnects gets 20 seconds to reconnect before a forfeit loss; a player who has already finished all 10 questions cannot forfeit by disconnecting. If both unfinished players stay disconnected, the battle is abandoned without rating changes.
- Private invites: when random matchmaking finds nobody (or directly from the battle screen), a signed-in player can create a private invite with an 8-character code and shareable link (`/battles?invite=CODE`). Invites last 30 minutes and accept one guest; when the guest opens the link (signing in first if needed), the same 10-question battle is created and both players connect.
- The server never trusts client clocks, timers, or grading.

**Accounts**

- Battles require an account. Quick, exams, review, and local study progress remain usable without an account.
- Accounts support email + password (PBKDF2-SHA-256 hashing, never plaintext) and Google OAuth ("Continuar com Google") when configured.
- Google OAuth configuration uses `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and optionally `APP_ORIGIN` (falls back to the request origin). The authorized redirect URI is `${appOrigin}/api/auth/google/callback`.
- Sessions are random 256-bit tokens stored as SHA-256 hashes in D1 and sent as `HttpOnly`, `SameSite=Lax` cookies (`Secure` on HTTPS), valid for 30 days.
- The `/account` page handles sign-in, registration, Google sign-in, profile display, and logout. Auth endpoints: `GET /api/auth/me`, `GET /api/auth/config`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/google/start`, `GET /api/auth/google/callback`.
- Battle endpoints and WebSocket upgrades authenticate from the session cookie. No guest battle tokens are used.

**Ratings (Chess.com-style Glicko-2)**

- Use Glicko-2 per account: rating `r`, rating deviation `RD`, and volatility `σ`, updated server-side in D1 after each completed battle. Only the integer rating is shown in the UI.
- New players start near 1200 with a high RD (provisional), mirroring Chess.com's provisional phase: a provisional badge is shown and rating changes are larger until at least ~10 rated games and RD drops below 100.
- Rated games update rating, RD, and volatility together from the Glicko-2 formula rather than a fixed K-factor. Rating floors, inactivity RD inflation, and separate pools per time control can follow Chess.com's conventions and be tuned later.
- Matchmaking pairs players with nearby ratings (wider bands for provisional players) and widens the search window over wait time. A player can have only one active battle or queue entry.
- Ratings update only after completed, server-validated battles; forfeits follow the same rating update rules. Abandoned/unstarted battles are unrated.

**Architecture**

- One Cloudflare Durable Object per battle room owns match state, WebSockets, per-player timers, question sequencing, grading, and reconnection handling.
- A Matchmaker Durable Object owns the queue, rating-band widening, match creation, rate limiting, and matched-pair bookkeeping; D1 stores users, sessions, ratings, and finished battle history.
- The Worker handles auth, REST endpoints, and Durable Object routing. For local development the Node server implements the same API with in-memory stores and a WebSocket hub.
- Keep Durable Objects and WebSocket usage within Cloudflare free-tier limits; if the mode exceeds them, cap concurrency or defer it until a paid plan is justified.

**UI**

- Entry points: "Jogar 1v1" on Quick and "Batalhas" in the navigation; signed-out visitors see an account gate linking to `/account`.
- `/account`: email/password sign-in and registration forms, optional Google button when configured, profile card, and logout.
- Battle screen: scoreboard (own correct answers and progress vs opponent answered count), one question card at a time with a 30-second timer, immediate acknowledgement, waiting state after finishing, disconnect/grace notices, and forfeit confirmation.
- Private invite screen: large invite code, copyable link, WhatsApp share action, expiry countdown, waiting state, and cancel; queued players see an invite option after ~8 seconds without a match.
- Result screen: win/loss/draw, rating before/after with Glicko-2 delta, provisional status, and a full 10-question review showing both players' outcomes, official answers, explanations, and source links.
- Battle history and rating display on `/battles` and the Progress screen.

**Data records**

- **User/Player:** account identity (email, display name, optional avatar, password hash/salt or Google subject), Glicko-2 rating `r`, rating deviation `RD`, volatility `σ`, rated games, wins/losses/draws, provisional status, timestamps.
- **Session:** token hash, user id, created/expiry timestamps.
- **Battle:** format, 10 question copies/review, user references, scores, winner, rating deltas, reason, timestamps.
- **Queue/matched entry:** user reference, rating, enqueue/match timestamps (Durable Object storage, TTL-bounded).

## 9. PWA and offline behavior

- Web app manifest and installable icons
- Standalone display mode
- Service worker caching the application shell
- Downloadable exam and Quick packs
- Offline access to questions, answers, solutions, criteria, and assets
- Offline answering, grading, explanations, and progress persistence
- Clear offline and update-available indicators
- Safe-area support and touch-friendly navigation
- Reduced-motion support and keyboard-accessible alternatives
- Horizontally scrollable equations and zoomable figures

## 10. Implementation phases

### Phase 1 — Foundation

- [ ] Scaffold React, TypeScript, Vite, Hono, and the Cloudflare Worker.
- [ ] Configure local/development D1 and R2 bindings and migrations.
- [ ] Define shared schemas for exams, content blocks, answers, criteria, rubric steps, scoring rules, and overrides.
- [ ] Implement an official-source manifest with document metadata and checksums.
- [ ] Set up unit, integration, and end-to-end test tooling.

**Exit:** The application shell and API build and run locally, and schema tests pass.

### Phase 2 — Prove one exam end to end

- [ ] Retrieve one representative exam/criteria pair with working network access.
- [ ] Build the local PDF.js extraction and asset-cropping workflow.
- [ ] Produce the first structured exam and criteria extraction with OpenCode.
- [ ] Implement deterministic validation and scoring, including optional-item rules.
- [ ] Resolve discrepancies through reviewed overrides.
- [ ] Manually verify a golden fixture covering mathematics, subitems, figures, solutions, and rubrics.

**Exit:** One complete exam is faithfully represented, its answers are criteria-backed, and its scoring totals 200.

### Phase 3 — Exam experience

- [ ] Build the exam catalogue, filters, and detail view.
- [ ] Build the digital exam and single-question practice interfaces.
- [ ] Add multiple-choice grading, deterministic short-answer grading, and rubric-guided self-assessment.
- [ ] Add full-exam scoring using the validated scoring rules.
- [ ] Verify mathematics and figure rendering on narrow mobile viewports.
- [ ] Seed and serve the representative exam from D1 and R2.

**Exit:** A student can complete, score, and review the representative exam in the browser.

### Phase 4 — Complete and validate the initial corpus

- [ ] Retrieve the remaining 2024–2026 first- and second-phase pairs.
- [ ] Process each exam and its definitive criteria through the content pipeline.
- [ ] Add golden tests for each exam and representative item types.
- [ ] Confirm every expected item is present and linked to an answer or rubric.
- [ ] Confirm each exam's scoring rules produce the correct attainable total.
- [ ] Publish only exams that pass validation.

**Exit:** All six initial exams are available with complete criteria-backed answers and passing validation.

### Phase 5 — Quick and progression

- [ ] Classify official items for Quick eligibility without rewriting questions.
- [ ] Generate, source-link, and validate grounded explanations for eligible items.
- [ ] Build the Quick card feed with swipe and button navigation.
- [ ] Add immediate feedback, explanations, source links, saving, and review flags.
- [ ] Implement rule-based feed selection.
- [ ] Implement XP, daily goals, streaks, topic mastery, and spaced review.
- [ ] Add the Review and Progress screens.

**Exit:** Quick works entirely with eligible official questions, and progress persists locally across reloads.

### Phase 6 — Offline PWA

- [ ] Add the manifest, icons, service worker, and update handling.
- [ ] Implement downloadable exam and Quick packs with asset caching.
- [ ] Ensure answering, review, and progress work in airplane mode.
- [ ] Add offline/update indicators and accessibility alternatives for gestures.
- [ ] Verify installation and use on Android and iOS browsers.

**Exit:** A downloaded pack works offline and all progress survives restarts.

### Phase 7 — Corpus assessment, QA, and deployment

- [ ] Assess whether the initial Quick pool is large enough for a useful feed.
- [ ] If needed, add earlier official first-/second-phase exams one year at a time.
- [ ] Run the full automated test suite.
- [ ] Manually review a sample of Quick questions and explanations against official sources.
- [ ] Deploy a preview to Cloudflare and verify D1, R2, and Worker behavior.
- [ ] Confirm resource usage is within expected free-tier limits.
- [ ] Review official-content attribution and reuse terms before any commercial launch.

**Exit:** Acceptance criteria below are met and the preview is usable on mobile and desktop.

### Phase 8 — Quick battles, accounts, and ratings (post-MVP)

- [x] Add accounts (email/password + Google OAuth configuration), sessions, and auth UI; require sign-in for battles while keeping local study features account-free.
- [x] Extend the data model and migrations with users, sessions, ratings, battle records, and queue/metadata storage.
- [x] Add the Worker/Node auth endpoints and authenticated battle endpoints for queueing, WebSocket upgrades, and history.
- [x] Implement Durable Objects for matchmaking and battle rooms with server-authoritative per-question timers, own-rhythm progress, grading, and reconnection/forfeit handling.
- [x] Implement the 10-question own-rhythm format with a 30-second cap per question, immediate acknowledgements, and final comparison of correct answers.
- [x] Implement Chess.com-style Glicko-2 ratings (rating, RD, volatility, provisional phase, floors, inactivity handling) and bounded-width rating matchmaking.
- [x] Build the account page, battle gate, battle UI (queue, question screen, waiting/opponent states, result review), and rating/history displays.
- [x] Add abuse controls: rate limits, one active battle per player, password hashing, hashed session tokens, OAuth state checks, and answer-key isolation.
- [x] Verify offline Quick, XP, streaks, and review remain unaffected when signed out or offline.
- [x] Test accounts, auth cookies, profile/logout flows, timeouts, disconnects, reconnects, simultaneous independent progress, ties, forfeits, and Glicko-2 updates.
- [ ] Confirm Durable Object and WebSocket usage fits Cloudflare free-tier limits, or document a concurrency cap.
- [x] Add topic filtering to Quick with counts and `?tema=` links.
- [x] Expand official corpus back to 2020 (2020–2026, 14 exam packs, 76 Quick items) with official scoring rules per year.
- [x] Add private invite battles (create/poll/join/cancel, copy link, WhatsApp share, queue fallback) with end-to-end coverage.
- [x] Run the full test suite, including end-to-end signed-in battles with two simulated clients.

## 11. Acceptance criteria

- All six initial exams have complete question/criteria coverage and no known structural or answer-linking errors.
- Every exam's scoring logic computes the correct 200-point total.
- No published answer is invented or unsupported by official criteria.
- Quick contains only unchanged, official, self-contained, deterministically gradable questions.
- Every Quick explanation agrees with the official answer/criteria and links to its source.
- Downloaded exams and Quick packs work in airplane mode.
- Attempts, mistakes, XP, streaks, and mastery survive application restarts.
- The PWA installs and behaves correctly on Android and iOS.
- Mathematics and figures are readable and usable at narrow mobile widths.
- Build, unit, integration, and end-to-end tests pass.
- Production resource usage fits within the expected Cloudflare free-tier limits.
- (Post-MVP) Two signed-in players complete a 10-question own-rhythm Quick battle against each other, both see the same official questions, and Glicko-2 ratings update from server-validated results.
- (Post-MVP) Auth sessions persist across reloads, logout/login restores the same rating and history, and a player who disconnects or forfeits is handled consistently while the offline Quick feed remains fully usable without battle connectivity.

## 12. Risks and constraints

- **Network and archive access:** Network access is available. The provided archive bucket (`https://arquivo-provas.s3.eu-west-1.amazonaws.com/`) serves the indexed official PDFs directly at `archiveBaseUrl + archiveKey`, including 2024/2025 Matemática A 635, so the remaining corpus can be retrieved there. Those four pairs still need extraction and validation before publication.
- **Quick pool size:** Restricting Quick to official self-contained questions may produce a small initial feed. Expand the official archive backwards if needed; do not generate replacement questions.
- **AI cost:** OpenCode runs locally, but model inference may use a paid provider. The actual cost depends on the configured provider. A fully local model requires separate selection and quality validation.
- **Extraction accuracy:** PDF text extraction can lose mathematics, tables, and reading order. Use rendered page images, source references, deterministic validation, golden fixtures, and overrides.
- **Content reuse:** Official documents are publicly available, but public availability does not automatically grant unrestricted commercial reuse. Preserve attribution and verify terms before monetization.
- **Battles and ratings:** Online battles add server state, matchmaking latency, disconnects, cheating, smurfing, and empty-queue cold-start problems. Keep the mode optional, server-authoritative, bounded by Cloudflare free-tier Durable Object/WebSocket limits, and fully decoupled from offline Quick progress. Tune Glicko-2 parameters carefully so provisional ratings are not too volatile and settled ratings do not stagnate.
- **Accounts and OAuth:** Email/password requires careful password/session handling. Google OAuth needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and a registered redirect URI, plus network access in production; if unset, the UI falls back to email/password. Protect sessions with HttpOnly/SameSite/Secure cookies and validate OAuth state.
- **Timed questions:** Per-player timers depend on server ticks/alarms; verify Durable Object alarms and WebSocket reconnects under real network conditions before launch.

## 13. Out of scope until later milestones

- Cloud synchronization of study progress and cross-device study data (accounts cover battles only)
- Subscriptions, payments, and advertising
- AI tutoring and production AI grading
- User uploads and content administration
- Other subjects
- Global leaderboards and leagues beyond the Glicko-2 rating (Quick battles themselves are defined in Phase 8)
- Capacitor or native app-store releases
- Native Google/Apple mobile SDK sign-in (Google OAuth in the browser is supported)
