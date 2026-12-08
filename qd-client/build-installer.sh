#!/bin/sh
cd "$(dirname "$0")"
npm install && npm run dist
echo "Done. See the dist folder."
