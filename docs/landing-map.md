# Landing page: the map preview (DL-189)

Section 04 of the home page (`templates/landing.html`, IMG-06) is the map editor in miniature. It is demo data only: nothing is saved, sent or read from the server.
It sits beside `docs/landing-previews.md` (sections 01 and 02) and `docs/landing-battle.md` (section 03) and follows the same rules: no inline styles, motion is transform, opacity and colour only and is off under reduced motion, a frame is measured, not the window.
Its stylesheet is `static/css/landing-map.css` (loaded after `landing-battle.css`); its behaviour is `pieces.map` in `static/js/landing-previews.js`.

## What it is

One dark card on the light section: a centred row of five icon buttons, the map, and one line under it that says what you are doing.

- **The map** is the tutorial campaign's own, "Goblin Attack" (a goblin camp), cut to the 22 by 11 squares of its 68px grid that the card shows (`static/assets/landing/goblin-camp-map.webp`, 1300 by 650). The grid is drawn over it, 5 ft a square. The credit for the map (Rune Foundry, with assets by 2-Minute Tabletop) is on the card, because the corner of the full image that carries it is cut off; the licence is listed as open in `THIRD_PARTY.md`.
- **The tool bar** is minimal on purpose: icons only, centred, five buttons, and what each one is shows on hover and focus. Move, Measure, Reveal fog and Cover fog are one group (a radio group; arrows move between them) and Player view is a toggle beside it. The icons are the editor's own (`cursor`, `ruler`, `cloud-minus`, `cloud-plus`, `user` from `templates/_icons.html`). There is no grid or snap switch here: the grid is on and tokens always snap.
- **Move.** Drag a token: it follows the pointer, a square outlines where it will land, a dotted line and a bubble say how far it has come ("3 squares · 15 ft"), and on release it eases onto the square. The arrow keys move a focused token one square.
- **A click on a token** opens a small menu with three options: **Show 30 ft range** (a dashed ring of six squares that follows the token), **Hide from players** and **Lock in place**. Hide and lock are the editor's own ideas and icons (`eye-off`, `lock`); a hidden token carries the eye-off mark for the DM and disappears in the player's view, a locked one cannot be moved and carries a lock. The menu is a real menu: Enter on a focused token opens it, arrows move in it, Escape closes it and returns to the token.
- **Measure.** Drag across the map for a straight line, read in squares and feet to one decimal place, from the middle of one square to the middle of another ("7.2 squares · 36.1 ft"). It stays until the next measure or Escape.
- **Reveal and Cover** paint the fog away or back with a soft round brush (the ring shows its size). The fog is a small canvas (16px a square) in the editor's own colour, rgb(205, 209, 215), with a little smoke in it. The goblins start in the fog.
- **Player view** is the point of the fog: in the DM's view the fog is 58% opaque, as in the editor, and tokens under it carry the eye-off mark; in the player's view the fog is solid and whatever is in it, or hidden, is gone. Revealing the fog over the goblins brings them back.

## Details

- The first state (the Move tool, the DM's view, the tokens where the tutorial puts them, the goblins in the fog) is in the markup, and each token's first position is a rule in the stylesheet (`.lp-tok--kael { left: ...; top: ...; }`), so there are no inline styles. Without a script the fog is a static grey patch (`.lp-fog-static`); with one, the canvas replaces it. The four players and the first goblin are where the tutorial puts them; the Warrior's place is the demo's.
- Every control is a real button; tokens are buttons. A live line under the map says what happened in words (what moved how far, what was measured, who is hidden or locked, whether the fog was revealed). The tokens' labels say when they are in the fog, hidden or locked.
- Under 560px (the frame) the map keeps its size and the frame scrolls sideways, so the squares stay big enough to drag on; the tool buttons grow to 44px.
- One new image, `goblin-camp-map.webp` (about 160 KB, lazy); the token portraits are the 144px round ones already on the page.
