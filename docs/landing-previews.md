# Landing page previews (DL-186 to DL-191)

The empty image frames on the home page (`templates/landing.html`) are filled with small working scenes from the product instead of screenshots,
one section per task. They are composed for the page, not copied from the app: the painted world behind, paper cards from the app's own material
(`.o-paper`, `oaken.css`) laid over it, and the tutorial campaign's real people and text, so a visitor sees the people they will meet.
Everything is demo data: nothing is saved, sent or read from the server, and a visitor can try the controls without an account.

## Files

- `static/css/landing-previews.css`: loaded after `landing.css`. Every class starts with `lp-`.
- `static/css/landing-campaign.css` (DL-191): section 01 only, loaded after `landing-previews.css`. Before DL-191 its rules lived in `landing-previews.css`.
- `static/js/landing-previews.js`: deferred. Pieces are found by `data-lp="name"` and set up one at a time inside a `try`, so one that breaks never stops the others.
- `static/assets/landing/*.webp`: the tutorial party's portraits (the tutorial export's avatars, resized to 144px webp).
- The tutorial party and its text (`party`) and a class icon macro (`class_icon`) sit at the top of `landing.html`.
- `tests/test_landing.py`: a frame is either an empty hidden slot or a named group; each preview has its real controls; every image, stylesheet and script is served.

## A preview

`<figure class="shot lp" data-slot="IMG-0x" data-lp="name" role="group" aria-label="...">`. The figure keeps its `data-slot` id from the brief and is the
container for container queries (the frame is measured, not the window), so the scene sits in a child element (`.lp-scene`): a container query styles
descendants, never the container itself.

## Rules every preview follows

- No inline styles (the Content-Security-Policy forbids them): the first state is carried by markup and classes; changes while you play go through the style object (`--p`, a token's place).
- Motion is transform and opacity only, 150 to 480 ms, ease-out, and off under `prefers-reduced-motion`.
- The entrance (pieces rise in once) is armed by the script only for a frame that starts below the fold, and released when it scrolls into view. A frame already in view, no script, or reduced motion: everything is simply there. Nothing can stay hidden.
- Controls are real buttons, checkboxes and radios with visible focus. Text on paper keeps 4.5:1 or better. A scene never changes height while you play (stacked cards share one grid cell).
- Without the script a preview still shows its first state.
- Framing and edges: a scene gets a rounder frame (20px) than a plain screenshot (12px, `landing.css`), with a hairline, a light top edge and layered shadows. Anything inset from the frame is concentric with it (the brass inlay line is the frame radius minus the border minus its inset), paper cards get a hairline and the light catching their top edge, and portraits get a hairline rim so their edge never looks cut out.
- Changing what a card shows is a CSS transition, never a keyframe, so it can be interrupted and retargeted when someone clicks through quickly.

## 01, Keep the story organized (DL-191, fourth version)

IMG-02 is the campaign dashboard in miniature, redone from the Ashen Road concept image. **One dark frame** (`.lp-board`, rounded, with the valley painting under a scrim that melts into the base)
and **three pieces floating above it**: the party's round portraits, the hero's paper card and the Quests panel. On the frame itself: a brass compass rose, a hairline, **The Ashen Road** with its
subtitle (*A journey through fallen kingdoms and forgotten secrets.*), and a small pill top right (*Next session: Sat | DM: Aldric*, demo data).

- **The party** is a radio group (click, or arrow keys, Home and End) lined up under the title. **The hero's card** (portrait melting into the paper, name, class icon · Level 1, HP and AC, two badges, *+2 Prof.* and
  *Inspiration*, and a *View character* link that scrolls to section 02, the character sheet; Kael is Fighter · Level 1, 12 HP, 19 AC). **Quests**: a book tile, the title, a progress bar and `1 / 3`, then three real
  checkboxes on a timeline, each with a line under it (Defeat the goblin raiders. / Search the ancient keep. / Find the missing shipment.). The line from a ring down to the next fills in once that quest is done.
  All three done: the count and bar turn brass. Under 560px (measured on the frame) the pieces stack; under 620px the pill drops under the title.
