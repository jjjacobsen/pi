#!/bin/bash -p
set -euo pipefail
export PATH=/usr/bin:/bin
umask 022

base=/usr/local/lib/pi-coding-agent
bin=/usr/local/bin
launch=$bin/pi
version_pattern='[0-9]+\.[0-9]+\.[0-9]+'

if [[ $EUID != 0 || $# != 0 || $(uname -sm) != 'Linux aarch64' ]]; then
    printf 'Run the installed updater as root on Linux ARM64 with no arguments\n' >&2
    exit 1
fi

active=$(readlink -f -- "$launch")
if [[ ! -L $launch || ! -x $active || ! $active =~ ^$base/$version_pattern/pi$ ||
    $(stat -c '%u:%a' -- "$base") != 0:755 || $(stat -c '%u:%a' -- "$bin") != 0:755 ]]; then
    printf 'Expected a root-owned versioned standalone Pi install at %s\n' "$base" >&2
    exit 1
fi

fetch() {
    env -i /usr/bin/curl -qfsSL --proto '=https' --proto-redir '=https' \
        --connect-timeout 10 --max-time 180 "$@"
}

repo=https://github.com/earendil-works/pi
release=$(fetch --output /dev/null --write-out '%{url_effective}' "$repo/releases/latest")
version=${release#"$repo/releases/tag/v"}
if [[ ! $version =~ ^$version_pattern$ ]]; then
    printf 'Expected a stable Pi release, got %s\n' "$release" >&2
    exit 1
fi

if [[ ! -e $base/$version ]]; then
    (
        stage=$(mktemp -d "$base/.update.XXXXXX")
        trap 'rm -rf -- "$stage"' EXIT
        cd "$stage"
        downloads=$repo/releases/download/v$version
        asset=pi-linux-arm64.tar.gz
        fetch -O "$downloads/SHA256SUMS"
        fetch -O "$downloads/$asset"
        awk -v asset="$asset" '$2 == asset' SHA256SUMS | sha256sum -c --strict
        env -i /usr/bin/tar --no-same-owner --no-same-permissions -xzf "$asset"
        test -x pi/pi
        mv -T -- pi "$base/$version"
    )
fi

test -x "$base/$version/pi"
if [[ $active != "$base/$version/pi" ]]; then
    stage=$(mktemp -d "$bin/.pi-update.XXXXXX")
    trap 'rm -rf -- "$stage"' EXIT
    ln -s -- "../lib/pi-coding-agent/$version/pi" "$stage/pi"
    mv -T -- "$stage/pi" "$launch"
fi
printf 'Pi %s is installed at %s\n' "$version" "$base/$version"
