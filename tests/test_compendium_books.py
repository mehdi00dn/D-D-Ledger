"""Third-party books in the compendium: each is its own choice, and its records read like SRD ones."""
import json

import books
import srd

VIPER = {'name': 'Zanskaran Viper', 'size': {'name': 'Large'}, 'type': {'name': 'Beast'}, 'alignment': 'unaligned', 'challenge_rating': 1,
         'experience_points': 200, 'hit_points': 38, 'hit_dice': '4d10+16', 'armor_class': 14, 'speed': {'walk': 30, 'swim': 30, 'unit': 'feet'},
         'ability_scores': {'strength': 12, 'dexterity': 11, 'constitution': 18, 'intelligence': 2, 'wisdom': 13, 'charisma': 2},
         'saving_throws': {}, 'skill_bonuses': {}, 'languages': {'as_string': '-'}, 'passive_perception': 11, 'darkvision_range': 60,
         'actions': [{'name': 'Bite', 'desc': 'Hit: 10 (2d8 + 1) piercing damage.', 'action_type': 'ACTION', 'order_in_statblock': 0,
                      'attacks': [{'to_hit_mod': 3, 'damage_die_type': 'D8', 'damage_die_count': 2, 'damage_bonus': 1, 'damage_type': {'name': 'Piercing'}}]}]}
BOLT = {'name': 'Thunder Bolt', 'level': 0, 'school': {'name': 'Evocation'}, 'casting_time': 'action', 'range_text': '30 feet', 'verbal': True,
        'somatic': True, 'material': False, 'duration': 'instantaneous', 'classes': [], 'desc': 'The target takes 1d8 thunder damage.'}


def test_a_books_monster_and_spell_read_like_srd_ones(monkeypatch):
    records = {('tob', 'monsters', 'viper'): VIPER, ('deepm', 'spells', 'bolt'): BOLT}
    monkeypatch.setattr(books, 'entry', lambda b, k, r: records.get((b, k, r)))
    monkeypatch.setattr(books, 'rows', lambda b, k, q='': [('viper', 'Zanskaran Viper', 1)])
    assert srd.search('monsters', 'viper', edition='tob') == [{'id': 'monsters/viper', 'name': 'Zanskaran Viper', 'sub': 'CR 1'}]
    m = srd.detail('monsters', 'monsters/viper', edition='tob')
    assert m['prefill']['max_hp'] == 38 and m['prefill']['armor_class'] == 14 and m['prefill']['speed'] == 30
    assert m['prefill']['attacks'] == [{'name': 'Bite', 'attack_bonus': 3, 'damage': '2d8+1', 'damage_type': 'piercing'}]
    assert m['cr'] == '1' and m['xp'] == 200 and any('Bite' in box for box in m['notes'])
    s = srd.detail('spells', 'spells/bolt', edition='deepm')
    assert s['spell'] == {'name': 'Thunder Bolt', 'level': 0, 'damage': '1d8', 'damage_type': 'thunder', 'note': '30 feet · Action'}


def test_the_menu_groups_every_book_once_and_says_what_it_holds():
    listed = [key for _heading, group in books.menu() for key, _name, _info in group]
    assert sorted(listed) == sorted(books.BOOKS) and set(books.COUNTS) == set(books.BOOKS)
    assert all(set(books.COUNTS[k]) == set(books.BOOKS[k][3]) for k in books.BOOKS)
    assert books.holds('tob') == '391 monsters' and [h for h, _ in books.menu('items')] == ['Magic items']


def test_each_book_stays_its_own_choice():
    assert set(books.BOOKS) <= set(srd.EDITIONS)
    assert [k for k, _ in srd.books_with('items')] == ['2024', '2014', 'vom']
    assert 'tob' not in [k for k, _ in srd.books_with('spells')]
