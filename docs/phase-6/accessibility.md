# Phase 6 launch slice 5: accessibility (WCAG 2.1 AA)

## How it is checked

| Check | What | Where |
| --- | --- | --- |
| axe-core scan | WCAG 2.0 and 2.1 A and AA rules on 24 screens (10 client, 14 provider), in dark **and** light mode | `apps/mobile/e2e/a11y.web.cjs`, runs in CI and fails on any problem |
| Touch targets | Fails on any control under 24 x 24 px (WCAG 2.2 AA 2.5.8), lists those under 44 x 44 pt (Apple's guideline) | same script |
| Color contrast | Text, links, status text, and tag text on its tinted fill, against the real background colors, in both modes | `packages/tokens/src/tokens.test.ts` |
| Screen reader by hand | VoiceOver on iPhone | Rio's phone checklist (to add: one pass with VoiceOver on Home, Book and Share) |

The browser scan runs the web build of the app. React Native Web draws each line of text as its own block, and axe joins them without a space ("Sat" and "12" become "Sat12"), which makes the "label matches visible text" rule fire on labels that are correct. The script re-checks those few nodes with the text as a person sees it and keeps only real mismatches. Everything else is axe's own verdict.

## First scan: 31 problems, all fixed

| Problem | Where | Fix |
| --- | --- | --- |
| Switches were 40 x 20 px targets, and their label sat outside them | Share, Notifications, Home (usage stats), Sign up | New `SwitchRow`: the whole row is the switch, at least 48 pt tall, with the detail read as a hint |
| "Campaign on" and two checkboxes didn't tell screen readers whether they were on | Campaign, Verify, Portfolio, Test tour | `aria-checked` added |
| Record sections were announced as a tab list with no tabs | My Beauty | Section chips are now tabs, with the selected one marked |
| The record card's spoken name left out what it showed | Home | The card now reads what is on it |
| Day buttons said "Sat, Dec 12" while showing "Sat 12" (voice control users say what they see) | Book, Calendar, Move | Name now starts with the visible text: "Sat 12, December" |
| Week days in Calendar read a summary that left out the bookings shown | Calendar | The day reads its bookings, with "Opens this day" as the hint |
| The campaign message box lost its text color in dark mode (black on near-black) | Campaign, and any field given its own style | `TextField` now adds a caller's style instead of replacing its own |
| Teal status text on a teal tag was 1.6:1 in light mode | Appointment status tags | Uses the accent text color (5:1) |
| Teal tag text on a card was 4.4:1 in light mode | Tags and status chips | Light-mode teal tint lowered from 16% to 8% opacity (4.6:1). Dark mode is unchanged |

## Decided

**A1. Input and switch outlines (approved by Rio 2026-12-13, shipped).** `border.control` is now used for text fields, the message box, the off state of switches, and checkboxes. A token test checks 3:1 on the screen and both card surfaces in dark and light mode. Original proposal: WCAG 1.4.11 asks for 3:1 between a control's outline and its background. Today the outline (`border.strong`) is 1.5:1 in dark mode and 1.9:1 in light mode. The fields still have a visible label above them, so this is a medium issue, not a blocker. Proposal: a new `border.control` color, used only for text fields and the off state of switches:

| Mode | Today | Proposed | Contrast |
| --- | --- | --- | --- |
| Dark | #343E52 | #6B7488 (new, same blue-gray family) | 3.8:1 |
| Light | #A3ACC0 | #6F7A90 (already in the prototype) | 3.9:1 |

## Known limits

- 44 pt: the Hours editor has 31 time chips under 44 pt (all above 24 px). They pass AA and stay as they are to keep a week on one screen.
- The camera screen can't be scanned in a browser.
- Dates in the record and journey forms are still typed (D-07). A date picker already exists in the app (used for time off and earnings) and moves to those forms in a later pass.
- Dynamic Type (large text sizes) is not tested yet. It goes on the phone checklist.
