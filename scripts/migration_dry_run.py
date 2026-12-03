"""Validate four manually exported DRCT CSVs without printing or modifying source records."""
import argparse
from collections import Counter
import csv
from decimal import Decimal, InvalidOperation
import json
from pathlib import Path


def read(path, key, fields):
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        missing = set((key, *fields)) - set(reader.fieldnames or ())
        if missing:
            raise ValueError(f"{path.name}: missing columns {', '.join(sorted(missing))}")
        return [row for row in reader if any(row.values())]


def identifiers(rows, key):
    ids = Counter((row[key] or "").strip() for row in rows)
    return set(ids) - {""}, sum(n - 1 for value, n in ids.items() if value), ids[""]


def invalid_amounts(rows, key):
    count = 0
    for row in rows:
        try:
            amount = Decimal((row[key] or "").strip())
            count += not (amount.is_finite() and amount * 100 == (amount * 100).to_integral_value())
        except InvalidOperation:
            count += 1
    return count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("squad", "matches", "payments", "wallet"):
        parser.add_argument("--" + arg, type=Path, required=True)
    args = parser.parse_args()
    spec = {
        "squad": (args.squad, "Player ID", ["Player Name", "Wallet Balance"]),
        "matches": (args.matches, "Match ID", ["Opponent", "Match Cost"]),
        "payments": (args.payments, "Payment ID", ["Player ID", "Match ID", "Amount"]),
        "wallet": (args.wallet, "Transaction ID", ["Player ID", "Match ID", "Amount"]),
    }
    rows, ids, report = {}, {}, {}
    for name, (path, key, fields) in spec.items():
        rows[name] = read(path, key, fields)
        ids[name], duplicates, missing = identifiers(rows[name], key)
        report[name] = {"rows": len(rows[name]), "duplicate_ids": duplicates, "missing_ids": missing}
    for name in ("payments", "wallet"):
        report[name]["unknown_player_references"] = sum(
            (row["Player ID"] or "").strip() not in ids["squad"] for row in rows[name]
        )
        report[name]["unknown_match_references"] = sum(
            bool(match := (row["Match ID"] or "").strip()) and match not in ids["matches"]
            for row in rows[name]
        )
        report[name]["invalid_amounts"] = invalid_amounts(rows[name], "Amount")
    names = Counter((row["Player Name"] or "").strip().casefold() for row in rows["squad"])
    report["squad"]["possible_duplicate_names"] = sum(n - 1 for name, n in names.items() if name)
    print(json.dumps(report, indent=2))
    return int(any(value for counts in report.values() for key, value in counts.items() if key != "rows"))


if __name__ == "__main__":
    raise SystemExit(main())
