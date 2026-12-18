# K0 float test: can an Electron panel be the always-on companion?

You run this, not an agent: it is a visible-window and focus test on your desktop, which AGENTS.md bars agents from. Allow about half a day; most of it is the 10-minute energy runs and the screen-share check. Plan: `proposals/orca-companion/plan.md` in the surgeonfish workspace, Option C, phase K0.

The spike is one small window: a purple placeholder pet in the bottom-right corner of a display. It has no preload and no Orca state. Its bubble reads `taps N · Orca active N`, and shows `key X` if a key ever reaches it (it never should). You can read the bubble from any app, so you never need to switch to Orca to see a result.

## 1. Turn it on

The spike is off unless you set `ORCA_COMPANION_SPIKE=1`. Without it there is no menu and no window.

```sh
# any checkout of the PR branch, himichaelroberts/feat-companion-k0-float
pnpm install
ORCA_COMPANION_SPIKE=1 pnpm dev
```

Keep that terminal visible. **Escape hatch:** if the Dock icon or menu bar disappears and you cannot get back to Orca, press Ctrl+C in this terminal. The spike logs there with a `[companion-spike]` prefix:

- `pet created (skipTransformProcessType=…)` and `renderer pid N`: the pet window and its own renderer process.
- `Orca became the active app (#N)`: Orca came to the front while the pet was showing. The same count is in the bubble.
- `pet window took focus (should never happen)`: a failure.

In Orca Dev, open the **Companion Spike** menu (between Window and Help):

| Item                                           | What it does                                                                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Show Pet                                       | Shows or hides the pet. Hiding keeps the window, so the setup runs once. Showing resets the activation count to 0      |
| Move Pet to Next Display                       | Moves it to the bottom-right of the next display                                                                       |
| Level: Floating, Status, Screen Saver          | Window level. Starts at Floating, the plan's choice for the pet                                                        |
| Hide from Screen Sharing                       | `setContentProtection`. On by default                                                                                  |
| Animate (Bob)                                  | A CSS bob, for the "working" energy number. Off by default (idle)                                                      |
| Skip Process-Type Transform (Recreates Pet)    | Recreates the pet with `skipTransformProcessType: true`. Off by default. The first thing to try if the Dock misbehaves |
| Restore Dock Icon                              | Calls `app.dock.show()`                                                                                                |
| Pet Renderer PID, Orca Activations While Shown | Read-only                                                                                                              |

The window is a `type: 'panel'`, non-focusable, transparent, `hiddenInMissionControl` window on all workspaces, including full-screen Spaces. It is set up once, at creation. Code: `src/main/companion/companion-panel-host.ts` (the one host for the pet and, later, the voice bar) and `k0-spike-menu.ts` (this menu and its logging).

**Already checked by the agent, in a hidden background launch:** the panel is created with these options, its page loads and renders (CDP screenshot), and without the flag there is no menu and no window. Nothing about floating, focus, Spaces or the Dock was checked; that is this test.

## 2. The checks

Do them in order. Unless a step says otherwise, start each one with the pet showing and **another app frontmost** (for example Safari). Every time you switch to Orca yourself to use the menu, `Orca active` goes up by one. That is expected. What matters is that it does **not** go up while you only tap the pet or work in the other app.

1. **Dock flash.** Quit and relaunch with the flag. Choose Show Pet for the first time and watch Orca's Dock icon. Then hide and show it three more times.
   Pass: at most one flash, on the first show only.
2. **Dock and Cmd+Tab survive.** After step 1, check that Orca still has its Dock icon, its menu bar and its Cmd+Tab entry.
   Pass: all three are there. If not, see "What a failure means": try Restore Dock Icon, then the Skip Process-Type Transform option, and redo steps 1 to 5 with it on.
3. **Over normal windows.** Click into Safari and move a Safari window over the pet's corner.
   Pass: the pet stays on top. Orca's main window does not come forward. `Orca active` stays the same.
4. **Across Spaces.** Make a second desktop in Mission Control. Swipe between desktops.
   Pass: the pet is on every desktop, in the same place, without flicker. Mission Control does not show it as a window, and Cmd+Tab does not list it.
5. **Over a full-screen app.** Put Safari in full screen (Ctrl+Cmd+F) and go to its Space. Try all three levels from the menu (switch to Orca to change the level, then go back).
   Pass: at Floating, the pet shows over full-screen Safari. Note which levels work.
6. **Focus: tap the pet.** With Safari frontmost, note `Orca active N` in the bubble. Click the pet five times. Do it with Safari windowed, then full screen.
   Pass: `taps` goes up by five, `Orca active` stays at N, Safari stays frontmost (its title bar stays active), and Orca's main window does not raise. No new `Orca became the active app` lines in the terminal.
7. **Typing goes elsewhere.** Right after step 6, type into Safari's address bar.
   Pass: the text lands in Safari. The bubble never shows `key …`.
8. **Second display.** With an external display, choose Move Pet to Next Display. Repeat steps 3, 5 and 6 on that display. Then unplug it.
   Pass: the same results on both displays. After unplugging, the pet moves to the primary display.
