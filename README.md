# Vinte

**Prática gratuita de exames nacionais para todos os estudantes.**

A Vinte existe para que qualquer estudante tenha uma oportunidade justa de chegar ao curso e à universidade que quer. Praticar em qualquer lugar, ao seu passo, com o melhor apoio possível e sem pagar nada. É essa a missão.

App: https://vinte.2409jmsousa.workers.dev

## O que já inclui

- **Quick**: perguntas oficiais de escolha múltipla e resposta curta, com explicações curtas ligadas aos critérios oficiais.
- **Exames nacionais**: 38 provas completas de Matemática A (Prova 635), de 2006 a 2017 e de 2020 a 2026, com enunciados, figuras e critérios definitivos.
- **Pesquisa de perguntas**: procura por enunciado, tema, ano e tipo de resposta, com resultados prontos a praticar.
- **O meu teste**: escolhe perguntas de exames diferentes e cria o teu próprio teste, com pontuação estimada e revisão item a item.
- **Progresso local**: XP, objetivo diário, sequências, domínio por tema, erros para rever e mapa de atividade estilo GitHub.
- **Offline**: app instalável (PWA), exames e Quick guardados no dispositivo.
- **Batalhas 1v1**: duelos de 10 perguntas Quick, cada jogador ao seu ritmo, com classificação Glicko-2.

## Stack

- React, TypeScript e Vite
- Cloudflare Workers, Static Assets, D1 e Durable Objects
- Hono API
- KaTeX, Lucide, IndexedDB
- Vitest e Playwright

## Desenvolvimento

```bash
npm install
npm run dev
```

App local em `http://localhost:5173`. API local em `http://localhost:8787`.

```bash
npm run typecheck
npm test
npm run test:e2e
npm run content:validate
```

## Conteúdo

O conteúdo é construído a partir de documentos oficiais do IAVE e do arquivo EduQA. As provas e os critérios são validados de forma determinística com `npm run content:validate`. A aplicação publicada não usa IA para gerar perguntas nem para avaliar respostas.

Comandos úteis:

```bash
npm run content:validate
npm run content:seed
npm run db:migrate:remote
npm run db:seed:remote
```

## Deploy

O deploy usa Cloudflare D1, Worker e Durable Objects, sem R2. Os passos completos e a configuração do login com Google estão em [DEPLOYMENT.md](DEPLOYMENT.md).

```bash
npm run deploy
```

## Estrutura

- `src/`: app React
- `shared/`: tipos, esquema, pontuação, API e pesquisa
- `server/`: API local em Node
- `worker/`: Worker Cloudflare, D1 e Durable Objects
- `content/`: exames validados e assets gerados
- `scripts/`: extração, validação, seed e build do service worker

## Missão

Qualquer estudante, em qualquer lugar, deve conseguir praticar com material oficial e apoio de qualidade a custo zero. A Vinte é construída para reduzir barreiras, não para as criar.
