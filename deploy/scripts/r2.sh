#!/usr/bin/env bash
# rclone with the `r2` remote from the deployed .env, for fetching backups by hand:
#
#   scripts/r2.sh lsf r2:expense-insights-backups/daily
#   scripts/r2.sh copy r2:expense-insights-backups/daily/<file> /tmp/drill/
set -euo pipefail
source "$(dirname "$0")/lib.sh"

export_r2_remote
exec rclone "$@"