9. **Screen sharing hides it.** With Hide from Screen Sharing on, share your whole screen in Zoom and in Google Meet (Chrome). Ask the other side, or look at your own preview. Then turn it off and check again.
   Pass: with it on, the pet is invisible in both shares. With it off, the pet appears. (This checks the setting works, not only that it is set.)
10. **Idle CPU.** Leave the pet showing, Animate off, Orca in the background, for 10 minutes. Use the PID from the menu or the terminal:

    ```sh
    top -l 0 -s 10 -pid <pet renderer pid> -stats pid,cpu,command   # watch for 10 minutes
    # optional, asks for your password:
    sudo powermetrics --samplers tasks -i 60000 -n 10 | grep -A1 -i "orca"
    ```

    Also note the Orca rows in Activity Monitor ▸ Energy. Then turn Animate on and take the same numbers.
    Pass: idle under 1% CPU and "Low" energy impact. The Animate numbers are for information.

## 3. Results

Fill this in. Put the macOS version and the display setup in the notes.

| #   | Check                                               | Pass / fail | Notes |
| --- | --------------------------------------------------- | ----------- | ----- |
| 1   | Dock flash at most once                             |             |       |
| 2   | Dock icon, menu bar, Cmd+Tab (and was Skip needed?) |             |       |
| 3   | Over normal windows, no raise                       |             |       |
| 4   | Every desktop; not in Mission Control or Cmd+Tab    |             |       |
| 5   | Over a full-screen app (which levels?)              |             |       |
| 6   | Tap: `Orca active` unchanged                        |             |       |
| 7   | Typing goes to the frontmost app                    |             |       |
| 8   | Second display, and unplug                          |             |       |
| 9   | Hidden in Zoom and Meet shares                      |             |       |
| 10  | Idle CPU < 1%, "Low" energy (idle / animated)       |             |       |

macOS: …… Displays: …… Date: ……

## 4. What a failure means

The plan's fallback is **Option D**: a native Swift helper that owns an `NSPanel` (`.nonactivatingPanel`, `.canJoinAllSpaces`, `.fullScreenAuxiliary`), modelled on `native/menu-bar-macos`. It replaces the pet window only. The voice bar stays an Electron panel from the same host, because it is allowed to take focus.

| Failure                                                              | Meaning                                                                                                | Next step                                                                                                                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Flashes on every show                                             | Something flips the process type again; the host only calls `setVisibleOnAllWorkspaces` at creation    | Turn on Skip Process-Type Transform and retry. If it still flashes, **D**                                                                                          |
| 2. Dock icon, menu bar or Cmd+Tab lost                               | Electron's transform to a UI-element app did not switch back                                           | Restore Dock Icon. If that fixes it, the real build calls `app.dock.show()` after creation. Else turn on Skip and redo 1–5. Only if Skip then breaks 4 or 5: **D** |
| 3. Main window raises                                                | `showInactive` on a panel still orders Orca's windows to the front                                     | **D**                                                                                                                                                              |
| 4. Missing on other desktops, or listed in Mission Control / Cmd+Tab | `type: 'panel'` plus all workspaces does not join every Space                                          | Try the Status level, and Skip on or off. Else **D**                                                                                                               |
| 5. Not over full-screen apps at any level                            | Electron does not get `fullScreenAuxiliary` the way Handy's `NSPanel` does                             | If Skip is on, retry with it off first. Else **D**. This is the main reason D exists                                                                               |
| 5. Only Screen Saver works                                           | It floats, but above menus and Spotlight, which the plan calls rude                                    | Judgement call: accept for v1, or D                                                                                                                                |
| 6. A tap raises `Orca active`                                        | A non-focusable Electron panel still activates the app on mouse-down                                   | **D**. The pet must be tappable without stealing focus                                                                                                             |
| 7. Keys reach the pet                                                | The panel became key despite `focusable: false`                                                        | **D**                                                                                                                                                              |
| 8. Wrong on the second display, or lost on unplug                    | A placement or `display-removed` bug in the spike                                                      | Fix in K2 or K6. Not a reason for D                                                                                                                                |
| 9. Visible in a share                                                | ScreenCaptureKit capture ignores `setContentProtection` (the plan's risk). D would not fix this either | Rely on K3's "hide for an hour" menu item. Not a reason for D                                                                                                      |
| 10. Idle CPU over 1%                                                 | A static transparent window should cost close to nothing                                               | Check the number is the pet's renderer, not Orca. If it is the pet, try `backgroundThrottling` or D's Core Animation sprite                                        |

**Decision rule.** Any **D** above means building D for the pet window. The rest of Option C stays as planned. If everything passes, K2 builds on `companion-panel-host.ts` as it is. Record whether Skip Process-Type Transform was needed: K2 then uses that setting by default.

## 5. Not covered here

- Click-through on transparent pixels (`setIgnoreMouseEvents` with `forward`). The window is sized to the pet, so there is little transparent area. That belongs in K2, with hit-testing.
- Dragging, the voice bar, and the bar taking typing and then giving focus back. The host already has a `voiceBar` role (focusable, Status level, bottom centre of the display) but nothing shows it yet. That is K4, with the hotkey plan's E2.
