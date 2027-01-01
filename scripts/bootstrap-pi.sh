#!/usr/bin/env bash
set -euo pipefail
umask 077

if (( $# )); then
    printf 'Usage: bash scripts/bootstrap-pi.sh\n' >&2
    exit 2
fi

exec uv run --no-project --no-python-downloads --offline --python /usr/bin/python3 - "$(dirname -- "$0")/../config/pi-defaults" <<'PY'
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

source = Path(sys.argv[1])
agent = Path.home() / ".pi/agent"
agent.mkdir(parents=True, exist_ok=True)

for name in ("settings.json", "keybindings.json"):
    path = agent / name
    exists = path.exists()
    current = json.loads(path.read_text(encoding="utf-8")) if exists else {}
    defaults = json.loads((source / name).read_text(encoding="utf-8"))
    merged = defaults | current
    if not exists or merged != current:
        with TemporaryDirectory(dir=agent) as tmp:
            staged = Path(tmp) / name
            staged.write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            staged.replace(path)
PY
