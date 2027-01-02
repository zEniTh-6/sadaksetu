# Design system

`design/reference/Home Screen.png` is the approved design. The files in `design/drafts/` show what goes on a screen and in which order, never how it looks.

## The rule for every screen

Use only the tokens and components listed here. No hard-coded colours, font sizes, corners or shadows, and no one-off styles. If a screen needs something new, add it to `packages/tokens` or the components and to this page first.

`npm run lint` in `mobile/` and `web/` fails on hard-coded colours, text sizes, corners and shadows.

## Where things are

| What                                               | Where                           |
| -------------------------------------------------- | ------------------------------- |
| Tokens, status and flag looks, icons, illustration | `packages/tokens/src/`          |
| Mobile components                                  | `mobile/src/components/`        |
| Web components                                     | `web/components/`               |
| Page with every web component                      | `/design-system` in the web app |

Both apps read `packages/tokens`, so a colour is changed there once. The web app gets the tokens as CSS variables: `colors.textMuted` is `var(--color-text-muted)`, `spacing.md` is `var(--space-md)`.

## Colour

The main ones. The full list is in `packages/tokens/src/tokens.ts`.

| Token       | Value     | Use                                                 |
| ----------- | --------- | --------------------------------------------------- |
| `page`      | `#F7F5EE` | Background of every screen                          |
| `surface`   | `#FFFFFF` | Cards, tables, panels                               |
| `greenPale` | `#E7F0E9` | Quiet panels, selected table row                    |
| `greenSoft` | `#D5E9DC` | Selected menu item, positive button                 |
| `primary`   | `#0E2A22` | Main action, selected tab, headings (`textDark`)    |
| `gold`      | `#FFDEAE` | Icon on a primary surface, small accents            |
| `text`      | `#181C1B` | Normal text                                         |
| `textMuted` | `#4B5350` | Secondary text                                      |
| `textGreen` | `#476154` | Small labels and icons                              |
| `danger`    | `#BA1A1A` | Errors, destructive buttons and the unread dot only |
| `sage`      | `#748F80` | Decoration only, too light for text                 |

## Text

Titles are Noto Serif, everything else is Plus Jakarta Sans. Marathi and Hindi use Noto Sans Devanagari in both cases. On mobile, `AppText` picks the font by itself.

| Style                                             | Size / line   | Use                            |
| ------------------------------------------------- | ------------- | ------------------------------ |
| `display`                                         | 24 / 32 serif | One main heading on a screen   |
| `title`                                           | 18 / 25 serif | Card, section and panel titles |
| `action`                                          | 15 / 20       | Large action                   |
| `input`                                           | 15 / 20       | Text that people type          |
| `bodyLarge`                                       | 13 / 20       | Messages, menu items           |
| `body`                                            | 12 / 19       | Normal text                    |
| `meta`                                            | 12 / 16       | Place, reference, age          |
| `label`, `labelStrong`                            | 12 / 16       | Buttons and tabs               |
| `heading`, `overline`, `pill`, `caption`, `badge` | 10-11         | Short labels, never sentences  |

`wordmark`, `cityName` and `cityNote` are only for the app name and the city footer.

## Spacing, corners, shadows

- Spacing: `xxs` 4, `xs` 8, `sm` 12, `md` 16, `lg` 24, `xl` 32. Screens have 16 px at the sides, and cards 16 px inside and between them. Smaller steps inside a component belong to that component.
- Corners: `xl` 16 for cards and panels, `lg` 12 for buttons and photos, `md` 8 for the logo, `sm` 6 for chips, `full` for pills and round buttons.
- Shadows: `card` for cards, `raised` for the one main action, `floating` for the round button in the bottom bar.

## Status pills

A pill always has its text. The colour only supports it.

| Status       | Text             | Look                        |
| ------------ | ---------------- | --------------------------- |
| REPORTED     | Reported         | White with a grey border    |
| ACKNOWLEDGED | Acknowledged     | Green with a darker border  |
| IN_PROGRESS  | In Progress      | Gold                        |
| RESOLVED     | Fixed · verified | Pale green, no border, tick |

A report that an Officer closed keeps its status, but its pill says how it ended: "Not accepted" with a cross, or "Same as another report". Both are grey, because red is for errors.

A RESOLVED issue with an open dispute has the pill "Being checked again", pale gold with the history icon.

The Reported pill is not in the approved design, the other three are.

## Flags

Flag chips are for Officer and Admin screens only. Citizens and contractors never see a flag. Chips have square corners so that they cannot be mistaken for a status.

- Gold with a flag icon: a person should look.
- Grey with a clock: something is still waiting (`PENDING_REVIEW`, `VALIDATION_PENDING`).

Flags are never red, because a flag is not a rejection.

## Components

