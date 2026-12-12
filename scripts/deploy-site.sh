#!/usr/bin/env bash
# Build the site and publish it to Cloudflare Pages.
set -euo pipefail
cd "$(dirname "$0")/.."

npm run build

rm -rf freebuff-sites-build/assets
cp -r dist freebuff-sites-build/assets

npx wrangler pages deploy dist --project-name ludex --branch main --commit-dirty=true
