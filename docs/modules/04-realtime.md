# Module 4: realtime (20 points)
## Contract
WebSocket /ws?matchId=<id>&since=<seq>. Every ball is JSON with "type":"ball" and an increasing integer "seq".
## Rules
- Save a ball before broadcasting it.
- On connect: buffer live balls, send missed ones from the database in order, then flush the buffer without duplicates.
- Heartbeat, slow-client handling, client reconnect with backoff using the last seq.
## Done when
A script with 50 clients on the live link gets every ball within 1 s, and a disconnect test shows no gap or duplicate.
