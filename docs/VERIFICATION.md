# Verification

What was checked, how, and what is still open. "Test" means an automated test in this repository that runs on every push. Dates are from 2026.

**Status: not in production yet.** Everything below was checked on a development computer, against the production build. The items that need the hosted environments are marked open.

## Product

| Item | Status | How |
| --- | --- | --- |
| A stranger can go from sign-up to trace | Works locally; **open** on the live address | Test [`stranger.spec.ts`](../tests/e2e/stranger.spec.ts): sign-up, link in the mail, line, stations, product, routing, lot, badge, order, two paired tablets, scans, a defect, repair, the board without a reload, trace |
| Loading, empty, error and success states | Verified | Looked at in screenshots of every screen; empty and missing pages are part of [`screens.spec.ts`](../tests/e2e/screens.spec.ts) |
| Complete in English and Vietnamese | Verified | Test [`messages.test.ts`](../tests/unit/messages.test.ts): the same texts with the same variables in both languages. `screens.spec.ts` opens every screen in both |
| Accessibility | Verified for automatic rules | `screens.spec.ts`: axe with WCAG 2.2 A and AA finds nothing on any screen in both languages, no screen is wider than a 390 px phone. Not tested with a screen reader or by users |
| Keyboard | Verified | Test [`keyboard.spec.ts`](../tests/e2e/keyboard.spec.ts) |
| Demo workshops are labelled, isolated and deleted | Verified | Integration tests on expiry and isolation |
| Printing | Verified on screen and as PDF | 500 labels gave 500 roll labels or 21 A4 sheets. A second, unrelated barcode reader decoded all 500 at 203 dpi, the resolution of a common label printer, as QR and as Code 128. Test [`print.spec.ts`](../tests/e2e/print.spec.ts). Not tested on a real label printer |
| Scanners | Verified with simulated input | USB scanner as key presses, camera as a filmed QR code ([`camera.spec.ts`](../tests/e2e/camera.spec.ts)). Not tested with a physical scanner or on an iPad |

## Correctness

| Item | Status | How |
| --- | --- | --- |
| Skipped, repeated and wrong-order scans are refused | Verified | [`scanning.test.ts`](../tests/integration/scanning.test.ts), [`scan.test.ts`](../tests/unit/scan.test.ts) |
| Released orders cannot change | Verified | Integration test that tries it with direct SQL |
| Two stations at once never corrupt counts | Verified | Integration test with parallel transactions on the same unit |
| Offline scans arrive exactly once and in order | Verified | Four chaos runs with fixed seeds: several stations, lost requests, lost answers, repeats and reordering, compared with what the simulated floor did. [`offline.spec.ts`](../tests/e2e/offline.spec.ts) does it in a browser, including a restart of the tablet without a network and a server that answers late |
| Station and server agree again after either lost data | Verified | Integration tests: tablet storage wiped; server restored from an older backup |
| One workshop cannot reach another | Verified | [`tenancy.test.ts`](../tests/integration/tenancy.test.ts), also that every tenant table has a policy |

## Operations

| Item | Status | How |
| --- | --- | --- |
| Separate staging and production | **Open** | Configured, not created |
| Errors are reported with release and environment | Verified against a local stand-in; **open** with the real service | A server error and a browser error were provoked. Both reports carried release and environment. An invitation token, a reset token and a query string did not appear in them |
| Backup and restore | Verified locally; **open** as a nightly job | A dump of the development database (34 tables, 48,587 rows) was restored into an empty one and every row was equal. A manifest that did not match was reported, and a database with tables was refused. A backup encrypted with age was decrypted to identical files, and another key could not open it |
| Rate limits | Verified | `scripts/smoke.ts` guesses passwords until it is stopped. Limits also on sign-up, reset, demo, pairing, invitations, scans, live boards and exports |
| Audit log | Verified | Every function that changes data was compared with the log entries it writes. Scans have their own history. Deleting a workshop deletes its log too |
| Health checks | Verified | With an unreachable database `/api/health` answers 200 and `/api/ready` 503 |
| Container | Verified | Built and run locally as an ordinary user, `scripts/smoke.ts` passed. 86 to 116 MB of the 512 MB it will get |
| Database without a superuser, as at the host | Verified | All migrations and all integration tests ran on a PostgreSQL whose owner has the rights that Neon gives |
| CI | **Open** | Written and checked with actionlint; needs the GitHub repository to run |

## Trust

| Item | Status | How |
| --- | --- | --- |
| Privacy policy and terms | **Open** | Drafts in both languages, waiting for the owner's review |
| Export, workshop deletion, account deletion | Verified | [`people.spec.ts`](../tests/e2e/people.spec.ts) and integration tests: every table is exported, without secrets; deleting removes everything, and production history keeps no name |
| README with architecture and screenshots | Done | |

## Found and fixed by these checks

- A tablet waited behind its own scans to read its state; under load the requests piled up.
- Two events with the same scan time could appear in the wrong order.
- A disconnected wall screen kept receiving figures until it was reloaded.
- When the server answered after more than 2.5 seconds, the station cleared its message instead of showing the result.
- Printing labels added an empty page at the end.
- A failed query could write an email address into the log.
