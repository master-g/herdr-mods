#!/usr/bin/env bash
# Pull Moshi (App Store id 6757859949) lookup + customer reviews into raw/.
#
# Two review sources, both saved raw; tally.mjs dedupes by review id (same id space):
#  1. RSS  https://itunes.apple.com/{cc}/rss/customerreviews/page=N/id=ID/sortby=mostrecent/json
#     Cap: 10 pages x 50 = 500 most-recent text reviews per storefront. Carries app version.
#     Observed 2026-12-03: feed is degraded. us/gb return 0 entries for Moshi and also for
#     the Claude app (342k ratings) and Instagram, so it is not usable as the main source.
#  2. Web   https://apps.apple.com/api/apps/v1/catalog/{cc}/apps/ID/reviews
#     The relative proxy the apps.apple.com web client uses (server adds the bearer token).
#     Follows .next until absent (first page 20, then 10). No `version` field. No User-Agent
#     needed. `l=` omitted on purpose: l=en-US breaks non-English storefronts (hk).
#     Observed: us returns 87 reviews dated 2026-02-01..2026-11-25 for an app launched
#     2026-01-21, i.e. the full text-review set, not a cap. Order is not most-recent.
# Both sources: star-only ratings (no text) are never included.
# Usage: ./fetch-reviews.sh
set -euo pipefail
cd "$(dirname "$0")"
ID=6757859949
CCS=(us gb ca au de fr jp cn tw hk kr sg in nl se es it br)
rm -rf raw/reviews; mkdir -p raw/reviews

get() { # url out [allow404] -> retries 429 with backoff, fails loudly on any other non-200;
        # with allow404, a 404 (storefront with no reviews, e.g. sg) becomes an empty page
  local code try
  for try in 1 2 3 4 5 6; do
    code=$(curl -s -o "$2" -w '%{http_code}' "$1")
    [[ $code == 429 ]] || break
    echo "429, sleeping $((try * 20))s" >&2; sleep $((try * 20))
  done
  if [[ $code == 404 && ${3:-} == allow404 ]]; then echo '{"data":[]}' > "$2"; return; fi
  [[ $code == 200 ]] || { echo "HTTP $code for $1" >&2; exit 1; }
}

get "https://itunes.apple.com/lookup?id=$ID" raw/lookup-us.json
# App Store version history for changelog.md (the API returns only the latest 25 versions)
get "https://apps.apple.com/api/apps/v1/catalog/us/apps/$ID?platform=web&additionalPlatforms=iphone,ipad,mac&extend=versionHistory&l=en-US" raw/catalog-us.json
jq '.data[0].attributes.platformAttributes.ios.versionHistory' raw/catalog-us.json > raw/version-history-us.json
rm raw/catalog-us.json
sleep 3

for cc in "${CCS[@]}"; do
  for p in 1 2 3 4 5 6 7 8 9 10; do
    out="raw/reviews/rss-$cc-p$p.json"
    get "https://itunes.apple.com/$cc/rss/customerreviews/page=$p/id=$ID/sortby=mostrecent/json" "$out"
    # entry is absent on an empty page, an object (not array) when exactly one review
    n=$(jq '.feed.entry | if . == null then 0 elif type == "array" then length else 1 end' "$out")
    echo "rss $cc p$p: $n" >&2
    sleep 1
    if [[ $n == 0 ]]; then rm -f "$out"; break; fi
  done

  url="/v1/catalog/$cc/apps/$ID/reviews?offset=0&limit=20"; p=1
  while [[ -n $url ]]; do
    out="raw/reviews/web-$cc-p$p.json"
    get "https://apps.apple.com/api/apps${url}&platform=web" "$out" allow404
    n=$(jq '.data | length' "$out"); url=$(jq -r '.next // empty' "$out")
    echo "web $cc p$p: $n" >&2
    sleep 3   # the web API starts answering 429 at ~1 req/s
    if [[ $n == 0 ]]; then rm -f "$out"; break; fi
    p=$((p+1))
  done
done
date -u +%FT%TZ > raw/fetched_at.txt
