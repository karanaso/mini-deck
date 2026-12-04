# Spec Delta

## ADDED Requirements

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
