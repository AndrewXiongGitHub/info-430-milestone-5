# Group Stay Finder

Group Stay Finder helps college students planning trips with friends find Airbnb listings that fit everyone and see the nightly cost per person.

![Maya’s Porto trip for three with a $120 nightly budget and four recommended stays showing each person’s share](porto-trip.png)

## Who we designed it for

Our primary user is the student who volunteers to find a place for a small group on a shared budget. Friends agree on what each person can spend, but listings show one price for the whole place. The planner has to check capacity, divide each price and remember which options the group has already seen.

### Meet Maya, the trip planner

Maya is a fictional 21-year-old student organizing a weekend in Porto with two friends. Between classes, she wants to find three places she can send to the group chat. Each friend can spend **$40 per night** before fees. They prefer an entire apartment and want a guest rating of at least **90/100**.

> “If I send my friends a listing, I want to know all three of us can stay there and what each of us would pay.”

### Three rules for Maya’s trip

1. **Room for everyone.** Only recommend stays in Porto that accommodate at least three guests. A previous trip to another city cannot change her saved destination.
2. **A fair split.** Keep the nightly price at or below $120 for the group. Divide by the number traveling, even if the listing sleeps more people. A $96 apartment for six costs the three friends $32 each per night before fees.
3. **Quality and comfort.** Require a rating of 90/100 or higher. Give an entire home or apartment extra points and use recent picks to rank similar options.

## Try Maya’s trip

1. Choose **Use Maya’s trip**. The editable example fills in Porto, three guests, $120, 90/100 and an entire home or apartment. It saves nothing until you choose **Save preferences**.
2. Enter your own nickname and save. **Saved preferences** let you return to the same trip. This class prototype uses nicknames as shared identifiers, so use a unique alias and avoid personal information.
3. Compare the per-person prices under **Recommended for your group**. Open a listing to add it to **Your recent picks**. The **personalized recommendations** exclude the last ten picks and use them to rank the next twelve suggestions. General search stays open to all budgets so you can explore alternatives.

The app uses sample listings. Prices are estimates before fees. Check current prices and availability on Airbnb.

## How it works

The Express server queries MongoDB for listings that meet the saved trip requirements. It scores up to 1,000 candidates using saved preferences (up to 60 points) and recent picks (up to 40). More reviews break ties. A new user can earn up to 60 points before making a pick.

The **Database speed test** page compares the same location query with a collection scan and with indexes available on lowercase city and neighborhood. Try Porto and compare documents examined. Both queries should return the same number of listings.

![Porto speed test showing 554 results in both searches. MongoDB examined 5,555 documents without indexes and 554 with indexes.](porto-speed-test.png)

## Run the app

Install dependencies with `npm ci`. Copy `.env.example` to `.env` and set your MongoDB connection, database names and team prefix (Team 03 uses `team03`). Keep credentials out of Git. Run `npm run check`, then `npm start` and open [the local app](http://localhost:3000).

For a new database only, run `npm run build-index` before starting. It replaces the team's listings copy and creates both search indexes.

<details>
<summary>Original INFO 430 milestone instructions</summary>

## Your app on real data

Build a working web app on 5,500 real Airbnb listings (photos, prices, reviews, neighborhoods).
You bring the idea. An AI agent writes the code. Everything runs in your browser: nothing to install, no VPN.

## What you turn in

| | Who | Due | What |
|---|---|---|---|
| **Check-in: First win** (1 pt) | each student | Tuesday, December 8, 11:59 pm | a screenshot of your page showing real listings |
| **Milestone 5** (10 pts) | one per team | Wednesday, December 16, 11:59 pm | a 3 to 5 minute video (every member speaks) + your public repository link |

The video shows: the base app (2 pts), your user and two features (3 pts), your database challenge (3 pts), and building with AI: one prompt that worked, one thing the AI got wrong, how you caught it (2 pts). Full rubric on Canvas.

## Step 1 (today, on your own): the base app

You do three things. The AI agent does the rest.

**1. Open it.** Click **[Open in a codespace](https://codespaces.new/billhowe/ship-it-by-noon)**, then **Create codespace**.
*What's happening:* GitHub starts a computer for you in the cloud and shows it as VS Code in a browser tab. Node, the database driver and Copilot are already installed, so nothing goes on your laptop.
**You should see:** VS Code in a browser tab, with a box that says "Chat with Copilot". (Close any other pop-ups.) Tip: in that box, set the permissions picker to **Allow all** so the agent doesn't stop to ask before every command.

**2. Ask the agent to set up and build.** Paste this into the Copilot chat box and press Enter:

> Set up this project for me: ask me for the class password and put it in .env, set TEAM to my team (ask me), and run npm run check to make sure you can reach the database. Then look at a few real documents in sample_airbnb.listingsAndReviews and build my first page: a search box for city or neighborhood, showing the matching listings as cards with photo, name, price per night and rating. Start the app and tell me how to open it.

*What's happening:* Copilot works as an agent: it reads the files here, writes new ones and runs commands, following the rules in `AGENTS.md`. The password goes in `.env`, which never goes to GitHub. The app it builds has three parts: a web page, a small server that runs the database queries, and the class MongoDB with 5,500 Airbnb listings.
**You should see:** the agent asking for the password (it's on the Canvas Course Schedule page), then saying it connected, then new files appearing on the left. Approve what it asks to do.

**3. Open your app.** The agent gives you a link ending in `.app.github.dev`. Open it in a regular browser tab (not VS Code's preview pane). No link? Ask the agent "give me the https link to my app".
**You should see:** your own search page; search "Porto" and real listings appear. **Screenshot it: that's today's Check-in.**

**Then, on your own:** scout ideas for your team. Pick a user for an app on these listings, write 3 rules for that user in plain English (what counts as "cheap", "popular", "available"?), and ask the agent to build one feature for them.

**Later, as a team:** one person asks the agent "publish this project to a new public repository on my GitHub and add my teammates as collaborators". That repository is your team project and your portfolio piece.

Stuck anywhere? Tell the agent exactly what you see and ask what to do.

## Step 2: pick your user, add two features

Decide who your app is for, then ask the agent for two features that person would want. At least one must **save** something.
Ideas: a budget traveler (price filters, a saved trip list), a host (compare my price to similar places), a reporter (which neighborhoods have the most listings), a group trip planner (vote on places).

## Step 3: one database challenge

Pick one and show it working:
- **Fast search.** Add an index that your search uses. Show documents examined before and after (Atlas or `explain()`).
- **No double booking.** Let users book nights. Two people booking the same night at the same time must not both succeed.
- **A dashboard.** A chart page fed by an aggregation pipeline the database runs (not a loop in JavaScript).

## Tips

- One feature at a time. When something breaks, paste the error into the chat.
- When a number looks wrong, ask the agent which query produced it, then check it yourself.
- Commit and sync often, so teammates get your work and you get theirs. Split work by feature.
- Replace this README's top with your app's name, a one-line pitch, a screenshot, and your video link. That's your portfolio page.

</details>
