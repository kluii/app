# The board: interaction contract

The board is the product. Everything here exists because the opposite shipped as a bug somewhere.

---

## 1. Drag and drop

Engine: `@atlaskit/pragmatic-drag-and-drop`. No other drag library in the tree.

### 1.1 The commit sequence

1. Pointer down on a card (anywhere on the card, not a handle), move ≥ 8 px → drag starts.
2. The source card becomes a **placeholder**: same footprint, `--surface-2`, 1 px dashed `--border`, no text.
3. A **ghost** follows the pointer: a fixed-width (272 px) copy at `--card`, 1 px `--border-strong`, radius 4, 2 % scale. The source element is never transformed — transforming it produces a stretched duplicate sliding under the pointer.
4. The pointer enters a card's upper half → insertion line above it; lower half → below it; empty column space → append. The **card is the drop target**; the line is only an affordance.
5. On drop, the card is committed **locally at the target index immediately**. No spinner, no reload.
6. The request carries the neighbours: `{column, before, after}` where both are ids of cards that were rendered.
7. The response returns the authoritative `position`; the client reconciles the rank quietly. The order does not jump.
8. One in-flight move per card. A second drag on the same card aborts the pending call and keeps the last intent.
9. A drop never opens the card modal: the click handler checks the dragging flag.

### 1.2 Registration rules

- A card is **both** draggable and droppable, with distinct ids: draggable `card.id`, droppable `card:<id>`. A draggable and a droppable cannot share an id.
- The dragged card is excluded from the hit list in both forms (`active.id` and `card:<active.id>`) — it travels with the pointer and is always the first hit.
- Gap indices are counted over the **rendered** column including the dragged card. Read neighbours as "the card above the gap" and "the card below the gap", so the dragged card is transparent instead of shifting the count. Indexing a list with the dragged card removed makes a downward move inside one column land exactly one slot early.
- The 8 px gaps are `pointer-events: none` visuals. They are never droppables: corner-based collision resolution cannot pick a hair-thin band.

### 1.3 Drop under an active filter

- The client sends the neighbours **it rendered**. The server resolves them against the **stored** column.
- If a neighbour is filtered out or gone, the server treats it as absent: one present neighbour is enough to place; both absent → append.
- Slot ids must name the neighbour ids, not their visual index (`slot:<col>:gap:<before|_>:<after|_>`). An index computed over the filtered render against a server plan computed over the stored column is the exact bug that made filtered drops land on the wrong card.

### 1.4 Failure

- A failed move patches only the touched card back to its last confirmed `{column_id, position}`. It never restores a whole-board snapshot — that discards a teammate's concurrent update that arrived over SSE.
- The toast says the move did not save, with a Retry action. The board stays usable.

### 1.5 Keyboard

- `Space` lifts the focused card, `Arrow` keys move it (left/right = column, up/down = index), `Space` drops, `Esc` cancels and restores the original position. `Enter` opens the card; it never lifts one, so the read panel stays reachable from the keyboard.
- A live region announces: "Card Wire the digest, moved to Doing, position 2 of 5." Announce on drop, not on every arrow.
- Focus returns to the card after the drop, not to the column.
- Dragging with the keyboard uses the same `{column, before, after}` request as the pointer.

### 1.6 Touch

- Long-press is not required; the drag starts after 8 px of movement, and the board rail scrolls horizontally with snap.
- The done tick stops propagation on `pointerdown`, otherwise pressing it arms a drag and the click never lands.

---

## 2. Cards

