// npm run build-index
// Database challenge: Fast search.
// 1. Copies the listings into our team's own collection (<TEAM>_listings), keeping only the
//    fields the app uses, plus lowercase copies of city and neighborhood for case-insensitive search.
// 2. Adds indexes on those two fields, so a search by city reads only the matching listings
//    instead of all 5,555.
require('dotenv').config();
const { MongoClient } = require('mongodb');

(async () => {
  const TEAM = process.env.TEAM;
  if (!TEAM) throw new Error('Set TEAM in .env first (for example team07).');
  const APP_DB = process.env.APP_DB || 'info430_apps';
  const target = `${TEAM}_listings`;

  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  try {
    const source = client.db(process.env.MONGODB_DB || 'sample_airbnb').collection('listingsAndReviews');

    console.log(`Copying listings into ${APP_DB}.${target} ...`);
    await source.aggregate([
      {
        $project: {
          name: 1, price: 1, room_type: 1, property_type: 1, accommodates: 1,
          number_of_reviews: 1, listing_url: 1,
          'images.picture_url': 1,
          'review_scores.review_scores_rating': 1,
          'address.market': 1, 'address.suburb': 1, 'address.country': 1,
          // lowercase copies, so "porto", "Porto" and "PORTO" all match the same index entry
          city_lc: { $toLower: '$address.market' },
          suburb_lc: { $toLower: '$address.suburb' }
        }
      },
      { $out: { db: APP_DB, coll: target } }   // replaces the copy each time this runs
    ]).toArray();

    const copy = client.db(APP_DB).collection(target);
    console.log(`Copied ${await copy.countDocuments()} listings.`);

    await copy.createIndex({ city_lc: 1 }, { name: 'city_lc_1' });
    await copy.createIndex({ suburb_lc: 1 }, { name: 'suburb_lc_1' });
    console.log('Indexes now:', (await copy.indexes()).map(i => i.name).join(', '));

    const stats = await client.db(APP_DB).command({ collStats: target });
    console.log(`Size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
  } finally {
    await client.close();
  }
})().catch(err => {
  console.error('Failed: ' + err.message);
  process.exitCode = 1;
});
