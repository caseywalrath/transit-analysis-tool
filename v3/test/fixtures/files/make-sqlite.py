#!/usr/bin/env python3
"""Writes the databases that test/files-geopackage.test.ts reads, and what is in them. Run with `python3 -I test/fixtures/files/make-sqlite.py`."""
import json
import os
import random
import sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))
random.seed(1)
rows = {}
for encoding, name in (('UTF-8', 'rows-8.sqlite'), ('UTF-16le', 'rows-16le.sqlite'), ('UTF-16be', 'rows-16be.sqlite')):
    path = os.path.join(HERE, name)
    if os.path.exists(path):
        os.remove(path)
    db = sqlite3.connect(path)
    db.execute(f'PRAGMA encoding = "{encoding}"')
    # The smallest there is, so that few rows need many pages.
    db.execute('PRAGMA page_size = 512')
    db.execute('CREATE TABLE "A table" (id INTEGER PRIMARY KEY, text TEXT, whole INTEGER, part REAL, bytes BLOB)')
    for i in range(60):
        db.execute('INSERT INTO "A table" VALUES (?, ?, ?, ?, ?)', (
            -5 if i == 0 else i * 3, None if i % 7 == 0 else 'Caf\u00e9 ' + 'x' * (900 if i % 20 == 1 else i),
            random.choice([0, 1, -1, 127, -129, 40000, -9000000, 2 ** 31 + 5, 2 ** 40, -2 ** 45, None]), random.random() * 1000, bytes(range(i % 5))))
    db.execute('DELETE FROM "A table" WHERE id % 11 = 0')
    db.execute('ALTER TABLE "A table" ADD COLUMN later TEXT')
    db.execute("UPDATE \"A table\" SET later = 'new' WHERE id = 3")
    db.commit()
    rows[name] = [[list(value) if isinstance(value, bytes) else value for value in row] for row in db.execute('SELECT * FROM "A table"')]
    db.close()
with open(os.path.join(HERE, 'rows.json'), 'w', encoding='utf-8') as out:
    json.dump(rows, out, ensure_ascii=False)
