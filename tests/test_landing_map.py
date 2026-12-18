"""DL-189: section 04 of the landing page, the map preview (IMG-06).  The first state is in the markup (and in the stylesheet, for the tokens), so it reads without a script."""
import re
from pathlib import Path

import pytest

from conftest import BACKEND

pytestmark = pytest.mark.skipif(BACKEND == 'sqlite', reason='new-code tests')

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture
def visitor(appmod):
    return appmod.app.test_client()


def _frame(html):
    return html[html.index('data-slot="IMG-06"'):html.index('<!-- 08 ')]


def test_the_map_preview_is_a_working_editor_in_miniature(visitor):
    html = visitor.get('/').get_data(as_text=True)
    frame = _frame(html)
    assert 'shot--empty' not in frame and 'data-lp="map"' in frame and 'data-tool="move"' in frame and 'data-view="dm"' in frame
    # the tool bar is a few icon buttons, no labels, nothing else (no grid or snap switches, no view switch)
    head = frame[frame.index('<header class="lp-mapbar'):frame.index('</header>')]
    popover = head[head.index('<div class="lp-colors"'):head.index('<button type="button" class="lp-tool lp-viewbtn"')]
    buttons = re.findall(r'<button\b[^>]*>.*?</button>', head.replace(popover, ''), re.S)
    assert len(buttons) == 6
    assert [re.search(r'data-tool="(\w+)"', b).group(1) for b in buttons[:5]] == ['move', 'measure', 'shape', 'reveal', 'cover']
    assert all(re.sub(r'<svg.*?</svg>', '', b, flags=re.S).count('<span') == 0 for b in buttons) and all('aria-label="' in b and 'data-tip="' in b for b in buttons)
    assert sum('aria-checked="true"' in b for b in buttons[:5]) == 1 and 'aria-pressed="false" data-view-toggle' in head
    assert 'lp-toggle' not in frame and 'data-grid' not in frame and 'data-snap' not in frame
    # the shape tool opens a small panel: four shapes and the editor's eight colours
    assert 'aria-haspopup="true" aria-expanded="false"' in head and re.search(r'<div class="lp-colors"[^>]*\bhidden>', popover)
    assert re.findall(r'data-kind="(\w+)"', popover) == ['rect', 'circle', 'cone', 'free']
    assert re.findall(r'data-color="(#[0-9a-f]{6})"', popover) == ['#c9a24b', '#e63946', '#5f9174', '#4d7ea8', '#8e6bb0', '#8a5a34', '#f2f2f2', '#1a1a1a']
    assert popover.count('role="radio"') == 12 and popover.count('aria-checked="true"') == 2
    assert 'class="lp-shapes"' in frame and 'class="lp-sel"' in frame                                                 # shapes can be picked: a dashed box and a Delete button
    assert re.search(r'<button type="button" class="lp-del" hidden aria-label="Delete the selected shape">', frame)
    css = (ROOT / 'static/css/landing-map.css').read_text(encoding='utf-8')
    assert not re.search(r'\.lp-kind(?![\w-])', css)                                                                      # the sheet's Player / NPC tag owns .lp-kind; the shape buttons are .lp-shape-kind
    assert re.search(r'\.lp-mapbar \{[^}]*justify-content: center', css)                                                # centred
    assert re.search(r'\.lp-mapbar \{[^}]*z-index: 6', css)                                                            # above the map, so a tip under a button is not painted over
    assert 'is-fogged .lp-tok-hid' not in css and '.is-dmonly .lp-tok-hid' in css
    assert re.search(r'data-tool="move"\]\[data-view="dm"\] \.lp-shapes \.lp-s \{ pointer-events: visiblePainted', css)           # a shape can be picked with Move in the DM\'s view, and not otherwise                                      # the mark is for a token the DM hid, not for one that is only in the fog
    # the grid and the squares: 22 by 11, so the fog canvas, the measure and the tokens share one coordinate system
    assert 'viewBox="0 0 22 11"' in frame and 'width="352" height="176"' in frame
    toks = re.findall(r'<button type="button" class="lp-tok lp-tok--(\w+) lp-tok--(party|goblins)" data-name="([^"]+)" data-x="([\d.]+)" data-y="([\d.]+)"', frame)
    assert [t[2] for t in toks] == ['Kael Thorne', 'Sera Veyl', 'Thalric Stonefist', 'Nyx', 'Goblin Minion', 'Goblin Warrior']
    assert all(0.5 <= float(x) <= 21.5 and 0.5 <= float(y) <= 10.5 and float(x) % 1 == 0.5 and float(y) % 1 == 0.5 for *_a, x, y in toks)   # the centre of a square
    for tid, _side, _name, x, y in toks:                                                                                 # each token's first position is a rule in the stylesheet
        m = re.search(r'\.lp-tok--%s \{ left: ([\d.]+)%%; top: ([\d.]+)%%; \}' % tid, css)
        assert m and abs(float(m.group(1)) - float(x) / 22 * 100) < 0.01 and abs(float(m.group(2)) - float(y) / 11 * 100) < 0.01, tid
    # a click on a token opens a menu with a few options
    menu = frame[frame.index('<div class="lp-menu"'):frame.index('<p class="lp-hint"')]
    assert menu.count('role="menuitemcheckbox"') == 3 and [a for a in re.findall(r'data-act="(\w+)"', menu)] == ['range', 'hide', 'lock']
    assert 'hidden' in menu.split('>')[0] and ' style="' not in frame
    # the credit for the map is on the card
    assert 'Map art: Rune Foundry, with assets by 2-Minute Tabletop' in frame
    assert 'aria-live="polite" data-readout' in frame


