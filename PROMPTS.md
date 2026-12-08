# Prompt log

One line per request to the AI: date, the prompt, what it did. (The agent adds these; fix them if they are wrong.)

- 2026-12-08: "Clone it locally and build the first page" — added server.js (GET /api/listings search by city/neighborhood) and public/ page showing listing cards with photo, name, price per night and rating.
- 2026-12-08: "Build a simple algorithm recommending appropriate choices based on the preferences users entered combined with their recent selections" — added saved preferences (team07_preferences), click history (team07_selections) and a /api/recommendations route that scores listings out of 100 (60 for preferences, 40 for similarity to recent picks) and shows the reasons on each card.
