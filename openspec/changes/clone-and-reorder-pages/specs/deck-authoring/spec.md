# Spec Delta

## ADDED Requirements

### Requirement: Clone a specific slide

The system SHALL let an editor clone any slide directly from that slide's thumbnail in the slide rail, inserting the copy immediately after the source slide and selecting the copy. The copy MUST preserve the source background, transition, elements, and stacking order, and ownership of the copy and its elements MUST belong to the editor who cloned it. The deck slide limit MUST still apply.

#### Scenario: Clone a middle slide

- **WHEN** an editor has five slides and activates clone on slide 3
- **THEN** a copy of slide 3 is inserted immediately after slide 3, producing the order 1, 2, 3, 3 copy, 4, 5
- **AND** the copy is selected
- **AND** the copy contains the same elements, background, and transition as slide 3

#### Scenario: Clone assigns ownership to the cloner

- **WHEN** an editor clones a slide another participant created
- **THEN** the copied slide and its copied elements are owned by the editor who cloned it

#### Scenario: Clone at the slide limit

- **WHEN** an editor attempts to clone a slide in a deck that has reached the maximum slide count
- **THEN** the deck is unchanged and the editor sees an error explaining that no more slides can be added

#### Scenario: Viewers cannot clone

- **WHEN** a participant opens a view-only link
- **THEN** no slide clone control is available and no slide can be cloned

## MODIFIED Requirements

### Requirement: Reorder slides

The system SHALL let editors reorder slides in the slide list with pointer drag-and-drop (mouse, touch, and pen) and with the keyboard. Dragging MUST show an insertion indicator at the exact target position, dropping after the last slide MUST be supported, and Escape MUST cancel an in-progress drag without changing the order. With a slide thumbnail focused, `Alt+ArrowUp` and `Alt+ArrowDown` MUST move that slide one position while keeping focus on it. The new order MUST be reflected for all participants, in presentation mode, and in PDF export. View-only participants MUST NOT be able to reorder slides.

#### Scenario: Drag a slide to a new position

- **WHEN** an editor drags slide 3 above slide 1
- **THEN** the slide list order becomes 3, 1, 2
- **AND** other participants see the same order

#### Scenario: Insertion indicator during drag

- **WHEN** an editor drags a slide over another slide's thumbnail
- **THEN** an insertion indicator shows whether the dragged slide will be placed before or after that thumbnail

#### Scenario: Drop after the last slide

- **WHEN** an editor drags slide 1 past the last slide and drops
- **THEN** slide 1 becomes the last slide in the deck

#### Scenario: Cancel a drag

- **WHEN** an editor starts dragging a slide and presses Escape before dropping
- **THEN** the drag ends and the slide order is unchanged

#### Scenario: Reorder with the keyboard

- **WHEN** an editor focuses slide 4's thumbnail and presses `Alt+ArrowUp`
- **THEN** slide 4 moves one position earlier and keeps keyboard focus

#### Scenario: Viewers cannot reorder

- **WHEN** a participant opens a view-only link
- **THEN** slides cannot be dragged or moved with the keyboard
