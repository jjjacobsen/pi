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
  without secrets. Keep credentials, local paths, and tool availability out
- `~/.config/pi-worker-sync/AGENTS.local.md`: laptop paths, tool and credential
  availability, and other laptop-only instructions. Back up each worker's own
  `AGENTS.local.md` separately. Do not restore the laptop copy on a worker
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

1. Put the shared instructions and the laptop instructions in the two private
   files above. If you have an existing `~/.pi/agent/AGENTS.md`, back it up and
   split it first. The sync utility generates `AGENTS.md`. Do not edit it
2. On each worker, back up the old `AGENTS.md` and put worker-only instructions
   in `~/.config/pi-worker-sync/AGENTS.local.md`. An empty local file is valid.
   The worker needs an existing `~/.pi/agent/settings.json`. No worker script
   install is necessary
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

For laptop instructions without worker sync, restore the two private instruction
files and run `uv run --no-project --offline --no-python-downloads --python /usr/bin/python3 scripts/pi-worker-sync.py compose`.
To stop the timer, run `systemctl --user disable --now pi-worker-sync.timer`
and remove the `pi-worker-sync` theme hook. To return to a standalone
`AGENTS.md`, restore it from backup after stopping sync to that host

## Dictation

Use Voxtype for system-wide desktop dictation, including in the Pi terminal.
Set it up in the OS. Pi setup and worker sync do not configure it

On a phone, use the microphone button below the `/remote` message field on HTTPS.
Follow the [remote voice setup](environment.md#remote-voice-setup) on each Pi host.
Worker sync does not copy the voice settings or model. Use phone keyboard
dictation if the browser cannot record
