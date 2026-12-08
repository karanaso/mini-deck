# link-sharing Specification

## Purpose

Lets people share a deck through unguessable edit and view links without creating accounts, while keeping the edit link unavailable to view-only participants.

## Requirements

### Requirement: Work without accounts

The system SHALL NOT require sign-up or sign-in to create, edit, present, or view a deck. Access MUST be determined solely by the link used to open the deck.

#### Scenario: Create and edit without signing in

- **WHEN** a first-time visitor creates a deck and edits a slide
- **THEN** the work is saved without any account prompt

#### Scenario: View without signing in

- **WHEN** a recipient opens a view link in a private browser window
- **THEN** the deck is displayed without a sign-in prompt

### Requirement: Open an edit link

A valid edit link SHALL open the deck with editing, presenting, and link-sharing capabilities. When the deck is PIN-protected, the matching edit PIN MUST be entered first.

#### Scenario: Edit link opens the editor

- **WHEN** a participant opens a valid edit link for a link-only deck
- **THEN** the editor loads with slide and element controls enabled
- **AND** the share dialog is available

#### Scenario: Protected edit link needs its PIN

- **WHEN** a participant opens a valid edit link for a PIN-protected deck
- **THEN** the editor remains locked until the edit PIN is accepted

### Requirement: Open a view link

A valid view link SHALL open the deck in a read-only mode that supports viewing, navigating slides, presenting, and exporting, but not editing or revealing the edit link. When the deck is PIN-protected, the matching view PIN MUST be entered first.

#### Scenario: View link opens read-only

- **WHEN** a participant opens a valid view link for a link-only deck
- **THEN** the deck is displayed without editing, upload, or rename controls

#### Scenario: View link cannot reveal the edit link

- **WHEN** a participant with a view link inspects the page and available actions
- **THEN** the edit link or edit token is not present or derivable from what the client receives

#### Scenario: Viewer can present

- **WHEN** a participant with a view link starts presentation mode
- **THEN** the deck is presented without editing controls

#### Scenario: Protected view link needs its PIN

- **WHEN** a participant opens a valid view link for a PIN-protected deck
- **THEN** the deck remains hidden until the view PIN is accepted

### Requirement: Reject invalid links

The system SHALL reject unknown deck identifiers and invalid tokens with a not-found response that does not reveal whether a deck exists or which part of the link was wrong.

#### Scenario: Unknown deck

- **WHEN** a visitor opens a link for a deck that does not exist
- **THEN** a not-found page is shown

#### Scenario: Tampered token

- **WHEN** a visitor changes one character of a valid edit token
- **THEN** access is denied and the deck content is not displayed

### Requirement: Provide a share dialog

The system SHALL give editors a share dialog that displays the available edit/view links and, when available on that browser, the join code and role PINs, with copy actions. For a protected deck, the dialog MUST offer an editor-only access reset and warn that anyone holding a link or code plus its PIN can use it without signing in. For an open deck, the dialog MUST show that no PINs are required, MUST display the join code when the browser knows it, and MUST NOT offer an access reset.

#### Scenario: Copy the view link

- **WHEN** an editor opens the share dialog from a link-opened session and copies the view link
- **THEN** the clipboard contains the view link
- **AND** the interface confirms the copy

#### Scenario: Copy the edit link

- **WHEN** an editor copies the edit link and sends it to a collaborator
- **THEN** the collaborator can open the deck with editing enabled after entering the edit PIN when the deck is protected

#### Scenario: Copy the join code

- **WHEN** an editor copies the join code
- **THEN** the clipboard contains all seven digits
- **AND** the recipient can use it from the landing page

#### Scenario: Code-joined editor shares access

- **WHEN** an editor joined using the join code and opens the share dialog
- **THEN** the dialog shows the join code and PINs for a protected deck
- **AND** it does not claim that the original links are available on that browser

#### Scenario: Share warning is visible

- **WHEN** the share dialog is open for a PIN-protected deck
- **THEN** it states that a link or join code plus its role PIN is required and that anyone holding both can access the deck without an account

