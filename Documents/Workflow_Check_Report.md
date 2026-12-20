# PostAssist LK - whole-workflow check

Run 2026-12-20 04:56 UTC in 14 s on a throw-away local database (the real Atlas database is never used).

**114 passed, 0 failed, 0 skipped** out of 114 steps.

Run it again with `.\check-workflow.ps1` (or `backend\.venv\Scripts\python backend\tools\workflow_check.py`).


## 1. Start-up

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `system` | API health check | ok |
| PASS | `system` | KPI desk health check | ok |
| PASS | `system` | postal directory loaded | 4434 offices in the directory |

## 2. Sign-in for every account

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `admin` | sign in and read own profile | admin at General Post Office, Colombo |
| PASS | `counter1` | sign in and read own profile | counter_officer at Kaduwela Post Office |
| PASS | `counter2` | sign in and read own profile | counter_officer at Malabe Post Office |
| PASS | `hub1` | sign in and read own profile | hub_officer at Central Mail Exchange, Colombo |
| PASS | `hubjaf` | sign in and read own profile | hub_officer at Jaffna Main Post Office |
| PASS | `hub2` | sign in and read own profile | hub_officer at Malabe Post Office |
| PASS | `postman1` | sign in and read own profile | postman at Jaffna Main Post Office |
| PASS | `postman2` | sign in and read own profile | postman at Malabe Post Office |
| PASS | `pm1` | sign in and read own profile | postmaster at Jaffna Main Post Office |
| PASS | `pm2` | sign in and read own profile | postmaster at Malabe Post Office |
| PASS | `hubhok` | sign in and read own profile | hub_officer at Hokandara |
| PASS | `pmhok` | sign in and read own profile | postmaster at Hokandara |
| PASS | `postmanhok` | sign in and read own profile | postman at Hokandara |
| PASS | `anyone` | wrong password is refused | refused with HTTP 401 |
| PASS | `anyone` | no sign-in: protected page refused | refused with HTTP 401 |
| PASS | `anyone` | repeated wrong passwords lock the account for a while | after 5 wrong passwords the account waits 15 minutes, even for the right password |

