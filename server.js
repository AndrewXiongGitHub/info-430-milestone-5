// The app's server: serves the web page from public/ and runs database queries for it.
require('dotenv').config();
const express = require('express');
const path = require('path');
const { MongoClient } = require('mongodb');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://missing-MONGODB_URI-in-.env');
const TEAM = process.env.TEAM || 'teamXX';
let listings;    // sample_airbnb.listingsAndReviews (read only)
let preferences; // info430_apps.<TEAM>_preferences  (one document per user)
let selections;  // info430_apps.<TEAM>_selections   (one document per listing a user clicked)

// Only these fields are sent to the page (never the big reviews array).
const CARD_FIELDS = {
  name: 1, price: 1, room_type: 1, property_type: 1, accommodates: 1,
  'images.picture_url': 1, 'review_scores.review_scores_rating': 1, number_of_reviews: 1,
  'address.market': 1, 'address.suburb': 1, 'address.country': 1, listing_url: 1
};

// Escape characters that have special meaning in a regular expression,
// so the user's text is matched literally.
function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Turn a database document into the simple object the page uses.
// price is stored as Decimal128, so convert it to a normal number.
function toCard(d) {
  return {
    id: d._id,
    name: d.name,
    price: d.price != null ? Number(d.price.toString()) : null,
    photo: d.images ? d.images.picture_url : null,
    rating: d.review_scores ? d.review_scores.review_scores_rating ?? null : null,
    reviews: d.number_of_reviews || 0,
    roomType: d.room_type,
    propertyType: d.property_type,
    accommodates: d.accommodates,
    city: d.address ? d.address.market : '',
    neighborhood: d.address ? d.address.suburb : '',
    country: d.address ? d.address.country : '',
    url: d.listing_url
  };
}

function cleanUser(name) {
  return String(name || '').trim().toLowerCase().slice(0, 40);
}

// ---------- Search ----------

// GET /api/listings?q=Porto  -> listings whose city (market), neighborhood (suburb)
// or district (government_area) contains the search text.
app.get('/api/listings', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json([]);
    const pattern = new RegExp(escapeRegex(q), 'i');
    const docs = await listings.find(
      { $or: [{ 'address.market': pattern }, { 'address.suburb': pattern }, { 'address.government_area': pattern }] },
      { projection: CARD_FIELDS }
    ).limit(48).toArray();
    res.json(docs.map(toCard));
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Search failed. Check the server terminal for details.' });
  }
});

// ---------- Feature 1: saved preferences ----------

// GET /api/preferences?user=alex -> the saved preferences (or null)
app.get('/api/preferences', async (req, res) => {
  const user = cleanUser(req.query.user);
  if (!user) return res.status(400).json({ error: 'Enter your name first.' });
  res.json(await preferences.findOne({ user }, { projection: { _id: 0 } }));
});

// POST /api/preferences  { user, city, maxPrice, minRating, roomType, guests } -> saves them
app.post('/api/preferences', async (req, res) => {
  const user = cleanUser(req.body.user);
  if (!user) return res.status(400).json({ error: 'Enter your name first.' });
  const prefs = {
    user,
    city: String(req.body.city || '').trim(),
    maxPrice: Number(req.body.maxPrice) || null,
    minRating: Number(req.body.minRating) || null,
    roomType: String(req.body.roomType || ''),
    guests: Number(req.body.guests) || 1,
    updatedAt: new Date()
  };
  await preferences.updateOne({ user }, { $set: prefs }, { upsert: true });
  res.json(prefs);
});

// ---------- Recent selections (saved each time a user clicks a listing) ----------

// POST /api/selections  { user, listingId } -> records that this user picked this listing
app.post('/api/selections', async (req, res) => {
  const user = cleanUser(req.body.user);
  if (!user) return res.status(400).json({ error: 'Enter your name first.' });
  const doc = await listings.findOne({ _id: String(req.body.listingId) }, { projection: CARD_FIELDS });
  if (!doc) return res.status(404).json({ error: 'Listing not found.' });
  const card = toCard(doc);
  await selections.insertOne({
    user, listingId: card.id, name: card.name, city: card.city, price: card.price,
    roomType: card.roomType, propertyType: card.propertyType, selectedAt: new Date()
  });
  res.json({ ok: true });
});

// GET /api/selections?user=alex -> the user's 10 most recent picks
app.get('/api/selections', async (req, res) => {
  const user = cleanUser(req.query.user);
  if (!user) return res.json([]);
  res.json(await recentSelections(user));
});

function recentSelections(user) {
  return selections.find({ user }, { projection: { _id: 0 } }).sort({ selectedAt: -1 }).limit(10).toArray();
}

// ---------- Feature 2: recommendations ----------

// The most common value of one field in a list, e.g. the city picked most often.
function mostCommon(items, field) {
  const counts = {};
  for (const item of items) if (item[field]) counts[item[field]] = (counts[item[field]] || 0) + 1;
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || null;
}

