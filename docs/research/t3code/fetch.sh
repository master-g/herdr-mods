#!/usr/bin/env bash
# Pull pingdotgg/t3code issues (sorted by 👍) and releases into raw/.
# Usage: ./fetch.sh [pages]   (default 10 pages x 100 = search API max of 1000)
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p raw
PAGES="${1:-10}"
REPO=pingdotgg/t3code
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

for ((p=1; p<=PAGES; p++)); do
  echo "search page $p" >&2
  gh api -X GET search/issues \
    -f q="repo:$REPO is:issue" -f sort=reactions-+1 -f order=desc \
    -f per_page=100 -f page="$p" > "$tmp/p$p.json"
  n=$(jq '.items | length' "$tmp/p$p.json")
  [[ $p == 1 ]] && jq '{total_count, incomplete_results}' "$tmp/p1.json" > raw/search_meta.json
  [[ $n -lt 100 ]] && break
  sleep 3   # search API: 30 req/min authenticated
done

jq -s '[.[].items[] | {
  number, title, state, state_reason,
  labels: [.labels[].name],
  reactions: {plus1: .reactions["+1"], heart: .reactions.heart, hooray: .reactions.hooray, total: .reactions.total_count},
  comments, created_at, closed_at, html_url,
  body: ((.body // "") | .[0:600])
}] | unique_by(.number) | sort_by(-.reactions.plus1, .number)' "$tmp"/p*.json > raw/issues.json
echo "issues: $(jq length raw/issues.json)" >&2

gh api "repos/$REPO/releases" --paginate \
  | jq -s '[.[][] | {tag: .tag_name, name, date: .published_at, prerelease, body}]' > raw/releases.json
echo "releases: $(jq length raw/releases.json)" >&2
date -u +%FT%TZ > raw/fetched_at.txt