| Component                | Use                                                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Screen`                 | Every screen. Background, header and scrolling; on the web the sidebar and the page title                                                                                                  |
| `Header`                 | Top bar of the mobile app                                                                                                                                                                  |
| `BottomNav`              | Main navigation on mobile. At most one round main button                                                                                                                                   |
| `SectionTitle`           | Title above a list or group                                                                                                                                                                |
| `Tabs`                   | Filters for the list below them                                                                                                                                                            |
| `Card`                   | One thing with its details                                                                                                                                                                 |
| `NumberCard`             | One number that opens the list behind it, in a `NumberRow` (web)                                                                                                                           |
| `PhotoCard`              | A report or a verified repair with its photo, a before and after pair, or a note that there is no photo to show                                                                            |
| `ComparePhotos`          | Before and after a repair, side by side, with "Photo not available" for one that may not be shown (mobile)                                                                                 |
| `ScreenHeader`           | Top bar with a back button, for screens opened from another one (mobile)                                                                                                                   |
| `TextField`              | Any text input, with its label, hint and error                                                                                                                                             |
| `Checkbox`               | Something the person has to agree to (mobile)                                                                                                                                              |
| `StepProgress`           | "Step 1 of 4" at the top of a flow (mobile)                                                                                                                                                |
| `Timeline`               | The status steps of one report, or the work on a job with its photos                                                                                                                       |
| `ReportRow`              | A report in a list (mobile)                                                                                                                                                                |
| `Message`                | A problem or a note inside a screen, with at most one action                                                                                                                               |
| `IssueImage`             | A photo from the API, which needs the login                                                                                                                                                |
| `MapPicker`              | A map with one pin to drag, or a fixed pin if no `onPin` is given (mobile)                                                                                                                 |
| `IssueMap`               | The map with pins of all reports in the visible area (mobile)                                                                                                                              |
| `PlaceCard`              | The place of a report on a map, with directions (mobile)                                                                                                                                   |
| `PriorityPill`           | The priority of a job, with the name from the API (mobile)                                                                                                                                 |
| `JobRow`                 | A job of a contractor or a visit of an Officer in a list (mobile)                                                                                                                          |
| `InboxRow`               | One notification, with its link                                                                                                                                                            |
| `PhotoCamera`            | Taking a photo in the app, with an optional faint picture on top (mobile)                                                                                                                  |
| `SelectField`            | One choice from a fixed list (web)                                                                                                                                                         |
| `DateField`              | A date without a time (web)                                                                                                                                                                |
| `OptionList`             | One choice from a few reports (web)                                                                                                                                                        |
| `Dialog`                 | A form for one action, over the page. Closed with Escape, but not while it is sending (web)                                                                                                |
| `Pagination`             | Previous and next page of a table (web)                                                                                                                                                    |
| `ReportMap`              | The place of a report, the place of the phone and its accuracy (web)                                                                                                                       |
| `Button`                 | `primary` once per screen or panel, `secondary` for the rest, `positive` for a friendly yes, `danger` to reject or delete. On mobile, `size="large"` for the main action of a form or step |
| `StatusPill`, `FlagChip` | See above                                                                                                                                                                                  |
| `OfflineBanner`          | No connection, with the time of the saved data if there is any                                                                                                                             |
| `EmptyState`             | Nothing to show, loading and errors                                                                                                                                                        |
| `Illustration`           | The row of trees                                                                                                                                                                           |
| `Leaves`                 | Pale leaves behind a long list (mobile)                                                                                                                                                    |
| `DataTable`, `SidePanel` | Lists on the web. A row can open in the panel next to the table, or on its own page                                                                                                        |

## States

- Empty: `EmptyState` with a short sentence about what will appear there, and the trees.
- Loading: `EmptyState kind="loading"`, or `loading` on the button that was pressed.
- Error: `EmptyState kind="error"` with what happened and a way to try again. No trees.
- Offline: `OfflineBanner` above the content. Saved content stays visible, and on mobile it says when it was loaded.
- Waiting: `QueueBanner` under the header of every mobile screen, with the number of items that wait on the phone.

## Text on the web

All text of the dashboard is in `web/messages/en.ts`, so that Marathi and Hindi can be added there. The names of statuses and flags are in `packages/tokens/src/status.ts`, because both apps use them. Messages from the API are shown as they are, in English.

## Illustration

- Decoration only. No text or controls on it, and screen readers skip it.
- Mobile: on Home and in empty states. Never in the report steps, forms, repair evidence or site checks.
- Web: in the sidebar and in empty states.
- Never between a person and the next step: the main action has to be visible without scrolling past it.

## Wording and access

- Photos with a position say "Location recorded". Never call GPS "verified".
- Citizens see "Verified by SMKC Officer". Names of officers and contractors are never shown on citizen screens.
- Touch areas on mobile are at least 48 px, also when the visible shape is smaller. The dashboard is used with a mouse, so its controls are 28 to 40 px.
- Text has a contrast of at least 4.5 to 1.