#### Scenario: Open deck share dialog

- **WHEN** an editor opens the share dialog for an open deck
- **THEN** the dialog shows the edit and view links
- **AND** it shows the join code when this browser knows it
- **AND** it does not show PIN fields or an access reset action

### Requirement: Protect link capabilities

Deck and token identifiers MUST be generated with enough randomness to resist guessing, and every deck session request and collaboration connection MUST validate its token or unlock session on the server. Join codes MUST be unique and non-sequential. A view credential MUST NOT be exchangeable for editing rights, and neither a raw link token nor a join code MUST bypass role PIN protection.

#### Scenario: View token cannot escalate

- **WHEN** a participant uses a view token or view unlock session on an editing endpoint or edit WebSocket connection
- **THEN** the request is rejected as unauthorized

#### Scenario: Tokens are not sequential

- **WHEN** two decks are created in succession
- **THEN** their identifiers, tokens, and join codes do not follow a predictable sequence

#### Scenario: Link alone does not bypass a PIN

- **WHEN** a protected deck's edit token is used without a valid edit unlock session
- **THEN** the protected operations are rejected

#### Scenario: Join code alone does not bypass a PIN

- **WHEN** a protected deck's join code is used without a valid role unlock session
- **THEN** deck content and protected operations remain unavailable

#### Scenario: Unlock session is bound to the deck

- **WHEN** an unlock session is presented for a different deck or role
- **THEN** it is rejected

### Requirement: List recent decks on the device

The landing page SHALL list decks opened with an edit link on the current device, showing the title last observed on that device and when it was last opened. The stored title MUST update whenever the deck title changes during an open session. Selecting an entry MUST reopen the deck's editor. View-only visits MUST NOT create an editable recent entry.

#### Scenario: Recent deck after creation

- **WHEN** a visitor creates a deck and returns to the landing page
- **THEN** the deck appears in the recent list with its title

#### Scenario: Renamed deck in recent list

- **WHEN** an editor renames a deck and returns to the landing page
- **THEN** the recent list shows the new title

#### Scenario: Remove a recent entry

- **WHEN** a visitor removes a deck from the recent list
- **THEN** it disappears from the list on that device
- **AND** its existing links remain valid

### Requirement: Keep recent-deck data on the device

The recent-decks list SHALL be stored locally on the device and MUST NOT be exposed to other visitors. Clearing browser storage MAY remove the list without affecting the deck or its links.

#### Scenario: Another browser does not see recents

- **WHEN** a visitor opens the landing page in a different browser profile
- **THEN** decks created in the first browser are not listed

#### Scenario: Clearing storage loses only the list

- **WHEN** a visitor clears site storage and reopens the landing page
- **THEN** the recent list is empty
- **AND** a previously saved edit link still opens its deck

### Requirement: Create deck access values

Every newly created protected deck SHALL receive a unique seven-digit join code, a random six-digit edit PIN, and a random six-digit view PIN. A deck created in open mode SHALL receive a unique seven-digit join code but MUST NOT receive role PINs. Values MUST come from a cryptographically secure source and MAY begin with zero; when PINs are generated they MUST differ. The creator MUST be shown the join code once, plus both PINs once when the deck is protected, and role PINs MUST be stored only as salted hashes.

#### Scenario: Create a protected deck

- **WHEN** a visitor creates a new deck in the default protected mode
- **THEN** the system assigns a seven-digit join code, a six-digit edit PIN, and a six-digit view PIN
- **AND** all three values are shown once in the creation flow
- **AND** neither PIN is stored in plaintext on the server

#### Scenario: Create an open deck

- **WHEN** a visitor creates a new deck in open mode
- **THEN** the system assigns a seven-digit join code
- **AND** no edit PIN, view PIN, or PIN hash is created
- **AND** the creation flow shows the join code and does not show PIN values

#### Scenario: Join code is unique

- **WHEN** two decks are created in succession
- **THEN** their join codes differ
- **AND** a join code resolves to at most one deck

#### Scenario: Leading zero is valid

