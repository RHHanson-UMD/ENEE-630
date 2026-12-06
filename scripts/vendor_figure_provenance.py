"""Vendor the Learning Lab figure-provenance validator from an inspected portal checkout at a full commit SHA.

Copies scripts/validate_figures.py and schemas/figure-record.schema.json byte for byte to the same paths in this
repository (the validator finds its schema relative to its own location) and records the source commit and each
file's SHA-256 in schemas/figure-provenance.vendor.json. test/test_figure_inventory.py checks the hashes.
Offline: it reads only the given checkout. Usage:
    python3 scripts/vendor_figure_provenance.py PATH-TO-PORTAL-CHECKOUT FULL-COMMIT-SHA
"""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

FILES = ('scripts/validate_figures.py', 'schemas/figure-record.schema.json')
PIN = 'schemas/figure-provenance.vendor.json'


def vendor(source, commit):
    if not re.fullmatch('[a-f0-9]{40}', commit):
        raise ValueError('Supply a full immutable source commit SHA')
    root = Path(__file__).resolve().parents[1]
    hashes = {}
    for name in FILES:
        payload = subprocess.check_output(['git', '-C', str(source), 'show', f'{commit}:{name}'])
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_bytes(payload)
        hashes[name] = hashlib.sha256(payload).hexdigest()
    pin = {'repository': 'https://github.com/RHHanson-UMD/RHHanson-UMD.github.io', 'commit': commit,
           'standard': 'docs/standards/FIGURE-PROVENANCE.md', 'files': hashes}
    (root / PIN).write_text(json.dumps(pin, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    vendor(Path(sys.argv[1]).resolve(), sys.argv[2])
