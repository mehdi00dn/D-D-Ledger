# Landing page: the hero (DL-196)

The top of the home page (`templates/landing.html`, the first section under the header) was two empty screenshot frames (IMG-01 and IMG-01b) beside some words. DL-196 redid it from a concept image as a scene:
a dark painting under three slowly turning rings, the headline in the middle, and four glass cards around it. It is demo data only: nothing here is read from the database, saved or sent.
Its stylesheet is `static/css/landing-hero.css` (loaded after `landing.css`; classes start with `hero-`, and `rg-` for the ring drawings); its script is `pieces.hero` in `static/js/landing-previews.js`.
The same rules as the previews apply: no inline styles (the Content-Security-Policy forbids them), and the page reads the same without the script.

## What is in it

- **The words.** An eyebrow (*Tabletop campaign management*, with a hairline either side), the headline **Where legends unfold.** in capitals with a brass-to-parchment gradient (on each of its two lines), the text, and the page's two buttons
  (*Get started*, or *Open your campaigns* / *Continue to ...* when signed in; *Explore features* with the app's arrow), then the line under them (*Welcome back, ...* or *Built for Dungeon Masters and players alike.*).
- **The scene.** The cliffs-and-valley painting, darkened and drifting; a warm glow behind the headline that breathes; three rings (`.hero-ring--a/b/c`, each an SVG that turns on its own: a ring of dots with a bead riding it,
  a ring of radial ticks with four long ones, and an outer ring with degree marks and a short bright arc); and a veil over the middle that keeps the rings off the words and melts the bottom into the page. Fourteen specks of gold light drift up.
- **Four cards**, the demo's own people and places so the hero shows what the sections below show:
  - **Active party**: Kael, Sera and Thalric with a portrait, a level badge, the class, and six hit point pips (6, 6 and 4, as in the battle preview).
  - **Campaign map**: a contour map in brass lines with a pin, and the map's name (Goblin Attack, the map of section 04).
  - **Dice roll**: a d20 and *Initiative: 22* (the roll plus 3). It is the one control. The whole card is the button (an empty, named `<button class="hero-roll">` laid over it, so the card's words are not read out as the button's name): it tumbles through a few
    numbers and lands, a natural 20 gets a flash and a note, a natural 1 turns the number red. The caption is a live region, announced once, when the die lands.
  - **Session**: *Session 14*, The Whispering Woods, Saturday, 8:00 PM (as section 01's *Next session: Sat*), the four players' faces and *4 players RSVP'd*.
- **Layout.** From 1200px the cards sit around the words (the party and the dice on the left, the map and the session on the right) and never touch them; under 1200px they are a grid under the words (the party and the session full width,
  the map and the die side by side). The rings are drawn from one size (`--rk`) that follows the width.

## Motion

Everything that moves is a **transform or an opacity** (the individual `translate`, `scale` and `rotate` properties where they can be), each loop on its own layer. The one exception is the map's contour lines drawing themselves once
(`stroke-dashoffset`), which is small and runs once.

- **Loops** (none runs under reduced motion): the rings turn (`hero-spin`), the painting drifts (`hero-drift`, 48 s), the glow breathes (`hero-breathe`), the motes rise and fade (`hero-mote`),
  the cards bob (`hero-bob`, 8 to 11 seconds each, out of step), the map's pin pings, and the die sends out a quiet ring now and then to say it can be rolled.
- **The entrance**, in order: the rings fade up, the eyebrow and its hairlines, the two lines of the headline (each rises out of a soft blur), the text, the buttons, the line under them; then the four cards settle in 120 ms apart; then the party's pips fill
  one by one, the contour lines draw themselves from the outside in, and the pin drops. It uses `translate` and `scale` (not `transform`) so it never fights the transform the script sets for the pointer, and the loops are on inner elements for the same reason.
- **The pointer** (`pieces.hero`). Each layer (the painting, the rings, the four cards) has a `data-par` strength; the further a layer is meant to be from you, the less it moves, and they move against the pointer. One critically damped spring (0.7 s)
  drives them, the same kind as the lean in the previews, so they ease in, never overshoot and can be re-aimed at any moment; the transforms are cleared again once everything has settled. Touch, no-hover devices and reduced motion do nothing.
- **Pausing.** An `IntersectionObserver` adds `.is-away` while the hero is off screen, and the stylesheet pauses every animation inside it, so nothing loops while nobody is looking.
- **Reduced motion.** `prefers-reduced-motion: reduce`: no loops, no entrance, no motes, no pointer movement, and the die lands at once. Every animation in the stylesheet is behind `prefers-reduced-motion: no-preference` (a test checks it).
  `prefers-contrast: more` drops the painting, the glow and the motes and gives the cards a solid edge; `forced-colors` gives the headline plain text colour.

## What it costs

No backdrop blur (the rings turn under the cards, so a blur would be redrawn every frame): the cards are a translucent gradient. Three small SVG layers for the rings (the largest about 1.3 megapixels), one for the painting, none for the motes
(they are 3px dots). Seven small round portraits, the same four the sections below use (cached). No new image file.

## Not in the concept

The concept's header (Campaigns, Characters, Friends, Compendium, the theme and bell buttons) is the signed-in app header, not the home page's; the home page keeps its own shared public header. The concept's *Last active 2h ago* needs data the page does not have, so the line under the buttons is the page's own.
