# Keeping the website, PWA and app the same

Three products, two codebases:

| Product | Code | Branch that ships |
|---|---|---|
| Website | this repo, `frontend/` | `prod` |
| PWA (website installed on a phone) | the same code as the website | `prod` |
| Mobile app | [1-Darjeeling-Mobile-App](https://github.com/Studio-1947/1-Darjeeling-Mobile-App) | `main` |

The website and PWA cannot drift apart. The app can, so this page is about website and app.

## The rule

**A change users can see is finished when it is on both sides, or when someone has written down why not.**

## For every change

1. **Put rules on the server.** If a rule decides what people see (who is verified, what is sold out, what something costs), the server works it out and sends the answer. Both sides then show the same thing without sharing code. `aangan_verified` works this way.
2. **Use the same words.** Copy labels from the other side, in all four languages.
3. **Fill in "Website and app" in the PR template.** Link the matching PR, or say why there is none.
4. **Merge in order:** server and website first, app on a later night (app repo, `docs/RELEASE_RULES.md`).

## Before every app release

Check out the branches that will ship, then from this repo run:

```sh
node scripts/parity-check.mjs ../1-Darjeeling-Mobile-App
```

It takes a second and lists server calls only one side makes (usually a missing feature), and shared values that differ. For each line, do one of these:

- **Fix it**, or open an issue for the side that is behind.
- **Keep it on purpose:** add it to `docs/parity-known.json` with the reason.

The script cannot see layout, wording or colours. For screens that changed, open both at phone width (390 px) next to each other, in light and dark, and compare.

## Where shared rules live

Change one of these and the other needs the same change. Names match on purpose, so you can search for them.

| Rule | Server | Website | App |
|---|---|---|---|
| aangan Verified badge and order | `lib/aanganVerified.ts` | `lib/verified.ts` | `src/lib/verified.ts` |
| Who sleeps in which room, extra mattress | `lib/bookingDetails.ts` | `lib/roomFit.ts` | `src/lib/roomFit.ts` |
| Badge and status wording | | `locales/*.json` | `src/i18n` |

## Open differences (20 December 2026)

| What | Where it stands |
|---|---|
| Checking free dates before sending a booking request | The website only finds out when the request is sent. The app asks on the stay page, but treats one booked room as a full house. Both fixed in #349 and app #37; remove this row once they are live. |
| Payment made but the payment window never reports back | The website keeps asking the server until the order is paid. The app does not, so closing the window after paying reads as cancelled. Fixed in app #38; remove this row once it is live. |
| Deleting your account | One tap in the app. The website explains how, by app or by email. |
| Touch feedback | App only. Android browsers could vibrate; iPhone browsers cannot be relied on to. |

## Different on purpose

Phone patterns stay: booking on its own screen, filters in a sheet, host bookings and listings as their own screens. The full side-by-side from 6 November 2026 is in the app repo, `docs/PARITY_2026-11-06.md`.
