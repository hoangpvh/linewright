# Linewright

[![CI](https://github.com/hoangpvh/linewright/actions/workflows/ci.yml/badge.svg)](https://github.com/hoangpvh/linewright/actions/workflows/ci.yml)

A small manufacturing execution system (MES) for a workshop that assembles electronics. Planners release work orders, operators scan units through the line on a tablet, and everybody sees on a wall screen whether the line is on pace. When a material lot turns out bad, one search lists every unit that contains it.

It is a personal project. All factory data in it is made up. It runs at https://linewright.hoangworks.io.vn, behind a shared login.

| Live board on a wall screen                                            | Station tablet                                                       |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| ![Live board](public/shots/en/board.webp)                              | ![A station that just accepted a unit](public/shots/en/station.webp) |
| **The same station without network**                                   | **Which units contain this lot?**                                    |
| ![A station that keeps scanning offline](public/shots/en/offline.webp) | ![Trace of a material lot](public/shots/en/lot.webp)                 |

## The interesting problems

**A scan counts exactly once, even when the network does not cooperate.** A tablet writes every scan to IndexedDB first, with an id and a sequence number. The server locks the tablet's row, answers a repeated id with the stored answer, and accepts only the next number. If two stations were offline and the later one reconnects first, its scans are held until the missing ones arrive, instead of being refused as "skipped a step". [`src/terminal/engine.ts`](src/terminal/engine.ts), [`src/server/services`](src/server/services)

A chaos test runs several stations against a real PostgreSQL while it loses requests, loses answers, repeats and reorders them, and then compares the database with what the simulated floor really did. [`tests/integration/chaos.ts`](tests/integration/chaos.ts)

**There is no counter to corrupt.** Output, yield and waiting units are computed from an append-only history of scans. Two stations that scan the same unit at the same moment meet at a row lock; one is accepted and the other is told who was first.

**A released order cannot change.** Release copies the materials and steps into the order. Database triggers refuse later changes, also to direct SQL.

**One workshop cannot read another, even if the code has a bug.** The app connects as a role that is subject to row-level security on every tenant table, and foreign keys include the workshop.

**Material needs are exact.** The bill of materials has levels, scrap and rounding. The maths uses big integers and rounds once at the end, because rounding on every level orders too much. [`src/domain/bom.ts`](src/domain/bom.ts)

**The board never shows something that did not happen.** `pg_notify` is part of the transaction, so a change that rolls back is never announced. Each update is the whole picture, so a screen that missed ten of them is correct after the next.

**Made for a shop floor.** Large targets for gloves, a tone and a word with every colour, USB scanners that keep working with a Vietnamese keyboard switched on, camera scanning, printable labels and badges, English and Vietnamese.

## Architecture

```mermaid
flowchart LR
  station["Station tablet"]
  office["Office browser"]
  services["Server<br/>rules, row locks,<br/>permissions"]
  db[("PostgreSQL 18")]
  realtime["Server<br/>live updates"]
  wall["Wall screen"]
  station -- "scans, in order" --> services
  office --> services
  services --> db
  db -- "NOTIFY<br/>on commit" --> realtime
  realtime -- "SSE" --> wall
```

Both server parts are one Next.js app. It runs on Vercel, or as one container on a server inside the plant. The tablet saves each scan in IndexedDB before it sends it.

| Folder                                 | What is in it                                                                     |
| -------------------------------------- | --------------------------------------------------------------------------------- |
| `src/domain`                           | Rules without a database: material needs, scan decisions, shifts, pace and yield  |
| `src/server`                           | Transactions, row locks, permissions, audit log, rate limits, live updates        |
| `src/terminal`                         | The station: offline queue, scanner and camera input, sounds, screens             |
| `src/office`, `src/board`, `src/print` | Office, wall screen, labels and badges                                            |
| `db/migrations`                        | Tables, policies, triggers and grants                                             |
| `tests`                                | Unit, integration on a real PostgreSQL, and browser tests on the production build |

Built with Next.js 16, React 19, TypeScript, PostgreSQL 18, Drizzle, Better Auth, Tailwind CSS, Vitest and Playwright.

- [Plan](docs/PLAN.md): scope, what was left out and why, data model, risks, costs
- [Decisions](docs/DECISIONS.md): each main choice, its reason and its price
- [Verification](docs/VERIFICATION.md): what was checked, how, and what is still open
- [Operations](docs/OPERATIONS.md): environments, deploying, backups and restoring

## Run it

You need Node.js 24, pnpm and Docker.

```bash
cp .env.example .env
pnpm install
pnpm db:up        # PostgreSQL and a mailbox for local mail
pnpm db:migrate
pnpm dev          # http://localhost:3400
```

Press **Open a demo workshop** on the home page for a workshop with a line that is already running, or sign up and read the confirmation mail at `http://localhost:5645`.

## Test it

```bash
pnpm typecheck && pnpm lint
pnpm test                 # rules, translations
pnpm test:integration     # needs pnpm db:up
pnpm build && pnpm test:e2e
```

## Licence

[MIT](LICENSE). `public/wasm/zxing_reader.wasm` is an unchanged copy from [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), which is built from [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) (Apache 2.0).
