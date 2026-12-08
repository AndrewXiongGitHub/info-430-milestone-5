// Runs in the browser: talks to the server's /api routes and draws the page.
const $ = id => document.getElementById(id);
const userInput = $('user');

// Remember the user's name in this browser so they don't retype it.
userInput.value = localStorage.getItem('user') || '';
const currentUser = () => userInput.value.trim();

// ---------- Preferences ----------

async function loadPreferences() {
  if (!currentUser()) return;
  const res = await fetch('/api/preferences?user=' + encodeURIComponent(currentUser()));
  const p = await res.json();
  if (p) {
    $('pref-city').value = p.city || '';
    $('pref-price').value = p.maxPrice || '';
    $('pref-rating').value = p.minRating || '';
    $('pref-room').value = p.roomType || '';
    $('pref-guests').value = p.guests || 1;
  }
}

$('prefs-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  localStorage.setItem('user', currentUser());
  const res = await fetch('/api/preferences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user: currentUser(),
      city: $('pref-city').value,
      maxPrice: $('pref-price').value,
      minRating: $('pref-rating').value,
      roomType: $('pref-room').value,
      guests: $('pref-guests').value
    })
  });
  const data = await res.json();
  $('prefs-status').textContent = res.ok ? 'Saved.' : data.error;
  refresh();
});

// When the name changes, load that person's saved preferences and picks.
userInput.addEventListener('change', async () => {
  localStorage.setItem('user', currentUser());
  await loadPreferences();
  refresh();
});

// ---------- Recommendations and recent picks ----------

async function loadRecommendations() {
  const recs = $('recs');
  recs.innerHTML = '';
  if (!currentUser()) return;
  $('rec-status').textContent = 'Finding listings for you...';
  const res = await fetch('/api/recommendations?user=' + encodeURIComponent(currentUser()));
  const data = await res.json();
  if (!res.ok) { $('rec-status').textContent = data.error; return; }
  $('rec-status').textContent = data.message || 'Based on your preferences and the listings you picked recently.';
  data.results.forEach(l => recs.appendChild(makeCard(l)));
}

async function loadRecent() {
  const list = $('recent');
  list.innerHTML = '';
  if (!currentUser()) return;
  const res = await fetch('/api/selections?user=' + encodeURIComponent(currentUser()));
  const picks = await res.json();
  if (picks.length === 0) {
    list.innerHTML = '<li class="muted">Nothing yet: click a listing to pick it.</li>';
    return;
  }
  picks.forEach(p => {
    const li = document.createElement('li');
    li.textContent = `${p.name} · ${p.city} · $${p.price} · ${p.roomType}`;
    list.appendChild(li);
  });
}

function refresh() {
  loadRecommendations();
  loadRecent();
}

// Clicking a card saves it as a "selection", then opens the real Airbnb page.
async function pick(listing) {
  if (!currentUser()) {
    alert('Enter your name at the top first, so we can remember your picks.');
    return;
  }
  window.open(listing.url, '_blank', 'noopener');
  await fetch('/api/selections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user: currentUser(), listingId: listing.id })
  });
  refresh();
}

// ---------- Search ----------

$('search-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const q = $('search-input').value.trim();
  if (!q) return;
  $('status').textContent = 'Searching...';
  $('results').innerHTML = '';
  try {
    const res = await fetch('/api/listings?q=' + encodeURIComponent(q));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Search failed');
    $('status').textContent = data.length === 0
      ? `No listings found for "${q}".`
      : `Showing ${data.length} listings for "${q}". Click one to pick it.`;
    data.forEach(l => $('results').appendChild(makeCard(l)));
  } catch (err) {
    $('status').textContent = err.message;
  }
});

// ---------- One listing card ----------

function makeCard(listing) {
  const card = document.createElement('div');
  card.className = 'card';
  card.addEventListener('click', () => pick(listing));

  const img = document.createElement('img');
  img.src = listing.photo || '';
  img.alt = listing.name || 'Listing photo';
  img.loading = 'lazy';
  img.onerror = () => { img.replaceWith(Object.assign(document.createElement('div'), { className: 'no-photo', textContent: 'No photo' })); };

  const body = document.createElement('div');
  body.className = 'card-body';

  const name = document.createElement('h3');
  name.textContent = listing.name;

  const place = document.createElement('p');
  place.className = 'place';
  place.textContent = [listing.neighborhood, listing.city, listing.country].filter(Boolean).join(', ')
    + (listing.roomType ? ' · ' + listing.roomType : '');

  const row = document.createElement('p');
  row.className = 'row';
  const price = document.createElement('span');
  price.className = 'price';
  price.textContent = listing.price != null ? `$${listing.price.toFixed(0)} / night` : 'Price n/a';
  const rating = document.createElement('span');
  rating.className = 'rating';
  rating.textContent = listing.rating != null ? `★ ${listing.rating}/100 (${listing.reviews})` : 'No rating yet';
  row.append(price, rating);
  body.append(name, place, row);

  // Recommended cards also show their score and the reasons.
  if (listing.score != null) {
    const why = document.createElement('p');
    why.className = 'why';
    why.textContent = `Match ${listing.score}/100` + (listing.reasons.length ? ': ' + listing.reasons.join(' · ') : '');
    body.appendChild(why);
  }

  card.append(img, body);
  return card;
}

// Suggest the city names in the search box.
fetch('/api/cities').then(r => r.json()).then(cities => {
  cities.forEach(c => $('city-list').appendChild(Object.assign(document.createElement('option'), { value: c })));
});

// On page load, show this browser's user's data.
loadPreferences().then(refresh);
