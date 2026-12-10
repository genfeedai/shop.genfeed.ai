import contextlib
import io
import subprocess
import tempfile
import unittest
from pathlib import Path

import check_migration_safety as safety


def rules(sql: str) -> list[str]:
    return [finding.rule for finding in safety.analyze(sql)]


class AnalyzeTest(unittest.TestCase):
    def test_flags_each_destructive_statement(self) -> None:
        cases = {
            'drop-table': 'DROP TABLE "Listing";',
            'drop-column': 'ALTER TABLE "Listing" DROP COLUMN "title";',
            'rename': 'ALTER TABLE "Listing" RENAME COLUMN "a" TO "b";',
            'alter-column-type': 'ALTER TABLE "Listing" ALTER COLUMN "n" TYPE BIGINT;',
            'add-not-null': 'ALTER TABLE "Listing" ADD COLUMN "slug" TEXT NOT NULL;',
        }
        for rule, sql in cases.items():
            with self.subTest(rule=rule):
                self.assertEqual(rules(sql), [rule])

    def test_drop_column_without_the_column_keyword(self) -> None:
        self.assertEqual(rules('ALTER TABLE "Listing" DROP "title";'), ['drop-column'])

    def test_rename_covers_tables_indexes_and_enum_values(self) -> None:
        for sql in (
            'ALTER TABLE "Listing" RENAME TO "Item";',
            'ALTER INDEX "a" RENAME TO "b";',
            "ALTER TYPE \"Tier\" RENAME VALUE 'FREE' TO 'BASIC';",
        ):
            with self.subTest(sql=sql):
                self.assertEqual(rules(sql), ['rename'])

    def test_alter_type_accepts_set_data_type(self) -> None:
        sql = 'ALTER TABLE "Listing" ALTER COLUMN "n" SET DATA TYPE TEXT;'
        self.assertEqual(rules(sql), ['alter-column-type'])

    def test_safe_statements_pass(self) -> None:
        sql = """
        CREATE TABLE "Item" ("id" TEXT NOT NULL, CONSTRAINT "Item_pkey" PRIMARY KEY ("id"));
        CREATE UNIQUE INDEX "Item_id_key" ON "Item"("id");
        ALTER TABLE "Listing" ADD COLUMN "note" TEXT;
        ALTER TABLE "Listing" ADD COLUMN "count" INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE "Listing" ALTER COLUMN "note" SET NOT NULL;
        ALTER TABLE "Listing" ADD CONSTRAINT "fk" FOREIGN KEY ("a") REFERENCES "Item"("id");
        ALTER TABLE "Listing" DROP CONSTRAINT "old_fk";
        DROP INDEX "Listing_old_idx";
        ALTER TYPE "Tier" ADD VALUE 'PRO';
        """
        self.assertEqual(rules(sql), [])

    def test_not_null_with_default_in_a_multi_action_statement(self) -> None:
        sql = (
            'ALTER TABLE "Listing" ADD COLUMN "a" INTEGER NOT NULL DEFAULT 1, '
            'ADD COLUMN "b" TEXT NOT NULL;'
        )
        self.assertEqual(rules(sql), ['add-not-null'])

    def test_default_expression_with_commas_does_not_split_an_action(self) -> None:
        sql = 'ALTER TABLE "Listing" ADD COLUMN "a" TEXT NOT NULL DEFAULT coalesce(\'x\', \'y\');'
        self.assertEqual(rules(sql), [])

    def test_keywords_inside_comments_and_strings_are_ignored(self) -> None:
        sql = """
        -- DROP TABLE "Listing";
        /* ALTER TABLE "Listing" DROP COLUMN "x"; */
        INSERT INTO "Note"("text") VALUES ('please DROP TABLE and RENAME it');
        """
        self.assertEqual(rules(sql), [])

    def test_identifier_named_like_a_keyword_is_ignored(self) -> None:
        sql = 'ALTER TABLE "Listing" ADD COLUMN "RENAME" TEXT;'
        self.assertEqual(rules(sql), [])

    def test_do_block_body_is_scanned_but_its_messages_are_not(self) -> None:
        sql = """
        DO $$
        BEGIN
          RAISE EXCEPTION 'cannot DROP TABLE here';
          ALTER TABLE "Listing" DROP COLUMN "title";
        END
        $$;
        """
        self.assertEqual(rules(sql), ['drop-column'])

    def test_lowercase_and_multiline_statements(self) -> None:
        sql = 'alter table "Listing"\n  drop column "title",\n  alter column "n" type bigint;'
        self.assertEqual(rules(sql), ['drop-column', 'alter-column-type'])

    def test_one_finding_per_rule_per_statement(self) -> None:
        sql = 'ALTER TABLE "Listing" DROP COLUMN "a", DROP COLUMN "b";'
        self.assertEqual(rules(sql), ['drop-column'])


