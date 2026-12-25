# Module 5: predictions and leaderboard (15 points)
## Contract
POST /api/matches/:id/predictions {innings,over,bucket}; bucket is "0-5", "6-10" or "11+"
GET /api/matches/:id/leaderboard (public)
## Rules
- The next over is open while the current one is bowled. It locks on the server at its first delivery.
- One prediction per user, match, innings and over (unique constraint).
- Score each over exactly once: 10 exact, 3 neighbouring bucket (our reading of "next one").
- Leaderboard updates live.
## Done when
Tests cover late, duplicate and concurrent predictions, and scoring.
