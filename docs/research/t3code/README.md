# T3 Code demand research

This folder records which features T3 Code users ask for most, measured by 👍 reactions on GitHub issues in pingdotgg/t3code, and which of those T3 Code already ships, according to its release notes. It feeds the comparison of what could go into a Herdr App layout.

## Rerun

```sh
./fetch.sh          # ~1 min; needs `gh` logged in, `jq`. Overwrites raw/*.json
node tally.mjs      # rebuilds tally.md from raw/ + clusters.json; exits 1 on bad mappings
```

`fetch.sh [pages]` defaults to 10 pages × 100. It sleeps 3 s between search pages, which keeps it under the search API limit of 30 requests per minute.

## Files

| File | What it is |
|---|---|
| `fetch.sh` | Pulls issues through the search API (`repo:pingdotgg/t3code is:issue`, `sort=reactions-+1`, desc, open and closed) and pulls all releases. |
| `raw/issues.json` | The top 1000 issues by 👍. Each record keeps number, title, state, state_reason, labels, reactions (+1/heart/hooray/total), comments, created_at, closed_at, html_url and the first 600 chars of the body. |
| `raw/releases.json` | All 905 releases (68 stable, 837 nightly prereleases), each with tag, name, date, prerelease flag and body. |
| `raw/search_meta.json`, `raw/fetched_at.txt` | The repo's total issue count and the fetch time. |
| `clusters.json` | A hand-built mapping. Feature clusters `{cluster_id, name, description, issue_numbers[]}`, with optional `umbrella: true`, plus three unranked buckets marked `bucket`: `bugs`, `misc-features` and `other`. |
| `tally.mjs` | Joins raw and clusters, then writes `tally.md`. It has no dependencies. |
| `tally.md` | The output: feature clusters ranked by total 👍, with the max single-issue 👍, issue count, open/completed/not-planned counts and the top issue links. |
| `shipped.md` | The features T3 Code ships today, with release tags and PR numbers as citations. |

## Method

- **Coverage.** Every issue with 👍 ≥ 3 (660 issues) was read by title, and by body where the title was ambiguous. Each was assigned to a feature cluster, `bugs`, `misc-features` or `other`. Issues with 1–2 👍 (340) are left unassigned. `tally.md` reports their count and total 👍, which is small (max 2 each).
- **Feature or bug.** Labels alone don't decide this: only 286 of the 1000 issues carry `bug`, and 233 carry `needs-triage`. A request for a new capability counts as a feature. A defect, regression, crash or provider breakage counts as a bug, even when the bug is in a feature area. For example, the many skill-discovery bugs (top: #2736, 62 👍) sit in `bugs`, not in the slash-commands/skills cluster. Two bug-labelled issues that are plainly asks for a missing behaviour (#9352 context indicator hidden by default, #4668 auto-scroll) are counted with their feature cluster.
- **Cluster size.** Each cluster is one user-visible capability. Three clusters are marked `umbrella`, "Any agent CLI via ACP + long-tail providers", "Non-GitHub forges and VCS" and "Install channels and platforms", because they merge several distinct asks. That merging inflates their rank, so read their max-single column too.
- **Shipped status.** Closing an issue is not evidence that a feature shipped, so `shipped.md` cites only release notes. Of the 1000 issues, 710 are closed as completed, 108 as not planned and 53 as duplicate. Almost every feature request in the sample is already closed, while the 129 open issues are nearly all bugs.

## Sample bias and limits

- **Who votes.** Issue authors and voters are heavy users and developers: people who track GitHub, run nightlies and use several agent CLIs. Casual users and mobile-only users are under-represented. So are people who left the app without filing anything.
- **Age.** Reactions accumulate over time. Issues from the first months (numbers under ~1000, March–April 2026) had far longer to collect votes. The early asks (Pi, WSL, Copilot, OpenCode, queue/steer) are favoured over recent asks of equal real demand.
- **Closed issues stop collecting votes.** Once an issue is closed as shipped, a duplicate or not planned, new users rarely find it or vote on it. A low count can therefore mean the feature shipped early, not that demand is low. The maintainers also close aggressively (the repo has 11,689 issues and an automated triage flow), which cuts off vote accumulation early.
- **Duplicates double-count.** A cluster total sums 👍 across its issues, so the same person may be counted twice. The `max` column, the 👍 on the single most-voted issue, gives a lower bound.
- **Search API cap.** The search API returns at most 1000 results per query, so only the top 1000 of 11,689 issues by 👍 are visible. The cutoff falls at 1 👍. Nothing above it is missed, but the 1-👍 tail is truncated.
- **Release notes.** Three stable release bodies (v0.1.1, v0.1.10, v0.1.12) are cut off at GitHub's 125,000-character body limit, and v0.1.0 says itself that it was trimmed. The nightly bodies, all under 44,000 characters, fill the gap. Older PR titles are terse, so a "not found" in `shipped.md` means no evidence, not proof of absence.
- **Hand clustering.** The clusters are one reader's judgment. Rerunning `fetch.sh` will bring in new issues, which show up as "Unassigned" in `tally.md` until they are added to `clusters.json`.
