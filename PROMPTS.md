# Prompt log

One line per request to the AI: date, the prompt, what it did. (The agent adds these; fix them if they are wrong.)

- 2026-12-08: "Clone it locally and build the first page" — added server.js (GET /api/listings search by city/neighborhood) and public/ page showing listing cards with photo, name, price per night and rating.
- 2026-12-08: "Build a simple algorithm recommending appropriate choices based on the preferences users entered combined with their recent selections" — added saved preferences (team03_preferences), click history (team03_selections) and a /api/recommendations route that scores listings out of 100 (60 for preferences, 40 for similarity to recent picks) and shows the reasons on each card.
- 2026-12-08: "Do the fast search database challenge, push to GitHub and show me the app" — copied listings into team03_listings with $out (2.85 MB, no reviews), indexed lowercase city and neighborhood, switched search and recommendations to exact-match queries on those fields, and added /speed.html which runs explain() with and without the index (Porto: 5,555 → 554 documents examined).
- 2026-12-08: "My team is 03, not 07" — set TEAM=team03 in .env, rebuilt team03_listings with its indexes, and removed the team07_ collections created by mistake (they held only our data).
- 2026-12-15: "help me define the target users and implement clear user persona" — documented Maya’s student group trip, added an editable Porto example and per-person prices, and applied the group’s requirements before ranking recommendations.
- 2026-12-16: "take screenshots of the app and add to README, do not include the mouse" — added cursor-free screenshots of Maya’s Porto trip, the recommended stays and the database speed test to the README.
