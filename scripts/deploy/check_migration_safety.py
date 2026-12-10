#!/usr/bin/env python3
"""Fail when a new Prisma migration holds a destructive statement nobody signed off.

Release migrates production first and rolls the API afterwards, so for a while the
previous API serves traffic against the migrated schema. A statement that drops,
renames or retypes something that API reads, or that adds a required column it
never writes, breaks it. This check reads the migrations a change adds (against a
base commit) and blocks these statements unless the migration folder carries a
reviewed acknowledgement:

    drop-table          DROP TABLE
    drop-column         ALTER TABLE ... DROP [COLUMN]
    rename              any RENAME (table, column, constraint, index, type value)
    alter-column-type   ALTER TABLE ... ALTER COLUMN ... [SET DATA] TYPE
    add-not-null        ALTER TABLE ... ADD COLUMN ... NOT NULL without DEFAULT

The acknowledgement is `destructive-ack.md` next to `migration.sql`, one line per
rule found, each with a reason a reviewer can judge:

    allow drop-column: the column was never read after the 2026-11 release

Usage: check_migration_safety.py --base <git ref> [--migrations apps/api/prisma/migrations]
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

ACK_FILE = 'destructive-ack.md'
MIN_REASON_LENGTH = 10
ACK_LINE = re.compile(r'^\s*(?:[-*]\s*)?allow\s+([a-z-]+)\s*:\s*(.*?)\s*$', re.IGNORECASE)

RULES = {
    'drop-table': 'drops a table',
    'drop-column': 'drops a column',
    'rename': 'renames an object the previous API may still use',
    'alter-column-type': 'changes a column type',
    'add-not-null': 'adds a NOT NULL column without a DEFAULT',
}

# `ADD` actions that are not a column definition.
NON_COLUMN_ADD = ('CONSTRAINT', 'PRIMARY', 'FOREIGN', 'UNIQUE', 'CHECK', 'EXCLUDE', 'LIKE')


@dataclass(frozen=True)
class Finding:
    rule: str
    statement: str


def clean_sql(sql: str) -> str:
    """Drop comments, blank string literals and identifiers, and unwrap `$$` quotes.

    Dollar-quoted bodies stay in the output on purpose: a `DO $$ ... $$` block can
    hold a real `DROP COLUMN`, while the words in a `RAISE EXCEPTION '...'` message
    must not trigger a rule.
    """
    out: list[str] = []
    i, n = 0, len(sql)
    while i < n:
        two = sql[i : i + 2]
        char = sql[i]
        if two == '--':
            end = sql.find('\n', i)
            i = n if end == -1 else end
        elif two == '/*':
            end = sql.find('*/', i + 2)
            i = n if end == -1 else end + 2
            out.append(' ')
        elif char == "'":
            i += 1
            while i < n:
                if sql[i] == "'":
                    if sql[i + 1 : i + 2] == "'":
                        i += 2
                        continue
                    break
                i += 1
            i += 1
            out.append("''")
        elif char == '"':
            end = sql.find('"', i + 1)
            i = n if end == -1 else end + 1
            out.append('"_"')
        elif char == '$' and (tag := re.match(r'\$[A-Za-z_]\w*\$|\$\$', sql[i:])):
            i += len(tag.group(0))
            out.append(' ')
        else:
            out.append(char)
            i += 1
    return ''.join(out)


def split_top_level(text: str, separator: str) -> list[str]:
    """Split on a separator that is outside parentheses."""
    parts: list[str] = []
    depth, start = 0, 0
    for index, char in enumerate(text):
        if char == '(':
            depth += 1
        elif char == ')':
            depth = max(0, depth - 1)
        elif char == separator and depth == 0:
            parts.append(text[start:index])
            start = index + 1
    parts.append(text[start:])
    return parts


def normalize(statement: str) -> str:
    return re.sub(r'\s+', ' ', statement).strip().upper()


ALTER_TABLE = re.compile(r'\bALTER TABLE (?:IF EXISTS )?(?:ONLY )?[\w."]+ (.*)$', re.DOTALL)


def table_action_findings(action: str) -> list[str]:
    """Rules one comma-separated `ALTER TABLE` action trips."""
    action = action.strip()
    rules: list[str] = []
    if action.startswith('DROP '):
        if not action.startswith('DROP CONSTRAINT'):
            rules.append('drop-column')
    elif re.match(r'ALTER (?:COLUMN )?\S+ (?:SET DATA )?TYPE\b', action):
        rules.append('alter-column-type')
    elif action.startswith('ADD '):
        rest = action[4:].lstrip()
        if not rest.startswith(NON_COLUMN_ADD):
            if (
                re.search(r'\bNOT NULL\b', action)
                and not re.search(r'\bDEFAULT\b', action)
                and not re.search(r'\bGENERATED\b', action)
            ):
                rules.append('add-not-null')
    return rules


def analyze(sql: str) -> list[Finding]:
    findings: list[Finding] = []
    for raw in split_top_level(clean_sql(sql), ';'):
        statement = normalize(raw)
        if not statement:
            continue
        rules: list[str] = []
        if re.search(r'\bDROP TABLE\b', statement):
            rules.append('drop-table')
        if re.search(r'\bRENAME\b', statement):
            rules.append('rename')
        alter = ALTER_TABLE.search(statement)
        if alter:
            for action in split_top_level(alter.group(1), ','):
                rules.extend(table_action_findings(action))
        for rule in dict.fromkeys(rules):
            findings.append(Finding(rule, statement[:160]))
    return findings


def read_acknowledgement(folder: Path) -> dict[str, str]:
    """Rule -> reason for every well-formed `allow` line; short reasons are dropped."""
    path = folder / ACK_FILE
    if not path.is_file():
        return {}
    acknowledged: dict[str, str] = {}
    for line in path.read_text(encoding='utf8').splitlines():
        match = ACK_LINE.match(line)
        if match and len(match.group(2)) >= MIN_REASON_LENGTH:
            acknowledged[match.group(1).lower()] = match.group(2)
    return acknowledged


def check_migration(sql_file: Path) -> list[str]:
    """Error messages for one migration; empty when it is safe or acknowledged."""
    acknowledged = read_acknowledgement(sql_file.parent)
    errors: list[str] = []
    reported: set[str] = set()
    for finding in analyze(sql_file.read_text(encoding='utf8')):
        if finding.rule in acknowledged or finding.rule in reported:
            continue
        reported.add(finding.rule)
        errors.append(
            f'{sql_file}: {RULES[finding.rule]} ({finding.rule}): {finding.statement}\n'
            f'  Add `allow {finding.rule}: <why this is safe for the API still serving traffic>` '
            f'to {sql_file.parent / ACK_FILE}.'
        )
    return errors


def changed_migrations(base: str, migrations: Path) -> list[Path]:
    """`migration.sql` files a change adds or edits since `base`."""
    result = subprocess.run(
        ['git', 'diff', '--name-only', '--diff-filter=AM', f'{base}...HEAD', '--', str(migrations)],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        # No common ancestor (shallow clone, unrelated base): fall back to a plain diff.
        result = subprocess.run(
            ['git', 'diff', '--name-only', '--diff-filter=AM', base, 'HEAD', '--', str(migrations)],
            capture_output=True,
            text=True,
            check=True,
        )
    return sorted(
        Path(line)
        for line in result.stdout.splitlines()
        if line.endswith('/migration.sql')
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--base', required=True, help='git ref the change is compared with')
    parser.add_argument('--migrations', default='apps/api/prisma/migrations', type=Path)
    args = parser.parse_args(argv)

    files = changed_migrations(args.base, args.migrations)
    errors = [error for file in files for error in check_migration(file)]
    if errors:
        for error in errors:
            print(f'::error::{error.splitlines()[0]}')
            print(error, file=sys.stderr)
        print(
            f'\n{len(errors)} destructive migration statement(s) without an acknowledgement.',
            file=sys.stderr,
        )
        return 1
    print(f'Checked {len(files)} added or edited migration(s) against {args.base}: no unacknowledged destructive statement.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
