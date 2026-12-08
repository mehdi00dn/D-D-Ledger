# Landing page previews (DL-186 to DL-192)

The empty image frames on the home page (`templates/landing.html`) are filled with small working scenes from the product instead of screenshots,
one section per task. They are composed for the page, not copied from the app: the painted world behind, paper cards from the app's own material
(`.o-paper`, `oaken.css`) laid over it, and the tutorial campaign's real people and text, so a visitor sees the people they will meet.
Everything is demo data: nothing is saved, sent or read from the server, and a visitor can try the controls without an account.

## Files

- `static/css/landing-previews.css`: loaded after `landing.css`. Every class starts with `lp-`.
- `static/css/landing-campaign.css` (DL-191): section 01, loaded after `landing-previews.css`. Before DL-191 its rules lived in `landing-previews.css`. It also holds the 3D plumbing sections 01 and 02 share (`.lp-persp`, `.lp-tilt`, `.lp-sheen`, `.lp-cast`, the `.lp-in` entrance).
- `static/css/landing-character.css` (DL-192): section 02, loaded after `landing-campaign.css`. Before DL-192 its rules lived in `landing-previews.css`.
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

## 02, Bring characters to life (DL-192, second version)

IMG-03 and IMG-04 (DL-187: a sheet over a library) are now **one frame**, redone from a concept image used for its visuals only. IMG-04 no longer exists as a slot: the library is the party along the bottom of this frame.
A dark green frame (`.lp-ch-board`, brass edge, an inner line) with the **tabs** on its top edge, the **paper dossier**, the character's **whole art** and the **party**. Same build as section 01: the figure is only a stage,
and four layers float above the frame by `data-depth` (the tabs 6, the party 7, the dossier 10, the art 14, in percent of the frame's width); two cast shadows (the dossier's and the party's circles, `data-depth="0.5"`) stay on the frame.
`tilt()` leans the stage with the mouse exactly as described under section 01 (same spring, limits, calm over controls, and flat at rest, touch and reduced motion).

- **The art is its own layer.** The `<name>-full.webp` images (600 by 800, no background) stand in the empty left column of the paper (`--ch-art`, 43%) but are not inside the sheets: they are six `.lp-fig` in `.lp-figs`, so they slide against the
  paper when the frame leans, and they can cross the paper's edge a little (scaled 1.05 from the feet). A faint disc behind them and the class's own mark very faint on the right are on the paper itself.
- **Tabs** (Abilities, Attack, Notes): one set for the whole frame, a dark strip on the frame's top edge with a lit segment and a brass line that slide. Because they are shared, their `aria-controls` is re-pointed at the open character's panels each time you open someone.
  The tab you pick is kept when you open someone else.
- **The dossier.** Name, class icon · Level 1, a Player or NPC tag, an **In campaign / Add to campaign** pill (the library's add button, one per sheet), HP / AC / speed, then the tab's panel. **Abilities**: six real buttons (modifier large, score small) and the proficiencies
  (at most two). **Attack**: one attack, with a *to hit* and a *damage* button. **Notes**: the character's line and a note; an NPC's carry *Hidden from players*. Anything you tap **rolls into the dice tray** at the bottom of the sheet: a d20 plus the modifier
  (the total tumbles through a few numbers first, `aria-busy` keeps a screen reader from reading the tumble), damage is parsed from its dice (`1d8+3`), a natural 20 or 1 is flagged. Reduced motion: the roll lands at once. The six sheets share one grid cell, so the frame never changes size.
- **The party** (the library): six round portraits on a dark bed, the four players, a hairline, the two tutorial goblins. A radio group (click, arrows, Home and End) plus an arrow at each end that steps through everyone (it wraps). Picking someone fades the other
  sheets and art out (a class change, so a quick second click retargets it). A green tick on a portrait means that character is in The Ashen Road; the pill on the sheet toggles it and the tick follows. The Player / NPC filter and the "4 of 6" footer of the old library are gone.
  The arrows hide on narrow frames.
- Under 560px (measured on the frame) the art column narrows, the attack's buttons sit under its name, and the tabs fill the width; under 440px the art stands **above** the name instead of beside it.

Data is the tutorial export's: the six people and their real numbers (`roster` at the top of `landing.html`), cut down in DL-192 to **one attack each** and **at most two proficiencies**. Motion is the same as section 01: transform, opacity and colour, 120 to 300ms, off under reduced motion.
