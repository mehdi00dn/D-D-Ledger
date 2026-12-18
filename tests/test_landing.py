"""DL-177/DL-179: the home page at /, for visitors and for signed-in people (who get the app menu in its header)."""
import re

import pytest

from conftest import BACKEND

pytestmark = pytest.mark.skipif(BACKEND == 'sqlite', reason='new-code tests')


@pytest.fixture
def visitor(appmod):
    return appmod.app.test_client()


def test_a_visitor_sees_the_landing_page(visitor):
    r = visitor.get('/')
    assert r.status_code == 200
    html = r.get_data(as_text=True)
    assert '<title>Oaken' in html
    assert 'Where legends' in html and 'unfold.' in html                                                         # the hero's headline (DL-196)
    for heading in ('Every campaign has a story. Keep yours together.', 'More than a character sheet.',
                    'Less time managing the encounter. More time in the adventure.', 'Give your adventures a place to unfold.',
                    'Everything else your table needs.', 'Start with a campaign. Build from there.', 'Your next adventure starts here.'):
        assert heading in html


def test_every_button_goes_somewhere_real(visitor):
    html = visitor.get('/').get_data(as_text=True)
    hrefs = set(re.findall(r'href="([^"]+)"', html))
    for want in ('/register', '/login', '/about', '/contact', '/privacy', '/terms', '/cookies', '#features', '#how-it-works'):
        assert any(h == want or h.startswith(want + '?') for h in hrefs) or want in html, want
    assert 'href="#"' not in html and 'href=""' not in html
    for h in hrefs:                                                               # internal links all answer for a visitor
        if h.startswith('/') and not h.startswith('/static/'):
            code = visitor.get(h.split('#')[0]).status_code
            assert code == 200, (h, code)
    for anchor in ('features', 'how-it-works', 'main'):                           # and every in-page link has its target
        assert f'id="{anchor}"' in html


def test_one_primary_label_and_the_cta_links_to_registration(visitor):
    html = visitor.get('/').get_data(as_text=True)
    ctas = re.findall(r'<a class="pub-btn pub-btn--primary[^"]*" href="([^"]+)">([^<]+)</a>', html)
    assert len(ctas) >= 3 and {label for _h, label in ctas} == {'Get started'}
    assert {h for h, _l in ctas} == {'/register'}


def test_page_follows_the_content_security_policy(visitor):
    r = visitor.get('/')
    html = r.get_data(as_text=True)
    assert ' style="' not in html and '<style' not in html                        # no inline styles: the CSP forbids them
    csp = r.headers['Content-Security-Policy']
    nonce = re.search(r"'nonce-([^']+)'", csp).group(1)
    for tag in re.findall(r'<script\b([^>]*)>', html):                            # inline scripts must carry the nonce
        assert 'src=' in tag or f'nonce="{nonce}"' in tag
    assert 'onclick=' not in html and 'javascript:' not in html


def test_headings_in_order_and_images_have_alt_or_are_hidden(visitor):
    html = visitor.get('/').get_data(as_text=True)
    assert html.count('<h1') == 1
    levels = [int(n) for n in re.findall(r'<h([1-6])\b', html)]
    assert all(b - a <= 1 for a, b in zip(levels, levels[1:]))                    # never skips a level going down
    for img in re.findall(r'<img\b[^>]*>', html):
        assert 'alt=' in img
    assert 'aria-label="Oaken, home"' in html and 'Skip to content' in html


