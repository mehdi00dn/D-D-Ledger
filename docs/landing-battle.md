# Landing page: the battle preview (DL-188)

Section 03 of the home page (`templates/landing.html`, IMG-05) is a working battle tracker in miniature. It is demo data only: nothing is saved, sent or read from the server.
It sits beside `docs/landing-previews.md` (sections 01 and 02) and follows the same rules: no inline styles, motion is transform, opacity and colour only and is off under reduced motion, a frame is measured, not the window.
Its stylesheet is `static/css/landing-battle.css` (loaded after `landing-previews.css`); its behaviour is `pieces.battle` in `static/js/landing-previews.js`.

## What it is

One paper card on the dark section: the encounter ("Goblin ambush", The Ashen Road, Round 2), a **Next turn** button, the initiative order, and a dark tray under it.

- **The order.** Six rows, highest initiative first: Kael Thorne (18), Goblin Warrior (15), Nyx (14), Sera Veyl (12), Thalric Stonefist (10), Goblin Minion (8). Each row has the initiative, the portrait, the name, a side tag (Party or Goblins), armor class, any conditions, and a hit point bar with `current/max`. Armor class and maximum hit points are the tutorial campaign's. The row whose turn it is has a dark initiative chip and a brass wash.
- **Who you act on.** The rows are a radio group (click, or arrows, Home and End). The picked row gets a ring, and the tray says who it is ("Acting on Goblin Warrior"). Picking is separate from whose turn it is, as in the app: the DM acts on someone else on their own turn.
- **Damage and Heal.** An amount (a stepper, 1 to 99, clamped), then Damage or Heal. The bar and the number move, a number rises off the row, the bar goes brass below 60% and red at a quarter. At 0 the row is down: greyed, struck through, tagged Down. Healing a downed combatant brings them back up. Healing past the maximum is clamped, and dealing damage to someone already down says so.
- **Conditions.** Four toggles (Prone, Poisoned, Frightened, Stunned) apply to the picked combatant and show as small chips on their row. The Warrior starts prone.
- **Next turn.** The brass marker moves down the order, skips anyone who is down, and when it wraps past the last one the round goes up (the number drops in). If everyone is down it says so instead of looping.

## Details

- The first state (round 2, Kael's turn, the Warrior hurt and prone, picked) is in the markup, so the card reads without a script. The state after that lives in the page and is lost on reload.
- Every row's button carries a live label ("Goblin Warrior, 6 of 10 hit points, armor class 15, Prone"). A polite live region announces turns, damage, healing and conditions in words, so the bar is not the only way to know. Controls are real buttons and a number input, 40 to 44px tall on a narrow frame.
- Under 520px (the frame) the tray stacks: who it is on, the stepper, wide Damage and Heal buttons, then the conditions; under 400px the side tag is dropped.
- No new image is used: the portraits are the 144px round ones already on the page.
