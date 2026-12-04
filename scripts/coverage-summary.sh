#!/usr/bin/env bash
# Turns the coverage table `bun test` prints into Markdown for the CI job summary
# and the pull request comment. Reads the saved test output named by the argument.
set -euo pipefail

output="$1"

# The table runs from its header to the second rule below it.
table="$(awk '/^File /{on=1} on && /^---/ && ++rules == 2 {exit} on' "$output")"
if [ -z "$table" ]; then
  echo "no coverage table in $output" >&2
  exit 1
fi

totals="$(printf '%s\n' "$table" | awk -F'|' '/^All files/ {gsub(/ /, ""); print $3 "% lines · " $2 "% functions"}')"

echo "## Coverage: $totals"
echo
echo "<details><summary>By file</summary>"
echo
# Leading and trailing pipes, so the table renders whatever the cell padding is.
printf '%s\n' "$table" | sed -e 's/^/|/' -e 's/$/|/'
echo
echo "</details>"
