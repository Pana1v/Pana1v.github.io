#!/usr/bin/env bash
# Write the last year of public GitHub activity to src/contributions.json. Keeps the old file if GitHub does not answer.
set -eo pipefail
out="$(dirname "$0")/../src/contributions.json"
gh api graphql -f query='{ user(login: "Pana1v") { contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } } } }' \
  --jq '.data.user.contributionsCollection.contributionCalendar | {total: .totalContributions, from: .weeks[0].contributionDays[0].date, weeks: [.weeks[] | [.contributionDays[].contributionCount]]}' > "$out.new"
mv "$out.new" "$out"
