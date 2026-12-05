const US_VIEW = { center: [38.5, -96], zoom: 4 };
const map = L.map('map', { worldCopyJump: true, minZoom: 2, zoomControl: false }).setView(US_VIEW.center, US_VIEW.zoom);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);

const cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 42, spiderfyOnMaxZoom: true, disableClusteringAtZoom: 9 });
const safe = (value = '') => String(value).replace(/[&<>'"]/g, (character) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' })[character]);
const normalize = (value = '') => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const iconFor = () => L.divIcon({ className: 'member-marker', iconSize: [24, 34], iconAnchor: [12, 34], popupAnchor: [0, -30], html: '<span aria-hidden="true"></span>' });

let members = [];
let markerEntries = [];
const search = document.querySelector('#place');
const results = document.querySelector('#results');
const searchStatus = document.querySelector('#searchStatus');

function searchableValues(member) {
  return [member.name, member.company, member.title, member.location].map(normalize);
}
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
function matchesFor(query) {
  const q = normalize(query);
  if (!q) return members;
  return members.filter((member) => locationAliasMatches(member, q) || searchableValues(member).some((value) => value.includes(q)));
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
  const hits = matchesFor(trimmed);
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

search.addEventListener('input', (event) => renderResults(event.target.value));
search.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { search.value = ''; renderResults(''); search.focus(); }
});
document.querySelector('.quick-filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-query]');
  if (!button) return;
  search.value = button.dataset.query;
  renderResults(search.value);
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
    const marker = L.marker([member.geo.lat, member.geo.lng], { icon: iconFor(), title: member.name || 'Cohort member' });
    marker.bindPopup(`<article class="profile"><h3>${safe(member.name)}</h3>${role ? `<p class="role">${safe(role)}</p>` : ''}<p class="place">${safe(member.location)}</p></article>`);
    markerEntries.push({ member, marker });
  });
  map.addLayer(cluster);
  renderResults('');
}).catch(() => {
  searchStatus.textContent = 'The cohort map could not load.';
  results.innerHTML = '<div class="result empty"><small>Please refresh the page.</small></div>';
  results.classList.add('active');
});