- **WHEN** a generated join code is `0042719` or a generated PIN is `004271`
- **THEN** the interface displays every digit and accepts the value with its leading zero

#### Scenario: PINs differ

- **WHEN** the edit and view PINs are generated
- **THEN** they are not identical

### Requirement: Find a deck by join code

The landing page SHALL let a visitor enter a seven-digit join code. A valid code MUST resolve to the deck and show its title, then offer Edit and View as role choices. For a protected deck, the chosen role PIN MUST be requested before loading deck content. For an open deck, choosing a role MUST open the deck with that role without asking for a PIN. An unknown code MUST show the generic not-found state without revealing whether a deck exists.

#### Scenario: Valid code finds the deck

- **WHEN** a visitor enters a valid join code
- **THEN** the deck title is shown
- **AND** the visitor can choose Edit or View

#### Scenario: Invalid code stays generic

- **WHEN** a visitor enters an unknown join code
- **THEN** a not-found message is shown
- **AND** no deck title or identifier is revealed

#### Scenario: Role choice comes before the PIN

- **WHEN** a visitor chooses View after a valid code lookup for a protected deck
- **THEN** the view PIN is requested
- **AND** the deck is not loaded before that PIN succeeds

#### Scenario: Open deck skips the PIN

- **WHEN** a visitor chooses Edit or View after a valid code lookup for an open deck
- **THEN** the deck opens with the chosen role
- **AND** no PIN input is requested

### Requirement: Unlock a protected deck

Opening a PIN-protected deck link, or choosing a role after a join-code lookup for a protected deck, SHALL ask for the PIN matching that role before loading deck content, editor controls, or live collaboration. A correct PIN MUST create an unlock session; a wrong PIN MUST reveal no deck content and MUST show a generic invalid-PIN message. An open deck MUST NOT ask for a PIN.

#### Scenario: Edit link asks for the edit PIN

- **WHEN** a participant opens a protected edit link without a remembered session
- **THEN** the deck is not loaded and an edit-PIN prompt is shown

#### Scenario: View link asks for the view PIN

- **WHEN** a participant opens a protected view link without a remembered session
- **THEN** the deck is not loaded and a view-PIN prompt is shown

#### Scenario: Join code asks for the chosen role PIN

- **WHEN** a participant chooses Edit or View after a valid join-code lookup for a protected deck
- **THEN** the PIN for that role is requested

#### Scenario: Open deck loads without a PIN

- **WHEN** a participant opens an open deck's edit or view link
- **THEN** the deck opens with that link's role without a PIN prompt or unlock session

#### Scenario: Correct PIN opens the deck

- **WHEN** a participant enters the PIN matching the link or chosen role
- **THEN** the deck opens with that role's normal capabilities

#### Scenario: Wrong PIN stays locked

- **WHEN** a participant enters an incorrect PIN
- **THEN** the deck content remains hidden
- **AND** the prompt reports that the PIN is invalid

#### Scenario: PINs cannot escalate a role

- **WHEN** a participant enters the edit PIN after choosing View or on a view link
- **THEN** the deck remains locked or opens read-only
- **AND** editing is never granted from a view context

### Requirement: Remember unlock sessions

A successful unlock SHALL be remembered in that browser for 30 days and reused on later visits without asking for the PIN again. The session MUST be scoped to one deck and role, MUST stop working when it expires, and MUST require the PIN again after expiry or removal of browser storage.

#### Scenario: Reload does not ask again

- **WHEN** a participant unlocks a protected deck and reloads the page within 30 days
- **THEN** the deck opens without another PIN prompt

#### Scenario: Expired session asks again

- **WHEN** a remembered unlock session has expired
- **THEN** the deck remains locked until the correct PIN is entered

#### Scenario: Storage cleared

- **WHEN** a participant clears site storage and reopens the protected link
- **THEN** the PIN prompt is shown again

#### Scenario: Code entry reuses a remembered session

- **WHEN** a participant enters a valid join code in a browser with an unexpired session for that deck
- **THEN** the deck opens without asking for the PIN again