- **Depth.** The figure is only a stage; the frame is its own element, because a clipped (`overflow: hidden`) frame would flatten everything inside it. Each piece is a layer with `data-depth`
  (the party 7, the card 10, the quests 8.5, in percent of the frame's width above it). Each piece has a **cast shadow**: an empty box in the same grid cell, left on the frame's plane (`data-depth="0.5"`).
  A shadow that rode with its card would look like a glow; these stay behind when the card slides over them. That alone makes a flat, untilted card read as layered (no script, touch screens, reduced motion).
- **The lean** (`tilt()` in `landing-previews.js`). With a mouse and no reduced motion, the stage tips up to 7° left/right and 5° up/down toward the pointer, and each layer also slides a few pixels by its depth. A soft light
  (`data-sheen`) follows the pointer across the frame. One **critically damped spring** (0.6 s) drives the pointer's position, so it eases in, never overshoots and can be re-aimed mid-motion without a jolt;
  it is not a 150 to 240 ms ease-out like the other motion on the page, because it follows the pointer rather than answering a click. Only `transform` is written, and only to the stage and the layers.
  Perspective is 2.4 frame widths; each layer is shrunk about the vanishing point by exactly what the perspective magnifies it, so at rest it sits where the flat layout puts it. The frame is "live"
  (`.is-live`: 3D transforms set, `will-change` on) from the pointer's arrival until the spring settles at rest, then every inline style is removed so the resting card is flat and crisp.
  Over a button, link or label the lean eases to 35%, so the thing being aimed at barely moves under the pointer. Touch, no-hover devices and `prefers-reduced-motion: reduce` never tilt.
- **Entrance.** The layers rise in with the individual `translate` property (not `transform`, which the script owns once the frame is live).

The campaign is a demo, the party and their portraits are the tutorial campaign's. `*-card.webp` (300px) are the card portraits; `<name>.webp` (144px) the round ones. The compass rose and the four-point spark
are the two small drawings that are not from the app's icon set (everything else reuses `_icons.html` and the class sprite). Details that keep it feeling like the app: the selected portrait gets a brass ring and lifts 3px; quest rows take a hover wash; the check
ring presses in on `:active`; picking a hero cross-fades the stacked cards (a transition, so it can be interrupted).

## 02, Bring characters to life (DL-187)

Section 02 has two placeholders, so it is built as **two parts that talk to each other**: the sheet (IMG-03, paper) and the library it was taken from (IMG-04, dark). They sit in `.shot-stack.lp-pair`
and are two separate frames with their own `data-lp` (`sheet`, `shelf`); the shelf finds the sheet through the shared `.shot-stack`, so neither needs the other to render.

**IMG-03, the sheet.** A dossier on paper: the picked character's **whole art** (a full image with no background, `<name>-full.webp`, 600 by 800, standing on the sheet), name, class icon · Level 1, a Player or NPC tag, HP / AC / speed plaques, and three tabs (Abilities, Attacks, Notes) with a brass line that slides under them.
Abilities are six real buttons (modifier large, score small); Attacks have a *to hit* and a *damage* button each; Notes show the character's line and a note. Anything you tap **rolls into the dice tray** at the bottom:
a d20 plus the modifier (the total tumbles through a few numbers first, `aria-busy` keeps a screen reader from reading the tumble), damage is parsed from its dice (`1d8+3`), a natural 20 or 1 is flagged. Reduced motion: the roll lands at once.
The tab you pick is kept when you open someone else. The six sheets share one grid cell, so the card never changes size. An NPC's notes are the tutorial's DM stat block lines and carry the *Hidden from players* tag, as in the app.

**IMG-04, the library.** "Your characters": six selectable cards (a radio group, arrows/Home/End), a Player / NPC filter, and a round button on each card that puts the character in or out of The Ashen Road (the four players start in it,
the goblins are not). Picking a card opens that character in the sheet above. The filter hides cards (the first visible one is picked if the picked card is filtered out) and the count and the footer follow.

Data is the tutorial export's: the six people, their real numbers, attacks and skills (`roster` at the top of `landing.html`). Assets added: `<name>-full.webp` (600 by 800, with transparency, all six) and the two goblins' round portraits.
Motion is the same as section 01: transform, opacity and colour, 120 to 300ms, off under reduced motion; the tumble is a short rotation of the die and five number changes.
Below 560px (the frame) the art column narrows and the shelf is three cards across; below 400px the art becomes a 300px banner above the name (the whole figure, not cropped).
