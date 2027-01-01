# LumaFlow

## Download for Windows x64

Choose one executable from the [latest GitHub release](https://github.com/Khangelani-cloud/LumaFlow/releases/latest).

- **LumaFlow-Setup** installs LumaFlow and creates shortcuts.
- **LumaFlow-Portable** runs without installation. It extracts temporary files at startup and stores your decks and settings in your Windows user profile.

Both include Electron and the .NET runtime. Browser workflows also need Microsoft Edge. These early builds are unsigned. Check the file with `Get-FileHash .\LumaFlow-*.exe -Algorithm SHA256` in PowerShell and compare the result with the release checksums.

## Activity

Activity shows the last 100 runs in the current session. Closing LumaFlow clears run history, warnings and browser results. Minimizing the window or switching to Mini Deck keeps the session open. To clear the list sooner, choose **Settings → Privacy → Clear run history**.

On first launch, this version removes history saved by older versions from the app profile. Decks, workflows and preferences are preserved.

## Updates

Starting with v0.1.1, LumaFlow checks GitHub for a newer stable release shortly after launch and every six hours. Under **Settings → Updates**, turn off automatic checks or choose **Check for updates** at any time. Development builds and smoke tests skip online checks.

- **Installed copies** download the Windows x64 installer in the background. LumaFlow verifies its SHA-512 checksum against the release manifest and shows a link in the status bar when ready. Choose **Restart and install** and confirm when you're finished. Closing the app normally does not install the update. Updates cannot restart the app while recording or running a workflow.
- **Portable copies** offer the matching portable download. Close LumaFlow and replace the old file manually to keep using portable mode.
- **Version 0.1.0** needs one manual upgrade from the releases page. Decks and settings use the same Windows profile.

## Build from source

Install Node.js, npm and the .NET 8 Windows Desktop SDK or a newer SDK with the .NET 8 desktop runtime. Run `npm ci`, then `npm start`. Run `npm test` for a smoke test using a temporary profile. On Windows, `npm run dist` builds both x64 executables under `dist/`. The build does not publish them.

Run `npm run test:updates` to test the updater with a local server. After building, run `npm run test:updates -- --package` to test the actual installer download and checksum verification without installing it.

To test the updater shipped in a previous build, append `--from "path/to/resources"` to the package test. Use a trusted LumaFlow release containing `app.asar` and `app-update.yml`. Add `--live` after publication to test GitHub discovery and download against the local build. The test isolates the cache, checks the downloaded bytes and intercepts the restart request before installation.

For each stable release, increment the package version, build both executables and attach them alongside **latest.yml** from the same build and **SHA256SUMS.txt** to a draft GitHub release. Use a tag matching the package version, such as `v0.1.1`. Keep the generated filenames unchanged. Publish as the latest release only after all assets have uploaded. The updater uses full downloads and does not require a blockmap.

## Try it

- Explore the sample deck or create your own. Click a tile to run it. Right-click to edit the shortcut, icon or workflow. Each tile owns its steps. Removing it removes that workflow.
- To remove a deck, select it on the Dashboard, choose **Edit deck → Delete deck** and confirm. This permanently removes its buttons, workflows and shortcuts. Deleting the last deck leaves a new empty deck.
- Edit deck to reorder tiles by dragging. Grid changes save immediately. Drag Mini Deck using the dotted grip at the upper left. It remembers its position until you quit the app. In Mini Deck, click Dashboard (the expand icon on narrow windows), press Esc, or right-click a trigger to return to the dashboard.
- Record workflow starts a visible capture session after confirmation. F8 pauses and F9 finishes. Review the saved steps in Studio before running. Use the stop shortcut in the footer to cancel between actions. Stopping interrupts a drag and releases the button. Other in-progress actions can finish. Stopping cannot undo actions.
- To record literal text, click a text field in the destination, enter non-sensitive text in the overlay and choose **Send text**. This temporarily pauses capture, focuses the last recorded process and sends and saves the text. You can also add a Text step in Studio. Typing directly into external applications is not transcribed. Keys uses Windows Forms SendKeys syntax. Use process names without .exe. The two desktop condition types check for a top-level window or minimized window. Each branch supports one action. The Advanced layout visualizes the same sequence.
- Check the targeting label in Studio. UI Automation steps follow supported controls when windows move or resize. Screen coordinates steps require the original positions. Input requires a matching foreground process. Use a reference for a particular document. Windows can block focus. Use harmless test data. Do not use elevated or sensitive applications.

## Choosing a specific window

1. In Studio add **Find Window**, enter the process (e.g. `notepad`) and use **Pick window**. Hover over the desired window and press F6, or press Escape to cancel. The preview lists titles, process IDs and handles. Refresh after opening or moving between apps.
2. Set **Save window as** to `Report`. Alternatively use **Launch** and name its newly opened window. Launch monitors the spawned process for a new visible window. The optional reused-process setting accepts a single new window of the same app. Use Find Window when an app reuses an existing window or opens a tab.
3. Add **Close**, choose **Reference**, and select `Report`. References are local to each run. If the window disappears, LumaFlow does not substitute a different instance. A normal Close requests closure and never confirms save prompts. The × in Mini Deck exits LumaFlow itself.

**Matching.** Unique requires one eligible top-level window. Titles support case-insensitive exact, contains, wildcard (* and ?) and regular expression matching. Combine with class, executable path, PID and window handle. Newest and Oldest compare process start times. Ties stay ambiguous. Instance number is one-based, sorted by process start and then handle. Active means the OS foreground window at execution. All matches is a Close-only opt-in and applies to a snapshot of the matched windows.

**Recording.** The recorder saves window titles and executable paths locally. Picking or recording duplicate titles uses This session, pinned to the window handle, class, process and process start time. These pins expire when apps restart. Use a title rule for future sessions or a Launch reference for new documents. Exact titles may change after an edit. Window selection also applies to focus, minimize, maximize, restore, desktop input, background control actions and window conditions. Conditions test whether any matching window exists or is minimized. Desktop windows and headless browser tabs are separate.

**Failure handling.** Close defaults to continuing when already closed and warning when ambiguous. Other actions default to stopping. Configure Skip, Warn and continue, Retry, Wait until available, Ask or Recovery in the step editor. Recovery runs one alternate action. Retries may repeat side effects. Launch and already dispatched Close requests are not automatically repeated. The timeout controls window discovery, close confirmation and availability polling. Check Activity → Warnings for details. A save prompt may remain open after a close timeout.

## Windows UI Automation

New left clicks on supported buttons, checkboxes, radio buttons, tabs, links and menu items record **Invoke**, **Toggle** or **Select**. Studio shows the action, app and control name or ID. These steps store the control type, class, automation ID, label and window class without pointer coordinates. Playback requires a unique, enabled control with the recorded action. If the label or action changes, record the step again. Toggle reverses the current state.

For example, enable Studio Mode in OBS and record a click on **Transition**. Look for **Invoke · OBS · Transition** in Studio. For background playback, configure the connection below.

Other clicks, wheel events and drags use a position within a UI Automation control when possible. Studio shows Screen coordinates when no control was identified. The recorder does not read field values. Existing recordings keep their original behavior. Re-record a click to capture an action.

Foreground playback searches the active window and requires a unique visible match. Missing, ambiguous or disabled targets stop playback. Physical clicks also require an uncovered target. Editing a step preserves its selector. For positional steps, uncheck UI Automation to use fixed coordinates. A drag scales relative to its starting control. Keyboard actions still use foreground focus.

## Browser workflows

Requires installed Microsoft Edge. In Dashboard choose **Add → Start with → Browser · Wikipedia search** and save. Edit the Web fill step to change the search term. Run it, then open **Activity → Results**. To build your own sequence, start a blank workflow and add **Web open** first. Browser steps always use a separate headless Edge session, even in a mixed foreground workflow.

- **Web open** navigates the shared page to an HTTP or HTTPS URL. Each workflow run starts signed out. Subsequent steps share session state until the run ends or is stopped.
- **Web click**, **Web fill**, **Web press** and **Web select** interact with a single matching element. Supply the field text, a key such as Enter, or a dropdown option's visible label.
- **Web wait** waits up to 10 seconds for visibility. **If web visible** checks immediately. **Web scroll** brings the target into view.
- **Web read** records visible text in Activity, up to 1,000 characters per result and 10 results per run. Results clear with Activity when LumaFlow closes. Avoid credentials or sensitive information in workflows.
- Targets accept CSS such as `#searchInput`, or exact matches such as `text:Next`, `label:Name` and `placeholder:Search`. Multiple matches can cause errors.
- Add browser steps in Studio. Desktop recording does not translate clicks into web selectors. No existing browser tabs, stored passwords or cookies are imported. Popups and dialogs are dismissed. Use same-tab sites. Login challenges, downloads, new tabs and iframe contents are unsupported. Actions on a live website can have lasting effects even if the browser is stopped.

Run `npm run test:web` for live checks on Wikipedia, Python.org, Selenium's demo form and Playwright's TodoMVC. After building, **web-focus.ps1** runs these checks with a separate foreground test window on an idle Windows desktop. Both require a network connection. Site changes may affect results.

## Background playback

In Studio, pick **Background** next to Run. This setting is saved per workflow and also applies to deck buttons and hotkeys. Existing workflows start in Foreground mode. Recording itself remains interactive.

- Leave one matching target window open, restored and behind another application. Avoid interacting with it during playback. LumaFlow skips Focus steps and checks for a unique matching control.
- Record a left click on a standard Windows Edit or RichEdit field, followed by Send text or a Text step targeting the same process. Background mode **appends at the end**. It does not place the caret at the recorded coordinates or replace selected text. Never enter secrets. Text stays in local workflow storage.
- Compatible controls support button activation, toggles, selection and scrolling. Wheel distance is approximate. Wait and window-state conditions work in both modes.
- Dragging, coordinate-only input, non-left clicks, launching and window changes are blocked before the run. Control availability is checked at runtime. An unavailable control can stop a partially completed workflow. No automatic switch to foreground input occurs.
- An application's own behavior (such as opening a dialog) can still change focus. UI Automation providers differ. Test workflows with disposable data. A completed action means its request returned, not that the application completed all downstream work.

Run **background-apps.ps1** in Windows PowerShell from the repo after building. Close classic Notepad and Character Map first. Keep the interactive desktop idle during setup and testing. This script records controls, types into a separate foreground test window, checks background text in both applications, scrolls Notepad and toggles Character Map's Advanced view back to its original state.

## Keyboard shortcuts

Choose **Keys** in Studio. Click **Press keys to record shortcut**, press one combination, then choose the target process or pick its window. Click the field again to replace the shortcut. The field accepts letters, digits, backtick, Space, navigation and editing keys, and F1–F16 with Ctrl, Alt or Shift. F12 is reserved for Stop. Windows and globally registered shortcuts can intercept key presses during capture. Use **Enter SendKeys syntax manually** for those shortcuts or existing sequences.

Foreground playback uses Windows SendKeys. Background playback sends a direct command to the selected window, one shortcut per step. It supports the following targets.

- **Windows Edit and RichEdit fields** support Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Z, Ctrl+Home and Ctrl+End. Copy, cut and paste share the Windows clipboard. If multiple fields are visible, record a click on the intended field first.
- **Classic Windows menus** support a single matching enabled item with a displayed shortcut, such as F5 in classic Notepad. Apps with custom menus may require Foreground mode. A command that opens a dialog can interrupt your work.
- **OBS Studio** uses [TriggerHotkeyByKeySequence](https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md#triggerhotkeybykeysequence) with the connection below. Assign the combination to the desired action in OBS Settings → Hotkeys. OBS can accept a request even if no action is assigned.

Unsupported background commands report an error. LumaFlow never sends those keys to the foreground as a fallback.

## OBS background transitions

1. In OBS, open **Tools → WebSocket Server Settings**. Enable the server and authentication. Apply the settings and open **Show Connect Info**.
2. In LumaFlow, go to **Settings → Configure OBS**. Save the port (normally 4455) and server password. Windows encrypts the password separately from workflows and history. Use **Forget connection** to remove it.
3. Leave **Studio Mode** enabled with the desired scene in Preview. In LumaFlow Studio select **Background** for the workflow containing **Invoke · OBS · Transition**. Trigger it with a shortcut while working in another app.

This integration targets the English **Transition** button in Windows OBS Studio (obs64). LumaFlow sends the [OBS WebSocket 5 transition command](https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md#triggerstudiomodetransition) over IPv4 loopback after checking that the selected process owns the connection. It never falls back to clicking that button when the connection fails. One connection can be configured at a time. Other OBS controls still use ordinary desktop automation and may take focus. A successful response confirms OBS accepted the request. Add a Wait step for the effect duration if the next action depends on it finishing.

## Limits

The recorder tracks left, right and middle clicks, horizontal and vertical wheel deltas, timed drag paths, navigation keys and selected Ctrl shortcuts. The mouse path is sampled and capped at 3,000 intermediate points. Drags longer than 60 seconds cannot be replayed. The recorder can miss very short key presses and does not capture hover movement, touch gestures or general typing. Timing is approximate. Foreground playback needs focus for physical input. Use Pause before entering private information. App names, timings, click positions, steps and explicit text stay in plaintext in Electron profile local storage. No cloud sync. No signing, import/export or unrestricted node graph yet.

The interface uses Electron and local Lucide icons. Native/ contains the Windows helper. Design/v2 contains the reference images.

## Integration checks

Run `./keys-test.ps1` after building, with classic Notepad and Character Map closed. Leave the desktop idle while it checks selection, caret movement, menu shortcuts, undo, instance isolation, foreground focus and pointer position.

After building, run `./obs-test.ps1 -ObsPid 1234 -Port 4455` with the actual PID and port of a disposable, restored English portable OBS instance. Use two distinct blank scenes, Studio Mode, preview/program swapping and a short fade. Keep streaming and recording off. Enter the test server password at the prompt and leave the desktop idle. The test checks failed authentication and two transitions while typing in a separate foreground window.

Run **npm run test:instances** with classic Notepad and Paint closed. The interactive test opens two disposable instances per application and tests selection, warning continuation, named references, restoration and closure. The background test also checks F6 picking and isolation between two identically titled Notepad windows.

On an unlocked Windows desktop, run **npm run test:desktop**. Leave the mouse and keyboard alone during this opt-in test. It opens two temporary executable windows using standard and rich text fields, moves the pointer, exercises native recording and replay, then closes the fixtures. It verifies mouse positions, wheel delta, Unicode input, shortcut handling and release on drag cancellation. The renderer smoke test uses simulated events in a separate profile. Neither suite guarantees compatibility with third-party apps.

Run real-apps.ps1 with Windows PowerShell on an unlocked desktop with classic Notepad and Character Map closed. The test opens fresh windows, records and replays clicks after repositioning, resizes Notepad and checks that a missing ID fails. It moves the cursor and requires space for both layouts. Other Notepad versions may expose different controls.

A project licence still needs to be chosen before open-source release.