## 3. Counter registration with the IoT scale - Malabe (counter2)

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `counter2` | read capabilities (OCR, models) | OCR available, address model loaded |
| PASS | `counter2` | start a new letter (draft) | D-382B98E68D |
| PASS | `counter2` | upload envelope photo and read the address (OCR) | photo stored; OCR read: 'S. Kumar\n12 Hospital Road\nJaffna 40000' |
| PASS | `counter2` | split typed address into fields (CRF model) | trained parser: city=Jaffna postcode=40000 |
| PASS | `counter2` | fill sender, recipient and updates | sender, recipient and e-mail updates saved |
| PASS | `counter2` | find the delivery office from the address | RESOLVED -> Jaffna Main Post Office PA-3H2Z |
| PASS | `counter2` | confirm the delivery office (one click, no reason needed) | Jaffna confirmed |
| PASS | `counter2` | choose the next office (suggestion: direct) | suggested and chosen: straight to Jaffna |
| PASS | `counter2` | confirm the checked details | confirmed |
| PASS | `scale` | IoT scale sends a stable reading (device key) | 18.6 g accepted |
| PASS | `counter2` | see the live weight | live: {'reading': {'seq': 742595172, 'boot_id': 'check', 'uptime_ms': 1000, 'captured_at': |
| PASS | `counter2` | use the scale weight for this letter | paired |
| PASS | `counter2` | calculate charge, take payment, register | Rs 130.00 cash; tracking ID PA-DEMO-DYVP55FEQ26 (repeat press gives the same letter) |
| PASS | `counter2` | build the label | label: QR + barcode, final office Jaffna, next office Jaffna (direct) |
| PASS | `counter2` | print, reprint with reason, verify label scan | printed; reprint needs a reason; the printed label scans back correctly |
| PASS | `counter2` | receipt with the sender's tracking link | sender receipt has a private tracking link |

## 4. Counter registration with a manual weight - Kaduwela (counter1)

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `counter1` | register a letter to Hokandara (manual weight, next office CMX) | PA-DEMO-CP5J1JTXBCS: Hokandara resolved, 'Vidyala Junction' kept as a locality; first stop chosen: Central Mail Exchange |
| PASS | `counter1` | wrong postcode is caught, reason required, cancel draft | postcode/town conflict detected; choosing needs a reason; draft cancelled |

## 5. Journey A: Kaduwela -> Central Mail Exchange -> Hokandara -> delivered

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `counter1` | dispatch (one click to the chosen next office) | sent to Central Mail Exchange (reference HR-KC6A-000001); a scanner retry records nothing new |
| PASS | `hub1` | letter shows in 'on the way here' | listed |
| PASS | `hub1` | receive at the Central Mail Exchange | received; handling reference HR-NVG1-000001 (scanning again changes nothing) |
| PASS | `hub1` | dispatch to the suggested next office | next office suggested: Hokandara (send it straight to the delivery office); dispatched (was shown as Hokandara) |
| PASS | `hubhok` | receive at the delivery office | arrived; reserved reference HR-4RKP-000001 now active; no further transfer; not yet delivered |
| PASS | `postmanhok` | out for delivery (no assignment needed: any postman of the office) | accepted |
| PASS | `postmanhok` | delivered without the receiver's signature is refused | refused with HTTP 422 SIGNATURE_REQUIRED |
| PASS | `postmanhok` | delivered with only a name is refused | refused with HTTP 422 SIGNATURE_REQUIRED |
| PASS | `postmanhok` | delivered with the receiver's signature | delivered |
| PASS | `counter1` | full history and route versions are kept | history: accepted -> dispatched -> in_transit -> in_transit -> at_destination_office -> out_for_delivery -> delivered; 1 route version(s) kept |

## 6. Journey B: Malabe -> Jaffna -> failed delivery -> return to sender

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `counter2` | dispatch straight to Jaffna | to Jaffna Main Post Office |
| PASS | `hubjaf` | receive at Jaffna (delivery office) | received, HR-3H2Z-000001 |
| PASS | `postman1` | out for delivery | accepted |
| PASS | `postman1` | failed delivery without a reason is refused | refused with HTTP 422 |
| PASS | `postman1` | failed delivery with a reason | accepted |
| PASS | `pm1` | failed letter is held for collection; early return refused | held for collection until 2026-12-27 (notice N-5FEQ26-1); an early return is refused |
| PASS | `pm1` | start an early return to the sender (with the reason) | return started; it goes back to the sender's delivery office (Malabe), worked out from the sender's address |
| PASS | `hubjaf` | dispatch the return (suggestion: direct to Malabe) | to Malabe Post Office |
| PASS | `hub2` | receive the returned letter at Malabe | received |
| PASS | `pm2` | record 'returned to sender' | accepted |

## 7. Journey C: same office (Malabe) and an office-check review

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `counter2` | register a letter for Malabe itself (IoT scale) | PA-DEMO-NTPAZ12YSJE: no next office needed (Malabe delivers it) |
| PASS | `counter2` | dispatch is not needed at the delivery office | refused with HTTP 409 NO_TRANSFER_REQUIRED |
| PASS | `postman2` | taking it out before hand-over is refused clearly | refused with a clear message: receive it at the delivery office first |
| PASS | `hub2` | hand over for delivery (Receive) | handed over for delivery (reference HR-0D2S-000003) |
| PASS | `postman2` | out for delivery | accepted |
| PASS | `postman2` | delivered with the receiver's signature | accepted |
| PASS | `hub2` | arrival at an office the letter was not sent to is held | arrival recorded at Malabe while the letter was sent to Jaffna: held for review, status not changed |
| PASS | `pm2` | review queue: approve the held scan | seen in the review queue and approved with a reason |

## 8. Next-office learning

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `counter1` | suggestion learned from the earlier dispatch | Kaduwela -> Hokandara now suggests Central Mail Exchange, Colombo: your office sent 1 of 1 letters for Hokandara here |
| PASS | `system` | training / evaluation script runs | training script ran on this check's history: 5 dispatch decisions |

## 9. Mobile app API (postman, offline upload)

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `postman2` | look up, then upload offline scans (sent twice) | lookup shows allowed statuses [{'status': 'out_for_delivery', 'label': 'Out for delivery'}]; offline batch with a duplicate saved once |

## 10. Problems: unexpected office, exceptions, address correction

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `hub2` | letter arrives at the wrong office | Malabe received a letter sent to the exchange: custody recorded, exception raised |
| PASS | `hub2` | report a problem | problem 'damaged' recorded |
| PASS | `pm2` | resolve the exceptions | 2 exception(s) resolved with a note |
| PASS | `pm2` | correct the address | new delivery office Athurugiriya; same tracking ID and label; old address kept in history |
| PASS | `hub2` | send it on to the new delivery office | to Athurugiriya |
| PASS | `hub2` | closed offices are never suggested | a closed office is not suggested (letter PA-DEMO-9S4V90NE1E2 unaffected) |

## 10b. Bags with a dispatch list, and collection at the counter

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `counter1` | close a bag of 3 letters; exchange receives it with one scan | BAG-KC6A-00001: 3 letters dispatched with one list; at the exchange 2 received, 1 reported missing |
| PASS | `counter2` | collection at the counter after a failed delivery | after a failed delivery the addressee collected it at the counter; ID checked, last 4 characters kept |

## 10c. Component boundaries: the integration contract

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `admin` | issue keys; scopes are enforced | keys issued to the three components; a client outside its scope is refused |
| PASS | `component2` | read the delivery queue and assign a postman | component 2 read 1 letter(s) waiting at Hokandara and assigned a postman |
| PASS | `component3` | read counter takings and staff activity | Kaduwela took Rs 650.0 for 5 letter(s) today; activity for 9 staff |
| PASS | `component4` | send a city hint for a draft | city hint stored as a suggestion only; the officer still confirms the address |

## 11. Permissions: things that must be refused

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `postman2` | cannot receive at an office | refused with HTTP 403 |
| PASS | `postman1` | cannot scan a letter of another office | refused with HTTP 403 |
| PASS | `counter1` | cannot open another office's draft | refused with HTTP 403 |
| PASS | `hub1` | cannot register letters | refused with HTTP 403 |
| PASS | `counter2` | cannot approve held scans | refused with HTTP 403 |
| PASS | `pm2` | cannot open a letter of other offices | refused with HTTP 403 |
| PASS | `counter1` | cannot manage users | refused with HTTP 403 |
| PASS | `hubhok` | cannot dispatch a letter it does not hold | refused with HTTP 409 |
| PASS | `public` | tracking page needs the private link | refused with HTTP 404 |
| PASS | `public` | sender's tracking page works and hides personal data | sender sees office names and times only |

## 12. Administrator, postmaster tools and reports

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `admin` | create a user account | new counter officer created at Hokandara and can sign in |
| PASS | `admin` | list users | 14 accounts |
| PASS | `admin` | staffed offices | 7 offices |
| PASS | `admin` | tariffs | 1 tariff version(s) |
| PASS | `admin` | evidence rules (office check) | rules OFFICE-2026.12 |
| PASS | `admin` | devices (IoT scale) | 1 device(s) |
| PASS | `admin` | postal network summary | 4434 offices, 1 unresolved locality |
| PASS | `admin` | search the postal directory | 2 match(es) for Homagama |
| PASS | `admin` | locality mappings | 2 unresolved |
| PASS | `admin` | connections and rules | 12 connections, 0 rules |
| PASS | `pm2` | registered items list | 6 item(s) |
| PASS | `pmhok` | open one letter's details | PA-DEMO-CP5J1JTXBCS: delivered, 7 events |
| PASS | `pm2` | sender messages (outbox) | 2 row(s) |
| PASS | `system` | send queued sender e-mails | 24 e-mail(s) written by the file adapter |
| PASS | `pm2` | download report intake.csv | 10 row(s) |
| PASS | `pm2` | download report events.csv | 47 row(s) |
| PASS | `pm2` | download report notifications.csv | 24 row(s) |
| PASS | `pm2` | report summary | ok |
| PASS | `pm2` | audit log | 100 entries |

## 13. KPI desk (teammates' component) - smoke check

| Result | Who | Step | What happened |
|---|---|---|---|
| PASS | `desk` | postmaster signs in to the desk | signed in on the shared /api/auth/login (session cookie + CSRF token) |
| PASS | `desk` | list employees | 7 employee(s) |
| PASS | `desk` | add, read and delete an employee | create, read, delete |
| PASS | `desk` | field options | ok |
| PASS | `desk` | payroll for a month | ok |
