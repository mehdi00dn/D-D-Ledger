"""Third-party books in the compendium (tables compendium_sources / compendium_entries, imported from Open5e's API).

Each book is kept apart and shows up as its own choice beside the two SRD rulebooks.  Records are turned into the shape
srd.py already formats, so a book's monster or spell behaves exactly like an SRD one (stat block, prefill, spell list)."""
import json
import math

from database import get_db

OGL, CC = 'Open Game License 1.0a', 'Creative Commons Attribution 4.0'

# key -> (name, publisher, licence, the lists the book has).  Order is the order they are offered in.
BOOKS = {
    'tob': ('Tome of Beasts', 'Kobold Press', OGL, ('monsters',)),
    'tob-2023': ('Tome of Beasts 1 (2023 Edition)', 'Kobold Press', OGL, ('monsters',)),
    'tob2': ('Tome of Beasts 2', 'Kobold Press', OGL, ('monsters',)),
    'tob3': ('Tome of Beasts 3', 'Kobold Press', OGL, ('monsters',)),
    'ccdx': ('Creature Codex', 'Kobold Press', OGL, ('monsters',)),
    'deepm': ('Deep Magic for 5th Edition', 'Kobold Press', OGL, ('spells',)),
    'deepmx': ('Deep Magic Extended', 'Kobold Press', OGL, ('spells',)),
    'vom': ('Vault of Magic', 'Kobold Press', OGL, ('items',)),
    'toh': ('Tome of Heroes', 'Kobold Press', OGL, ('spells', 'classes', 'species', 'backgrounds', 'feats')),
    'wz': ('Warlock Zine', 'Kobold Press', OGL, ('spells',)),
    'kp': ('Kobold Press Compilation', 'Kobold Press', OGL, ('spells',)),
    'bfrd': ('Black Flag SRD', 'Kobold Press', CC, ('monsters', 'classes')),
    'open5e': ('Open5e Originals', 'Open5e', OGL, ('spells', 'classes', 'species', 'backgrounds')),
}

# What each book holds, as imported.  The books are fixed data, so the menus need no query to say this.
COUNTS = {'tob': {'monsters': 391}, 'tob-2023': {'monsters': 408}, 'tob2': {'monsters': 383}, 'tob3': {'monsters': 397},
          'ccdx': {'monsters': 356}, 'deepm': {'spells': 515}, 'deepmx': {'spells': 64}, 'vom': {'items': 1063},
          'toh': {'spells': 91, 'classes': 76, 'species': 40, 'backgrounds': 19, 'feats': 13}, 'wz': {'spells': 43},
          'kp': {'spells': 31}, 'bfrd': {'monsters': 360, 'classes': 33}, 'open5e': {'spells': 2, 'classes': 17, 'species': 1, 'backgrounds': 2}}

# The menu's headings, by what a book is mostly for.
GROUPS = (('Monsters', ('tob', 'tob-2023', 'tob2', 'tob3', 'ccdx', 'bfrd')), ('Spells', ('deepm', 'deepmx', 'wz', 'kp')),
          ('Magic items', ('vom',)), ('Character options', ('toh', 'open5e')))

_WORDS = {'monsters': ('monster', 'monsters'), 'spells': ('spell', 'spells'), 'items': ('magic item', 'magic items'),
          'classes': ('class option', 'class options'), 'species': ('species', 'species'), 'backgrounds': ('background', 'backgrounds'),
          'feats': ('feat', 'feats')}


def holds(book):
    """'391 monsters', '91 spells, 76 class options, ...'."""
    return ', '.join(f'{n:,} {_WORDS[kind][n != 1]}' for kind, n in COUNTS[book].items())


def menu(kind=None):
    """[(heading, [(key, name, what it holds)])] of the books that have this kind (every book when None)."""
    out = []
    for heading, keys in GROUPS:
        found = [(k, BOOKS[k][0], holds(k)) for k in keys if kind is None or kind in BOOKS[k][3]]
        if found:
            out.append((heading, found))
    return out


def rows(book, kind, query=''):
    """[(ref, name, rank)] of one list of one book whose names contain the query."""
    db = get_db()
    try:
        pattern = '%' + query.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_') + '%'
        found = db.execute('SELECT ref, name, rank FROM compendium_entries WHERE source = ? AND kind = ? AND lower(name) LIKE ?',
                           (book, kind, pattern)).fetchall()
        return [(r['ref'], r['name'], r['rank']) for r in found]
    finally:
        db.close()


def entry(book, kind, ref):
    """The stored record, or None."""
    db = get_db()
    try:
        row = db.execute('SELECT data FROM compendium_entries WHERE source = ? AND kind = ? AND ref = ?', (book, kind, ref)).fetchone()
    finally:
        db.close()
    if row is None:
        return None
    return row['data'] if isinstance(row['data'], dict) else json.loads(row['data'])


def _name(value):
    return value.get('name', '') if isinstance(value, dict) else str(value or '')


def _title(value):
    return str(value or '').replace('-', ' ').replace('_', ' ').capitalize()


def _paragraphs(items):
    out = []
    for it in items or []:
        if isinstance(it, dict) and it.get('desc'):
            out.append(f'**{it["name"]}.** {it["desc"]}' if it.get('name') else str(it['desc']))
    return out


