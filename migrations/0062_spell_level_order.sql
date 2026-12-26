-- DL-185: spells saved before the level sort keep their added order; renumber them, cantrips first.  Safe to run again.
UPDATE character_spells s SET position = r.p
FROM (SELECT id, row_number() OVER (PARTITION BY character_id ORDER BY spell_level, position, id) - 1 AS p FROM character_spells) r
WHERE s.id = r.id AND s.position <> r.p;