### Requirement: Enforce PIN protection on servers

For a PIN-protected deck, a raw edit or view link token alone MUST NOT authorize deck APIs, uploads, image search, or collaboration. Only a valid unlock session for that deck and role MAY authorize those operations, and the session MUST NOT be usable for another deck.

#### Scenario: Raw link token is rejected

- **WHEN** a client sends a protected deck's edit token to a deck API without an unlock session
- **THEN** the request is rejected and no deck data is returned

#### Scenario: Raw link token cannot join collaboration

- **WHEN** a client attempts a collaboration connection to a protected deck using only the edit or view token
- **THEN** the connection is rejected as unauthorized

#### Scenario: Unlock session is scoped

- **WHEN** an unlock session for deck A is presented for deck B
- **THEN** access to deck B is denied

#### Scenario: Viewer session stays read-only

- **WHEN** a participant unlocks a view link or chooses View after a join-code lookup
- **THEN** the collaboration connection and APIs remain read-only

#### Scenario: Join code alone reveals no content

- **WHEN** a client knows a join code but has no role PIN or unlock session
- **THEN** it can resolve the deck title
- **AND** it cannot load slide content or join collaboration

### Requirement: Manage and reset access

The share dialog SHALL show a protected deck's join code and PINs on a browser that holds them, with a copy action for each. An editor with a valid unlock session SHALL be able to reset all three values for a protected deck; the reset MUST create a new join code and two new PINs, invalidate the previous values, and invalidate existing unlock sessions. An open deck has no PINs and MUST NOT offer or accept an access reset.

#### Scenario: Copy access values

- **WHEN** an editor opens the share dialog on a browser that knows the deck's join code and PINs
- **THEN** the join code, edit PIN, and view PIN are shown with separate copy actions

#### Scenario: Reset access

- **WHEN** an unlocked editor confirms an access reset on a protected deck
- **THEN** a new seven-digit join code and two new six-digit PINs are generated and displayed
- **AND** the old code, old PINs, and old unlock sessions no longer work

#### Scenario: Viewer cannot reset

- **WHEN** a participant with a view-only session opens the share dialog
- **THEN** no access reset action is available

#### Scenario: Open deck cannot reset

- **WHEN** an editor requests an access reset for an open deck
- **THEN** the request is rejected because the deck has no PIN access
- **AND** its links and join code remain unchanged

### Requirement: Limit join and PIN attempts

The system SHALL rate-limit join-code lookups and PIN attempts per client, and role PIN attempts per deck, and MUST accept at least 1000 attempts within a one-minute window before refusing further attempts temporarily with a retry message. The limit MUST recover within one minute after the threshold is exceeded. Responses MUST NOT reveal whether a deck exists or which part of a value was wrong.

#### Scenario: Repeated invalid join codes

- **WHEN** one client submits repeated unknown join codes
- **THEN** further lookups are refused with a rate-limit response after the threshold is exceeded

#### Scenario: Repeated wrong PINs

- **WHEN** one client submits repeated incorrect PINs for a deck
- **THEN** further attempts are refused with a rate-limit response after the threshold is exceeded

#### Scenario: Cooldown allows retry

- **WHEN** one minute passes after the rate limit is exceeded
- **THEN** the participant may try the correct code or PIN again

#### Scenario: At least 1000 attempts are accepted

- **WHEN** a client starts with fresh join-code and PIN limits and submits up to 1000 attempts
- **THEN** no attempt is refused by the rate limiter because of the attempt count
- **AND** invalid codes or PINs still receive their normal invalid-value response

#### Scenario: Refusal begins after the threshold

- **WHEN** a client exceeds 1000 join-code or PIN attempts within a one-minute window
- **THEN** further attempts are refused with a rate-limit response and a retry delay

#### Scenario: Every join and PIN limiter uses the threshold

- **WHEN** only the per-client join-code lookups, per-code join attempts, per-client PIN attempts, or per-deck PIN attempts limit has been exhausted
- **THEN** the request is refused with a rate-limit response
- **AND** the threshold for each of those limits is at least 1000 attempts
- **AND** each limit recovers within one minute

