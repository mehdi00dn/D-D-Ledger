"""Stored files: which are still used, and the one-off removal of what earlier versions left behind."""
import json
import time

from storage import TEMP, UPLOADS

GRACE_SECONDS = 24 * 3600                       # an upload younger than this may still be about to be saved
_KEY = r'((avatars|maps|sheets)/[0-9A-Za-z_-]+\.(png|jpg|jpeg|gif|webp))'
_NOT_REFERENCES = ('stored_files', 'compendium_entries', 'compendium_sources', 'compendium_licenses', 'app_tasks')
_PATH_COLUMNS = (('users', 'avatar_path'), ('campaigns', 'avatar_path'), ('characters', 'avatar_path'), ('groups', 'avatar_path'),
                 ('maps', 'image_path'), ('character_sheets', 'image_path'))


def still_used(db, keys):
    """Which of these keys some row still points at.  Asked before any file is removed."""
    keys = list(keys)
    marks = ','.join('?' * len(keys))
    used = set()
    for table, column in _PATH_COLUMNS:
        used.update(r[column] for r in db.execute(f'SELECT {column} FROM {table} WHERE {column} IN ({marks})', keys).fetchall())
    for r in db.execute("SELECT data FROM map_drawings WHERE kind = 'image'").fetchall():
        data = r['data'] if isinstance(r['data'], dict) else json.loads(r['data'] or '{}')
        used.add(data.get('path'))
    return used & set(keys)


def referenced(db):
    """Every stored key that any row of any table mentions.  Reads the table list, so no table is forgotten."""
    tables = [r['table_name'] for r in db.execute(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'").fetchall()]
    keys = set()
    for table in tables:
        if table in _NOT_REFERENCES:
            continue
        rows = db.execute(f'SELECT m[1] AS k FROM (SELECT to_jsonb(t)::text AS x FROM "{table}" t) a, '
                          f"regexp_matches(a.x, '{_KEY}', 'g') m").fetchall()
        keys.update(r['k'] for r in rows)
    return keys


def sweep(db, storage, now=None):
    """Remove uploads no row mentions, their quota records, and old temporary files.  Returns the counts."""
    now = time.time() if now is None else now
    old = lambda created: created is not None and created < now - GRACE_SECONDS
    stored = storage.list_objects(UPLOADS)
    used = referenced(db)
    if stored and not used:
        raise RuntimeError('no references found at all: refusing to delete')
    unused = [k for k, created in stored if k not in used and old(created) and k.split('/')[0] in ('avatars', 'maps', 'sheets')]
    storage.delete_many(UPLOADS, unused)
    present = {k for k, _ in stored} - set(unused)
    stale = [r['key'] for r in db.execute('SELECT key FROM stored_files').fetchall() if r['key'] not in present and r['key'] not in used]
    for key in stale:
        db.execute('DELETE FROM stored_files WHERE key = ?', (key,))
    db.commit()
    temp = [k for k, created in storage.list_objects(TEMP) if old(created)]
    storage.delete_many(TEMP, temp)
    return {'unused_files': len(unused), 'temp_files': len(temp), 'quota_records': len(stale)}
