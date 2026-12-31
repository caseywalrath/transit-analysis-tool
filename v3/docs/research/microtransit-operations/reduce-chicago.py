"""Roll up the four Chicago public extracts for the comparisons in speed.py.

Run in a fresh directory after chicago.py. It writes a separate directory.
Only totals, mile bands and the 3–4 mile geography and time breakdowns are used.
"""
import csv
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

out = Path("reduced")
out.mkdir(exist_ok=True)
files = sorted(Path(".").glob("chicago-2024-*.csv"))
assert len(files) == 4
for path in files:
    by_group = defaultdict(lambda: [0, Decimal(0), 0])
    with path.open(encoding="utf8") as source:
        rows = csv.DictReader(source)
        for row in rows:
            hour = int(row["hr"])
            if not 6 <= hour < 20:
                continue
            detail = row["band"] == "3" and row["matched"] == "false"
            key = (int(row["area"]) if detail else 0, hour, int(row["band"]), row["matched"])
            values = by_group[key]
            values[0] += int(row["trips"])
            values[1] += Decimal(row["miles"])
            values[2] += int(row["seconds"])
    with (out / path.name).open("w", newline="", encoding="utf8") as target:
        writer = csv.writer(target, lineterminator="\n")
        writer.writerow(["area", "hr", "band", "matched", "trips", "miles", "seconds"])
        for key, values in sorted(by_group.items()):
            writer.writerow([*key, *values])