def test_the_map_preview_leans_gently_and_does_not_float(visitor):
    """DL-195: a stage and a frame that lean with the mouse like sections 01 to 03, but gently (the figure's data-calm) and with no floating layers or cast shadows: the map works by pointer position,
    so the frame is one flat plane, which also keeps the tool bar's tips and choices over the map by plain z-index.  The lean levels out while a button is down, so dragging stays exact."""
    html = visitor.get('/').get_data(as_text=True)
    frame = _frame(html)
    tag = html[html.rindex('<figure', 0, html.index('data-slot="IMG-06"')):html.index('>', html.index('data-slot="IMG-06"'))]
    assert 'data-calm="0.35"' in tag                                                                                     # a third of the others' lean, everywhere on the frame
    assert 'data-persp' in frame and 'data-tilt' in frame and 'data-sheen' in frame and 'class="lp-mp-board"' in frame
    assert 'data-depth' not in frame and 'lp-cast' not in frame                                                          # nothing floats, so there is nothing to cast a shadow
    assert 'lp-rise' not in frame                                                                                        # the pieces come in with .lp-in (a transform keyframe would fight the script)
    js = visitor.get('/static/js/landing-previews.js').data
    assert b'data-calm' in js and b'e.buttons' in js                                                                     # and it levels out while a button is down
    css = visitor.get('/static/css/landing-map.css').data.decode()
    assert 'transform-style' not in css and '.lp-cast' not in css


def test_the_map_preview_uses_the_map_editors_own_icons_and_fog_colour(visitor):
    html = visitor.get('/').get_data(as_text=True)
    frame = _frame(html)
    icons = (ROOT / 'templates/_icons.html').read_text(encoding='utf-8')
    editor = (ROOT / 'templates/map_editor.html').read_text(encoding='utf-8')
    for name in ('cursor', 'ruler', 'cloud-minus', 'cloud-plus', 'user', 'eye-off', 'lock', 'grid'):
        if name != 'grid':
            assert f"icon('{name}'" in editor or name == 'user', name                                                      # the editor really uses it
    paths = set(re.findall(r'\bd="([^"]+)"', frame[frame.index('<header class="lp-mapbar'):frame.index('<div class="lp-stagewrap')]))
    assert paths and all(p in icons for p in paths)                                                                       # every icon path on the tool bar is the app's
    dele = frame[frame.index('<button type="button" class="lp-del"'):frame.index('</button>', frame.index('class="lp-del"'))]
    assert set(re.findall(r'\bd="([^"]+)"', dele)) and all(p in icons for p in re.findall(r'\bd="([^"]+)"', dele))        # the delete icon is the app's trash-2
    menu_paths = set(re.findall(r'\bd="([^"]+)"', frame[frame.index('<div class="lp-menu"'):frame.index('<p class="lp-hint"')]))
    assert menu_paths and all(p in icons for p in menu_paths)
    js = visitor.get('/static/js/landing-previews.js').data.decode()
    assert 'pieces.map' in js and '205,209,215' in js and 'startShape' in js and 'finishShape' in js and 'removeShape' in js and 'deselect' in js                       # the editor's fog colour, rgb(205, 209, 215); and its shapes
    editor_css = ''.join((ROOT / 'static/css' / f).read_text(encoding='utf-8') for f in ('style.css',) if (ROOT / 'static/css' / f).exists())
    assert '205, 209, 215' in editor_css or '205,209,215' in editor_css


def test_the_map_preview_has_its_stylesheet_and_its_image(visitor):
    html = visitor.get('/').get_data(as_text=True)
    assert 'css/landing-map.css' in html
    r = visitor.get('/static/css/landing-map.css')
    assert r.status_code == 200 and b'.lp-stage' in r.data and b'.lp-menu' in r.data and b'.lp-fog' in r.data
    img = visitor.get('/static/assets/landing/goblin-camp-map.webp')
    assert img.status_code == 200 and img.data[:4] == b'RIFF' and img.data[8:12] == b'WEBP'
