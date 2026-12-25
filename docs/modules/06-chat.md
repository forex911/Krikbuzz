# Module 6: fan chat (10 points)
## Contract
POST /api/matches/:id/chat {text}
## Rules
- Store and broadcast messages in real time per match.
- 5 messages per 10 s per user, otherwise 429.
- AI moderation blocks abuse with 422. Word-list fallback if the LLM is slow or fails.
## Done when
Tests cover the rate limit, a blocked message and the LLM being down.
