#!/usr/bin/env bash
# Point the running Marketplace API service back at the image a past release deployed.
#
# Needs CLUSTER, SERVICE, REPOSITORY (ECR repository name) and SOURCE_SHA (the release
# commit). Deploy tags every image `<SOURCE_SHA>-<run id>-<attempt>`, so the newest image
# with that prefix is what the release ran. The service's current task definition is
# copied with only the image replaced, so environment, secrets and sizing stay as
# deployed. Writes `task_definition=<arn>` and `image_digest=<digest>` to GITHUB_OUTPUT
# when it is set.
#
# This changes the ECS service only. It never touches the database: migrations stay applied.
set -euo pipefail
: "${CLUSTER:?}" "${SERVICE:?}" "${REPOSITORY:?}"
[[ "${SOURCE_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || { echo '::error::SOURCE_SHA must be a full commit SHA'; exit 1; }

digest=$(aws ecr describe-images --repository-name "$REPOSITORY" --output json \
  | jq -r --arg prefix "$SOURCE_SHA-" '
      [ .imageDetails[] | select(any(.imageTags[]?; startswith($prefix))) ]
      | sort_by(.imagePushedAt) | last | .imageDigest // empty')
if [[ ! "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "::error::No image for commit $SOURCE_SHA in $REPOSITORY (ECR keeps the 20 newest). Redeploy that release through the Release workflow instead."
  exit 1
fi

current=$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
  --query 'services[0].taskDefinition' --output text)
[[ -n "$current" && "$current" != None ]] || { echo "::error::Service $SERVICE has no task definition"; exit 1; }

definition=$(aws ecs describe-task-definition --task-definition "$current" --query taskDefinition --output json)
input=$(jq --arg digest "$digest" '
    .containerDefinitions |= map(
      if .name == "api" then .image = ((.image | split("@")[0]) + "@" + $digest) else . end)
    | if any(.containerDefinitions[]; .name == "api" and (.image | endswith($digest))) then . else error("no api container") end
    | {family, taskRoleArn, executionRoleArn, networkMode, containerDefinitions, volumes,
       placementConstraints, requiresCompatibilities, cpu, memory, runtimePlatform,
       ephemeralStorage, pidMode, ipcMode}
    | with_entries(select(.value != null))' <<< "$definition")

if [ "$(jq -r '[.containerDefinitions[] | select(.name == "api") | .image] | first' <<< "$input")" = \
     "$(jq -r '[.containerDefinitions[] | select(.name == "api") | .image] | first' <<< "$definition")" ]; then
  echo "The API already runs $digest; nothing to roll back."
  task_definition=$current
else
  task_definition=$(aws ecs register-task-definition --cli-input-json "$input" \
    --query 'taskDefinition.taskDefinitionArn' --output text)
  aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" --task-definition "$task_definition" >/dev/null
fi
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE"

echo "API now runs $digest (task definition $task_definition)."
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  printf 'task_definition=%s\nimage_digest=%s\n' "$task_definition" "$digest" >> "$GITHUB_OUTPUT"
fi
