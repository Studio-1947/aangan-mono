/**
 * Demo mode: a fake admin API inside the browser, so the console can be seen without a backend
 * or a login. Only `npm run demo` turns it on (dev server + VITE_DEMO=1); a production build
 * never includes this file. Every name, phone and figure here is made up.
 */
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

// Deterministic randomness, so the demo looks the same on every reload.
let seed = 1947;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY - int(0, 20) * 3_600_000).toISOString();
const ahead = (d: number) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);
const phone = () => `9${int(100000000, 999999999)}`;

const FIRST = ['Pema', 'Anjali', 'Rohan', 'Sonam', 'Karma', 'Priya', 'Tenzing', 'Neha', 'Bikash', 'Ritika', 'Dawa', 'Arjun', 'Sneha', 'Nima', 'Kavya', 'Suraj', 'Diki', 'Aman', 'Isha', 'Lhamu'];
const LAST = ['Sherpa', 'Rai', 'Tamang', 'Gurung', 'Sharma', 'Lepcha', 'Bhutia', 'Chettri', 'Das', 'Pradhan', 'Thapa', 'Sen'];
const PLACES = ['Darjeeling', 'Lebong, Darjeeling', 'Ghoom', 'Kurseong', 'Mirik', 'Kalimpong', 'Lamahatta', 'Takdah', 'Sittong', 'Rimbick', 'Siliguri', 'Mungpoo', 'Jorebunglow'];
const TYPES = ['homestay', 'homestay', 'homestay', 'driver', 'driver', 'guide', 'cafe', 'shop'];
const PRICE: Record<string, [number, number]> = { homestay: [1200, 3500], driver: [2500, 4500], guide: [800, 2000], cafe: [150, 400], shop: [100, 500] };
const BIZ: Record<string, string[]> = {
  homestay: ['Cloud View Homestay', 'Pine Ridge Stay', 'Tea Garden Cottage', 'Kanchenjunga Nest', 'Misty Hills Homestay', 'Prayer Flag Stay'],
  driver: ['Hill Ride Taxi', 'Mountain Wheels', 'Toy Train Cabs', 'Teesta Drives'],
  guide: ['Trail Walks', 'Sandakphu Guides', 'Heritage Walks'],
  cafe: ['Momo Corner', 'Chai Point Cafe', 'Glenary Bakes'], shop: ['Tea Leaf Store', 'Handloom House'],
};
const name = () => `${pick(FIRST)} ${pick(LAST)}`;

