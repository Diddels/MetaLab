"""Verify the handoff's raw members and print redacted replay evaluation totals."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile


def read_replays(archive_path, manifest_path):
    with ZipFile(archive_path) as bundle:
        entries = bundle.namelist()
        names = set(entries)
        if len(entries) != len(names):
            raise ValueError("Duplicate archive member path")
        raw_names = {
            name for name in names
            if "/raw-replays/" in f"/{name}" and name.endswith(".json")
        }
        manifest = json.loads(
            manifest_path.read_text(encoding="utf-8-sig")
            if manifest_path else bundle.read("DATA_MANIFEST.json").decode("utf-8-sig")
        )
        payloads = []
        verified = set()
        for entry in manifest["files"]:
            matches = raw_names.intersection((entry["path"], entry.get("original_path")))
            if not matches:
                continue
            if len(matches) != 1 or verified & matches:
                raise ValueError("Ambiguous raw replay manifest path")
            name = next(iter(matches))
            data = bundle.read(name)
            if len(data) != entry["bytes"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
                raise ValueError("Replay manifest hash or length mismatch")
            payloads.append(base64.b64encode(data).decode("ascii"))
            verified.add(name)
        if not payloads or verified != raw_names or len(payloads) != manifest["included_counts"]["raw_replays"]:
            raise ValueError("Raw replay file count or manifest coverage mismatch")
        return payloads


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--manifest", type=Path, help="Local manifest if the archive has no manifest")
    args = parser.parse_args()
    payloads = read_replays(args.archive, args.manifest)
    runner = Path(__file__).with_name("replay-corpus.cjs")
    subprocess.run(["node", str(runner)], input=json.dumps(payloads), text=True, check=True)


if __name__ == "__main__":
    main()
