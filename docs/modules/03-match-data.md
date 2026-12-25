# Module 3: match data and simulator (12 points)
## Contract
GET /api/matches (public)
GET /api/matches/:id/balls?since=<seq> -> {"balls":[...]} every ball after seq (public)
POST /api/matches/:id/simulate (admin only; assumption: bowls one ball now)
## Rules
- Every delivery is stored. seq is unique and increasing per match (database constraint) and never resets.
- Match id "demo" bowls a ball every 2.5 s, forever: runs, wickets, wides, no-balls.
- Overs count legal balls only. Scorecard: runs, wickets, overs, run rate.
- Innings end at 20 overs or 10 wickets. Innings numbers keep increasing across loops.
- The simulator resumes correctly after a restart.
## Done when
Unit tests cover overs, wickets, run rate and ?since=. A fan gets 403 on /simulate.
