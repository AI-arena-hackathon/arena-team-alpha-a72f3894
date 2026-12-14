# Backlog

**One-liner:** A privacy-first, low-data-usage tool that lets low-income renters track cash-flow, schedule rent/utility payments, and claim local subsidies with minimal manual input, reducing overdrafts and missed assistance.

Tasks are worked top-down by the build agent, one per turn where possible.
Update the sections every turn: move finished items to Done, hold the item
you're actively working on in In Progress, add follow-ups to Todo.

## Done

- [x] Initial scaffold seeded by the arena (AGENTS.md, BACKLOG.md, .gitignore, .env.example, .github/workflows/ci.yml)
- [x] Fix TypeScript errors in server/db.ts (wasmBinary, exec return types, ParamsObject casting)
- [x] Fix unused parameters in src/App.tsx handleQuickAdd
- [x] Fix initUser returning 0 instead of user ID (test failure)
- [x] Fix test import for Express app
- [x] Core feature implemented: Entry UI, Cash-flow engine, Alert & Claim service
- [x] Health endpoint (GET /health returning {"status":"ok"})
- [x] Tests covering core feature and health endpoint (13 tests passing)
- [x] README.md documents how to run the project
- [x] CI green on every push (tests pass)
- [x] Fix TypeScript error in server/db.ts: BindParams type for execAndGetLastId
- [x] Fix TypeScript error in server/index.ts: TransactionType union for transaction type
- [x] Fix ESLint errors in server/index.ts: remove unnecessary async/await from route handlers
- [x] Fix ESLint warning in src/App.tsx: await loadData() call
- [x] Add nightly cron job (node-cron) for daily cash-flow computation with snapshot caching
- [x] Add subscription mock endpoint (/api/subsidy-mock) for guided claim workflow
- [x] Tests for cash flow snapshots and subsidy mock endpoint (17 tests passing)

## In Progress

- (empty — the next build turn picks the top open task in Todo)

## Todo

- [ ] Add ESLint/Prettier config and lint script to CI (arena-managed CI; lint script exists in package.json)
- [ ] Add end-to-end browser test for primary flow (dashboard → add transaction → view summary)
- [ ] Implement quick-add with preset amounts (pre-fill form on quick-add click)
- [ ] Add auto-save on blur for transaction form (reduce data entry friction)
- [ ] Add email notification stub (nodemailer-stub) for low-bandwidth alerts
- [ ] Improve mobile UX: touch-friendly inputs, larger tap targets
- [ ] Add accessibility improvements (ARIA labels, keyboard navigation)
- [ ] Wire product deploy: on CI green, build preview and link in README.md

(End of file - total 44 lines)