def test_the_hero_is_a_stage_with_rings_and_four_cards(visitor):
    """DL-196: the hero is a dark painting under three rings that turn, the headline, and four cards (the party, the map, a die, the next session).  Everything decorative is hidden from assistive tech,
    the die is the one control, and the layers that move are named for the script (data-par); the loops and the entrance are in the stylesheet, which stops them under reduced motion."""
    html = visitor.get('/').get_data(as_text=True)
    hero = html[html.index('<section class="hero"'):html.index('<!-- 03 ')]
    assert 'data-lp="hero"' in hero and 'aria-labelledby="hero-title"' in hero and 'shot--empty' not in hero and 'IMG-01' not in hero
    h1 = re.search(r'<h1 id="hero-title">(.*?)</h1>', hero, re.S).group(1)
    assert re.sub(r'<[^>]+>', '', h1).split() == ['Where', 'legends', 'unfold.']
    assert 'Tabletop campaign management' in hero and 'A complete, immersive digital workspace' in hero
    assert hero.count('class="hero-ring ') == 3 and 'class="hero-sky" aria-hidden="true"' in hero and 'class="hero-rings" aria-hidden="true"' in hero
    motes = hero[hero.index('class="hero-motes"'):hero.index('<div class="pub-wrap hero-inner">')]
    assert 'aria-hidden="true"' in motes.split('>')[0] and motes.count('<i></i>') == 14                                    # the motes: decoration
    # the call to action is the page's, unchanged: sign up (or the way back in), and on to the features
    assert re.search(r'<a class="pub-btn pub-btn--primary pub-btn--lg" href="/register">Get started</a>', hero) and 'href="#features"' in hero
    # four cards, the demo's own people and places
    cards = re.findall(r'<li class="hero-slot hero-slot--(\w+)" data-par="(\d+)">', hero)
    assert [c[0] for c in cards] == ['party', 'map', 'dice', 'session']
    assert [m for m in re.findall(r'<span class="hero-mname">(\w+)</span>', hero)] == ['Kael', 'Sera', 'Thalric']
    assert re.findall(r'<span class="hero-mclass">(\w+)</span>', hero) == ['Fighter', 'Ranger', 'Cleric']
    assert re.findall(r'aria-label="(\d) of 6 hit point pips"', hero) == ['6', '6', '4']
    assert 'Goblin Attack' in hero and hero.count('class="hc') == 6 and 'class="hero-pin" aria-hidden="true"' in hero
    assert 'The Whispering Woods' in hero and 'Saturday, 8:00 PM' in hero and 'RSVP&rsquo;d' in hero
    assert hero.count('<button') == 1 and re.search(r'<button type="button" class="hero-roll" data-hero-dice aria-label="Roll a d20 for initiative"></button>', hero)   # the die is the only control: an empty, named button over its card
    assert 'aria-live="polite">Initiative: <b data-hero-total>22</b>' in hero
    assert all('alt=' in i for i in re.findall(r'<img\b[^>]*>', hero)) and ' style="' not in hero
    assert html.count('css/landing-hero.css') == 1
    css = visitor.get('/static/css/landing-hero.css').data.decode()
    assert css.count('@media (prefers-reduced-motion: no-preference)') == 1 and 'animation:' not in css.split('@media (prefers-reduced-motion: no-preference)')[0]   # every animation is behind the reduced-motion check
    js = visitor.get('/static/js/landing-previews.js').data
    assert b'pieces.hero' in js and b'is-away' in js


def test_empty_frames_name_their_slot(visitor):
    html = visitor.get('/').get_data(as_text=True)
    slots = re.findall(r'data-slot="(IMG-[0-9a-c]+)"', html)
    assert {'IMG-02', 'IMG-03', 'IMG-05', 'IMG-06'} <= set(slots) and 'IMG-01' not in slots   # IMG-04 (the library) was folded into IMG-03's frame in DL-192; IMG-01 and IMG-01b (the hero's empty frames) went in DL-196
    for frame in re.findall(r'<figure[^>]*data-slot[^>]*>', html):
        # an empty frame is hidden from assistive tech; a frame that holds a working preview (DL-186 and on) is a named group instead
        assert 'aria-hidden="true"' in frame or ('role="group"' in frame and 'aria-label="' in frame), frame


def test_signed_in_people_get_the_same_page_with_the_app_menu(make_user):
    """DL-179: / is the home page of the whole site; signed in, the header carries the out-of-campaign menu."""
    u = make_user(); cid = u.new_campaign('Frostmaiden')
    r = u.get('/')
    html = r.data.decode()
    assert r.status_code == 200 and 'Where legends' in html
    nav = html[html.index('<nav class="pub-menu"'):html.index('</nav>')]
    for path in ('/campaigns', '/library', '/reference', '/notifications', '/account'):
        assert f'href="{path}' in nav, path
    assert 'action="/logout"' in nav and 'name="csrf_token"' in nav
    assert 'href="/register"' not in html and 'Get started' not in html and 'Log in' not in html
    for path in ('/campaigns', '/library', '/reference', '/notifications', '/account'):
        assert u.get(path).status_code == 200, path


