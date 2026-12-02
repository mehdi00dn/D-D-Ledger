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
    bar = frame[frame.index('<header class="lp-mapbar'):frame.index('</header>')]
    buttons = re.findall(r'<button\b[^>]*>.*?</button>', bar, re.S)
    assert len(buttons) == 5
    assert [re.search(r'data-tool="(\w+)"', b).group(1) for b in buttons[:4]] == ['move', 'measure', 'reveal', 'reveal'.replace('reveal', 'cover')]
    assert all(re.sub(r'<svg.*?</svg>', '', b, flags=re.S).count('<span') == 0 for b in buttons) and all('aria-label="' in b and 'data-tip="' in b for b in buttons)
    assert sum('aria-checked="true"' in b for b in buttons[:4]) == 1 and 'aria-pressed="false" data-view-toggle' in bar
    assert 'lp-toggle' not in frame and 'data-grid' not in frame and 'data-snap' not in frame
    css = (ROOT / 'static/css/landing-map.css').read_text(encoding='utf-8')
    assert re.search(r'\.lp-mapbar \{[^}]*justify-content: center', css)                                                # centred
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
    menu_paths = set(re.findall(r'\bd="([^"]+)"', frame[frame.index('<div class="lp-menu"'):frame.index('<p class="lp-hint"')]))
    assert menu_paths and all(p in icons for p in menu_paths)
    js = visitor.get('/static/js/landing-previews.js').data.decode()
    assert 'pieces.map' in js and '205,209,215' in js                                                                      # the editor's fog colour, rgb(205, 209, 215)
    editor_css = ''.join((ROOT / 'static/css' / f).read_text(encoding='utf-8') for f in ('style.css',) if (ROOT / 'static/css' / f).exists())
    assert '205, 209, 215' in editor_css or '205,209,215' in editor_css


def test_the_map_preview_has_its_stylesheet_and_its_image(visitor):
    html = visitor.get('/').get_data(as_text=True)
    assert 'css/landing-map.css' in html
    r = visitor.get('/static/css/landing-map.css')
    assert r.status_code == 200 and b'.lp-stage' in r.data and b'.lp-menu' in r.data and b'.lp-fog' in r.data
    img = visitor.get('/static/assets/landing/goblin-camp-map.webp')
    assert img.status_code == 200 and img.data[:4] == b'RIFF' and img.data[8:12] == b'WEBP'
