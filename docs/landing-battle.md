# Landing page: the battle preview (DL-188)

Section 03 of the home page (`templates/landing.html`, IMG-05) is a working battle tracker in miniature. It is demo data only: nothing is saved, sent or read from the server.
It sits beside `docs/landing-previews.md` (sections 01 and 02) and follows the same rules: no inline styles, motion is transform, opacity and colour only and is off under reduced motion, a frame is measured, not the window.
Its stylesheet is `static/css/landing-battle.css` (loaded after `landing-previews.css`); its behaviour is `pieces.battle` in `static/js/landing-previews.js`.

## What it is

One paper card on the dark section: a **round medallion** (the round number), the encounter ("Goblin ambush", how many seconds in, The Ashen Road), a **Next turn** button, a **turn track**, the initiative order, and a dark tray under it with a one-line log.

- **The order.** Six rows, highest initiative first: Kael Thorne (18), Goblin Warrior (15), Nyx (14), Sera Veyl (12), Thalric Stonefist (10), Goblin Minion (8). Each row has the initiative, the portrait (ringed in the side's colour: moss for the party, rust for the goblins), the name, a side tag, armor class (the app's shield), conditions, and a hit point bar with `current/max`. Armor class and maximum hit points are the tutorial campaign's. The row whose turn it is has a dark initiative chip and a brass wash. The track above the list has one segment per combatant: past ones are dim brass, the current one glows.
- **Hit point bars** have quarter ticks and a rust trail behind the fill that follows a moment later, so you see what was lost. The fill goes brass below 60% and red at a quarter. At half or less a **Bloodied** tag appears by itself (the Warrior starts bloodied, 5 of 10, and prone).
- **Who you act on.** The rows are a radio group (click, or arrows, Home and End). The picked row gets a ring, and the tray shows them (portrait, name, hit points, armor class). Picking is separate from whose turn it is, as in the app.
- **Damage and Heal** (the crossed swords and the plus the app's battle page puts on them). An amount (a stepper, 1 to 99, clamped), then the button. The bar and number move, a number with the same icon rises off the row, and the log says it. An NPC at 0 is **Down** (greyed, struck through) and is skipped; healing brings them back.
- **Players at 0 make death saves**, as in the app. The row shows Dying and two lines of pips (pass and fail). On their turn the save is rolled for them (a 10 or more passes, 2 to 9 fails, a 1 is two fails, a 20 puts them back up with 1 hit point); damage while at 0 is a fail; three passes make them **Stable**, three fails **Dead**; any healing brings them back and clears the pips.
- **Conditions.** Four toggles with the app's condition icons (Prone, Poisoned, Frightened, Stunned) apply to the picked combatant and show as small chips on their row.
- **Next turn.** The brass marker and the track move down the order, skip anyone who is down, stable or dead, and when it wraps past the last one the round goes up (the medallion number drops in) and the "seconds in" counter goes up by six, as a round is six seconds.
- **The log.** One line in the tray, and it is the live region: every turn, hit, heal, save and condition is said in words, with the icon of what happened (swords, plus, skull, or the condition).

## Details

- The first state (round 2, Kael's turn, the Warrior bloodied and prone, picked) is in the markup, so the card reads without a script. The state after that lives in the page and is lost on reload.
- Every row's button carries a live label ("Goblin Warrior, 5 of 10 hit points, armor class 15, bloodied, Prone"). Controls are real buttons and a number input, 40 to 46px tall.
- **No icon is new.** Damage, Heal, the skull on Down and Dead, and the shield are the ones `static/js/battle.js` draws on the app's battle page (copied as they are into `templates/_landing_battle_icons.html`), the chevron on Next turn is the one from `templates/_icons.html`, and the four condition icons come from `static/icons/conditions.svg`. The script clones them from an inert `<template>` in the figure, or points a `<use>` at the conditions sprite (`data-cond-icons`). Where the app has no icon (Bloodied, the clock), there is none.
- Under 520px (the frame) the tray stacks: who it is on, the stepper, wide Damage and Heal buttons, the conditions, then the log; under 400px the side tag is dropped and Next turn takes its own row.
- No new photo or painting is used: the portraits are the 144px round ones already on the page.
