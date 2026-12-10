"""Exercise the rollback scripts against real temporary Git history and a fake `aws`."""
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
VALIDATE = HERE / 'validate-rollback.sh'
ROLLBACK = HERE / 'rollback-api.sh'

OLD_DIGEST = 'sha256:' + 'a' * 64
NEWER_DIGEST = 'sha256:' + 'b' * 64
CURRENT_DIGEST = 'sha256:' + 'c' * 64
REGISTRY = '123456789012.dkr.ecr.eu-west-1.amazonaws.com/shop/marketplace'


class ValidateRollbackTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.git('init', '-q')
        self.git('config', 'user.name', 'Rollback fixture')
        self.git('config', 'user.email', 'rollback-fixture@example.invalid')
        self.git('commit', '--allow-empty', '-qm', 'released')
        self.released = self.git('rev-parse', 'HEAD').strip()
        self.git('tag', 'v1.2.3')
        self.git('commit', '--allow-empty', '-qm', 'later work')
        self.git('update-ref', 'refs/remotes/origin/master', 'HEAD')

    def git(self, *arguments):
        return subprocess.check_output(['git', *arguments], cwd=self.root, text=True, stderr=subprocess.DEVNULL)

    def validate(self, **overrides):
        output = self.root / 'output'
        values = {'PATH': os.environ['PATH'], 'GITHUB_REF': 'refs/heads/master',
                  'VERSION': 'v1.2.3', 'APPROVAL': 'rollback-production',
                  'GITHUB_OUTPUT': str(output)}
        values.update(overrides)
        result = subprocess.run(['bash', str(VALIDATE)], cwd=self.root, env=values,
                                capture_output=True, text=True, timeout=10)
        return result, output.read_text() if output.exists() else ''

    def test_released_version_resolves_to_its_commit(self):
        result, output = self.validate()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(output, f'source_sha={self.released}\nversion=v1.2.3\n')

    def test_missing_approval_blocks_rollback(self):
        result, output = self.validate(APPROVAL='deploy-production')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(output, '')

    def test_unknown_version_blocks_rollback(self):
        result, output = self.validate(VERSION='v9.9.9')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(output, '')

    def test_malformed_version_blocks_rollback(self):
        result, _ = self.validate(VERSION='main')
        self.assertNotEqual(result.returncode, 0)

    def test_non_master_dispatch_blocks_rollback(self):
        result, _ = self.validate(GITHUB_REF='refs/heads/unreviewed')
        self.assertNotEqual(result.returncode, 0)

    def test_tag_outside_master_history_blocks_rollback(self):
        self.git('checkout', '-q', '--detach', self.released)
        self.git('commit', '--allow-empty', '-qm', 'unreviewed branch')
        self.git('tag', 'v2.0.0')
        result, output = self.validate(VERSION='v2.0.0')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(output, '')


FAKE_AWS = r'''#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1 $2" in
  "ecr describe-images") cat "$FAKE_DIR/images.json" ;;
  "ecs describe-services") echo "$FAKE_CURRENT_TD" ;;
  "ecs describe-task-definition") cat "$FAKE_DIR/task-definition.json" ;;
  "ecs register-task-definition")
    # The argument after --cli-input-json is the registered definition.
    while [ $# -gt 0 ]; do if [ "$1" = --cli-input-json ]; then printf '%s' "$2" > "$FAKE_DIR/registered.json"; fi; shift; done
    echo "arn:aws:ecs:eu-west-1:123456789012:task-definition/shop-production-marketplace-api:42" ;;
  "ecs update-service"|"ecs wait") ;;
  *) echo "unexpected aws call: $*" >&2; exit 90 ;;
esac
'''


class RollbackApiTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        bin_dir = self.root / 'bin'
        bin_dir.mkdir()
        aws = bin_dir / 'aws'
        aws.write_text(FAKE_AWS)
        aws.chmod(0o755)
        self.sha = '1' * 40
        self.images([
            (f'{self.sha}-100-1', OLD_DIGEST, '2026-11-01T00:00:00Z'),
            (f'{self.sha}-200-1', NEWER_DIGEST, '2026-11-02T00:00:00Z'),
            (f'{"2" * 40}-300-1', CURRENT_DIGEST, '2026-12-01T00:00:00Z'),
        ])
        self.task_definition(CURRENT_DIGEST)

    def images(self, rows):
        details = [{'imageTags': [tag], 'imageDigest': digest, 'imagePushedAt': pushed}
                   for tag, digest, pushed in rows]
        (self.root / 'images.json').write_text(json.dumps({'imageDetails': details}))

    def task_definition(self, digest):
        (self.root / 'task-definition.json').write_text(json.dumps({
            'taskDefinitionArn': 'arn:aws:ecs:eu-west-1:123456789012:task-definition/shop-production-marketplace-api:41',
            'revision': 41, 'status': 'ACTIVE', 'registeredAt': 'now', 'registeredBy': 'x',
            'compatibilities': ['FARGATE'], 'requiresAttributes': [],
            'family': 'shop-production-marketplace-api', 'networkMode': 'awsvpc',
            'requiresCompatibilities': ['FARGATE'], 'cpu': '256', 'memory': '512',
            'executionRoleArn': 'arn:exec', 'taskRoleArn': 'arn:task',
            'containerDefinitions': [
                {'name': 'api', 'image': f'{REGISTRY}@{digest}', 'essential': True,
                 'environment': [{'name': 'KEEP', 'value': 'me'}]},
                {'name': 'sidecar', 'image': 'other@sha256:' + 'd' * 64},
            ]}))

    def rollback(self, **overrides):
        output = self.root / 'output'
        values = {'PATH': f'{self.root / "bin"}:{os.environ["PATH"]}', 'FAKE_DIR': str(self.root),
                  'FAKE_LOG': str(self.root / 'aws.log'),
                  'FAKE_CURRENT_TD': 'arn:aws:ecs:eu-west-1:123456789012:task-definition/shop-production-marketplace-api:41',
                  'CLUSTER': 'shop-production-marketplace', 'SERVICE': 'api',
                  'REPOSITORY': 'shop/marketplace', 'SOURCE_SHA': self.sha,
                  'GITHUB_OUTPUT': str(output)}
        values.update(overrides)
        result = subprocess.run(['bash', str(ROLLBACK)], env=values, capture_output=True,
                                text=True, timeout=20)
        log = (self.root / 'aws.log').read_text() if (self.root / 'aws.log').exists() else ''
        return result, log, output.read_text() if output.exists() else ''

    def test_rolls_the_service_to_the_newest_image_of_that_release(self):
        result, log, output = self.rollback()
        self.assertEqual(result.returncode, 0, result.stderr)
        registered = json.loads((self.root / 'registered.json').read_text())
        api = next(c for c in registered['containerDefinitions'] if c['name'] == 'api')
        sidecar = next(c for c in registered['containerDefinitions'] if c['name'] == 'sidecar')
        self.assertEqual(api['image'], f'{REGISTRY}@{NEWER_DIGEST}')
        self.assertEqual(api['environment'], [{'name': 'KEEP', 'value': 'me'}])
        self.assertEqual(sidecar['image'], 'other@sha256:' + 'd' * 64)
        self.assertEqual(registered['family'], 'shop-production-marketplace-api')
        self.assertEqual(registered['cpu'], '256')
        for read_only in ('taskDefinitionArn', 'revision', 'status', 'registeredAt', 'compatibilities'):
            self.assertNotIn(read_only, registered)
        self.assertIn('ecs update-service --cluster shop-production-marketplace --service api --task-definition arn:aws:ecs:eu-west-1:123456789012:task-definition/shop-production-marketplace-api:42', log)
        self.assertIn('ecs wait services-stable', log)
        self.assertIn(f'image_digest={NEWER_DIGEST}', output)
        self.assertIn('task_definition=arn:aws:ecs:eu-west-1:123456789012:task-definition/shop-production-marketplace-api:42', output)

    def test_never_picks_another_releases_image(self):
        self.images([(f'{"2" * 40}-300-1', CURRENT_DIGEST, '2026-12-01T00:00:00Z')])
        result, log, output = self.rollback()
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('update-service', log)
        self.assertNotIn('register-task-definition', log)
        self.assertEqual(output, '')

    def test_a_prefix_collision_is_not_a_match(self):
        self.images([(f'{self.sha}abc-1-1', OLD_DIGEST, '2026-11-01T00:00:00Z')])
        result, log, _ = self.rollback()
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('update-service', log)

    def test_already_running_that_image_changes_nothing(self):
        self.task_definition(NEWER_DIGEST)
        result, log, output = self.rollback()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn('register-task-definition', log)
        self.assertNotIn('update-service', log)
        self.assertIn('ecs wait services-stable', log)
        self.assertIn(f'image_digest={NEWER_DIGEST}', output)

    def test_requires_a_full_commit_sha(self):
        result, log, _ = self.rollback(SOURCE_SHA='v1.2.3')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(log, '')


if __name__ == '__main__':
    unittest.main()
