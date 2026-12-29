"""A deleted row takes its file with it, unless something else still points at the file."""
import json
import sqlite3

import sweeper


def test_a_file_something_still_points_at_is_kept():
    con = sqlite3.connect(':memory:')
    con.row_factory = sqlite3.Row
    for table, column in sweeper._PATH_COLUMNS:
        con.execute(f'CREATE TABLE IF NOT EXISTS {table} ({column} TEXT)')
    con.execute('CREATE TABLE map_drawings (kind TEXT, data TEXT)')
    con.execute("INSERT INTO characters VALUES ('avatars/shared.png')")
    con.execute("INSERT INTO map_drawings VALUES ('image', ?)", (json.dumps({'path': 'maps/placed.png'}),))
    assert sweeper.still_used(con, ['avatars/shared.png', 'maps/placed.png', 'maps/gone.png']) == {'avatars/shared.png', 'maps/placed.png'}
