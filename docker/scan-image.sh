#!/bin/sh
# Scan a built image for known vulnerabilities, failing on fixable HIGH and CRITICAL findings.
#
#   docker/scan-image.sh petitmaker:local-global
#
# Needs trivy on PATH (https://trivy.dev/latest/docs/installation/). The build does not depend on
# this script: a scanner is a host tool, and a build that silently skipped it would claim a check it
# never ran.
set -eu

image="${1:?usage: scan-image.sh <image>}"

if ! command -v trivy >/dev/null 2>&1; then
  echo "trivy is required: https://trivy.dev/latest/docs/installation/" >&2
  exit 127
fi

echo "== fixable HIGH and CRITICAL findings (this decides the exit code) =="
trivy image --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 "$image"

echo "== every known vulnerability, informational =="
trivy image --scanners vuln "$image" || true
