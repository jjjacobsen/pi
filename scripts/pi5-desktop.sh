#!/usr/bin/env bash
set -euo pipefail

if [[ $(hostname -s) != pi5 || $(dpkg --print-architecture) != arm64 || $EUID != 0 ]]; then
    printf 'Run this setup as root on pi5 (ARM64) only\n' >&2
    exit 1
fi

NEEDRESTART_MODE=l apt-get install -y --no-install-recommends --no-upgrade --no-remove \
    xvfb xauth openbox scrot xdotool x11-utils

if ! id pi-desktop >/dev/null 2>&1; then
    useradd --system --user-group --home-dir /var/lib/pi-desktop --shell /usr/sbin/nologin pi-desktop
fi

install -m 0755 /dev/stdin /usr/local/bin/pi-desktop <<'LAUNCHER'
#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $(id -un) != pi-desktop || $# == 0 ]]; then
    printf 'Usage: sudo -u pi-desktop pi-desktop {screenshot|COMMAND [ARG ...]}\n' >&2
    exit 2
fi
if [[ $1 == screenshot ]]; then
    set -- scrot --pointer --file -
fi

cd /var/lib/pi-desktop
exec env -i HOME="$PWD" USER=pi-desktop LOGNAME=pi-desktop PATH=/usr/bin:/bin \
    LANG=C.UTF-8 DISPLAY=:90 XAUTHORITY=/run/pi-desktop/Xauthority \
    XDG_RUNTIME_DIR=/run/pi-desktop "$@"
LAUNCHER

install -m 0644 /dev/stdin /etc/systemd/system/pi-desktop.service <<'UNIT'
[Unit]
Description=Private desktop for local computer use

[Service]
User=pi-desktop
Group=pi-desktop
UMask=0077
StateDirectory=pi-desktop
StateDirectoryMode=0700
RuntimeDirectory=pi-desktop
RuntimeDirectoryMode=0700
WorkingDirectory=/var/lib/pi-desktop
Environment=XDG_RUNTIME_DIR=/run/pi-desktop
ExecStart=/usr/bin/xvfb-run --server-num 90 --server-args "-screen 0 1280x800x24 -nolisten tcp" --auth-file /run/pi-desktop/Xauthority /usr/bin/openbox

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now pi-desktop.service
