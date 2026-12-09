#!/usr/bin/env bash
set -euo pipefail
umask 077

repo=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
sync_dir=$HOME/.config/pi-worker-sync
units=$HOME/.config/systemd/user
hooks=$HOME/.config/omarchy/hooks/theme-set.d

case "${1:-}" in
    defaults|laptop) ;;
    *) printf 'Usage: bash scripts/bootstrap-pi.sh {defaults|laptop}\n' >&2; exit 2 ;;
esac

run_sync() {
    uv run --no-project --no-python-downloads --offline --python /usr/bin/python3 "$repo/scripts/pi-worker-sync.py" "$@"
}

run_sync defaults
[[ $1 == laptop ]] || exit 0

link() {
    if [[ ! -L $2 || $(readlink "$2") != "$1" ]]; then
        ln -sfn "$1" "$2"
    fi
}

run_sync compose controller
mkdir -p "$units" "$hooks"
link "$repo" "$sync_dir/repo"
for unit in pi-worker-sync.service pi-worker-sync.timer; do
    link "$repo/config/systemd/$unit" "$units/$unit"
done
link "$repo/config/omarchy/pi-worker-sync" "$hooks/pi-worker-sync"
systemctl --user daemon-reload
systemctl --user enable --now pi-worker-sync.timer
