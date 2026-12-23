# Feed redesign Implementation Plan

> **For agentic workers:** execute with superpowers:executing-plans.

**Goal:** One dark, TikTok-like design across the app, with a faster and rewarding Quick.
**Architecture:** `src/styles/tokens.css` is the only place with colour values. Quick keeps its scroll-snap feed; new small components for the sheet and celebrations.
**Tech Stack:** React, TypeScript, plain CSS, Vitest, Playwright.
**Spec:** docs/superpowers/specs/2026-12-23-feed-redesign-design.md

## Global Constraints
- Copy in European Portuguese, sentence case. No new dependencies.
- `prefers-reduced-motion` disables confetti and bursts. Sound off by default.

## Review Focus
- Double tap on options: one attempt recorded.
- Swiping while the "Porquê?" sheet is open: sheet scrolls, feed does not.
- Image options and figures on a 390x844 screen: still readable and scrollable.
- Long answered state: nothing hidden under the top bar or bottom bar.
- Combo after a skip or a wrong answer: skip keeps it, wrong resets it.

### Task 1: One set of colours
- [ ] Test `tests/design-tokens.test.ts`: no `#hex`, `rgb(`, `rgba(` in `src/styles/*.css` except `tokens.css`. Run, expect FAIL.
- [ ] Create `tokens.css` (dark), convert the other stylesheets to `var()`/`color-mix()`, drop `body.quick-immersive` colour overrides. Test passes.
- [ ] Screenshot every route, fix contrast. Commit.

### Task 2: Navigation and Perfil
- [ ] `ProfilePage.tsx` at `/profile` (links to Rever, Progresso, Conta; sound switch); nav = Quick, Exames, Batalhas, Perfil; review badge on Perfil. Shorten page leads.
- [ ] e2e: bottom bar has those four links. Commit.

### Task 3: Rewards logic
- [ ] Test `tests/celebrate.test.ts`: `nextCombo(combo: number, correct: boolean): number`; `celebrationFor({combo, xpBefore, xpAfter, goal}): 'goal' | 'combo' | null` (goal wins; combo on multiples of 5; goal only when crossing it).
- [ ] Implement `src/lib/celebrate.ts`; sound preference and tone in `src/lib/sound.ts`. Commit.

### Task 4: Quick
- [ ] Update e2e: one tap answers; topics and download live in the "Temas" sheet; "Porquê?" opens a dialog.
- [ ] `components/Sheet.tsx` (native `<dialog>`, `{open, title, onClose, children}`), `components/Celebration.tsx`, rebuild the Quick top bar and result bar. Commit.

### Task 5: Verify
- [ ] typecheck, unit tests, build, e2e, screenshots at 390x844 and desktop.
