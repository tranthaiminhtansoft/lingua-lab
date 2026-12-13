#!/usr/bin/env bash
set -euo pipefail

if [[ "$GITHUB_REF" != "refs/heads/master" ]]; then
  echo "Create PRD Release Branch must run from master; received: $GITHUB_REF" >&2
  exit 1
fi

release_date="$(TZ=Asia/Ho_Chi_Minh date +%Y%m%d)"
if [[ ! "$release_date" =~ ^[0-9]{8}$ ]]; then
  echo "Expected release date format YYYYMMDD; received: $release_date" >&2
  exit 1
fi
parsed_date="$(date -u -d "$release_date" +%Y%m%d)"
if [[ "$parsed_date" != "$release_date" ]]; then
  echo "Invalid calendar date: $release_date" >&2
  exit 1
fi

find_release_slot() {
  local base_date="$1"
  local suffix candidate branch
  for suffix in "" $(seq -f "-%03g" 1 999); do
    candidate="${base_date}${suffix}"
    branch="release/homelab/$candidate"
    if gh api "repos/$GH_REPOSITORY/git/ref/heads/$branch" >/dev/null 2>&1; then
      continue
    fi
    if gh api "repos/$GH_REPOSITORY/git/ref/tags/$candidate" >/dev/null 2>&1; then
      continue
    fi
    if gh release view "$candidate" --repo "$GH_REPOSITORY" >/dev/null 2>&1; then
      continue
    fi
    printf '%s\n' "$candidate"
    return 0
  done
  return 1
}

release_tag="$(find_release_slot "$release_date")" || {
  echo "No available release slot for date $release_date (checked base and -001..-999)." >&2
  exit 1
}
release_branch="release/homelab/$release_tag"

source_sha="$(gh api "repos/$GH_REPOSITORY/branches/master" --jq .commit.sha)"
if [[ ! "$source_sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Could not resolve the current master commit: $source_sha" >&2
  exit 1
fi

gh api --method POST "repos/$GH_REPOSITORY/git/refs" -f "ref=refs/heads/$release_branch" -f "sha=$source_sha" >/dev/null

{
  echo "release_branch=$release_branch"
} >> "$GITHUB_OUTPUT"

{
  echo '## 🌿 Release branch created'
  echo
  echo "- Branch: $release_branch"
  echo "- Cut from master at: $source_sha"
  echo "- Release date/tag: $release_tag"
} >> "$GITHUB_STEP_SUMMARY"
