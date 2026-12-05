const US_VIEW = { center: [38.5, -96], zoom: 4 };
const map = L.map('map', { worldCopyJump: true, minZoom: 2, zoomControl: false }).setView(US_VIEW.center, US_VIEW.zoom);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);

const mascotName = (value) => Number(value) % 2 === 0 ? 'glo' : 'lumi';
const cluster = L.markerClusterGroup({
  showCoverageOnHover: false,
  maxClusterRadius: 42,
  spiderfyOnMaxZoom: true,
  disableClusteringAtZoom: 9,
  iconCreateFunction: (group) => {
    const count = group.getChildCount();
    return L.divIcon({
      className: 'mascot-cluster mascot-duo',
      iconSize: [68, 76],
      iconAnchor: [34, 70],
      html: `<span class="mascot-art glo-art" aria-hidden="true"></span><span class="mascot-art lumi-art" aria-hidden="true"></span><b>${count}</b>`
    });
  }
});
const safe = (value = '') => String(value).replace(/[&<>'"]/g, (character) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' })[character]);
const normalize = (value = '') => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const iconFor = (member) => {
  const mascot = mascotName(member.id);
  return L.divIcon({
    className: `member-marker ${mascot}`,
    iconSize: [42, 76],
    iconAnchor: [21, 70],
    popupAnchor: [0, -66],
    html: '<span class="mascot-art" aria-hidden="true"></span>'
  });
};

let members = [];
let markerEntries = [];
let activeLocation = '';
const search = document.querySelector('#place');
const results = document.querySelector('#results');
const searchStatus = document.querySelector('#searchStatus');

function locationAliasMatches(member, query) {
  const location = normalize(member.location);
  if (query === 'california') {
    return /california|san francisco bay area|los angeles metropolitan area/.test(location);
  }
  if (['united states', 'usa', 'us', 'u.s.'].includes(query)) {
    return /united states|san francisco bay area|greater boston|greater chicago area|austin, texas metropolitan area|dallas-fort worth metroplex|washington dc-baltimore area|new york city metropolitan area|greater seattle area|los angeles metropolitan area/.test(location);
  }
  return false;
}
function nameMatchesFor(query) {
  const q = normalize(query);
  if (!q) return members;
  return members.filter((member) => normalize(member.name).includes(q));
}
function locationMatchesFor(query) {
  const q = normalize(query);
  if (!q) return members;
  return members.filter((member) => locationAliasMatches(member, q) || normalize(member.location) === q);
}
function mappedEntriesFor(hits) {
  const hitIds = new Set(hits.map((member) => member.id));
  return markerEntries.filter(({ member }) => hitIds.has(member.id));
}
function setVisibleMembers(hits, query) {
  const entries = mappedEntriesFor(hits);
  cluster.clearLayers();
  cluster.addLayers(entries.map(({ marker }) => marker));
  if (!query) {
    map.setView(US_VIEW.center, US_VIEW.zoom, { animate: true });
  } else if (entries.length === 1) {
    map.setView(entries[0].marker.getLatLng(), 8, { animate: true });
  } else if (entries.length > 1) {
    map.fitBounds(L.latLngBounds(entries.map(({ marker }) => marker.getLatLng())), { padding: [45, 45], maxZoom: 7 });
  }
  return entries.length;
}
function openMember(member) {
  const entry = markerEntries.find((item) => item.member.id === member.id);
  if (!entry) return;
  map.setView(entry.marker.getLatLng(), Math.max(map.getZoom(), 8), { animate: true });
  cluster.zoomToShowLayer(entry.marker, () => entry.marker.openPopup());
}
function renderResults(query) {
  const trimmed = query.trim();
  activeLocation = '';
  const hits = nameMatchesFor(trimmed);
  const mappedCount = setVisibleMembers(hits, trimmed);
  if (!trimmed) {
    searchStatus.textContent = `${members.length} eligible members. ${markerEntries.length} verified locations mapped.`;
    results.classList.remove('active');
    results.innerHTML = '';
    return;
  }
  const noun = hits.length === 1 ? 'member' : 'members';
  searchStatus.textContent = `${hits.length} ${noun} found. ${mappedCount} shown on the map.`;
  results.innerHTML = hits.length
    ? hits.map((member) => `<button class="result" role="option" data-id="${member.id}"><strong>${safe(member.name)}</strong><span>${safe(member.company)}</span><small>${safe(member.location)}</small></button>`).join('')
    : '<div class="result empty"><small>No eligible members match this search.</small></div>';
  results.classList.add('active');
}

function applyLocationFilter(query, label) {
  activeLocation = query;
  search.value = '';
  const hits = locationMatchesFor(query);
  const mappedCount = setVisibleMembers(hits, query);
  searchStatus.textContent = query
    ? `${hits.length} eligible members in ${label}. ${mappedCount} shown on the map.`
    : `${members.length} eligible members. ${markerEntries.length} verified locations mapped.`;
  results.classList.remove('active');
  results.innerHTML = '';
  document.querySelectorAll('.quick-filters button').forEach((button) => button.classList.toggle('active', button.dataset.query === query));
}

function buildLocationTags() {
  const container = document.querySelector('.quick-filters');
  const locations = [...new Set(members.filter((member) => member.geo && member.location !== 'Location not publicly available').map((member) => member.location))].sort((a, b) => a.localeCompare(b));
  const tags = [
    { query: '', label: 'United States view' },
    { query: 'United States', label: 'United States' },
    { query: 'California', label: 'California' },
    ...locations.map((location) => ({ query: location, label: location }))
  ];
  const seen = new Set();
  container.innerHTML = tags.filter((tag) => {
    const key = normalize(tag.label);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((tag) => `<button type="button" data-query="${safe(tag.query)}">${safe(tag.label)}</button>`).join('');
}

search.addEventListener('input', (event) => renderResults(event.target.value));
search.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { search.value = ''; renderResults(''); search.focus(); }
});
document.querySelector('.quick-filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-query]');
  if (!button) return;
  applyLocationFilter(button.dataset.query, button.textContent.trim());
});
results.addEventListener('click', (event) => {
  const button = event.target.closest('[data-id]');
  if (button) openMember(members.find((member) => member.id === Number(button.dataset.id)));
});

fetch('./students.json').then((response) => response.json()).then((data) => {
  members = data;
  members.forEach((member) => {
    if (!Number.isFinite(member.geo?.lat) || !Number.isFinite(member.geo?.lng)) return;
    const role = [member.title, member.company].filter(Boolean).join(' at ');
    const marker = L.marker([member.geo.lat, member.geo.lng], { icon: iconFor(member), title: member.name || 'Cohort member' });
    marker.bindPopup(`<article class="profile"><h3>${safe(member.name)}</h3>${role ? `<p class="role">${safe(role)}</p>` : ''}<p class="place">${safe(member.location)}</p></article>`);
    markerEntries.push({ member, marker });
  });
  map.addLayer(cluster);
  buildLocationTags();
  renderResults('');
}).catch(() => {
  searchStatus.textContent = 'The cohort map could not load.';
  results.innerHTML = '<div class="result empty"><small>Please refresh the page.</small></div>';
  results.classList.add('active');
});

