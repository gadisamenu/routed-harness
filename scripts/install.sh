#!/usr/bin/env bash
# One command: install the pinned Pi and the plugin into it.   ./scripts/install.sh
set -euo pipefail
PI_VERSION=1.10.0
HERE=$(cd "$(dirname "$0")/.." && pwd)
npm install -g --ignore-scripts "@earendil-works/pi-coding-agent@${PI_VERSION}"
pi --version
pi install "$HERE"          # registers this package (package.json -> pi.extensions) in Pi's settings
echo "Installed. Start Pi with:  pi --model routed/auto     (policy: $HERE/policy/policy.json)"
