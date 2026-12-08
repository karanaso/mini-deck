# Sharing and capability links

Mini Deck has no accounts. A link is the capability.

## URL shape

Fragment links are the default and keep the token out of requests:

```text
http://localhost:3000/d/{deckId}?lang={en|el}#{token}
```

The read-only path URL lets an integration that stores a deck id and a read-only code separately construct one URL:

```text
http://localhost:3000/view/{deckId}/{viewToken}?lang={en|el}
```

The fragment token is not sent to the web server, included in access logs, or forwarded in the `Referer` header. The browser shell reads the fragment, calls `POST /api/decks/{deckId}/session` with an `Authorization: Bearer` header, and passes the token to the collaboration provider.

The path URL puts the view token in the request path, so the token is visible to the web server, reverse proxy, and access logs. To limit that exposure, the proxy applies `Referrer-Policy: no-referrer` and `Cache-Control: no-store` to `/view/`, and the page sends no token to third-party origins. Prefer a fragment view link when the URL itself must stay secret.

The path URL always opens in the viewer role. An edit token in the path is rejected with the same generic not-found state as a tampered token, so it cannot be used to reach the editor. A PIN-protected deck still requires the view PIN, unlock sessions are remembered exactly as with a fragment view link, and a path visit never adds an editable recent entry.

### Read-only PIN URL

Integrations that store a deck id and the deck's six-digit read-only PIN separately can use a second path URL that authenticates with the PIN alone:

```text
http://localhost:3000/view-ro/{deckId}/{readOnlyPin}?lang={en|el}
```

The route verifies the PIN on the server during the page request and renders the deck in the viewer role without a form or a second authorization call. It never issues an editor session: the edit PIN is rejected, and the edit token is never sent to the client. An open deck (no PIN hashes) opens through the same route without checking the PIN segment.

Because the six-digit PIN is the only secret on this route, failed attempts are limited per client address and per deck. The defaults are 10 failed attempts per minute per address and 30 per minute per deck, configurable with `VIEW_PIN_IP_RATE_LIMIT` and `VIEW_PIN_DECK_RATE_LIMIT`. Only failed attempts consume the budget: a successful visit refunds its reservation, and open decks skip the limiter entirely. A simultaneous burst of successful opens larger than the bucket is briefly throttled and succeeds on retry. Once the budget is spent the route renders a rate-limited page with the retry window instead of evaluating the PIN. The PIN is part of the request path, so it appears in browser history, reverse-proxy logs, and access logs, and the route adds `X-Robots-Tag: noindex` alongside `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. The per-address budget depends on the trusted `X-Forwarded-For` chain described in `docs/deployment.md`. Prefer `/view/{deckId}/{viewToken}` when the URL itself must stay secret, and treat a deck's read-only PIN as a shareable password rather than a per-person credential.

A deck id alone opens nothing, and the route does not bypass PIN protection for decks that have one. Rotating a deck's access values with **Reset access** changes the view PIN and invalidates sessions minted from the old one.

The `lang` query parameter carries the editor's interface language. The proxy consumes a valid value, stores it in the `mini-deck-locale` cookie, and redirects to `/d/{deckId}#{token}`, `/view/{deckId}/{viewToken}`, or `/view-ro/{deckId}/{readOnlyPin}` without the query. For fragment links the browser inherits the fragment on that redirect, so the token is never sent to the server. Existing links without `lang` keep working and use the visitor's stored or browser-derived language.

`lang` is presentation-only. Changing, removing, or invalidating it never changes the deck ID, role, permissions, collaboration data, or exports. It is not an authorization input.

## Tokens

- `deckId`: 21-character nanoid (126 bits).
- `editToken`: 32 random bytes, base64url encoded.
- `viewToken`: `base64url(HMAC-SHA256(editTokenBytes, "view:" + deckId))`.
- `joinCode`: unique seven-digit deck identifier for landing-page entry.

Only SHA-256 hashes of the edit and view tokens are stored. Role resolution hashes the presented token and compares timing-safely against both hashes, checking the edit hash first. A view token cannot be exchanged for editing rights and cannot reveal the edit token.

## PINs and join codes

Deck creation asks for an access mode. A protected deck (the default) receives a unique seven-digit join code and two six-digit PINs: one for editing and one for read-only viewing. The creation dialog shows all three once and stores them in that browser. Only salted scrypt hashes of the PINs are stored; the join code is a non-secret lookup value.

A protected deck can be opened in two ways:

1. Open the edit or view link, then enter that role's PIN.
2. Enter the join code on the landing page, choose Edit or View, then enter that role's PIN.

A successful unlock is remembered for 30 days in that browser. A raw link token or join code never authorizes deck content or collaboration; the server requires the signed unlock session for protected operations. The collaboration server rejects link tokens when the deck has PIN hashes.

An open deck is created with the "Open deck (no PINs)" toggle. It receives a join code and the same edit/view links, but no PINs. The edit link opens the editor, the view link opens read-only, and joining by code skips the PIN step and grants the chosen role. Open decks cannot be converted to protected later, so the choice is permanent for that deck.

The share dialog shows the links when the session was opened through a link, plus the join code and PINs when this browser knows them. A code-joined editor sees the code and PINs instead of the original links, because the link tokens cannot be recovered from their hashes. For an open deck the dialog shows the join code and an open-access warning, and it offers no reset. **Reset access** on a protected deck generates a new code and both PINs, invalidates old values, and signs out existing unlock sessions.

Existing decks created before PIN support have no join code or PINs and continue to use link-only access.

## Roles

| Link | Capabilities |
| --- | --- |
| Edit | View, edit, upload, present, export, share |
| View | View, navigate, present, export; no edit, upload, rename, or share |

The collaboration server independently sets `readOnly` for view connections. Hocuspocus rejects document updates from those connections, even if a client is modified.

## Share dialog

The editor derives the view token locally and shows both links. Both include the current interface language as `lang`, and switching language while the dialog is open regenerates them. The dialog warns that links are bearer secrets. View sessions do not receive the edit token and cannot open the share dialog.

## Limitations

- Links have no expiry. An editor can reset a protected deck's access values, which invalidates old PINs, join codes, and unlock sessions, but the link URLs themselves remain. Open decks have no PINs to reset.
- Anyone with an edit link and the edit PIN, or the join code and the edit PIN, can edit and reshare the deck. For an open deck, the edit link or join code alone grants editing.
- An open deck cannot be made protected later; recreate the deck if PIN protection is needed.
- Asset URLs (`/api/assets/{id}`) are separate 128-bit capabilities so images can render without an authorization header. A leaked asset URL exposes that image.
- Recent decks are stored in `localStorage` on the device. Clearing site storage removes that list, not the deck or its links. Code-joined sessions are not added to recents.
- Losing the join code, both PINs, and every remembered session makes the deck unreachable without an existing edit unlock session.

## Tests

`packages/deck/test/tokens.test.ts` covers generation, derivation, hashing, and role resolution. API integration tests cover edit/view/tampered links. Playwright covers the share dialog, copied links, viewer restrictions, the URL-fragment privacy checks, language-bearing share links (first-open precedence, persistence, and parameter cleanup), the path view URL (read-only role, PIN gate, edit-token rejection, and response headers), and the read-only PIN URL (viewer entry, edit-PIN rejection, malformed and wrong PINs, and response headers).
