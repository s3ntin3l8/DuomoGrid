#!/usr/bin/env bash
# What the demo needs on a clean runner (called by the shared visual-check workflow, after it installed Node).
# `scripts/demo/instance.mjs` builds the server and the desk itself.
set -euo pipefail

npm ci --no-audit --no-fund
