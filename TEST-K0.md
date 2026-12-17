# K0 float test: can an Electron panel be the always-on companion?

You run this, not an agent: it is a visible-window and focus test on your desktop. It takes about half a day, mostly the energy run. Plan: `proposals/orca-companion/plan.md` in the surgeonfish workspace, Option C, phase K0.

The spike is one small window: a purple placeholder pet in the bottom-right corner of a display. It has no preload and no Orca state. Its bubble counts taps (`taps N`) and shows any key it receives (`key X`). The key should never appear.

## 1. Turn it on

The spike is off unless you set `ORCA_COMPANION_SPIKE=1`. Without it there is no menu and no window.

```sh
cd /Users/michael/orca/workspaces/orca/tellin   # the PR branch, himichaelroberts/tellin
pnpm install
ORCA_COMPANION_SPIKE=1 pnpm dev
```

Keep that terminal visible. The spike logs there with a `[companion-spike]` prefix:

- `renderer pid N`: the pet's own renderer process, for the CPU check.
- `Orca became the active app (#N)`: Orca came to the front while the pet was showing. Expected only when you switch to Orca yourself.
- `pet window took focus (should never happen)`: a failure.

In Orca Dev, open the **Companion Spike** menu (between Window and Help):

| Item                                            | What it does                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| Show Pet                                        | Shows or hides the pet. Hiding keeps the window, so the setup runs only once |
| Move Pet to Next Display                        | Moves it to the bottom-right of the next display                             |
| Level: Floating, Status, Screen Saver           | Window level. Starts at Floating, the plan's choice for the pet              |
| Hide from Screen Sharing                        | `setContentProtection`. On by default                                        |
| Animate (Bob)                                   | A CSS bob, for the "working" energy number. Off by default (idle)            |
| Pet Renderer PID / Orca Activations While Shown | Read-only. The count resets each time you show the pet                       |

The window is a `type: 'panel'`, non-focusable, transparent, `hiddenInMissionControl` window on all workspaces, including full-screen Spaces. It is set up once, at creation. Code: `src/main/companion/companion-panel-host.ts` (the one host for the pet and, later, the voice bar) and `k0-spike-menu.ts` (this menu and its logging).

## 2. The checks

Do them in order. Start each one with the pet showing and **another app frontmost** (for example Safari), unless the step says otherwise. Check Orca Activations before and after a step: it should not go up unless you switched to Orca yourself.

1. **Dock flash.** Quit and relaunch with the flag. Choose Show Pet the first time. Watch Orca's Dock icon. Then hide and show it three more times.
   Pass: at most one flash, on the first show only.
2. **Dock and Cmd+Tab survive.** After step 1, check that Orca still has its Dock icon, its menu bar, and its Cmd+Tab entry.
   Pass: all three are there.
3. **Over normal windows.** Click into Safari and move a Safari window over the pet's corner.
   Pass: the pet stays on top. Orca's main window does not come forward.
4. **Across Spaces.** Make a second desktop in Mission Control. Swipe between desktops.
   Pass: the pet is on every desktop, in the same place, without flicker. Mission Control does not show it as a window, and Cmd+Tab does not list it.
5. **Over a full-screen app.** Put Safari in full screen (Ctrl+Cmd+F) and switch to its Space. Try all three levels from the menu (switch to Orca to change it, then go back).
   Pass: at Floating the pet shows over full-screen Safari. Note which levels work.
6. **Focus: tap the pet.** With Safari frontmost (windowed and then full screen), click the pet five times.
   Pass: `taps 5` in the bubble, Safari stays frontmost (its title bar stays active), no new `Orca became the active app` lines, Activations does not go up. Orca's main window does not raise.
7. **Typing goes elsewhere.** Right after step 6, type into Safari's address bar.
   Pass: the text lands in Safari. The bubble never shows `key …`.
8. **Second display.** With an external display, choose Move Pet to Next Display. Repeat steps 3, 5 and 6 on that display. Then unplug it.
   Pass: the same results on both displays. After unplugging, the pet moves to the primary display.
9. **Screen sharing hides it.** With Hide from Screen Sharing on, share your whole screen in Zoom and in Google Meet (Chrome). Ask the other side, or look at your own preview. Then turn it off and check again.
   Pass: with it on, the pet is invisible in both shares. With it off, the pet appears. (This checks the setting works, not only that it is set.)