// THE ALGORITHM. Gives each listing up to 100 points:
//   up to 60 points for matching the preferences the user saved, and
//   up to 40 points for being like the listings the user clicked recently.
// It also returns the reasons, so the page can show why a listing was recommended.
function scoreListing(listing, prefs, recent) {
  let score = 0;
  const reasons = [];

  // Part A: saved preferences (60 points)
  if (prefs) {
    if (prefs.maxPrice && listing.price != null) {
      if (listing.price <= prefs.maxPrice) { score += 25; reasons.push(`Within your $${prefs.maxPrice} budget`); }
      else if (listing.price <= prefs.maxPrice * 1.2) { score += 10; reasons.push('Slightly over budget'); }
    }
    if (prefs.minRating && listing.rating != null && listing.rating >= prefs.minRating) {
      score += 15; reasons.push(`Rated ${listing.rating}/100`);
    }
    if (prefs.roomType && listing.roomType === prefs.roomType) {
      score += 10; reasons.push(listing.roomType);
    }
    if (prefs.guests && listing.accommodates >= prefs.guests) {
      score += 10; reasons.push(`Fits ${prefs.guests} guest${prefs.guests > 1 ? 's' : ''}`);
    }
  }

  // Part B: recent selections (40 points)
  if (recent.length > 0) {
    const favCity = mostCommon(recent, 'city');
    const favRoom = mostCommon(recent, 'roomType');
    const favProperty = mostCommon(recent, 'propertyType');
    const prices = recent.map(r => r.price).filter(p => p != null);
    const avgPrice = prices.reduce((a, b) => a + b, 0) / (prices.length || 1);

    if (favCity && listing.city === favCity) { score += 10; reasons.push(`In ${favCity}, like your recent picks`); }
    if (favRoom && listing.roomType === favRoom) score += 10;
    if (favProperty && listing.propertyType === favProperty) { score += 10; reasons.push(`${favProperty}, like you viewed`); }
    if (prices.length && listing.price != null) {
      // 10 points if the price equals the average of recent picks, fewer the further away it is.
      const closeness = Math.max(0, 1 - Math.abs(listing.price - avgPrice) / avgPrice);
      score += Math.round(10 * closeness);
      if (closeness >= 0.7) reasons.push(`Similar price to your picks (~$${Math.round(avgPrice)})`);
    }
  }

  return { score, reasons };
}

// GET /api/recommendations?user=alex -> the 12 highest-scoring listings for this user
app.get('/api/recommendations', async (req, res) => {
  try {
    const user = cleanUser(req.query.user);
    if (!user) return res.status(400).json({ error: 'Enter your name first.' });
    const prefs = await preferences.findOne({ user });
    const recent = await recentSelections(user);
    if (!prefs && recent.length === 0) return res.json({ message: 'Save your preferences or click a few listings to get recommendations.', results: [] });

    // Step 1 (database): narrow down to candidates in the cities the user cares about,
    // skipping listings the user already picked.
    const cities = [prefs && prefs.city, mostCommon(recent, 'city')].filter(Boolean);
    const filter = { _id: { $nin: recent.map(r => r.listingId) } };
    if (cities.length) {
      filter.$or = cities.flatMap(c => {
        const p = new RegExp(escapeRegex(c), 'i');
        return [{ 'address.market': p }, { 'address.suburb': p }];
      });
    }
    const candidates = (await listings.find(filter, { projection: CARD_FIELDS }).limit(1000).toArray()).map(toCard);

    // Step 2 (algorithm): score every candidate and keep the best 12.
    // Ties are broken by number of reviews (more reviews = more trustworthy).
    const results = candidates
      .map(c => ({ ...c, ...scoreListing(c, prefs, recent) }))
      .sort((a, b) => b.score - a.score || b.reviews - a.reviews)
      .slice(0, 12);
    res.json({ results });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Could not build recommendations. Check the server terminal.' });
  }
});

// ---------- Start ----------

const PORT = process.env.PORT || 3000;

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is missing. Copy .env.example to .env and fill in the class password.');
    process.exit(1);
  }
  await client.connect();
  listings = client.db(process.env.MONGODB_DB || 'sample_airbnb').collection('listingsAndReviews');
  const appDb = client.db(process.env.APP_DB || 'info430_apps');
  preferences = appDb.collection(`${TEAM}_preferences`);
  selections = appDb.collection(`${TEAM}_selections`);
  app.listen(PORT, () => {
    const link = process.env.CODESPACE_NAME
      ? `https://${process.env.CODESPACE_NAME}-${PORT}.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`
      : `http://localhost:${PORT}`;
    console.log(`App running: ${link}`);
  });
}

start().catch(err => {
  console.error('Could not start: ' + err.message);
  process.exit(1);
});