def test_the_main_button_resumes_or_opens_the_list(make_user):
    u = make_user()
    assert 'Open your campaigns' in u.get('/').data.decode()                      # no campaign yet
    cid = u.new_campaign('Frostmaiden')
    assert 'Continue to Frostmaiden' in u.get('/').data.decode()                  # the only campaign
    u.new_campaign('Second')
    u.get(f'/campaigns/{cid}/home')
    assert 'Continue to Frostmaiden' in u.get('/').data.decode()                  # the remembered one
    other = make_user()
    assert 'Frostmaiden' not in other.get('/').data.decode()                      # never someone else's campaign


def test_the_unread_count_shows_in_the_header(make_user):
    import database
    u = make_user()
    assert 'class="pub-badge"' not in u.get('/').data.decode()
    db = database.get_db()
    try:
        uid = db.execute('SELECT id FROM users WHERE username = ?', (u.name,)).fetchone()['id']
        db.execute("INSERT INTO notifications (user_id, kind, title, body, link) VALUES (?, 'info', 'Hello', 'b', '/campaigns')", (uid,))
        db.commit()
    finally:
        db.close()
    html = u.get('/').data.decode()
    assert 'class="pub-badge" aria-hidden="true">1</em>' in html and 'aria-label="Notifications, 1 unread"' in html


def test_a_signed_out_session_is_a_visitor_again(make_user):
    u = make_user()
    assert 'Log out' in u.get('/').data.decode()
    u.get('/logout'); u.c.post('/logout')
    html = u.get('/').data.decode()
    assert 'Get started' in html and 'Log out' not in html


def test_landing_assets_are_served(visitor):
    for path in ('/static/css/public.css', '/static/css/landing.css', '/static/js/public.js'):
        assert visitor.get(path).status_code == 200
    css = visitor.get('/static/css/landing.css').get_data(as_text=True)
    for font in re.findall(r"url\('\.\./fonts/([^']+)'\)", css):
        assert visitor.get('/static/fonts/' + font).status_code == 200, font
    for path in re.findall(r'href="(/static/[^"]+)"', visitor.get('/').get_data(as_text=True)):
        assert visitor.get(path).status_code == 200, path                             # every stylesheet the page links, in order


def test_the_header_and_footer_are_the_shared_ones(visitor):
    """DL-181: the home page and the text and form pages use the same header and footer partials."""
    for path in ('/', '/about', '/contact', '/privacy', '/terms', '/cookies', '/login', '/register', '/forgot-password'):
        html = visitor.get(path).get_data(as_text=True)
        assert html.count('<header class="pub-header"') == 1 and html.count('<footer class="pub-footer"') == 1, path
        assert 'class="pub-skip" href="#main"' in html and 'id="main"' in html, path
        assert 'css/public.css' in html and 'js/public.js' in html, path
        assert html.count('<h1') == 1, path
    home = visitor.get('/').get_data(as_text=True)
    other = visitor.get('/about').get_data(as_text=True)
    assert 'href="#features"' in home and 'href="/#features"' in other               # anchors on the home page, a way back from the others
    assert 'aria-current="page">About' in other and 'aria-current="page"' not in home


