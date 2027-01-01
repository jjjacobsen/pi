# Pi setup and recovery

From the clone, run `bash scripts/bootstrap-pi.sh`. It fills missing keys from
[`config/pi-defaults/`](../config/pi-defaults) in `~/.pi/agent/settings.json`
and `keybindings.json`. It preserves existing values and does not install
packages. Run `/reload` in open Pi sessions

The defaults enable codemode, `grep`, and `find`. They use fullscreen mode with
visible thinking, the terminal cursor, two lines per wheel event, and a resume
hint on exit. Page Up and Page Down scroll by half a page. Home and End jump
to the start and end. On Mac, use Fn with the arrow keys

## Private backup

Keep an encrypted backup outside this repo:

- `~/.pi/agent/AGENTS.md`: personal instructions. Edit this file directly
- `~/.pi/agent/settings.json`, `keybindings.json`, and `*-model.json`: preferences
  and model choices not included in the public defaults. Keep any custom
  models, themes, MCP configuration, extension settings, and local resources
  you still need. Fix old paths and select local themes and packages after restore
- Provider login and service credentials: restore through your private backup
  or sign in again. Pi saves provider login in `~/.pi/agent/auth.json`.
  Back up Pi sessions separately if you need them

Restore private preferences before running the bootstrap. Load the package from
this clone as shown in [new machine setup](../README.md#setup-on-a-new-machine).
Use `/login` and `/model` if you did not restore provider auth and model choice

## Standalone Linux ARM64 updates

Use only with a root-owned `/usr/local/bin/pi` symlink to
`/usr/local/lib/pi-coding-agent/<version>/pi`. Do not use this setup for Omarchy
or mise installs

From a reviewed clone, install the helper as an administrator:

```sh
sudo install -o root -g root -m 0755 scripts/pi-standalone-update.sh /usr/local/sbin/pi-standalone-update
```

If passwordless sudo is not already available for the helper, use `visudo` to
allow only this command with no arguments. Replace `USER` with the Pi user:

```sudoers
USER ALL=(root) NOPASSWD: NOSETENV: /usr/local/sbin/pi-standalone-update ""
```

Add this property to the Pi user's `~/.pi/agent/settings.json`. Do not replace
an existing update command for another Pi installation

```json
{
  "selfUpdateCommand": ["/usr/bin/sudo", "-n", "--", "/usr/local/sbin/pi-standalone-update"]
}
```

Run `pi update` and `pi --version` as the normal user. The helper checks the
release archive against the upstream checksum. Old versions stay in place for
running sessions and rollback

## Dictation

Use Voxtype for system-wide desktop dictation, including in the Pi terminal.
Set it up in the OS

On a phone, use the microphone button below the `/remote` message field on HTTPS.
Follow the [remote voice setup](environment.md#remote-voice-setup) on the Pi host.
Use phone keyboard dictation if the browser cannot record
