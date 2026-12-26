# Spec Delta

## ADDED Requirements

### Requirement: Open a read-only PIN URL

The system SHALL serve `GET /view-ro/<deckId>/<readOnlyPin>` as a public read-only entry point that authenticates two values without a link token, a form, or a client-side exchange. For a PIN-protected deck, `<readOnlyPin>` MUST be the deck's six-digit view PIN, and the response MUST render the deck in the viewer role in the same request.

#### Scenario: Valid deck id and view PIN opens read-only

- **WHEN** a participant opens `/view-ro/<deckId>/<viewPin>` for a PIN-protected deck with the matching view PIN
- **THEN** the deck is rendered in the viewer role in that GET response
- **AND** editing, upload, rename, and share controls are absent
- **AND** presenting and exporting remain available

#### Scenario: Open deck opens without a PIN check

- **WHEN** a participant opens `/view-ro/<deckId>/<anyValue>` for an open deck that has no PIN hashes
- **THEN** the deck is rendered in the viewer role
- **AND** no PIN prompt is shown

#### Scenario: Opening the PIN URL does not require a stored session

- **WHEN** a participant opens a valid PIN URL in a fresh browser profile with no cookies or stored unlock session
- **THEN** the deck opens read-only without any prior visit

### Requirement: Restrict the PIN URL to the viewer role

The read-only PIN URL MUST NOT grant or reveal editing. It MUST authenticate against the view PIN only, so an edit PIN in that segment MUST NOT open the deck, and the edit token MUST NOT appear in the page or its data. A visit through this route MUST NOT add an editable recent entry.

#### Scenario: Edit PIN is rejected

- **WHEN** a participant opens `/view-ro/<deckId>/<editPin>` for a protected deck
- **THEN** no deck content is displayed
- **AND** the generic not-found state is shown

#### Scenario: View PIN visit adds no editable recent entry

- **WHEN** a participant opens a deck through the read-only PIN URL and returns to the landing page
- **THEN** no editable recent entry was added for that visit

### Requirement: Reject invalid PIN URLs with one generic response

An unknown deck id, a value that is not six digits, and a wrong view PIN MUST all render the same generic not-found state, so the visible response does not reveal whether the deck exists or which value was wrong. Residual timing differences are bounded by the deck id's 126 bits of entropy.

#### Scenario: Unknown deck is rejected

- **WHEN** a participant opens `/view-ro/<unknownDeckId>/<sixDigits>`
- **THEN** the generic not-found state is shown

#### Scenario: Malformed PIN is rejected

- **WHEN** a participant opens `/view-ro/<deckId>/12345` or another value that is not six digits
- **THEN** the generic not-found state is shown without a PIN attempt being evaluated

#### Scenario: Wrong PIN is rejected

- **WHEN** a participant opens `/view-ro/<deckId>/<sixDigitsThatDoNotMatch>`
- **THEN** the generic not-found state is shown

### Requirement: Rate-limit PIN URL attempts

Because the six-digit PIN is the only secret on this route, failed attempts MUST be limited per client address and per deck with a dedicated limiter that is stricter than the general PIN limiter. Only failed attempts consume the budget: successful opens, open decks, and repeated valid visits MUST NOT be throttled. When a budget is spent, the route MUST render a rate-limited page that states the retry window and MUST NOT verify the PIN.

#### Scenario: Repeated wrong PINs are throttled

- **WHEN** a client submits more failed PIN URL attempts than the configured threshold for that address or deck
- **THEN** further attempts render the rate-limited page
- **AND** a correct PIN is not accepted until the budget refills

#### Scenario: Successful opens do not consume the budget

- **WHEN** a participant opens a valid PIN URL repeatedly within the limit window
- **THEN** every visit opens the deck
- **AND** no failed-attempt budget is consumed

#### Scenario: Open decks are not throttled

- **WHEN** a participant opens an open deck through the PIN URL more times than the failed-attempt threshold
- **THEN** every visit opens the deck read-only
- **AND** no attempt budget is consumed

### Requirement: Protect PIN URL responses

The PIN appears in the request path, so responses MUST set `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, and `X-Robots-Tag: noindex`. The page MUST NOT send the PIN to third-party origins and MUST honor the existing `lang` query behaviour of deck routes.

#### Scenario: Response disables referrers, caching, and indexing

- **WHEN** a client requests the read-only PIN URL
- **THEN** the response includes `Referrer-Policy: no-referrer`
- **AND** the response includes `Cache-Control: no-store`
- **AND** the response includes `X-Robots-Tag: noindex`

#### Scenario: Language selection works on the PIN URL

- **WHEN** a participant opens the PIN URL with a supported `lang` query value
- **THEN** the locale preference is applied as it is for existing deck links
- **AND** the PIN path is preserved across the locale redirect