def test_the_campaign_preview_is_a_working_dashboard(visitor):
    """DL-186, DL-191: IMG-02 is one wide dashboard card: a cover with the campaign's name and the party (a radio group), the picked hero's card, and three quests,
    with the party, the card and the quests floating above the frame."""
    html = visitor.get('/').get_data(as_text=True)
    frame = html[html.index('data-slot="IMG-02"'):html.index('<!-- 05 ')]
    assert 'shot--empty' not in frame and 'data-lp="campaign"' in frame
    assert 'The Ashen Road' in frame
    for name in ('Kael Thorne', 'Sera Veyl', 'Thalric Stonefist', 'Nyx'):                        # the party is the tutorial party
        assert name in frame, name
    assert 'role="radiogroup"' in frame
    radios = re.findall(r'<button type="button" class="lp-rail-btn"[^>]*>', frame)
    assert len(radios) == 4 and all('role="radio"' in r and 'aria-label="' in r for r in radios)
    assert sum('aria-checked="true"' in r for r in radios) == 1 and sum('tabindex="0"' in r for r in radios) == 1   # one stop in the tab order
    cards = re.findall(r'<article class="o-paper lp-hero([^"]*)" id="(lp-hero-[a-z]+)"', frame)
    assert len(cards) == 4 and sum('is-off' not in c for c, _id in cards) == 1                   # four cards, one shown (the first state works without the script)
    for r in radios:
        assert re.search(r'aria-controls="(lp-hero-[a-z]+)"', r).group(1) in {i for _c, i in cards}
    first = frame[frame.index('id="lp-hero-kael"'):frame.index('id="lp-hero-sera"')]             # Kael is the first card: Fighter, level 1, 12 HP, 19 AC
    assert 'Fighter · Level 1' in first and '<b>12</b><span>HP</span>' in first and '<b>19</b><span>AC</span>' in first
    assert '+2 Prof.' in first and 'Inspiration' in first and 'href="#character-title"' in first                 # DL-191: the badges, and a way on to the character section
    assert 'id="character-title"' in html                                                                          # ...which exists on the page
    boxes = re.findall(r'<input type="checkbox"[^>]*>', frame)
    assert len(boxes) == 3 and sum('checked' in b for b in boxes) == 1                           # three quests, real checkboxes, one done at first
    assert 'class="lp-quests' in frame and '>1 / 3<' in frame                                    # the count matches the markup's first state
    for gone in ('lp-mission', 'lp-stamp', 'lp-inlay', 'lp-pill'):                               # the first version's layers are gone
        assert gone not in frame, gone
    # DL-191: the redesign.  The compass, the campaign's subtitle, next session and DM; every quest has a line under it.
    assert 'class="lp-compass"' in frame and 'A journey through fallen kingdoms and forgotten secrets.' in frame
    assert 'Next session: Sat' in frame and 'DM: Aldric' in frame
    for note in ('Defeat the goblin raiders.', 'Search the ancient keep.', 'Find the missing shipment.'):
        assert note in frame, note
    # ...and the depth.  Three layers float above the frame (the party, the hero's card, the quests), each with a cast shadow that stays on the frame; the script tilts the stage.
    assert 'data-persp' in frame and 'data-tilt' in frame and 'data-sheen' in frame
    floating = re.findall(r'<(?:div|section)[^>]*\bdata-depth="([0-9.]+)"', frame)
    assert sorted(floating, key=float) == ['0.5', '0.5', '0.5', '7', '8.5', '10']                                  # three casts on the frame, three layers above it
    assert frame.count('lp-cast ') == 3 and 'aria-hidden="true"' in frame[frame.index('lp-cast-hero'):frame.index('lp-cast-hero') + 80]
    assert html.count('css/landing-campaign.css') == 1
    assert all('alt=' in i for i in re.findall(r'<img\b[^>]*>', frame)) and ' style="' not in frame


