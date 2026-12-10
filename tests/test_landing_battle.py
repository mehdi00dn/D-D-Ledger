"""DL-188, DL-194: section 03 of the landing page, the battle tracker preview (IMG-05).  The first state is in the markup, so it reads without a script.
DL-194 redid it as a frame with four pieces floating above it (the paper header, the order, the Acting on panel, the log bar) that the script leans with the mouse."""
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
    rows = re.findall(r'<li class="lp-who([^"]*)" data-name="([^"]+)" data-ac="(\d+)" data-hp="(\d+)" data-max="(\d+)" data-pc="([01])"', frame)
    assert [r[1] for r in rows] == ['Kael Thorne', 'Goblin Warrior', 'Nyx', 'Sera Veyl', 'Thalric Stonefist', 'Goblin Minion']   # in initiative order
    inits = [int(x) for x in re.findall(r'<small>Init</small>(\d+)', frame)]
    assert inits == sorted(inits, reverse=True) and len(inits) == 6
    assert [r[0].split() for r in rows].count(['lp-who--party', 'is-turn']) == 1 and 'is-turn' in rows[0][0] and 'aria-current="true"' in frame   # Kael has the turn
    assert all(int(hp) <= int(mx) for _c, _n, _a, hp, mx, _p in rows)
    assert ('Kael Thorne', '19', '12', '12', '1') in [(n, a, hp, mx, pc) for _c, n, a, hp, mx, pc in rows]            # the tutorial's armor class and hit points
    assert [pc for *_x, pc in rows] == ['1', '0', '1', '1', '1', '0']                                                  # players and goblins
    radios = re.findall(r'<button type="button" class="lp-who-pick" role="radio"[^>]*>', frame)
    assert len(radios) == 6 and sum('aria-checked="true"' in r for r in radios) == 1 and sum('tabindex="0"' in r for r in radios) == 1
    assert 'role="radiogroup"' in frame and 'data-next' in frame and '<b data-round>2</b>' in frame and 'data-elapsed>6 seconds in<' in frame
    assert 'lp-track' not in frame                                                                                       # DL-194: the turn track is gone; the lit row is the marker
    assert 'data-apply="damage"' in frame and 'data-apply="heal"' in frame and 'type="number"' in frame
    assert len(re.findall(r'data-cond="[A-Za-z]+" aria-pressed="(?:true|false)"', frame)) == 4
    assert 'data-cond="Prone">' in frame and 'lp-cond--blood' in frame                                                  # the Warrior is prone and, at 5 of 10, bloodied
    assert frame.count('class="lp-saves"') == 4                                                                          # death saves are for the players
    assert 'aria-live="polite" data-log' in frame and 'data-target-hp' in frame and 'data-target-ac' in frame           # who the panel is about, with their hit points and armor class
    assert all('alt=' in i for i in re.findall(r'<img\b[^>]*>', frame)) and ' style="' not in frame


def test_the_battle_preview_floats_and_leans(visitor):
    """DL-194: a stage, a frame, and four layers above it (the header, the order, the Acting on panel and the log bar, all at the same height, 10), each with a shadow cast on the frame; the script leans it like sections 01 and 02."""
    html = visitor.get('/').get_data(as_text=True)
    frame = _frame(html)
    assert 'data-persp' in frame and 'data-tilt' in frame and 'data-sheen' in frame and 'class="lp-bt-board"' in frame
    depths = re.findall(r'<(?:header|section|div)[^>]*\bdata-depth="([0-9.]+)"', frame)
    assert sorted(depths, key=float) == ['0.5'] * 4 + ['10'] * 4
    assert frame.count('lp-cast ') == 4 and all(f'lp-cast-{n} ' in frame for n in ('head', 'order', 'detail', 'log'))
    ring = frame[frame.index('class="lp-medal-ring"'):frame.index('</svg>', frame.index('class="lp-medal-ring"'))]
    assert ring.count('<path') == 6 and ring.count('class="is-now"') == 1                                              # the ring round the round number: an arc for each combatant, the first is up
    assert 'Spells' not in frame and 'Disengage' not in frame                                                            # the concept's extras are not in the app, so not here


def test_the_battle_preview_uses_the_apps_own_icons(visitor):
    """No icon here is new: Damage and Heal carry the ones the app's battle page puts on them, the conditions come from static/icons/conditions.svg, and the script clones the rest from an inert template."""
    html = visitor.get('/').get_data(as_text=True)
    frame = _frame(html)
    assert 'data-cond-icons="' in frame and 'icons/battle.svg' not in html
    damage = frame[frame.index('data-apply="damage"'):frame.index('data-apply="heal"')]
    heal = frame[frame.index('data-apply="heal"'):frame.index('class="lp-cond-row"')]
    assert 'viewBox="0 0 256 256"' in damage and 'viewBox="0 0 32 32"' in heal                                          # swords on Damage, the plus on Heal, as in static/js/battle.js
    js = visitor.get('/static/js/battle.js').data.decode()
    assert re.search(r"swords: '<svg viewBox=\"0 0 256 256\"", js) and re.search(r"heart: '<svg viewBox=\"0 0 32 32\"", js)   # and those are still what the app uses
    used = set(re.findall(r'icons/conditions\.svg[^"#]*#([a-z]+)', frame))
    assert used == {'prone', 'poisoned', 'frightened', 'stunned'}
    sprite = visitor.get('/static/icons/conditions.svg')
    assert sprite.status_code == 200 and all(f'id="{u}"'.encode() in sprite.data for u in used)
    store = frame[frame.index('<template data-battle-icons>'):frame.index('</template>')]
    assert re.findall(r'data-i="([a-z]+)"', store) == ['damage', 'heal', 'skull', 'next']


def test_the_battle_preview_has_its_own_stylesheet_and_script_hook(visitor):
    html = visitor.get('/').get_data(as_text=True)
    assert 'css/landing-battle.css' in html
    r = visitor.get('/static/css/landing-battle.css')
    assert r.status_code == 200 and b'.lp-bt-board' in r.data and b'.lp-hp-bar' in r.data and b'.lp-medal' in r.data
    js = visitor.get('/static/js/landing-previews.js').data
    assert b'pieces.battle' in js and b'deathSave' in js
