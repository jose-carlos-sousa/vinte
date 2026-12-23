# Vinte feed redesign

## Why
Teenagers know TikTok and Reels. Vinte should feel that intuitive, fast and rewarding so they practise more.

## Goals
- Quick: full-screen vertical feed; one tap answers multiple choice; instant green/red and vibration.
- Correct answers pay off: XP burst, combo counter ("3 seguidas"), confetti every 5 in a row and on reaching the daily goal. Sound off by default.
- "Porquê?" opens as a bottom sheet; swipe (or "Seguinte") for the next question.
- Quick top bar: streak, daily XP bar, "Temas" (sheet with topics and offline download).
- Bottom bar: Quick, Exames, Batalhas, Perfil. Perfil holds Rever, Progresso, account and the sound switch.
- **One design everywhere** (explicit requirement): every screen uses the same dark navy background, blue and lime, type, buttons, cards and sheets as Quick. All colours come from one token file.
- Shorter text on every page.

## Non-goals
No change to content, grading, XP rules, accounts, battle rules or the API. No light theme. Exam and test screens keep their two-step "Verificar resposta".

## Anti-goals
Rewards that fire on wrong answers; motion that delays the next question; ignoring reduced motion.

## Approaches
1. Restyle Quick only. Cheapest, but leaves two looks. Rejected.
2. One token file, every stylesheet moved onto it, Quick interaction rebuilt. **Picked**: consistent, keeps existing markup and tests.
3. Rewrite all screens with a new component library. Most uniform, but large and risky for no extra user value.
