# Decisions

Each entry says what was chosen, why, and what it costs. Limits and prices were read in the official documentation on 24 December 2026.

## 1. One Next.js server and one PostgreSQL database

A workshop system has few users and strict rules. A single deployable unit keeps every rule in one transaction. There is no queue, cache or second service to keep in step.

It also ships as a plain Docker image. Many factories do not let production data leave the building, and the image runs on a server inside the plant. CI builds it on every push.

_Cost:_ a report that takes long competes with the scans for the same database.

## 2. Hosting on Vercel, with limits of its own

The public address is a portfolio project that has to cost nothing. Vercel's Hobby plan is free for personal, non-commercial use, has a region in Singapore and needs no server to look after. A container that runs all the time would cost $4 to $7 a month at Fly.io, DigitalOcean or Render.

Live boards are the difficult part, because they hold a connection open for hours. Vercel ends a function after 300 seconds, bills its 2 GB of memory for as long as a request is open, and can pause the **whole account** when the monthly 360 GB-hours are used up. Three things answer that:

- The server says "renew" after 270 seconds. The browser opens the next stream and closes the old one when the new one has delivered, so nobody sees a gap.
- A page that nobody can see closes its stream.
- Streams are counted. One viewer may use 5% of the monthly number per day. Beyond a limit, boards refresh every 30 seconds instead, and say so.

Vercel also suspends a process that answers nobody, so nothing may depend on a timer in the background. The simulated operators of a demo work while a board is open, and the daily clean-up is called by Vercel's scheduler. Both work the same in the Docker image, where the clean-up has a timer.

_Cost:_ about 100 hours of live boards a month. A factory that wants boards on the wall around the clock runs the Docker image, which has no such limit.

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

A transaction that changes a line calls `pg_notify`. PostgreSQL delivers it only if the transaction commits, so a board never shows something that was rolled back. Each server process then recomputes that line once, whatever the number of its viewers, and sends the **whole** picture. A viewer that missed ten messages is correct after the next one.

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

## 13. Exactly once is made of three small parts

Every tutorial says that exactly-once delivery is impossible, and it is. What is possible is delivering at least once and applying once. The tablet repeats a scan until it is answered. The server locks the tablet's row, returns the stored answer for an id it knows, and otherwise accepts only the next number. The effect and the answer commit together.

The number is what keeps the order. If tablet and server disagree about it, because the tablet lost its storage or the server was restored from a backup, the server says which number it expects and the tablet renumbers what it still holds. The ids stay, so nothing counts twice.

## 14. A scan made without a network may wait, a scan made with one may not

If two stations were offline and the later one reconnects first, its unit seems to have skipped a step. For a scan made offline the server cannot know yet, so it holds the scan until the missing one arrives or a line leader decides. For a scan made online the operator is standing there with the unit, so the answer is a clear stop.

A tablet waits 2.5 seconds for an answer. Then it says "Saved here" and lets the operator go on. When the answer comes, it replaces that message.

## 15. Reading must not wait for writing

A station asks for its state often. The first version also noted "last seen" on the tablet's row in the same transaction, and so it waited behind every scan of that tablet. Under load the requests piled up. Now the state is read without a lock, "last seen" is written at most every ten seconds, and a station has one such request open at a time. The integration tests went from 48 to 8 seconds.

## 16. History is ordered by the time of recording, taken from the clock

Events of one unit can carry the same scan time. The tiebreaker is the time of recording. `now()` in PostgreSQL is the start of the transaction, so a transaction that waited for a lock looked older than the one it waited for. The column uses `clock_timestamp()`. The chaos test found this.

## 17. Rate limits are counted in PostgreSQL

Limits in memory are gone after a restart and multiply with every instance. One small table costs one write per limited request, which is nothing at this size.

The same table counts the mails of a day. The mail account allows 100 a day for all products that share it, so production takes at most 20 and staging 10. When they are used up, sign-up, a new confirmation link and a password reset are refused before anything is stored, with a message that says why. Signing in and the demo workshop still work.

## 18. Error reports carry no personal data

Only errors are sent: no traces, no visit counts, no recordings. Invitation and password links are secrets, so they are cut out of addresses. A failed query normally carries the values it ran with, such as an email address; those are removed before the error is logged or sent.

Address, environment and release of the error service are read when the server starts, so staging and production run the same code.

## 19. A backup is a backup after it was restored

The nightly job restores its own dump into an empty database and compares a hash of every table with the source. Only then is it encrypted and stored. GitHub Actions does this for nothing, and the copy lies at another company than the database.

_Cost:_ files of a public repository can be downloaded by anyone who is signed in to GitHub, so everything depends on the encryption. Only the public key is in the repository. GitHub pauses schedules after 60 quiet days.

## 20. Two health checks

`/api/health` says that the process works. Docker uses it to restart a container. `/api/ready` also asks the database and names the running release; the release workflow waits for it. If a container host used the second one, a sleeping database would cause restarts that help nobody.

## 21. A lock in front of the whole site

Staging and production ask for one shared name and password before anything is shown (HTTP Basic Auth, checked in `src/proxy.ts`). It decides who may look at the site. Accounts, roles and row-level security still decide who may see what, so nothing depends on the lock.

Paired devices are let through to their own check. A tablet runs for months without anybody who could type a password, and it takes a 401 as "disconnected for good", so the lock would have cut off every station.

_Cost:_ whoever gets the address also needs the login, and it cannot be taken back from one person alone.
