# aangan console redesign (frontend-admin)

Designed in the Aangan-app-Dashboard repository and brought into the monorepo on 2026-12-18. Same
stack (React 19, Vite, TypeScript, Tailwind 3), plus `leaflet` for the live map.

## Brought in on 2026-12-18

- **Listing edits on a host's request** call `PATCH /admin/listings/:id` (new, backend `routes/admin.ts`):
  title, location, price, description and hidden. The type is shown, not edited (it drives the
  listing's fields, plan and documents). Who asked is required.
- **Hide** is a real server flag (`listings.hidden_at`, backend `lib/listingHidden.ts`): out of search,
  the feed, the host's page and bookings until shown again; the host still sees it.
- **Team notes** live on the server (`admin_host_notes`, `GET/POST /admin/providers/:id/notes`), seen by
  every admin. Listing edits write their note there.
- **Mobile app release** (version, build, what's new; from PR #341) moved from the old Overview to
  Website & App (`components/admin/AppReleaseCard.tsx`).
- **Map tiles** are OpenStreetMap's (`components/LiveMap.tsx`); CARTO's free basemaps are for
  non-commercial use. Dark mode dims them with a CSS filter.

## Deploying

Nothing new to configure. The existing pipeline already does everything:

- CI (`.github/workflows/ci.yml`, job `admin`): `npm ci`, `npm run build`, `npm audit --audit-level=high --omit=dev`.
  All three pass on this version (build includes `tsc`; audit reports 0 vulnerabilities).
- Image (`deploy/nginx/Dockerfile`, stage `admin-build`): `VITE_BASE_PATH=/admin/`, `VITE_API_URL=/api`, `npm run build`.
- nginx (`deploy/nginx/app.conf`): `location /admin/` already falls back to `/admin/index.html`, so the
  new addresses (`/admin/people`, `/admin/bookings/analytics`, …) work on reload with no change.
- CSP (`deploy/nginx/snippets/csp-admin.conf`): fonts are still the self-hosted DM Sans, no third-party
  script or request was added, no inline script (the theme is applied from `main.tsx`).

## What changed

**Light and dark mode.** Every colour is a CSS variable (`src/index.css`, `tailwind.config.js`), switched
by one `dark` class on `<html>`. The choice is saved per device (`aangan_admin_theme` in localStorage)
and starts from the device's own setting. The switch is at the foot of the menu.

**Colour means status only.** green = success (live, paid, approved), amber = warning (waiting, pending),
red = danger (cancelled, rejected, delete), blue = information. Headings, active tabs, primary buttons,
links and charts are black and white. The existing Tailwind names keep working (`pine`, `flag`, `gold`,
`ink`, `mist`), now pointing at those meanings; decorative red/green/teal uses in existing screens were
made neutral. WhatsApp buttons keep WhatsApp's green.

**A menu instead of tabs.** `src/components/layout/Shell.tsx`: grouped sections with live counts, a drawer
on phones, log out and the theme switch on every screen.

| Address | Section | Built from |
|---|---|---|
| `/` | Home | new: figures, "Needs you" queue, sign-ups, hosts going live, booking outcomes, Quick Insights |
| `/bookings/analytics` | Booking analytics | new, from `/admin/bookings` + users + listings |
| `/insights` | Map & segments | new: town map, pincodes, segment builder with CSV download, growth |
| `/people` | Travellers & hosts | existing `UsersTab` + group cards |
| `/listings` | Listings & bookings | existing `ListingsTab` and `BookingsTab` + summary and checks |
| `/kyc` | Verify hosts | existing page, unchanged |
| `/payments` | Payments | existing `PaymentsTab` + figures |
| `/notifications`, `/feedback`, `/moderation`, `/deliveries` | | existing pages, unchanged |
| `/content` | Spots, referrals & search | existing `SpotsTab` (+ form), `PlaceSuggestionsTab`, `ReferralsTab`, `SearchInsightsTab` |
| `/system` | Website & clean-up | existing maintenance switch, seed, `MaintenanceTab` |

**Filters in every section.** `src/components/Filters.tsx`: search + native dropdowns (the phone's own
picker on mobile), a live "Showing N of M" count and Clear. Screens that already had filters (KYC,
Feedback, Moderation, Deliveries, Spots, Referrals, Search) keep theirs.

**Mobile.** Every screen was rendered at 390 px and 1280 px in both themes: no horizontal scrolling,
wide tables scroll inside their own box, the menu becomes a drawer.

**Shared data.** `src/context/AdminDataContext.tsx` holds what `pages/Admin.tsx` used to load and every
row action it handled (seed, delete user, delete listing, suspend/activate host), unchanged. Spot
actions moved, unchanged, to `pages/Content.tsx`. `pages/Admin.tsx` and `components/admin/OverviewTab.tsx`
are removed; the maintenance switch now lives in `components/admin/MaintenanceSwitch.tsx`.

## Where the numbers come from

Every figure is computed from what the admin API already returns.

- Self-bookings (Booking analytics → Who booked): the guest's account owns the business that owns the listing.
- Who cancelled and why: `bookings.cancelledBy` and `bookings.cancelReason`.
- Host groups and "Needs you": `/admin/hosts/waiting` `counts` by `next_step`.
- "Looks wrong" listings: price under a fifth of the median for its type, the same host listing the same
  title and type more than once, or a test-looking title.
- The map places listings by matching their `location` text against a small table of town centres
  (`pages/Insights.tsx`, `TOWNS` / `ALIASES`). Anything unmatched is listed under the map, never guessed.
  Add a town there when a new area starts listing.

## Tests

`tests/walk/admin-walk.cjs` still finds: `data-testid="admin-page"` on `/`, the stat cards by their exact
labels inside `.mist-panel`, the "Paid Bookings Rate" row, `stat-active-passes`, a Log out button on every
screen, and every existing page's test ids. Its step 2 now visits each menu section by
address (`/hosts`, `/travellers`, `/listings`, `/bookings/requests`, `/bookings/analytics`, `/content`,
`/payments`, `/system`, `/`).
