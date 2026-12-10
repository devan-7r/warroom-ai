#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Setting up backend..."
cd "$ROOT_DIR/backend"
if [ ! -d "venv" ]; then
  python3 -m venv venv
fi
./venv/bin/pip install -r requirements.txt

echo "Setting up frontend..."
cd "$ROOT_DIR/frontend"
npm install

echo "Setup complete."
