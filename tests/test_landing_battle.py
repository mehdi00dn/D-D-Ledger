"""DL-188: section 03 of the landing page, the battle tracker preview (IMG-05).  The first state is in the markup, so it reads without a script."""
import re

import pytest

from conftest import BACKEND

pytestmark = pytest.mark.skipif(BACKEND == 'sqlite', reason='new-code tests')


@pytest.fixture
def visitor(appmod):
    return appmod.app.test_client()


def _frame(html):
    return html[html.index('data-slot="IMG-05"'):html.index('<!-- 07 ')]


def test_the_battle_preview_is_a_working_tracker(visitor):
    html = visitor.get('/').get_data(as_text=True)
    frame = _frame(html)
    assert 'shot--empty' not in frame and 'data-lp="battle"' in frame
    rows = re.findall(r'<li class="lp-who([^"]*)" data-name="([^"]+)" data-ac="(\d+)" data-hp="(\d+)" data-max="(\d+)"', frame)
    assert [r[1] for r in rows] == ['Kael Thorne', 'Goblin Warrior', 'Nyx', 'Sera Veyl', 'Thalric Stonefist', 'Goblin Minion']   # in initiative order
    inits = [int(x) for x in re.findall(r'<small>Init</small>(\d+)', frame)]
    assert inits == sorted(inits, reverse=True) and len(inits) == 6
    assert [r[0].strip() for r in rows].count('is-turn') == 1 and rows[0][0].strip() == 'is-turn' and 'aria-current="true"' in frame   # Kael has the turn
    assert all(int(hp) <= int(mx) for _c, _n, _a, hp, mx in rows)
    assert ('Kael Thorne', '19', '12', '12') in [(n, a, hp, mx) for _c, n, a, hp, mx in rows]                       # the tutorial's armor class and hit points
    radios = re.findall(r'<button type="button" class="lp-who-pick" role="radio"[^>]*>', frame)
    assert len(radios) == 6 and sum('aria-checked="true"' in r for r in radios) == 1 and sum('tabindex="0"' in r for r in radios) == 1
    assert 'role="radiogroup"' in frame and 'data-next' in frame and 'Round <b data-round>2</b>' in frame
    assert 'data-apply="damage"' in frame and 'data-apply="heal"' in frame and 'type="number"' in frame
    assert len(re.findall(r'data-cond="[A-Za-z]+" aria-pressed="(?:true|false)"', frame)) == 4 and 'aria-live="polite"' in frame
    assert '<span class="lp-cond">Prone</span>' in frame                                                             # one condition at first
    assert all('alt=' in i for i in re.findall(r'<img\b[^>]*>', frame)) and ' style="' not in frame


def test_the_battle_preview_has_its_own_stylesheet_and_script_hook(visitor):
    html = visitor.get('/').get_data(as_text=True)
    assert 'css/landing-battle.css' in html
    r = visitor.get('/static/css/landing-battle.css')
    assert r.status_code == 200 and b'.lp-tracker' in r.data and b'.lp-hp-bar' in r.data
    assert b'pieces.battle' in visitor.get('/static/js/landing-previews.js').data
