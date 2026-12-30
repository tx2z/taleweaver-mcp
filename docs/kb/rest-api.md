# REST API

Sources: [`shell/api/routes.ts`](../../functions/src/shell/api/routes.ts), [`shell/api/sessions.ts`](../../functions/src/shell/api/sessions.ts), [`core/src/api.ts`](../../core/src/api.ts)

The `/api` routes are the only writes the web makes; reads go straight to Firestore ([architecture.md](architecture.md)). `apiRouter` is mounted at `/api` by `createApp`. The client side is `callApi` and its callers in [`web/src/lib/data.ts`](../../web/src/lib/data.ts). Request and response schemas are shared through [`core/src/api.ts`](../../core/src/api.ts).

## Checks, in order

1. `cache-control: no-store` on every response.
2. Rate limit per address: `RATE_MAX_REQUESTS` per `RATE_WINDOW_MS` (100 per 15 minutes), when `AppDeps.rateLimits` is on. The counter is the library's in-memory default, so it is per function instance.
3. `requireWebOrigin`: `Origin` must equal the public origin (`PUBLIC_BASE_URL`); a missing one is refused too (403).
4. `express.json` with `MAX_BODY` (2 KB).
5. `asSession(kind, handler)`: a Bearer Firebase ID token (401 without), then the session kind (403).

Errors are `{ error, message }`. An unknown route is 404; a body the parser rejects keeps its 4xx status as `invalid_request`; anything else is logged and answered 500.

Locally, the origin rule means invites work only from the origin in `PUBLIC_BASE_URL`, not from the Vite dev server.

## Session kinds

`firebaseSessions` in [`sessions.ts`](../../functions/src/shell/api/sessions.ts) verifies the ID token with revocation checked: a `google.com` sign-in is an `owner`, an `anonymous` one is a `player`, anything else is no session. These are unrelated to the MCP OAuth tokens ([auth.md](auth.md)).

## Routes

| Route | Who | Body | Success | Other answers |
|---|---|---|---|---|
| `POST /campaigns/:campaignId/invite` | owner | none | 201 `inviteCreatedSchema` | 404 |
| `DELETE /campaigns/:campaignId/invite` | owner | none | 204 | 404 |
| `PUT /campaigns/:campaignId/reading-pace` | owner | `readingPaceBodySchema` | 204 | 400, 404 |
| `POST /join` | player | `joinBodySchema` | 200 `joinedSchema` | 400, 404 `invalid_invite`, 409 `campaign_full` |
| `POST /campaigns/:campaignId/character` | player | `chooseCharacterBodySchema` | 204 | 400, 403 not joined, 404, 409 `character_taken` |

Owner routes go through `ownedCampaign`: a campaign of another user, or an id that fails `idPattern`, is 404. The `Store` methods behind each route are in [`store.ts`](../../functions/src/shell/store/store.ts) ([data-model.md](data-model.md)).

## Invites

- The token is `<campaignId>.<secret>` (`TOKEN_SECRET_BYTES` random bytes). Only its hash (`hashSecret`) is stored, as the invite's document id, so the token is returned once.
- It lasts `INVITE_LIFETIME_MS` (24 hours).
- A campaign has one invite: `Store.replaceInvite` deletes the previous one. Members who already joined stay.
- `Store.revokeInvite` deletes the invite, then every player membership and character claim: all players lose access.
- [`InviteCard.tsx`](../../web/src/components/InviteCard.tsx) builds the link `/join#<token>`; [`JoinPage.tsx`](../../web/src/pages/JoinPage.tsx) reads the fragment (`takeToken`), signs in anonymously and calls `/api/join`.

## Joining

`Store.joinWithInvite` runs in a transaction: the invite must exist and not be expired, else `invalid`. A member who joins again stays joined. A new player is refused once the campaign has `MAX_PLAYERS` (12). The membership document is what lets the player read the campaign ([`firestore.rules`](../../functions/firestore.rules)).

## Choosing a character

`Store.chooseCharacter` requires membership and an existing character. A claim document per character makes the pick exclusive; picking another releases the previous claim in the same transaction.

## Reading pace

The owner sets `slow`, `normal` or `fast` (`readingPaceSchema` in [`documents.ts`](../../core/src/documents.ts)); `Store.setReadingPace` stores it on the campaign. The server only stores it: the delay is applied by the web ([table-view.md](table-view.md)).
