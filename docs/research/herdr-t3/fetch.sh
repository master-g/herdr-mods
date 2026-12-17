#!/usr/bin/env bash
# Snapshot JinJieBeWater/herdr-t3 into raw/: shallow clone (gitignored), repo
# metadata, issues/PRs, stargazers with timestamps, forks + compare vs main.
# The clone is data only: nothing inside it is executed.
set -euo pipefail
cd "$(dirname "$0")"
REPO=JinJieBeWater/herdr-t3
mkdir -p raw/forks

rm -rf raw/repo
git clone --quiet --depth 1 --branch main "https://github.com/$REPO.git" raw/repo
git -C raw/repo rev-parse HEAD > raw/HEAD.txt

gh api "repos/$REPO" | jq '{full_name, description, stargazers_count, forks_count,
  open_issues_count, subscribers_count, license: .license.spdx_id, topics,
  created_at, pushed_at, default_branch}' > raw/repo.json

# issues endpoint returns PRs too; keep both, tag kind
gh api "repos/$REPO/issues?state=all&per_page=100" --paginate | jq -s '[.[][] | {
  number, kind: (if .pull_request then "pr" else "issue" end), state, title,
  user: .user.login, created_at, closed_at, comments,
  reactions: (.reactions | del(.url)), body}]' > raw/issues_prs.json

# issues endpoint lacks merged_at
gh api "repos/$REPO/pulls?state=all&per_page=100" --paginate | jq -s '[.[][] | {
  number, user: .user.login, state, merged: (.merged_at != null), head: .head.label, title}]' > raw/pulls.json

# Star timestamps: REST stargazers 404s and GraphQL stargazers returns 0 for this
# repo (and for cli/cli) as of 2026-12-03, so keep whatever comes back, never fail.
gh api -H 'Accept: application/vnd.github.star+json' \
  "repos/$REPO/stargazers?per_page=100" --paginate 2>/dev/null \
  | jq -s '[.[][] | {starred_at, user: .user.login}]' > raw/stargazers.json 2>/dev/null \
  || echo '{"error": "stargazers endpoint unavailable (HTTP 404)"}' > raw/stargazers.json
# Daily star/fork counts from Trendshift instead (third-party, page text as markdown).
command -v tinyfish >/dev/null && tinyfish fetch content get "https://trendshift.io/repositories/331776" \
  > raw/trendshift.json 2>/dev/null || true

gh api "repos/$REPO/forks?per_page=100" --paginate \
  | jq -s '[.[][] | {owner: .owner.login, full_name, default_branch, stargazers_count,
      created_at, pushed_at}]' > raw/forks.json

jq -r '.[] | "\(.owner) \(.default_branch)"' raw/forks.json | while read -r owner branch; do
  gh api "repos/$REPO/compare/main...$owner:$branch" 2>/dev/null | jq '{files_truncated: ((.files|length) >= 300), commits_truncated: ((.commits|length) >= 250), ahead_by, behind_by, status,
    commits: [.commits[] | {sha: .sha[0:8], date: .commit.author.date, message: .commit.message}],
    files: [.files[]? | {filename, status, additions, deletions, patch}]}' > "raw/forks/$owner.json" \
    || echo "{\"error\": \"compare failed for $owner:$branch\"}" > "raw/forks/$owner.json"
done
date -u +%FT%TZ > raw/fetched_at.txt
echo "HEAD $(cat raw/HEAD.txt); forks $(jq length raw/forks.json); stargazers $(jq -c "if type==\"array\" then length else . end" raw/stargazers.json)" >&2
