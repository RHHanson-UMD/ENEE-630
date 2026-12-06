#!/usr/bin/env python3
"""Validate figure metadata with stdlib only; never authorize publication.

The JSON Schema documents the file/record contract. This companion enforces
its subset plus cross-record uniqueness, real dates and private-source guards.
Example locators need not exist; this does not audit actual site figures.
"""
from datetime import date
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = json.loads((ROOT / 'schemas/figure-record.schema.json').read_text(encoding='utf-8'))
RECORD = SCHEMA['$defs']['record']
FIELDS = RECORD['properties']
BASES = FIELDS['basis']['enum']
CONDITIONAL = {rule['if']['properties']['basis']['const']: rule['then'] for rule in RECORD['allOf']}
OPEN_LICENSES = CONDITIONAL['open-license']['properties']['license']['enum']
ID = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*', re.ASCII)
PRIVATE = re.compile(r'drive\.google\.com|docs\.google\.com|elms\.umd\.edu|instructure\.com|file:', re.IGNORECASE)
PAGE = re.compile(FIELDS['page']['allOf'][1]['pattern'])


def escaped(value):
    """Keep diagnostics on one line, even for malformed keys or filenames.

    Only non-printable characters (newlines, tabs, other control characters) are
    escaped. Backslashes are left alone, so Windows paths print unchanged.
    """
    return ''.join(c if c.isprintable() else c.encode('unicode_escape').decode('ascii') for c in str(value))


def private_strings(value):
    """Inspect all string values, including nested values in invalid fields."""
    if isinstance(value, str):
        return bool(PRIVATE.search(value))
    if isinstance(value, dict):
        return any(private_strings(v) for v in value.values())
    if isinstance(value, list):
        return any(private_strings(v) for v in value)
    return False


def https_url(value):
    if not isinstance(value, str) or not value.startswith('https://') or re.search(r'\s|\\', value):
        return False
    try:
        parsed = urlsplit(value)
        # Require a host; reject embedded credentials and malformed ports.
        return bool(parsed.hostname and parsed.netloc and parsed.username is None
                    and parsed.password is None and (parsed.port is None or 0 < parsed.port < 65536))
    except ValueError:
        return False


def validate_record(record):
    errors = []
    if private_strings(record):
        errors.append('private source locator is forbidden')
    if not isinstance(record, dict):
        return errors + ['record must be an object']
    for field in RECORD['required']:
        if field not in record:
            errors.append(f'missing {field}')
    for field in record:
        if field not in FIELDS:
            errors.append(f'unknown field {escaped(field)}')
    for field, value in record.items():
        if field in FIELDS and field != 'reviewed' and (not isinstance(value, str) or not value.strip()):
            errors.append(f'{field} must be a non-empty string')
    if 'figure_id' in record and (not isinstance(record['figure_id'], str) or not ID.fullmatch(record['figure_id'])):
        errors.append('invalid figure_id: expected kebab-case')
    if 'page' in record and (not isinstance(record['page'], str) or not PAGE.fullmatch(record['page'])):
        errors.append('invalid page: expected a site-relative path without scheme, leading slash, .., backslash, URL escapes, query or fragment')
    basis = record.get('basis')
    if 'basis' in record and basis not in BASES:
        errors.append('invalid basis')
    if isinstance(basis, str) and basis in CONDITIONAL:
        for field in CONDITIONAL[basis]['required']:
            if field not in record:
                errors.append(f'missing {field} for {basis}')
    if basis == 'owner-created':
        by = record.get('reviewed', {}).get('by') if isinstance(record.get('reviewed'), dict) else None
        if isinstance(by, str) and 'pending' in by.lower():
            errors.append('owner-created needs recorded owner confirmation')
    for field in ('source_url', 'license_url'):
        if field in record and not https_url(record[field]):
            errors.append(f'{field} must be an https:// URL with a host and no credentials')
    license_id = record.get('license')
    if isinstance(license_id, str):
        if 'nd' in license_id.lower():
            errors.append('no-derivatives license is forbidden')
        elif basis == 'open-license' and license_id not in OPEN_LICENSES:
            errors.append('license needs recorded owner review')
    if 'reviewed' in record:
        reviewed = record['reviewed']
        if not isinstance(reviewed, dict):
            errors.append('reviewed must be an object')
        else:
            for field in ('date', 'by'):
                if field not in reviewed:
                    errors.append(f'missing reviewed.{field}')
            for field in reviewed:
                if field not in ('date', 'by'):
                    errors.append(f'unknown reviewed.{escaped(field)}')
            if 'by' in reviewed and (not isinstance(reviewed['by'], str) or not reviewed['by'].strip()):
                errors.append('reviewed.by must be a non-empty string')
            if 'date' in reviewed:
                value = reviewed['date']
                valid = isinstance(value, str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value)
                if valid:
                    try:
                        date.fromisoformat(value)
                    except ValueError:
                        valid = False
                if not valid:
                    errors.append('reviewed.date must be a real YYYY-MM-DD calendar date')
    return errors


def validate(document):
    """Return (safe figure label, message) pairs without echoing private values."""
    if not isinstance(document, dict):
        return [('<file>', 'file must be an object')]
    errors = []
    for field in document:
        if field != 'records':
            errors.append(('<file>', f'unknown field {escaped(field)}'))
            if private_strings(document[field]):
                errors.append(('<file>', 'private source locator is forbidden'))
    if 'records' not in document:
        return errors + [('<file>', 'missing records')]
    if not isinstance(document['records'], list):
        if private_strings(document['records']):
            errors.append(('<file>', 'private source locator is forbidden'))
        return errors + [('<file>', 'records must be an array')]
    seen = set()
    for i, record in enumerate(document['records']):
        figure_id = record.get('figure_id') if isinstance(record, dict) else None
        valid_id = isinstance(figure_id, str) and ID.fullmatch(figure_id)
        label = figure_id if valid_id else f'<record {i+1}>'
        errors.extend((label, message) for message in validate_record(record))
        if valid_id:
            if figure_id in seen:
                errors.append((label, 'duplicate figure_id'))
            seen.add(figure_id)
    return errors


def main(argv):
    if not argv:
        print('Usage: python scripts/validate_figures.py FILE [FILE ...]', file=sys.stderr)
        return 1
    failed = False
    for name in argv:
        try:
            document = json.loads(Path(name).read_text(encoding='utf-8'))
            errors = validate(document)
        except (OSError, ValueError) as exc:
            # Do not echo the input text or private strings in parser messages.
            errors = [('<file>', f'unable to read JSON ({type(exc).__name__})')]
        if errors:
            failed = True
            for label, message in errors:
                print(f'{escaped(name)}: {label}: {message}', file=sys.stderr)
        else:
            print(f'{escaped(name)}: valid metadata (not a publication approval)')
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main(sys.argv[1:]))