def test_the_character_section_is_one_frame_with_a_sheet_and_a_party(visitor):
    """DL-192 (two cards before that, DL-187): section 02 is one frame.  Tabs on its top edge, the paper dossier (ability tiles and one attack that roll into a tray), the character's whole art on a layer
    of its own, and the party along the bottom (a radio group that opens the sheet, arrows that step through, a pill on the sheet that adds the character to the campaign).  It floats and leans like section 01."""
    html = visitor.get('/').get_data(as_text=True)
    sec = html[html.index('aria-labelledby="character-title"'):html.index('<!-- 06 ')]
    assert 'data-slot="IMG-03"' in sec and 'data-slot="IMG-04"' not in sec                          # the library (IMG-04) is the party along the bottom of this frame now
    assert 'shot--empty' not in sec and 'data-lp="sheet"' in sec and 'data-lp="shelf"' not in sec
    names = ('Kael Thorne', 'Sera Veyl', 'Thalric Stonefist', 'Nyx', 'Goblin Minion', 'Goblin Warrior')
    sheets = re.findall(r'<article class="o-paper lp-sheet([^"]*)" id="(lp-sheet-[a-z]+)"[^>]*aria-label="([^"]+)"', sec)
    assert [n for _c, _i, n in sheets] == list(names)                                               # six sheets, the tutorial's people
    assert sum('is-off' not in c for c, _i, _n in sheets) == 1                                      # one is shown at first
    kael = sec[sec.index('id="lp-sheet-kael"'):sec.index('id="lp-sheet-sera"')]
    assert 'Fighter' in kael and '<b>12</b>' in kael and '<b>19</b>' in kael and '<b>30</b>' in kael   # HP, AC and speed
    assert re.findall(r'<b>(\d+)</b><span class="lp-abil-mod">([+\u2212-]?\d+)</span>', kael) == [('16', '+3'), ('12', '+1'), ('14', '+2'), ('10', '+0'), ('10', '+0'), ('10', '+0')]
    assert kael.count('role="tabpanel"') == 3 and kael.count('aria-labelledby="lp-tab-') == 3
    assert sec.count('role="tablist"') == 1 and sec.count('role="tab"') == 3 and sec.count('aria-selected="true"') == 1     # the tabs are shared, on the frame's top edge
    assert kael.count('data-roll="check"') == 6 and kael.count('data-roll="hit"') == 1 and kael.count('data-roll="damage"') == 1
    assert sec.count('class="lp-atk"') == 6                                                          # one attack each, nothing more
    assert 'data-roll-tray' in kael and 'aria-live="polite"' in kael                                 # a roll lands in a live region
    goblin = sec[sec.index('id="lp-sheet-gminion"'):sec.index('id="lp-sheet-gwarrior"')]
    assert 'Hidden from players' in goblin and 'NPC' in goblin and 'Hidden from players' not in kael  # an NPC's notes are the DM's, hidden
    # the party along the bottom
    radios = re.findall(r'<button type="button" class="lp-pm" role="radio"[^>]*>', sec)
    assert len(radios) == 6 and sum('aria-checked="true"' in r for r in radios) == 1 and sum('tabindex="0"' in r for r in radios) == 1
    ids = {i for _c, i, _n in sheets}
    assert all(re.search(r'aria-controls="(lp-sheet-[a-z]+)"', r).group(1) in ids for r in radios)
    assert sec.count('role="radiogroup"') == 1 and 'aria-label="Previous character"' in sec and 'aria-label="Next character"' in sec
    joins = re.findall(r'<button type="button" class="lp-join" aria-pressed="(true|false)"', sec)
    assert joins == ['true'] * 4 + ['false'] * 2 and sec.count('data-in="true"') == 4                # the four players are in the campaign, the goblins are not
    # each character's whole art (their full image, with no background) stands on a layer of its own
    figs = re.findall(r'<span class="lp-fig[^"]*" data-for="lp-sheet-([a-z]+)"><img src="[^"]*assets/landing/([a-z-]+?)-full\.webp', sec)
    assert [f[0] for f in figs] == ['kael', 'sera', 'thalric', 'nyx', 'gminion', 'gwarrior']
    assert all('alt=' in i for i in re.findall(r'<img\b[^>]*>', sec)) and ' style="' not in sec
    # the depth: the tabs, the sheet, the art and the party float above the frame, and two shadows stay on it; the script leans the stage
    assert 'data-persp' in sec and 'data-tilt' in sec and 'data-sheen' in sec
    depths = re.findall(r'<div class="[^"]*"[^>]*\bdata-depth="([0-9.]+)"', sec)
    assert sorted(depths, key=float) == ['0.5', '0.5', '6', '7', '10', '14']
    assert sec.count('lp-cast ') == 2 and html.count('css/landing-character.css') == 1


def test_every_preview_image_is_served(visitor):
    html = visitor.get('/').get_data(as_text=True)
    srcs = re.findall(r'src="(/static/assets/landing/[^"]+)"', html)
    assert len(srcs) >= 20 and any('-card.webp' in x for x in srcs) and any('-full.webp' in x for x in srcs)   # round portraits, card portraits, sheet portraits
    for src in srcs:
        r = visitor.get(src)
        assert r.status_code == 200 and r.headers['Content-Type'].startswith('image/'), src
    for path in ('/static/css/landing-previews.css', '/static/css/landing-campaign.css', '/static/css/landing-character.css', '/static/js/landing-previews.js'):
        assert visitor.get(path).status_code == 200, path
    css = visitor.get('/static/css/landing-previews.css').get_data(as_text=True)
    assert 'prefers-reduced-motion' in css                                                      # motion respects the setting
