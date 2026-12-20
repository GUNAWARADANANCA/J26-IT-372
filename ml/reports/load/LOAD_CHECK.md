# Load check (NFR01)

Run 2026-12-19 09:45 UTC: 200 letters, 16 parallel clients (32 for lookups), one API process, local MongoDB replica set on the same laptop.
Atlas over the internet adds the network round trip to every database call, so expect higher times there.

| Step | Calls | Errors | p50 (ms) | p95 (ms) | p99 (ms) |
|---|---|---|---|---|---|
| register: create draft | 200 | 0 | 36 | 93 | 133 |
| register: save address | 200 | 0 | 37 | 101 | 135 |
| register: find delivery office | 200 | 0 | 39 | 87 | 117 |
| register: confirm office | 200 | 0 | 48 | 118 | 149 |
| register: quote | 200 | 0 | 38 | 116 | 134 |
| register: accept and pay | 200 | 0 | 75 | 172 | 190 |
| dispatch | 200 | 0 | 103 | 170 | 215 |
| receive | 200 | 0 | 28 | 795 | 1704 |
| lookup | 1000 | 0 | 87 | 177 | 248 |

| Phase | Wall time (s) | Throughput |
|---|---|---|
| registration | 5.9 | 34.2 letters/s |
| dispatch | 1.4 | 141.2 calls/s |
| receive | 2.5 | 79.7 calls/s |
| lookup | 3.1 | 324.5 calls/s |
