# Plan

Linewright is a small manufacturing execution system (MES) for a workshop that assembles electronics. It answers four questions a shop floor asks all day:

1. What should we build next, with which parts and in which order of stations?
2. Did this unit really go through every station, in order, and pass?
3. Which units contain this bad lot of material?
4. Are we on pace right now, and if not, where is it stuck?

"Linewright" is a working name. It is defined once, in `src/config/product.ts`.

## Who uses it

| Role                | Where                     | Does                                                          |
| ------------------- | ------------------------- | ------------------------------------------------------------- |
| Admin               | Office desktop            | People, badges, stations, shifts, audit log, export, deletion |
| Planner             | Office desktop            | Products, bills of materials, routings, work orders, labels   |
| Line leader         | Tablet on the floor       | Repair decisions, blocked lots, scans that need attention     |
| Operator            | Tablet fixed to a station | Scans a badge, then scans units. No email or password         |
| Anyone walking past | Wall screen               | Reads the live board                                          |

## Version 1

**Set up.** Lines, stations, shifts, materials, products, multi-level bill of materials with scrap and rounding, routing with the stations allowed for each step, defect codes, people with badges.

**Build.** Work orders freeze their bill of materials and routing on release. Release creates one serial number per unit and printable labels (QR or Code 128). Each station runs one order at a time and changes over explicitly.

**Scan.** USB scanner, phone or tablet camera, or typed. The server refuses skipped steps, repeats, units from another order, units in repair, missing material and blocked lots, and says what to do instead.

**Quality.** Defects send a unit to the repair bench. A line leader returns it to a step or scraps it, up to a rework limit per product.

**Trace.** Serial number to full history. Material lot to every unit that used it, with CSV export.

**Live board.** Output against plan, first pass yield, defects by type, units waiting at each station, stalled stations.

**Network loss.** Stations keep scanning offline. Scans arrive later exactly once and in order, across stations.

**Around it.** English and Vietnamese, demo workspaces, audit log, data export, account and workspace deletion.

### Left out, on purpose

| Not in version 1                                                         | Why                                                                                          |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Stock levels, purchasing, costing                                        | That is ERP or warehouse software. Lots here exist for traceability                          |
| Machine connections (PLC, MQTT, SMT placement logs)                      | Needs real equipment to test against. The scan intake table is where such events would enter |
| Panels with several boards, and boards built into other serialised units | Changes the unit model. One label is one unit in version 1                                   |
| Stocked subassemblies                                                    | Subassemblies are exploded through to their materials ("phantom")                            |
| Electronic work instructions, SPC charts, OEE                            | Each is a product of its own. OEE without machine data would be a guess                      |
| Undo at a station                                                        | An operator cannot erase history. A line leader sends the unit to repair instead             |
| Billing                                                                  | Nothing is sold                                                                              |

## Architecture

```
 Station tablet (browser)            Office browser          Wall screen
 scan -> IndexedDB queue             server-rendered pages   board
        |  POST /t/:id/api/events          |                   |  SSE
        v                                  v                   v
 +--------------------- one Next.js server (Node, Docker) -----------------+
 |  domain/    pure rules: BOM maths, scan decisions, shifts, yield        |
 |  server/    transactions, row locks, permissions, audit                 |
 |  realtime   one LISTEN connection -> recompute line -> all viewers      |
 +------------------------------------|------------------------------------+
                                      v
                 PostgreSQL 18: row-level security per workspace,
                 immutable released orders, NOTIFY on commit
```

### Data model

- **Who:** `workspace`, `member` (optionally linked to a login), `invite`, `terminal`, `pairing_code`
- **Master data:** `shift`, `line`, `station`, `item`, `bom` + `bom_line`, `routing` + `routing_step` + allowed stations + traced materials, `defect_code`, `lot`
- **Orders:** `work_order`, with its frozen copy in `work_order_material`, `work_order_step`, `work_order_step_station`
- **Execution:** `unit` (current state), `unit_event` (append-only ledger of what happened), `unit_material` (genealogy), `defect`
- **Intake:** `scan_event` keeps every scan a station sent, accepted or not, with its sequence number and answer
- **Trust:** `audit_log` (append-only)

Counts are never stored. They are derived from `unit` and `unit_event`, so there is no counter to corrupt.

### Rules worth knowing

**Material need.** `need = order qty x qty per x (1 + scrap %)`, multiplied down every level, summed per material over all branches, and rounded up **once** at the end to the material's rounding step. Rounding at each level would order too much. Arithmetic is exact (big integers), not floating point.

**First pass yield.** Of the units that finished in the window (completed or scrapped), the share that never had a defect. Per step: of first attempts at that step, the share that passed.

**Expected output now.** Shift target x elapsed working time / total working time. The break does not count. Shifts may cross midnight and use the workshop's time zone.

**Stalled.** Units are waiting, the shift is running, it is not break time, and nothing was accepted for longer than the line's limit. A station with nothing waiting is _starved_, not stalled: the problem is upstream.