- One panel, three modes (`web/src/components/board/card-panel.tsx`): clicking a card opens it to read and edit in place; clicking `+` in a column opens the same panel in `create` mode, with the column named once under the title (`In {column}`) and the title focused.
- Block order is identical across reading, editing and creating: title (`h2`), tags, description, due date and assignee, then one-line metadata (`Created …`).
- Reading and in-place editing: opening a card lands on `Close` with no active text input. Clicking the title, description, tags, due date or assignee edits that field in place; `Enter` (title) or blur commits a partial `PATCH /api/v1/cards/:id` with `expected_updated_at`. `Esc` reverts the active field without closing the panel; a second `Esc` closes the panel. `Cmd/Ctrl+Enter` closes from reading or submits when creating.
- Conflicts (`409`): the field reverts to the server value and an inline `--danger` alert inside the panel offers `Reload` and `Overwrite` (explicit, logged).
- Tags are board entities, not per-card rows: one name has one colour on the whole board. The panel's row shows the card's chips with a hover/focus remove cross, and `+ Tag` opens a searchable popover (`tag-picker.tsx`) listing `GET /api/v1/boards/:id/tags` with card counts; toggling attaches or detaches, and naming a tag the board does not have creates it (`POST /api/v1/boards/:id/tags`, colour assigned client-side from the five presets, least used first). Renaming or recolouring is a board action (`PATCH /api/v1/tags/:id`, `DELETE /api/v1/tags/:id`) done in the board's Tags panel, never inside the card. Max 8 tags per card.
- Due date and assignee: house popovers anchored to their buttons (`Calendar` month grid and searchable member `Listbox` with `Nobody` first), no native `<input type="date">` or `<select>`.
- Done: a checkbox in the card panel footer (`Mark as done` / `Reopen`) and a tick on the card row that renders **only when done** (no empty checkbox on every card). Toggling is optimistic, one request, no reload. On a read-only board it is a static mark.
- Move: drag, or the card menu ("Move to…") for keyboard and touch users.
- Delete: in the card menu, then a confirm dialog that names the card. Deletes are in the event log with the title, so an accidental delete is visible in activity.
- Assignment: members by username (`@username`), plus a free-text display name (`assignee_label`) for v1-imported cards.

## 3. Columns

- Title wraps fully. Never clamp, never ellipsis. Max 64 chars by contract; verify `scrollWidth === clientWidth` and the measured height (3 lines ≈ 58 px at `body-sm`).
- Columns size to their content: the container uses `align-items: flex-start`. A sparse column must not stretch to its tallest sibling.
- Add column: a ghost column at the end with a single `+ Add column` button; the input appears inline in the header, `Enter` creates, `Esc` cancels.
- Column menu: Rename, Move left/right, Delete (with a destination for its cards, or a destructive confirm that says how many cards will be deleted).
- No card count in the header. The count is available in the filter panel as `{shown} of {total}`.

## 4. Filters

- One trigger in the header action row, aligned with the other buttons. It opens a labelled panel — never three unlabelled selects.
- Controls: **Assignee** (multi-select of members + labels), **Tags** (multi-select chips), **Text** (matches title and description, case-insensitive).
- The filter's only feedback is a count in the button (`filter-count`): no chip strip sits between the header and the columns, so a filtered board keeps the board's full height. A filter is switched off where it was chosen, in the panel.
- The panel shows `{shown} of {total} cards`. An empty column under a filter says "No cards match the filters" — not "No cards".
- Filters are view state: in the URL query so a reload keeps them, never persisted server-side, never applied to a mutation.
- Clearing filters is one click, and `Esc` in the panel closes it without clearing.

## 5. Activity

- A projection of events, newest first, grouped by day, cursor paginated.
- Filter by actor kind: human / agent / anonymous label. An agent's actions are visibly attributed ("Hermes, agent key `backlog-bot`").
- Each row links to the card, and to the board state at the time is **not** offered — the event carries the label, not a snapshot.
- 10 000 events must remain usable: no client-side full load, no offset pagination, no `COUNT(*)` on every page.

## 6. Responsive

- ≥ 1024: the board page scrolls vertically as one document — the board grows to its tallest column and scrolling moves the columns together, page header and board bar included. Columns sit in a row and the rail scrolls horizontally when they overflow. A column does not scroll itself and its header is not pinned: a card list is never its own scrollport.
- 768–1023: same, narrower gutters, header actions collapse into an overflow menu.
- < 768: horizontal snap rail, modal becomes a bottom sheet, 40 px targets; the page still scrolls vertically as one and a column header stays a normal header.
- 390 px is the reference phone: the drag journey must pass there, and no page scrolls horizontally outside the board rail.

## 7. Empty, loading, error

- Loading: ASCII board skeleton (three dim columns) after 200 ms, never before.
- Empty board: "No columns yet" + one action ("Add a column").
- Empty column: one muted line, no illustration.
- Error: inline banner at the top of the board with the real reason and a Retry; the board keeps its last confirmed state.
- Read-only: no edit affordances at all (not disabled ones), plus a role chip in the header.