// ---- sample pictures (drawn here, nothing fetched) --------------------------------------------
const HUES = [152, 28, 210, 340, 45, 265, 190];
/** A flat illustration of hills and a roof or road, tinted per listing: stands in for a cover photo. */
function coverArt(seed: number, type: string) {
  const h = HUES[seed % HUES.length];
  const thing = type === 'homestay' ? '<path d="M70 70 L95 50 L120 70 V95 H70Z" fill="#fff" opacity=".92"/><rect x="88" y="78" width="14" height="17" fill="hsl(' + h + ' 35% 35%)"/>'
    : type === 'driver' ? '<rect x="62" y="72" width="66" height="18" rx="6" fill="#fff" opacity=".92"/><circle cx="78" cy="92" r="6" fill="#222"/><circle cx="112" cy="92" r="6" fill="#222"/>'
      : type === 'cafe' ? '<rect x="78" y="62" width="34" height="30" rx="4" fill="#fff" opacity=".92"/><path d="M112 70 h8 a6 6 0 0 1 0 12 h-8" stroke="#fff" stroke-width="4" fill="none"/>'
        : '<circle cx="95" cy="72" r="16" fill="#fff" opacity=".92"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 190 120"><rect width="190" height="120" fill="hsl(${h} 45% 78%)"/><circle cx="150" cy="28" r="12" fill="hsl(45 90% 75%)"/><path d="M0 85 L45 40 L80 70 L120 30 L190 88 V120 H0Z" fill="hsl(${h} 30% 52%)"/><path d="M0 100 L60 72 L110 95 L190 70 V120 H0Z" fill="hsl(${h} 35% 38%)"/>${thing}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
/** A simple portrait silhouette on a tint: stands in for a profile photo. */
function portrait(seed: number) {
  const h = HUES[(seed * 3) % HUES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="hsl(${h} 40% 80%)"/><circle cx="40" cy="31" r="14" fill="hsl(${h} 25% 42%)"/><path d="M14 80 C16 56 64 56 66 80Z" fill="hsl(${h} 25% 42%)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ---- people ---------------------------------------------------------------------------------
const users: any[] = [];
for (let i = 0; i < 64; i++) {
  const traveller = i >= 18;
  const created = ago(traveller ? int(0, 80) : int(5, 120));
  users.push({
    id: `u${i}`, name: name(), phone: phone(), role: traveller ? 'user' : 'provider', createdAt: created,
    pincode: rnd() < 0.6 ? pick(['734101', '734102', '734203', '734301', '700091', '700156', '734001']) : null,
    travellerType: traveller && rnd() < 0.55 ? pick(['solo', 'couple', 'family', 'friends']) : null,
    gender: pick(['female', 'male', null]), birthYear: rnd() < 0.5 ? int(1975, 2004) : null, diet: pick(['veg', 'non-veg', null]),
    supportExpiresAt: traveller && rnd() < 0.3 ? new Date(Date.now() + int(-10, 60) * DAY).toISOString() : null,
    providerId: traveller ? null : `p${i}`, providerStatus: traveller ? null : pick(['active', 'active', 'active', 'pending', 'suspended']),
    businessName: null as string | null,
    avatar: rnd() < 0.7 ? portrait(i) : null,
  });
}
users.push({ id: 'admin', name: 'Studio 1947', phone: '9000000000', role: 'admin', createdAt: ago(200) });

// ---- listings: one or two per host -----------------------------------------------------------
const listings: any[] = [];
/** Team notes on hosts (server: admin_host_notes). */
const hostNotes: any[] = [];
for (const u of users.filter((x) => x.role === 'provider')) {
  const n = rnd() < 0.3 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const type = pick(TYPES); const [lo, hi] = PRICE[type];
    const title = pick(BIZ[type]);
    if (!u.businessName) u.businessName = title;
    listings.push({ id: `l${listings.length}`, providerId: u.providerId, type, title, location: pick(PLACES),
      price: Math.round(int(lo, hi) / 50) * 50, description: `${title}, run by ${u.name}.`, createdAt: ago(int(1, 100)),
      image: rnd() < 0.85 ? coverArt(listings.length, type) : null });
  }
}
// A few things the "Looks wrong" check should catch.
listings.push({ ...listings[0], id: 'l-dup' });
listings.push({ id: 'l-test', providerId: users[3].providerId, type: 'homestay', title: 'test', location: 'Mirik', price: 1500, createdAt: ago(3) });
listings.push({ id: 'l-cheap', providerId: users[4].providerId, type: 'driver', title: 'Budget Cab', location: 'Siliguri', price: 100, createdAt: ago(6) });

// ---- bookings --------------------------------------------------------------------------------
const travellers = users.filter((u) => u.role === 'user');
const REASONS = ['plans_changed', 'found_other', 'host_not_responding', 'weather_road', 'fully_booked', 'family_health', null];
const bookings: any[] = [];
for (let i = 0; i < 90; i++) {
  const l = pick(listings.filter((x) => x.id !== 'l-test'));
  const g = i < 4 ? users.find((u) => u.providerId === l.providerId) || pick(travellers) : pick(travellers); // a few self-bookings
  const made = int(0, 75); const lead = pick([0, 1, 2, 3, 5, 7, 10, 14, 21, 40]);
  const checkIn = new Date(Date.now() - made * DAY + lead * DAY).toISOString().slice(0, 10);
  const nights = l.type === 'homestay' ? int(1, 4) : int(0, 2);
  const status = pick(['confirmed', 'confirmed', 'confirmed', 'accepted', 'pending', 'cancelled', 'cancelled']);
  bookings.push({
    id: `b${i}`, listingId: l.id, listingTitle: l.title, listingType: l.type, userId: g.id, guestName: g.name, guestPhone: g.phone,
    guests: int(1, 6), checkIn, checkOut: new Date(Date.parse(checkIn) + nights * DAY).toISOString().slice(0, 10), days: nights,
    status, awaitingHost: status === 'pending', createdAt: ago(made),
    cancelledBy: status === 'cancelled' ? pick(['guest', 'guest', 'host', 'admin']) : null,
    cancelReason: status === 'cancelled' ? pick(REASONS) : null,
    services: l.type === 'driver' && rnd() < 0.4 ? ['Airport pickup'] : [],
  });
}
bookings.push({ ...bookings[5], id: 'b-up1', checkIn: ahead(2), checkOut: ahead(4), status: 'confirmed', awaitingHost: false, createdAt: ago(1) });
bookings.push({ ...bookings[6], id: 'b-up2', checkIn: ahead(5), checkOut: ahead(6), status: 'pending', awaitingHost: true, createdAt: ago(0) });

// ---- payments (paise) -------------------------------------------------------------------------
const FLOWS: [string, number][] = [['platform_support', 19900], ['platform_support', 19900], ['listing_plan', 99900], ['listing_renewal', 99900], ['donation', 50000]];
const payments: any[] = [];
for (let i = 0; i < 42; i++) {
  const [flow, amount] = pick(FLOWS); const created = ago(int(0, 70));
  const status = pick(['paid', 'paid', 'paid', 'paid', 'created', 'created', 'refunded']);
  payments.push({
    id: `pay${i}`, orderId: `order_DEMO${1000 + i}`, paymentId: status === 'created' ? null : `pay_DEMO${5000 + i}`,
    referenceId: `ref-${i}`, flow, amount, status, createdAt: created, paidAt: status === 'created' ? null : created,
    refundedAt: status === 'refunded' ? created : null, refundReason: status === 'refunded' ? 'refunded by admin' : null,
    breakup: { base: Math.round(amount / 1.18), gst: amount - Math.round(amount / 1.18) },
  });
}
payments.push({ ...payments[0], id: 'pay-owed', orderId: 'order_DEMO_OWED', status: 'paid', refundedAt: null,
  refundReason: 'booking cancelled', refundError: 'Gateway refused the refund' });

// ---- spots, hosts waiting, stats --------------------------------------------------------------
const SPOTS = ['Tiger Hill', 'Batasia Loop', 'Peace Pagoda', 'Rock Garden', 'Mirik Lake', 'Happy Valley Tea Estate', 'Ghoom Monastery', 'Sandakphu', 'Lamahatta Eco Park', 'Deolo Hill'];
const spots = SPOTS.map((t, i) => ({ id: `s${i}`, title: t, location: pick(PLACES), published: i < 8, featured: i < 3, sort_order: i,
  price: 0, review_count: int(0, 40), image: null, latitude: null, longitude: null, extras: {} }));

const STEPS = ['review_documents', 'review_documents', 'review_documents', 'upload_documents', 'upload_documents', 'fix_rejected', 'finish_profile', 'pay_plan'];
const DOCS = [{ doc_type: 'id', label: 'ID proof' }, { doc_type: 'address', label: 'Address proof' }, { doc_type: 'licence', label: 'Trade licence' }];
const hostsWaiting = STEPS.map((step, i) => {
  const u = users[i + 1];
  return {
    provider_id: u.providerId, business_name: u.businessName || 'New host', business_type: 'homestay', owner_name: u.name, phone: u.phone,
    plan_status: 'none', kyc_status: 'pending', created_at: ago(int(1, 30)), next_step: step,
    profile_missing: step === 'finish_profile' ? [{ key: 'photos', label: 'Photos' }] : [], profile_left: [],
    documents: DOCS.map((d, k) => ({ ...d, required: true,
      state: step === 'upload_documents' && k > 0 ? 'missing' : step === 'fix_rejected' && k === 1 ? 'rejected' : 'uploaded' })),
    listings: listings.filter((l) => l.providerId === u.providerId).map((l) => ({ id: l.id, title: l.title, type: l.type, plan: { needed: false, free: false } })),
  };
});
const counts = () => hostsWaiting.reduce<Record<string, number>>((m, h) => ({ ...m, [h.next_step]: (m[h.next_step] || 0) + 1 }), {});


// ---- KYC documents: sample pictures, drawn here, clearly marked as samples ------------------
const svgDoc = (title: string, owner: string, biz: string, tone: string) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
<rect width="800" height="520" rx="28" fill="${tone}"/><rect x="24" y="24" width="752" height="472" rx="20" fill="#fff" opacity=".92"/>
<text x="56" y="96" font-family="Arial" font-size="34" font-weight="700" fill="#1a1a1a">${title}</text>
<text x="56" y="132" font-family="Arial" font-size="18" fill="#666">Government of India · SAMPLE FOR DEMO</text>
<rect x="56" y="170" width="170" height="210" rx="12" fill="#e5e5e5"/><circle cx="141" cy="245" r="42" fill="#c9c9c9"/><rect x="86" y="300" width="110" height="60" rx="30" fill="#c9c9c9"/>
<text x="260" y="200" font-family="Arial" font-size="16" fill="#888">NAME</text><text x="260" y="228" font-family="Arial" font-size="26" font-weight="700" fill="#1a1a1a">${owner}</text>
<text x="260" y="272" font-family="Arial" font-size="16" fill="#888">BUSINESS</text><text x="260" y="300" font-family="Arial" font-size="22" fill="#1a1a1a">${biz}</text>
<text x="260" y="344" font-family="Arial" font-size="16" fill="#888">NUMBER</text><text x="260" y="372" font-family="Arial" font-size="22" letter-spacing="3" fill="#1a1a1a">XXXX XXXX ${int(1000, 9999)}</text>
<text x="400" y="460" text-anchor="middle" font-family="Arial" font-size="64" font-weight="700" fill="#d00" opacity=".12" transform="rotate(-12 400 460)">SAMPLE</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};
const DOC_TONE: Record<string, string> = { id: '#3b6ea8', address: '#4f8a5b', licence: '#a8743b' };
const kycDocs: any[] = [];
hostsWaiting.forEach((h, i) => {
  h.documents.forEach((d, k) => {
    if (d.state === 'missing') return;
    const status = h.next_step === 'review_documents' ? 'pending' : d.state === 'rejected' ? 'rejected' : i % 2 ? 'approved' : 'pending';
    kycDocs.push({
      id: `kyc${i}-${k}`, provider_id: h.provider_id, doc_type: d.doc_type === 'licence' ? 'trade_licence' : d.doc_type === 'id' ? 'id_proof' : 'address_proof',
      status, rejection_reason: status === 'rejected' ? 'The photo is blurry, please upload a clearer one.' : null,
      uploaded_at: ago(int(0, 6)), reviewed_at: status === 'pending' ? null : ago(0),
      business_name: h.business_name, business_type: h.business_type, owner_name: h.owner_name,
      file_url: svgDoc(d.label, h.owner_name, h.business_name, DOC_TONE[d.doc_type]),
    });
  });
});

/** A host whose documents are all approved leaves the waiting list and goes live. */
function settleHost(providerId: string) {
  const h = hostsWaiting.find((x) => x.provider_id === providerId);
  if (!h) return;
  const mine = kycDocs.filter((d) => d.provider_id === providerId);
  for (const d of h.documents) {
    const doc = mine.find((x) => x.doc_type.startsWith(d.doc_type === 'licence' ? 'trade' : d.doc_type));
    d.state = doc ? (doc.status === 'approved' ? 'approved' : doc.status === 'rejected' ? 'rejected' : 'uploaded') : 'missing';
  }
  if (h.documents.every((d) => d.state === 'approved')) {
    hostsWaiting.splice(hostsWaiting.indexOf(h), 1);
    const u = users.find((x) => x.providerId === providerId);
    if (u) u.providerStatus = 'active';
  } else if (h.documents.some((d) => d.state === 'rejected')) h.next_step = 'fix_rejected';
  else if (h.documents.some((d) => d.state === 'missing')) h.next_step = 'upload_documents';
  else h.next_step = 'review_documents';
}

const maintenance = { enabled: false, source: 'admin', env_default: false, updated_at: null as string | null };

/** Figures are worked out from the rows on every request, so they follow every action. */
function stats() {
  const travellers = users.filter((u) => u.role === 'user');
  return {
    users: users.filter((u) => u.role !== 'admin').length,
    providers: users.filter((u) => u.role === 'provider').length,
    active_services: listings.length, listings: listings.length,
    bookings: bookings.length, payments: payments.filter((p) => p.status !== 'created').length,
    paid_bookings: bookings.filter((b) => b.status === 'confirmed').length,
    active_passes: travellers.filter((u) => u.supportExpiresAt && Date.parse(u.supportExpiresAt) > Date.now()).length,
    traveller_profiles: travellers.filter((u) => u.travellerType).length, post_comments: 37, open_feedback: 4, open_deliveries: 2,
  };
}

const DEMO_USER = { id: 'admin', name: 'Studio 1947', role: 'admin', phone: '9000000000' };

// ---- routing ----------------------------------------------------------------------------------
const reply = (config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse =>
  ({ data, status, statusText: String(status), headers: {}, config } as AxiosResponse);
class Refusal {
  status: number; detail: string;
  constructor(status: number, detail: string) { this.status = status; this.detail = detail; }
}
const body = (config: InternalAxiosRequestConfig) => {
  try { return typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {}; } catch { return {}; }
};
const remove = (rows: any[], id: string) => { const i = rows.findIndex((r) => r.id === id); if (i < 0) throw new Refusal(404, 'Not found'); return rows.splice(i, 1)[0]; };
const find = (rows: any[], id: string) => { const r = rows.find((x) => x.id === id); if (!r) throw new Refusal(404, 'Not found'); return r; };

type Route = [method: string, pattern: RegExp, handle: (m: string[], config: InternalAxiosRequestConfig) => unknown];
const ROUTES: Route[] = [
  ['post', /^\/auth\/admin\/login$/, () => ({ token: 'demo', user: DEMO_USER })],
  ['get', /^\/auth\/me$/, () => ({ user: DEMO_USER })],
  ['get', /^\/admin\/stats$/, () => stats()],
  ['get', /^\/admin\/users$/, () => ({ items: users })],
  ['get', /^\/admin\/listings$/, () => ({ items: listings })],
  ['get', /^\/admin\/spots$/, () => ({ items: spots })],
  ['get', /^\/admin\/bookings$/, () => ({ items: bookings })],
  ['get', /^\/admin\/payments$/, () => ({ items: payments })],
  ['get', /^\/admin\/hosts\/waiting$/, () => ({ hosts: hostsWaiting, counts: counts() })],
  ['get', /^\/admin\/settings\/maintenance$/, () => maintenance],
  // Clean-up checks: sample findings so each card shows something; fixes report success.
  ['get', /^\/admin\/maintenance\/photos$/, () => ({ count: 2, changes: [
    { table: 'listings', column: 'image', id: 'l3', before: 'https://1darjeeling.in/uploads/a.jpg', after: 'https://aanganerp.in/uploads/a.jpg' },
    { table: 'users', column: 'avatar', id: 'u7', before: 'https://1darjeeling.in/u/7.png', after: 'https://aanganerp.in/u/7.png' }] })],
  ['post', /^\/admin\/maintenance\/photos\/repair$/, () => ({ updated: 2 })],
  ['get', /^\/admin\/maintenance\/demo$/, () => ({ remove: [{ id: 'd1', title: 'Mist & Pine Homestay', type: 'homestay', bookings: 0, reviews: 0, saves: 0, stock_photos: 3 }], booked: [], adminOwned: [], stockPhotos: [] })],
  ['post', /^\/admin\/maintenance\/demo\/delete$/, () => ({ deleted: 1 })],
  ['get', /^\/admin\/maintenance\/content$/, () => ({ items: listings.filter((l) => /^test$/i.test(l.title)).map((l) => ({ kind: 'listing', id: l.id, label: l.title, type: l.type, problems: ['Name looks like a test'] })) })],
  ['get', /^\/admin\/maintenance\/storage$/, () => ({ unused_total: 0, buckets: [{ bucket: 'kyc', total: 13, used: 13, unused: [] }, { bucket: 'listings', total: 48, used: 48, unused: [] }] })],
  ['get', /^\/admin\/cleanup\/preview$/, () => ({ users: users.filter((u) => u.role !== 'admin').length, travellers: users.filter((u) => u.role === 'user').length,
    hosts: users.filter((u) => u.role === 'provider').length, listings: listings.length, bookings: bookings.length, payments: payments.length,
    settled_payments: payments.filter((p) => p.status === 'paid').length, kyc_documents: kycDocs.length, phrase: 'DELETE ALL USERS' })],
  ['post', /^\/admin\/cleanup\/users$/, () => { throw new Refusal(403, 'Turned off in demo mode: nothing was deleted.'); }],
  ['put', /^\/admin\/settings\/maintenance$/, (_m, c) => {
    maintenance.enabled = !!body(c).enabled; maintenance.updated_at = new Date().toISOString(); return maintenance;
  }],
  ['get', /^\/admin\/kyc$/, (_m, c) => {
    const p = c.params || {};
    const rows = kycDocs.filter((d) => !p.status || d.status === p.status)
      .sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
    const off = Number(p.offset) || 0; const lim = Number(p.limit) || 20;
    return { documents: rows.slice(off, off + lim), total: rows.length };
  }],
  ['post', /^\/admin\/kyc\/([^/]+)\/review$/, ([, id], c) => {
    const d = find(kycDocs, id); const { decision, reason } = body(c);
    if (decision === 'reject' && !String(reason || '').trim()) throw new Refusal(400, 'A reason is required to reject.');
    d.status = decision === 'approve' ? 'approved' : 'rejected';
    d.rejection_reason = decision === 'reject' ? reason : null;
    d.reviewed_at = new Date().toISOString();
    settleHost(d.provider_id);
    return { ok: true };
  }],
  ['patch', /^\/bookings\/([^/]+)\/(confirm|cancel)$/, ([, id, action]) => {
    const b = find(bookings, id);
    if (b.status === 'cancelled') throw new Refusal(409, 'This booking is already cancelled.');
    if (action === 'confirm') { b.status = 'accepted'; b.awaitingHost = false; }
    else {
      b.status = 'cancelled'; b.awaitingHost = false; b.cancelledBy = 'admin'; b.cancelReason = 'other';
    }
    return { booking: b };
  }],
  ['post', /^\/admin\/payments\/([^/]+)\/refund$/, ([, id]) => {
    const p = find(payments, id);
    if (p.refundedAt || p.status === 'refunded') return { refunded: false };
    if (p.status !== 'paid') throw new Refusal(409, 'Only a paid order can be refunded.');
    p.status = 'refunded'; p.refundedAt = new Date().toISOString(); p.refundReason ||= 'refunded by admin'; p.refundError = null;
    return { refunded: true };
  }],
  ['delete', /^\/admin\/users\/([^/]+)$/, ([, id]) => {
    const u = find(users, id);
    if (u.role === 'admin') throw new Refusal(403, 'An admin account cannot be deleted here.');
    remove(users, id);
    if (u.providerId) for (const l of listings.filter((x) => x.providerId === u.providerId)) remove(listings, l.id);
    return { ok: true };
  }],
  ['delete', /^\/admin\/listings\/([^/]+)$/, ([, id]) => { remove(listings, id); return { ok: true }; }],
  ['patch', /^\/admin\/listings\/([^/]+)$/, ([, id], c) => {
    const l = find(listings, id); const b = body(c);
    if (b.title !== undefined && !String(b.title).trim()) throw new Refusal(400, 'A listing needs a name.');
    if (b.price !== undefined && !(Number(b.price) >= 0)) throw new Refusal(400, 'Price must be a number.');
    // As the server (backend routes/admin.ts): no type change, and who asked is required.
    if (b.type !== undefined) throw new Refusal(400, 'These cannot be changed here: type');
    if (!String(b.asked_by || '').trim()) throw new Refusal(400, 'Say who asked for this change');
    const allowed = ['title', 'location', 'price', 'description', 'hidden'];
    const changed: string[] = [];
    for (const k of allowed) if (b[k] !== undefined) { l[k] = k === 'price' ? Number(b[k]) : b[k]; changed.push(k); }
    l.updatedAt = new Date().toISOString();
    if (l.providerId) {
      hostNotes.unshift({ id: `n${hostNotes.length + 1}`, provider_id: l.providerId, listing_id: l.id, admin_id: 'demo', admin_name: 'Demo admin',
        text: `Edited "${l.title}": ${changed.join(', ')}. Asked by: ${b.asked_by}${b.request ? ` ("${b.request}")` : ''}.`, created_at: l.updatedAt });
    }
    return { item: l };
  }],
  ['get', /^\/admin\/providers\/([^/]+)\/notes$/, ([, pid]) => ({ notes: hostNotes.filter((n) => n.provider_id === pid) })],
  ['post', /^\/admin\/providers\/([^/]+)\/notes$/, ([, pid], c) => {
    const text = String(body(c).text || '').trim();
    if (!text) throw new Refusal(400, 'Write the note first');
    const note = { id: `n${hostNotes.length + 1}`, provider_id: pid, listing_id: null, admin_id: 'demo', admin_name: 'Demo admin', text, created_at: new Date().toISOString() };
    hostNotes.unshift(note);
    return { note };
  }],
  ['put', /^\/admin\/providers\/([^/]+)\/status$/, ([, pid], c) => {
    const u = users.find((x) => x.providerId === pid);
    if (!u) throw new Refusal(404, 'Host not found');
    u.providerStatus = body(c).status; return { ok: true };
  }],
  ['post', /^\/admin\/spots\/([^/]+)\/publish$/, ([, id], c) => {
    const s = find(spots, id); const b = body(c);
    s.published = typeof b.published === 'boolean' ? b.published : !s.published; return { spot: s };
  }],
  ['patch', /^\/admin\/spots\/([^/]+)$/, ([, id], c) => { const s = find(spots, id); Object.assign(s, body(c)); return { spot: s }; }],
  ['delete', /^\/admin\/spots\/([^/]+)$/, ([, id]) => { remove(spots, id); return { ok: true }; }],
  ['post', /^\/admin\/seed$/, () => ({ seeded: 0 })],
  ['get', /^\/admin\/reports$/, () => ({ reports: [] })],
  ['get', /^\/posts\/admin\/list$/, () => ({ posts: [] })],
  ['get', /^\/posts\/admin\/comments$/, () => ({ comments: [] })],
  ['get', /^\/deliveries\/admin$/, () => ({ items: [], counts: {} })],
  ['get', /^\/admin\/spots\/suggestions$/, () => ({ items: [], counts: {} })],
  ['get', /^\/admin\/broadcasts$/, () => ({ items: [] })],
];

export const demoAdapter: AxiosAdapter = async (config) => {
  await new Promise((r) => setTimeout(r, 150)); // feel like a network
  const path = (config.url || '').split('?')[0];
  const method = (config.method || 'get').toLowerCase();
  const fail = (status: number, detail: string) => {
    const err: any = new Error(detail);
    err.response = reply(config, status, { detail });
    err.config = config;
    return err;
  };
  for (const [m, re, handle] of ROUTES) {
    const hit = m === method ? path.match(re) : null;
    if (!hit) continue;
    try {
      // A copy, so React sees new objects after an action changes a row.
      return reply(config, 200, JSON.parse(JSON.stringify(handle(hit, config))));
    } catch (e) {
      if (e instanceof Refusal) throw fail(e.status, e.detail);
      throw e;
    }
  }
  // Screens whose data the demo does not fake answer like a server that refuses, so each shows
  // its own "could not" message instead of breaking.
  throw fail(503, 'Not available in demo mode: connect the real backend for this.');
};
