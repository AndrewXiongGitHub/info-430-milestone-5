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
let listings;    // info430_apps.<TEAM>_listings: our indexed copy of the listings (see scripts/build-index.js)
let preferences; // info430_apps.<TEAM>_preferences  (one document per user)
let selections;  // info430_apps.<TEAM>_selections   (one document per listing a user clicked)

// Only these fields are sent to the page (never the big reviews array).
const CARD_FIELDS = {
  name: 1, price: 1, room_type: 1, property_type: 1, accommodates: 1,
  'images.picture_url': 1, 'review_scores.review_scores_rating': 1, number_of_reviews: 1,
  'address.market': 1, 'address.suburb': 1, 'address.country': 1, listing_url: 1
};

// The search filter: listings whose city OR neighborhood equals the text (any capitalization).
// city_lc and suburb_lc are lowercase copies with an index on each, so MongoDB jumps straight
// to the matching listings instead of reading every one. (A "contains" search could not use them.)
function placeFilter(places) {
  const values = places.map(p => String(p).trim().toLowerCase()).filter(Boolean);
  return { $or: [{ city_lc: { $in: values } }, { suburb_lc: { $in: values } }] };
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

// GET /api/listings?q=Porto  -> listings whose city or neighborhood is the search text.
app.get('/api/listings', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json([]);
    const docs = await listings.find(placeFilter([q]), { projection: CARD_FIELDS }).limit(48).toArray();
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
    if (prefs.maxPrice && listing.price != null && listing.price <= prefs.maxPrice) {
      score += 25; reasons.push(`Within your $${prefs.maxPrice} budget`);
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
    if (avgPrice > 0 && listing.price != null) {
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

    // Apply the group's requirements before ranking. Past clicks cannot override a saved trip.
    const destination = prefs?.city || mostCommon(recent, 'city');
    const filter = destination ? placeFilter([destination]) : {};
    if (prefs?.guests) filter.accommodates = { $gte: prefs.guests };
    if (prefs?.maxPrice) filter.price = { $lte: prefs.maxPrice };
    if (prefs?.minRating) filter['review_scores.review_scores_rating'] = { $gte: prefs.minRating };
    filter._id = { $nin: recent.map(r => r.listingId) };
    const candidates = (await listings.find(filter, { projection: CARD_FIELDS }).limit(1000).toArray()).map(toCard);

    // Step 2 (algorithm): score every candidate and keep the best 12.
    // Ties are broken by number of reviews (more reviews = more trustworthy).
    const results = candidates
      .map(c => ({ ...c, ...scoreListing(c, prefs, recent) }))
      .sort((a, b) => b.score - a.score || b.reviews - a.reviews)
      .slice(0, 12);
    res.json({
      results,
      guests: prefs?.guests,
      message: results.length ? undefined : 'No new stays match this trip. Check your recent picks or adjust the destination, budget or rating.'
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Could not build recommendations. Check the server terminal.' });
  }
});

// ---------- City list (for the search box suggestions) ----------

app.get('/api/cities', async (req, res) => {
  const cities = await listings.distinct('address.market');
  res.json(cities.filter(c => c && !c.startsWith('Other')).sort());
});

// ---------- Database challenge: speed test ----------

// GET /api/speedtest?q=Porto -> runs the same search twice with explain():
//   1. forced to ignore the indexes (hint $natural = read the collection front to back)
//   2. normally, so MongoDB picks the city/neighborhood indexes
// and returns how many documents each one had to examine.
app.get('/api/speedtest', async (req, res) => {
  try {
    const q = String(req.query.q || 'Porto');
    const filter = placeFilter([q]);
    const run = async (hint) => {
      const cursor = listings.find(filter, { projection: CARD_FIELDS });
      if (hint) cursor.hint(hint);
      const e = await cursor.explain('executionStats');
      const s = e.executionStats;
      return {
        docsExamined: s.totalDocsExamined,
        keysExamined: s.totalKeysExamined,
        returned: s.nReturned,
        ms: s.executionTimeMillis,
        plan: planStages(e.queryPlanner.winningPlan)
      };
    };
    res.json({
      query: q,
      filter,
      totalListings: await listings.estimatedDocumentCount(),
      indexes: (await listings.indexes()).map(i => i.name),
      withoutIndex: await run({ $natural: 1 }),
      withIndex: await run(null)
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Speed test failed. Did you run npm run build-index?' });
  }
});

// List the steps of a query plan, e.g. "FETCH > OR > IXSCAN city_lc_1".
function planStages(plan) {
  if (!plan) return '';
  const name = plan.stage + (plan.indexName ? ' ' + plan.indexName : '');
  const children = plan.inputStages || (plan.inputStage ? [plan.inputStage] : []);
  if (children.length === 0) return name;
  if (children.length === 1) return name + ' > ' + planStages(children[0]);
  return name + ' > (' + children.map(planStages).join(' + ') + ')';
}

// ---------- Start ----------

const PORT = process.env.PORT || 3000;

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is missing. Copy .env.example to .env and fill in the class password.');
    process.exit(1);
  }
  await client.connect();
  const appDb = client.db(process.env.APP_DB || 'info430_apps');
  listings = appDb.collection(`${TEAM}_listings`);
  if (await listings.estimatedDocumentCount() === 0) {
    console.error(`${TEAM}_listings is empty. Run: npm run build-index`);
    process.exit(1);
  }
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