class AcknowledgementTest(unittest.TestCase):
    def migration(self, root: Path, sql: str, ack: str | None = None) -> Path:
        folder = root / '20260101000000_change'
        folder.mkdir()
        file = folder / 'migration.sql'
        file.write_text(sql, encoding='utf8')
        if ack is not None:
            (folder / safety.ACK_FILE).write_text(ack, encoding='utf8')
        return file

    def check(self, sql: str, ack: str | None = None) -> list[str]:
        with tempfile.TemporaryDirectory() as tmp:
            return safety.check_migration(self.migration(Path(tmp), sql, ack))

    def test_unacknowledged_statement_is_reported_with_the_fix(self) -> None:
        errors = self.check('DROP TABLE "Listing";')
        self.assertEqual(len(errors), 1)
        self.assertIn('drop-table', errors[0])
        self.assertIn('allow drop-table:', errors[0])

    def test_acknowledgement_with_a_reason_allows_the_rule(self) -> None:
        ack = 'allow drop-table: the table was unused since the 2026-11 release\n'
        self.assertEqual(self.check('DROP TABLE "Listing";', ack), [])

    def test_bullet_and_case_variants_are_accepted(self) -> None:
        ack = '- Allow Drop-Table: unused since the 2026-11 release\n'
        self.assertEqual(self.check('DROP TABLE "Listing";', ack), [])

    def test_a_reason_is_required(self) -> None:
        self.assertEqual(len(self.check('DROP TABLE "Listing";', 'allow drop-table:\n')), 1)
        self.assertEqual(len(self.check('DROP TABLE "Listing";', 'allow drop-table: ok\n')), 1)

    def test_acknowledgement_covers_only_its_rule(self) -> None:
        sql = 'DROP TABLE "A";\nALTER TABLE "B" DROP COLUMN "c";'
        ack = 'allow drop-table: the table was unused since the 2026-11 release\n'
        errors = self.check(sql, ack)
        self.assertEqual(len(errors), 1)
        self.assertIn('drop-column', errors[0])

    def test_an_unrelated_acknowledgement_does_not_help(self) -> None:
        ack = 'allow rename: moved the column in a previous release\n'
        self.assertEqual(len(self.check('DROP TABLE "A";', ack)), 1)


def git(cwd: Path, *args: str) -> None:
    subprocess.run(
        ['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', *args],
        cwd=cwd,
        check=True,
        capture_output=True,
    )


class MainTest(unittest.TestCase):
    """Runs the CLI against a real temporary repository."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.repo = Path(self._tmp.name)
        git(self.repo, 'init', '-q', '-b', 'main')
        self.migrations = self.repo / 'migrations'
        self.add('20260101000000_init', 'CREATE TABLE "A" ("id" TEXT NOT NULL);')
        # An old destructive migration is history, not part of the change.
        self.add('20260102000000_old_drop', 'DROP TABLE "Old";')
        git(self.repo, 'add', '-A')
        git(self.repo, 'commit', '-q', '-m', 'base')
        git(self.repo, 'checkout', '-q', '-b', 'change')

    def add(self, name: str, sql: str, ack: str | None = None) -> None:
        folder = self.migrations / name
        folder.mkdir(parents=True)
        (folder / 'migration.sql').write_text(sql, encoding='utf8')
        if ack is not None:
            (folder / safety.ACK_FILE).write_text(ack, encoding='utf8')

    def run_main(self) -> tuple[int, str, str]:
        out, err = io.StringIO(), io.StringIO()
        previous = Path.cwd()
        import os

        os.chdir(self.repo)
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = safety.main(['--base', 'main', '--migrations', 'migrations'])
        finally:
            os.chdir(previous)
        return code, out.getvalue(), err.getvalue()

    def commit(self) -> None:
        git(self.repo, 'add', '-A')
        git(self.repo, 'commit', '-q', '-m', 'change')

    def test_passes_when_the_change_adds_no_migration(self) -> None:
        code, out, _ = self.run_main()
        self.assertEqual(code, 0)
        self.assertIn('Checked 0', out)

    def test_ignores_destructive_statements_in_older_migrations(self) -> None:
        self.add('20260103000000_safe', 'ALTER TABLE "A" ADD COLUMN "b" TEXT;')
        self.commit()
        code, out, _ = self.run_main()
        self.assertEqual(code, 0)
        self.assertIn('Checked 1', out)

    def test_fails_on_a_new_destructive_migration(self) -> None:
        self.add('20260103000000_drop', 'ALTER TABLE "A" DROP COLUMN "id";')
        self.commit()
        code, _, err = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn('drop-column', err)

    def test_passes_once_the_new_migration_is_acknowledged(self) -> None:
        self.add(
            '20260103000000_drop',
            'ALTER TABLE "A" DROP COLUMN "id";',
            'allow drop-column: nothing has read the column since 2026-11\n',
        )
        self.commit()
        code, _, _ = self.run_main()
        self.assertEqual(code, 0)

    def test_fails_when_an_old_migration_is_edited_into_a_destructive_one(self) -> None:
        (self.migrations / '20260101000000_init' / 'migration.sql').write_text(
            'DROP TABLE "A";', encoding='utf8'
        )
        self.commit()
        code, _, _ = self.run_main()
        self.assertEqual(code, 1)


if __name__ == '__main__':
    unittest.main()