**Which clock.** Metrics use the time of the scan at the station, corrected for the tablet's clock error, not the time it reached the server. A scan made before the shift ended counts for that shift even if the network returned later.

### Offline scanning

1. Every scan is written to IndexedDB before anything else, with a unique id and the terminal's next sequence number. Online and offline use the same path.
2. One sender per terminal posts the head of the queue and retries until it is answered.
3. The server locks the terminal row. A known id returns the stored answer. Otherwise only `last_seq + 1` is accepted. The effect and the answer commit in the same transaction. At-least-once delivery plus this check gives exactly-once effects.
4. If two stations were offline and the later one reconnects first, its scan looks like a skipped step. Scans made offline are then **held**, not refused, and are applied as soon as the missing one arrives.
5. A scan refused after reconnecting is shown at the station and in the office until someone handles it.

## Phases

| #   | Phase                                                         | Done when                                                                                |
| --- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1   | Foundation: strict TypeScript, migrations, tenancy, roles, CI | A test proves one workshop cannot read or write another's rows                           |
| 2   | Master data                                                   | A product with a multi-level BOM and a routing can be set up by hand                     |
| 3   | Execution                                                     | An order is released, labelled and scanned to the end                                    |
| 4   | Quality and traceability                                      | Serial and lot lookups match what was scanned                                            |
| 5   | Live board                                                    | A scan shows on the board within a second                                                |
| 6   | Resilience                                                    | Chaos test passes: lost requests, lost answers, duplicates, reordering, several stations |
| 7   | Operations                                                    | Staging and production, error tracking, restore test, rate limits, health checks         |
| 8   | Trust and launch                                              | Checklist below                                                                          |

## Risks

| Risk                                                                   | Answer                                                                                                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Two stations scan the same unit at once                                | Row lock on the unit; the loser gets "already done" with time and station. Tested with parallel transactions                                           |
| A tablet loses its storage                                             | It asks the server for its last sequence number. Unsent scans on that tablet are lost; the unit is still where the server says, so it is scanned again |
| Vietnamese keyboard (Telex) garbles USB scanner input: `W` becomes `Ư` | The terminal reads physical key codes, not typed characters                                                                                            |
| Camera scanning differs between browsers                               | One WebAssembly decoder, served from our own origin, everywhere                                                                                        |
| A free database plan sleeps when idle                                  | First request after a quiet period takes about a second longer. The database listener is released when nobody watches a board                          |
| One app instance                                                       | A deploy or crash means seconds of downtime. Stations queue through it, which is the same path as a network loss                                       |
| Demo workspaces fill the database                                      | Each is deleted after 24 hours and creation is rate limited                                                                                            |

## Running costs

Checked on 24 December 2026 in the official price lists. USD, before tax.

| Part                   | Plan                                                                                           | Monthly                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| App server             | Fly.io, one always-on 512 MB machine in Singapore, plus a staging machine that stops when idle | About $5. The Free plan covers the first $5 of usage and needs a card; above that the whole month is billed |
| Database               | Neon Free, separate projects for staging and production                                        | $0 up to 1 GB and 100 compute hours per project                                                             |
| Email                  | Resend Free, 100 a day                                                                         | $0                                                                                                          |
| Error tracking         | Sentry Developer, 5,000 errors                                                                 | $0                                                                                                          |
| CI and nightly backups | GitHub Actions                                                                                 | $0 for a public repository                                                                                  |
| Domain                 | A subdomain of a domain the owner already has                                                  | $0                                                                                                          |

**Total: $0 to $6.**

## What "production" means

Status: `[x]` verified, `[ ]` open. How each item was checked is in [VERIFICATION.md](VERIFICATION.md).

### Product

- [ ] A stranger can sign up, set up a product and a line, release an order, scan units to the end, trace one and watch the live board, on the live address
- [ ] Every screen has finished loading, empty, error and success states
- [ ] Every screen is complete in English and Vietnamese
- [ ] Every screen works with the keyboard and has no serious accessibility findings
- [ ] Demo workspaces are labelled, isolated and deleted after 24 hours

### Correctness

- [ ] Skipped, repeated and wrong-order scans are refused with a clear message
- [ ] Released orders cannot change
- [ ] Concurrent stations never corrupt counts
- [ ] Offline scans arrive exactly once and in order
- [ ] One workshop cannot reach another's data

### Operations

- [ ] Staging and production are separate, with separate databases and secrets
- [ ] Errors are reported with release and environment
- [ ] Nightly encrypted backup, and a restore that was actually run
- [ ] Rate limits on sign-in, sign-up, demo creation, pairing and scanning
- [ ] Audit log covers every administrative change
- [ ] Health check used by the host
- [ ] CI runs type check, lint, unit, integration and end-to-end tests

### Trust

- [ ] Privacy policy and terms, reviewed by the owner
- [ ] Data export, workspace deletion and account deletion work
- [ ] README with architecture and screenshots
