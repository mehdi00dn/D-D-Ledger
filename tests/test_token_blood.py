"""DL-64: NPC tokens show how hurt they look.  A Player gets the state, never the hit points."""
import dnd5e


def test_the_states_and_their_edges():
    s = dnd5e.blood_state
    assert [s(h, 20) for h in (25, 20, 19, 11, 10, 6, 5, 1, 0)] == [
        'unscathed', 'unscathed', 'wounded', 'wounded', 'bloodied', 'bloodied', 'critical', 'critical', 'defeated']
    assert [s(h, 7) for h in (4, 3, 2, 1)] == ['wounded', 'bloodied', 'bloodied', 'critical']
    assert s(1, 1) == 'unscathed' and s(0, 1) == 'defeated'
    assert s(None, 20) is None and s(0, 0) == 'defeated'
