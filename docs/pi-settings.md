# Pi setup and recovery

From the clone, run `bash scripts/bootstrap-pi.sh defaults`. It fills missing
keys from [`config/pi-defaults/`](../config/pi-defaults) in
`~/.pi/agent/settings.json` and `keybindings.json`. It preserves existing values
and does not install packages. Run `/reload` in open Pi sessions

The defaults enable codemode, `grep`, and `find`. They use fullscreen mode with
visible thinking, the terminal cursor, two lines per wheel event, and a resume
hint on exit. Page Up and Page Down scroll by half a page. Home and End jump
to the start and end. On Mac, use Fn with the arrow keys

## Private backup

Keep an encrypted backup outside this repo. For the laptop, keep:

- `~/.config/pi-worker-sync/AGENTS.common.md`: shared personal instructions,
  without secrets. Keep host roles, credentials, local paths, and tool
  availability out
- `~/.config/pi-worker-sync/AGENTS.controller.md`: laptop paths, tool and
  credential availability, and other controller-only instructions
- `~/.config/pi-worker-sync/AGENTS.worker.md` on each worker: that host's own
  instructions. Back up each worker copy separately
- `~/.config/pi-worker-sync/hosts`: optional worker SSH alias list
- `~/.pi/agent/settings.json`, `keybindings.json`, and `*-model.json`: preferences
  and model choices not included in the public defaults. Keep any custom
  models, themes, MCP configuration, extension settings, and local resources
  you still need. Fix old paths and select local themes and packages after restore
- Provider login, service credentials, SSH setup, and Herdr machine definitions:
  restore through your private backup or sign in again. Pi saves provider login
  in `~/.pi/agent/auth.json`. SSH needs trusted host keys, not just an alias.
  Back up Pi sessions separately if you need them

Restore private preferences before running the bootstrap. Load the package from
this clone as shown in [new machine setup](../README.md#setup-on-a-new-machine).
Use `/login` and `/model` if you did not restore provider auth and model choice

## Laptop worker sync

1. Restore the common and controller files on the laptop. Restore each
   worker's own worker file on that host. If you have a standalone
   `~/.pi/agent/AGENTS.md`, back it up and split it first. For old sync setups,
   move `AGENTS.local.md` to the new name for that host's role and remove the
   old computer-use rule from `AGENTS.common.md`. Leave the shared file
   role-neutral
2. On each worker, back up the old `AGENTS.md` before the first sync. An empty
   `AGENTS.worker.md` is valid. The worker needs an existing
   `~/.pi/agent/settings.json`. For normal sync, no worker script install is
   necessary. Sync generates `AGENTS.md`. Do not edit it. An
   `AGENTS.override.md` in the same directory takes precedence in Pi
3. On the laptop, add one SSH alias per line to `~/.config/pi-worker-sync/hosts`.
   Use mode `600` for private files and `700` for their parent directory. Use
   known host keys and SSH that works without a prompt from a user service
4. Run `bash scripts/bootstrap-pi.sh laptop` from the clone. It links the units
   and Omarchy hook, generates the laptop instructions, and enables the timer.
   If you already have a theme hook that starts this service, remove the old
   copy after you verify the new one
5. Run `systemctl --user start pi-worker-sync.service`. Check failures with
   `journalctl --user -u pi-worker-sync.service`. In Pi, use `/reload` to read
   new settings and instructions. Select `omarchy-system` on the worker to use
   the laptop palette

The timer runs every five minutes and catches up after downtime. The theme hook
also starts the service. Edit shared instructions on the laptop, and edit local
instructions on the host that uses them. Changes take effect on the next sync.
Remove an alias from `hosts` to stop sending updates to that host. This does not
undo previous updates. Run the bootstrap again if you move the clone

To regenerate laptop instructions only, restore the common and controller
files and run:

```sh
uv run --no-project --offline --no-python-downloads --python /usr/bin/python3 scripts/pi-worker-sync.py compose controller
```

For a worker, restore `AGENTS.worker.md` and sync from the laptop. To compose
worker instructions only, run the same script with `compose worker` on the
worker and pass the common file on standard input

To stop the timer, run `systemctl --user disable --now pi-worker-sync.timer`
and remove the `pi-worker-sync` theme hook. To return to a standalone
`AGENTS.md`, restore it from backup after stopping sync to that host

### Computer use by role

- Use a dedicated worker first for requested desktop, browser, and emulator
  tasks. Routine actions within the requested task need no separate approval
- The personal controller keeps its automation tools. Use background APIs
  and non-interactive checks there by default. Browser, desktop, and device
  interaction on the controller requires an explicit request or approval for
  that host. Never take focus from the user. The `browser` and `device` tools
  run on the host that invokes them. They do not route to another host
- Sync enrollment does not make a host a dedicated desktop or emulator worker.
  Check that the target is appropriate and available. Report a blocker if no
  suitable worker is available. Do not fall back to the controller on your own
- Existing rules still apply to destructive operations, installs, deployments,
  authentication, physical devices, and external actions. Pass these rules
  and the authorized task scope to a delegated automation tool

## Standalone Linux ARM64 worker updates

Use only on a worker with a root-owned `/usr/local/bin/pi` symlink to
`/usr/local/lib/pi-coding-agent/<version>/pi`. The worker needs an existing Pi
settings file and `~/.config/pi-worker-sync/AGENTS.worker.md`. Do not use this
setup for Omarchy or mise installs

From a reviewed clone on the worker, install the helper as an administrator,
then opt in as the normal Pi user:

```sh
sudo install -o root -g root -m 0755 scripts/pi-standalone-update.sh /usr/local/sbin/pi-standalone-update
/usr/bin/python3 scripts/pi-worker-sync.py standalone-worker-update
pi update
pi --version
```

If passwordless sudo is not already available for the helper, use `visudo` to
allow only this command with no arguments. Replace `USER` with the Pi user:

```sudoers
USER ALL=(root) NOPASSWD: NOSETENV: /usr/local/sbin/pi-standalone-update ""
```

Run `pi update` as the normal user for future updates. Old version directories
stay in place for running sessions and rollback. This setup does not change
worker sync, packages, or timers

## Dictation

Use Voxtype for system-wide desktop dictation, including in the Pi terminal.
Set it up in the OS. Pi setup and worker sync do not configure it

On a phone, use the microphone button below the `/remote` message field on HTTPS.
Follow the [remote voice setup](environment.md#remote-voice-setup) on each Pi host.
Worker sync does not copy the voice settings or model. Use phone keyboard
dictation if the browser cannot record
