#!/bin/sh
# Rebuild the site after changing static/: pre-render the HTML version with
# the new JavaScript, then build again so the binary contains it.
set -eu
cd "$(dirname "$0")/.."
. "$HOME/.cargo/env"
cargo build
/root/e2e-venv/bin/python -I prerender/prerender.py target/debug/site
cargo build