def spell(d):
    comps = [c for c, on in (('V', d.get('verbal')), ('S', d.get('somatic')), ('M', d.get('material'))) if on]
    seconds = d.get('range_text') or (f'{int(d["range"])} feet' if d.get('range') else '')
    return {'name': d.get('name', ''), 'level': int(d.get('level') or 0), 'school': d.get('school') or {},
            'casting_time': _title(d.get('casting_time')), 'range': seconds, 'components': comps,
            'material': d.get('material_specified') or '', 'duration': _title(d.get('duration')),
            'concentration': bool(d.get('concentration')), 'ritual': bool(d.get('ritual')), 'classes': d.get('classes') or [],
            'description': d.get('desc') or '', 'higher_level': d.get('higher_level') or ''}


_ACTION_LISTS = {'ACTION': 'actions', 'BONUS_ACTION': 'bonus_actions', 'REACTION': 'reactions', 'LEGENDARY_ACTION': 'legendary_actions'}


def monster(d):
    cr = d.get('challenge_rating') or 0
    speed = {k: f'{int(v)} ft.' for k, v in (d.get('speed') or {}).items() if k not in ('unit', 'hover') and isinstance(v, (int, float))}
    scores = d.get('ability_scores') or {}
    senses = {k.replace('_range', ''): f'{int(d[k])} ft.' for k in ('darkvision_range', 'blindsight_range', 'tremorsense_range', 'truesight_range') if d.get(k)}
    if d.get('passive_perception'):
        senses['passive_perception'] = int(d['passive_perception'])
    res = d.get('resistances_and_immunities') or {}
    proficiencies = [{'proficiency': {'index': f'saving-throw-{k[:3]}'}, 'value': v} for k, v in (d.get('saving_throws') or {}).items()]
    proficiencies += [{'proficiency': {'index': 'skill-' + k.replace('_', '-')}, 'value': v} for k, v in (d.get('skill_bonuses') or {}).items()]
    out = {'name': d.get('name', ''), 'size': _name(d.get('size')), 'type': _name(d.get('type')), 'alignment': d.get('alignment'),
           'challenge_rating': cr, 'xp': int(d.get('experience_points') or 0), 'hit_points': int(d.get('hit_points') or 1),
           'hit_dice': d.get('hit_dice'), 'hit_points_roll': d.get('hit_dice'), 'armor_class': int(d.get('armor_class') or 10),
           'speed': speed, 'senses': senses, 'proficiencies': proficiencies,
           'proficiency_bonus': int(d.get('proficiency_bonus') or 2 + max(0, math.ceil(cr) - 1) // 4),
           'languages': (d.get('languages') or {}).get('as_string', ''), 'special_abilities': d.get('traits') or [],
           **{k: scores.get(k, 10) for k in ('strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma')},
           **{k: [res[k + '_display']] if res.get(k + '_display') else [] for k in ('damage_vulnerabilities', 'damage_resistances', 'damage_immunities')},
           'condition_immunities': res.get('condition_immunities') or []}
    for act in sorted(d.get('actions') or [], key=lambda a: a.get('order_in_statblock') or 0):
        row = {'name': act.get('name'), 'desc': act.get('desc')}
        hit = next((a for a in act.get('attacks') or [] if isinstance(a.get('to_hit_mod'), (int, float))), None)
        if hit:
            row['attack_bonus'] = hit['to_hit_mod']
            if hit.get('damage_die_count') and hit.get('damage_die_type'):
                bonus = int(hit.get('damage_bonus') or 0)
                dice = f'{hit["damage_die_count"]}{str(hit["damage_die_type"]).lower()}' + (f'{bonus:+d}' if bonus else '')
                row['damage'] = [{'damage_dice': dice, 'damage_type': hit.get('damage_type') or {}}]
        out.setdefault(_ACTION_LISTS.get(act.get('action_type'), 'actions'), []).append(row)
    return out


def card(kind, d):
    """{title, subtitle, facts, body} for the lists that are only read: items, classes, species, backgrounds, feats."""
    facts, body = [], [str(d.get('desc') or '')]
    subtitle = {'species': 'Species', 'backgrounds': 'Background', 'classes': 'Class', 'feats': 'Feat', 'items': 'Item'}[kind]
    if kind == 'items':
        subtitle = _name(d.get('category')) or subtitle
        rarity = _name(d.get('rarity'))
        attune = d.get('attunement_detail') or ('Required' if d.get('requires_attunement') else '')
        facts = [('Rarity', rarity), ('Attunement', attune)]
        cost = float(d.get('cost') or 0)
        if cost:
            facts.append(('Cost', f'{cost:g} gp'))
    elif kind == 'classes':
        parent = _name(d.get('subclass_of'))
        subtitle = f'{parent} subclass' if parent else 'Class'
        facts = [('Class', parent), ('Hit die', str(d.get('hit_dice') or '').lower()),
                 ('Saving throws', ', '.join(_name(s) for s in d.get('saving_throws') or []))]
        body += _paragraphs(d.get('features'))
    elif kind == 'species':
        facts = [('Lineage of', _name(d.get('subspecies_of')))]
        body += _paragraphs(d.get('traits'))
    else:
        facts = [('Prerequisite', d.get('prerequisite') or '')]
        body += _paragraphs(d.get('benefits'))
    return {'title': d.get('name', ''), 'subtitle': subtitle, 'facts': [(k, v) for k, v in facts if v],
            'body': '\n\n'.join(p for p in body if p)}