10. **Idle CPU.** Leave the pet showing, Animate off, Orca in the background, for 10 minutes. Use the PID from the menu:

    ```sh
    top -l 0 -s 10 -pid <pet renderer pid> -stats pid,cpu,command   # watch for 10 min
    sudo powermetrics --samplers tasks -i 60000 -n 10 | grep -A1 -i "orca helper"
    ```

    Also note the Orca Helper (Renderer) rows in Activity Monitor ▸ Energy. Then turn Animate on and take the same numbers.
    Pass: idle under 1% CPU and "Low" energy impact. Animate is for information only.

## 3. Results

Fill this in. "Notes" should include the macOS version and the display setup.

| #   | Check                                            | Pass / fail | Notes |
| --- | ------------------------------------------------ | ----------- | ----- |
| 1   | Dock flash at most once                          |             |       |
| 2   | Dock icon, menu bar, Cmd+Tab                     |             |       |
| 3   | Over normal windows, no raise                    |             |       |
| 4   | Every desktop; not in Mission Control or Cmd+Tab |             |       |
| 5   | Over full-screen app (which levels?)             |             |       |
| 6   | Tap: no Orca activation                          |             |       |
| 7   | Typing goes to the frontmost app                 |             |       |
| 8   | Second display, and unplug                       |             |       |
| 9   | Hidden in Zoom and Meet shares                   |             |       |
| 10  | Idle CPU < 1%, "Low" energy (idle / animated)    |             |       |

macOS: …… Displays: …… Date: ……

## 4. What a failure means

The plan's fallback is **Option D**: a native Swift helper that owns an `NSPanel` (`.nonactivatingPanel`, `.canJoinAllSpaces`, `.fullScreenAuxiliary`), modelled on `native/menu-bar-macos`. It is for the pet window only; the voice bar stays Electron, because it may take focus.

| Failure                                                              | Meaning                                                                                         | Next step                                                                                                           |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1. Flashes on every show                                             | Something calls `setVisibleOnAllWorkspaces` again, or `hide`/`showInactive` triggers it         | Investigate first (it should only run at creation). Then try `skipTransformProcessType`, else D                     |
| 2. Dock icon or Cmd+Tab lost                                         | The process-type transform left Orca as a UI element app                                        | **D.** Not acceptable for the main app                                                                              |
| 3. Main window raises                                                | `showInactive` on a panel still orders Orca's windows front                                     | **D**                                                                                                               |
| 4. Missing on other desktops, or listed in Mission Control / Cmd+Tab | `type: 'panel'` plus all-workspaces is not joining every Space                                  | Try the Status level first, else **D**                                                                              |
| 5. Not over full-screen apps at any level                            | Electron does not set `fullScreenAuxiliary` the way Handy's NSPanel does                        | **D.** This is the main reason D exists                                                                             |
| 5. Only Screen Saver works                                           | It floats, but above menus and Spotlight, which the plan calls rude                             | Judgement call: accept for v1, or D                                                                                 |
| 6. Tap activates Orca                                                | A non-focusable Electron panel still activates the app on mouse-down                            | **D.** The pet must be tappable without stealing focus                                                              |
| 7. Keys reach the pet                                                | The panel became key despite `focusable: false`                                                 | **D**                                                                                                               |
| 8. Wrong on the second display, or lost on unplug                    | Placement or `display-removed` bug in the spike                                                 | Fix in K2/K6. Not a reason for D                                                                                    |
| 9. Visible in a share                                                | ScreenCaptureKit capture ignores `setContentProtection` (the plan's risk). D would not fix this | Keep the "hide for an hour" menu item from K3 as the answer. Not a reason for D                                     |
| 10. Idle CPU over 1%                                                 | A static transparent window should cost close to nothing; look at the Animate-off number first  | Check it is the pet's renderer, not Orca. If it is the pet, try `backgroundThrottling` or D's Core Animation sprite |

**Decision rule.** Any **D** in the table means build D for the companion window. Everything else in Option C stays as planned. If all pass, K2 builds on this window setup.

## 5. Not covered here

- Click-through on transparent pixels (`setIgnoreMouseEvents` with `forward`). The window is sized to the pet, so there is little transparent area. That belongs in K2, with hit-testing.
- Drag, the voice bar, and the bar taking typing then giving focus back. Those are K2 and K4.
