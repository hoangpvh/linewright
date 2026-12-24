# Decisions

Each entry says what was chosen, why, and what it costs. Limits and prices were read in the official documentation on 24 December 2026.

## 1. One Next.js server and one PostgreSQL database

A workshop system has few users and strict rules. A single deployable unit keeps every rule in one transaction. There is no queue, cache or second service to keep in step.

It ships as a plain Docker image and uses nothing from a specific host. Many factories do not let production data leave the building, and the same image runs on a server inside the plant.

_Cost:_ one instance means a few seconds of downtime per deploy. Stations queue scans through that.

## 2. Hosting: a long-running container, not serverless functions

Live boards hold a connection open for hours. On Vercel's Hobby plan a function may run 300 seconds and the monthly allowance is 360 GB-hours of memory, which one board left open on a wall uses up in about a week at 2 GB. A long-running process holds hundreds of idle streams for nothing.

Fly.io was chosen for its Singapore region, health-checked deploys and small always-on machines. Render's free service sleeps after 15 minutes and its documentation says not to use it for production.

_Cost:_ about $5 a month instead of $0.

## 3. PostgreSQL on Neon

Ordinary PostgreSQL 18, so the app is not tied to Neon. A free project includes 1 GB and 100 compute hours, and there can be separate projects for staging and production. Supabase's free plan allows two projects per account and pauses them after a week without use.

_Cost:_ the free plan sleeps after five idle minutes, and point-in-time restore reaches back only six hours. Nightly dumps cover the rest.

## 4. Workshops are separated by the database, not only by the code

Every tenant table has a `workspace_id` and row-level security. The app connects as a role that does not own the tables and cannot bypass the policies. Each transaction starts by setting the workspace; without it, queries return nothing.

Foreign keys include the workspace: `(workspace_id, station_id)` points at `(workspace_id, id)`. Even a bug cannot link an order to another workshop's station.

_Cost:_ every query runs inside a transaction, and every table carries one more column.

## 5. Drizzle for queries, SQL for guarantees

The TypeScript schema gives typed queries and generates migrations. Triggers, policies and grants are written as SQL migrations, because that is what they are. Reports are SQL too.

Prisma was the alternative. It hides row locks and `SKIP LOCKED` behind raw queries, and those are central here.

## 6. Realtime: server-sent events fed by LISTEN/NOTIFY

The board only receives. SSE is plain HTTP, reconnects by itself and passes through factory proxies that break WebSockets.

A transaction that changes a line calls `pg_notify`. PostgreSQL delivers it only if the transaction commits, so a board never shows something that was rolled back. The server then recomputes that line once, whatever the number of viewers, and sends the **whole** picture. A viewer that missed ten messages is correct after the next one.

_Cost:_ each update sends a few kilobytes more than a delta would.

## 7. Operators have badges, stations have devices

Nobody types a password in gloves. A tablet is paired with a station once, using a short-lived code, and holds its own token. That token can scan at that station and do nothing else. Operators scan a badge to say who they are.

A badge identifies, it does not authenticate: a colleague's badge can be borrowed, as with a paper signature. Anything that needs authority (repair, release, blocking a lot) needs a login.

## 8. Better Auth for logins

Email and password, verification, reset and sessions stored in our own database, so no user data goes to an identity provider. Roles and workshops are our own tables, because operators without a login do not fit an organisation plugin.

## 9. A frozen copy instead of a version reference

Releasing an order copies its materials and steps into the order. A pointer to "BOM version 3" is safe only if version 3 can never change, and codes, names and stations are referenced from it too. The copy also makes the trace page honest years later. A trigger refuses changes to the copy.

## 10. Scrap is `x (1 + scrap %)`

Two conventions exist. SAP's component scrap adds the percentage to the need: 2 % on 1,000 gives 1,020. The other divides by the yield: 1,000 / 0.98 = 1,021. The first is used because it is what planners in this industry usually see in their ERP.

## 11. Next.js 16, React 19, TypeScript 7, Biome

TypeScript 7 is the native compiler. It has no JavaScript API yet, so ESLint's TypeScript rules would need a second, older compiler. Biome lints and formats without one.

## 12. Colour only for exceptions

The interface is grey and black. Green, amber and red mean pass, wait and stop, and nothing else uses them. This follows the practice for operator displays known as high-performance HMI (ISA-101): if everything is colourful, an alarm is not visible. Every colour is paired with a word or a shape.