### Requirement: Keep existing decks link-only

Decks created before PIN support MUST continue to open through their existing edit and view links without a join code, PIN prompt, migration, or schema-version change. Every deck created after this change MUST receive a join code and either both role PINs or no PINs, depending on the access mode chosen at creation.

#### Scenario: Existing edit link opens directly

- **WHEN** a participant opens an edit link for a deck created before PIN support
- **THEN** the editor opens without a PIN prompt

#### Scenario: Existing view link opens directly

- **WHEN** a participant opens a view link for a deck created before PIN support
- **THEN** the deck opens read-only without a PIN prompt

#### Scenario: Existing deck has no join code

- **WHEN** a visitor tries a deck created before PIN support by its identifier as a join code
- **THEN** no join-code lookup succeeds for that legacy deck

#### Scenario: Open deck remains link-only

- **WHEN** a participant opens an open deck's edit or view link without a remembered session
- **THEN** the deck opens with that link's role without a PIN prompt

### Requirement: Open a read-only path URL

The system SHALL serve `/view/<deckId>/<viewToken>` as a read-only entry point. When `<viewToken>` is the deck's valid view credential, the route MUST open the deck with viewing, navigation, presentation, and export, without editing, upload, rename, or share controls. Existing `/d/<deckId>#<token>` links MUST be unaffected.

#### Scenario: Valid view URL opens read-only

- **WHEN** a participant opens `/view/<deckId>/<viewToken>` with the deck's valid view credential
- **THEN** the deck opens in the viewer role
- **AND** editing, upload, rename, and share controls are absent
- **AND** presenting and exporting remain available

#### Scenario: Existing fragment view link still works

- **WHEN** a participant opens an existing `/d/<deckId>#<viewToken>` view link
- **THEN** the deck opens read-only as before

### Requirement: Apply view-link protection to the path URL

A PIN-protected deck MUST require the view PIN on the path URL before showing content, and opening the path URL MUST NOT add an editable recent entry. The route MUST honor the same access mode as an existing view link.

#### Scenario: Protected deck asks for the view PIN

- **WHEN** a participant opens the path view URL for a PIN-protected deck without an unlock session
- **THEN** the deck content remains hidden
- **AND** the view PIN is requested before the deck loads

#### Scenario: Path view URL does not create a recent entry

- **WHEN** a participant opens a deck through the path view URL and returns to the landing page
- **THEN** no editable recent entry was added for that visit

### Requirement: Reject non-view credentials on the path URL

On the read-only path URL, a credential MUST resolve to the viewer role. An edit credential, a tampered token, or an unknown deck identifier MUST produce the generic not-found state without revealing whether the deck exists or which value was wrong, and MUST never open the editor.

#### Scenario: Edit credential is rejected

- **WHEN** a participant opens `/view/<deckId>/<viewToken>` using the deck's edit credential
- **THEN** no deck content is displayed
- **AND** the editor is not opened
- **AND** the generic not-found state is shown

#### Scenario: Unknown deck is rejected

- **WHEN** a participant opens a path view URL for a deck that does not exist
- **THEN** the generic not-found state is shown

#### Scenario: Tampered view token is rejected

- **WHEN** a participant changes one character of a valid view token in the path URL
- **THEN** access is denied
- **AND** the generic not-found state is shown

### Requirement: Protect path view URL requests

Path view URLs carry the view token in the request path, so responses MUST set `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, and the page MUST NOT send the token to third-party origins. Dynamic `lang` selection on the route MUST follow the existing deck-link behavior.

#### Scenario: Response disables referrers and caching

- **WHEN** a client requests the path view URL
- **THEN** the response includes `Referrer-Policy: no-referrer`
- **AND** the response includes `Cache-Control: no-store`

#### Scenario: Language selection works on the path URL

- **WHEN** a participant opens the path view URL with a supported `lang` query value
- **THEN** the locale preference is applied as it is for existing deck links

