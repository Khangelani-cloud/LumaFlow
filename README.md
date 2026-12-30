# LumaFlow

Early Windows desktop prototype. Requires Node.js, npm and the .NET 8 Windows Desktop SDK (a newer SDK with the .NET 8 desktop runtime also works). Double-click LumaFlow.cmd, or run npm ci and npm start. Run npm test for a separate temporary profile smoke test.

## Try it

- Explore the sample deck or create your own. Click a tile to run it. Right-click to edit the shortcut, icon or workflow. Each tile owns its steps. Removing it removes that workflow.
- Edit deck to reorder tiles by dragging. Grid changes save immediately. Right-click in Mini Deck to return to the dashboard.
- Record workflow starts a visible capture session after confirmation. F8 pauses and F9 finishes. Review the saved steps in Studio before running. Use the stop shortcut in the footer to cancel between actions. Stopping interrupts a drag and releases the button. Other in-progress actions can finish. Stopping cannot undo actions.
- To record literal text, click a text field in the destination, enter non-sensitive text in the overlay and choose **Send text**. This temporarily pauses capture, focuses the last recorded process and sends and saves the text. You can also add a Text step in Studio. Typing directly into external applications is not transcribed. Keys uses Windows Forms SendKeys syntax. Use process names without .exe. The two condition types check for a top-level window or minimized window. Each branch supports one action. The Advanced layout visualizes the same sequence.
- Check the targeting label in Studio. UI Automation steps follow supported controls when windows move or resize. Screen coordinates steps require the original positions. Input requires a matching foreground process. This does not identify a particular document or control. Focus can fail or select a different window of the same app. Use harmless test data. Do not use elevated or sensitive applications.

## Windows UI Automation

New clicks, wheel events and drags try to identify the Windows control at the pointer. Studio shows UI Automation or Screen coordinates. The selector stores a control type, class, automation ID or limited button label, window class and relative position. It does not read field values. Old recordings and unsupported controls retain fixed coordinates. Re-record old steps to enable control targeting.

Playback searches the foreground window and requires a unique visible match. Missing, ambiguous, covered or disabled targets stop playback. Editing a step preserves its selector. Uncheck UI Automation to deliberately use fixed coordinates instead. A drag scales relative to its starting control, not an independent drop target. Keyboard actions still use foreground focus. Controls that redraw or change identity may require re-recording.

## Browser workflows

Requires installed Microsoft Edge. Install dependencies with `npm ci` when upgrading. In Dashboard choose **Add → Start with → Browser · Wikipedia search** and save. Edit the Web fill step to change the search term. Run it, then open **Activity → Results**. To build your own sequence, start a blank workflow and add **Web open** first. Browser steps always use a separate headless Edge session, even in a mixed foreground workflow.

- **Web open** navigates the shared page to an HTTP or HTTPS URL. Each workflow run starts signed out. Subsequent steps share session state until the run ends or is stopped.
- **Web click**, **Web fill**, **Web press** and **Web select** interact with a single matching element. Supply the field text, a key such as Enter, or a dropdown option's visible label.
- **Web wait** waits up to 10 seconds for visibility. **If web visible** checks immediately. **Web scroll** brings the target into view.
- **Web read** records visible text in Activity, up to 1,000 characters per result and 10 results per run. Results and workflow values are local plaintext. Do not enter credentials or sensitive information. Clear run history in Settings.
- Targets accept CSS such as `#searchInput`, or exact matches such as `text:Next`, `label:Name` and `placeholder:Search`. Multiple matches can cause errors.
- Add browser steps in Studio. Desktop recording does not translate clicks into web selectors. No existing browser tabs, stored passwords or cookies are imported. Popups and dialogs are dismissed. Use same-tab sites. Login challenges, downloads, new tabs and iframe contents are unsupported. Actions on a live website can have lasting effects even if the browser is stopped.

Run `npm run test:web` for live checks on Wikipedia, Python.org, Selenium's demo form and Playwright's TodoMVC. After building, **web-focus.ps1** runs these checks with a separate foreground test window on an idle Windows desktop. Both require a network connection. Site changes may affect results.

## Background playback

In Studio, pick **Background** next to Run. This setting is saved per workflow and also applies to deck buttons and hotkeys. Existing workflows start in Foreground mode. Recording itself remains interactive.

- Leave one matching target window open, restored and behind another application. Avoid interacting with it during playback. LumaFlow skips Focus steps and checks for a unique matching control.
- Record a left click on a standard Windows Edit or RichEdit field, followed by Send text or a Text step targeting the same process. Background mode **appends at the end**. It does not place the caret at the recorded coordinates or replace selected text. Never enter secrets. Text stays in local workflow storage.
- Compatible controls support button activation, toggles, selection and scrolling. Wheel distance is approximate. Wait and window-state conditions work in both modes.
- Keys, dragging, coordinate-only input, non-left clicks, launching and window changes are blocked before the run. Control availability is checked at runtime. An unavailable control can stop a partially completed workflow. No automatic switch to foreground input occurs.
- An application's own behavior (such as opening a dialog) can still change focus. UI Automation providers differ. Test workflows with disposable data. A completed action means its request returned, not that the application completed all downstream work.

Run **background-apps.ps1** in Windows PowerShell from the repo after building. Close classic Notepad and Character Map first. Keep the interactive desktop idle during setup and testing. This script records controls, types into a separate foreground test window, checks background text in both applications, scrolls Notepad and toggles Character Map's Advanced view back to its original state.

## Limits

The recorder tracks left, right and middle clicks, horizontal and vertical wheel deltas, timed drag paths, navigation keys and selected Ctrl shortcuts. The mouse path is sampled and capped at 3,000 intermediate points. Drags longer than 60 seconds cannot be replayed. The recorder can miss very short key presses and does not capture hover movement, touch gestures or general typing. Timing is approximate. Foreground playback needs focus for physical input. Use Pause before entering private information. App names, timings, click positions, steps, explicit text and recent history stay in plaintext in Electron profile local storage. No cloud sync. No installer, signing, import/export or unrestricted node graph yet.

The interface uses Electron and local Lucide icons. Native/ contains the Windows helper. Design/v2 contains the reference images. ## Integration checks

On an unlocked Windows desktop, run **npm run test:desktop**. Leave the mouse and keyboard alone during this opt-in test. It opens two temporary executable windows using standard and rich text fields, moves the pointer, exercises native recording and replay, then closes the fixtures. It verifies mouse positions, wheel delta, Unicode input, shortcut handling and release on drag cancellation. The renderer smoke test uses simulated events in a separate profile. Neither suite guarantees compatibility with third-party apps.

Run real-apps.ps1 with Windows PowerShell on an unlocked desktop with classic Notepad and Character Map closed. The test opens fresh windows, records and replays clicks after repositioning, resizes Notepad and checks that a missing ID fails. It moves the cursor and requires space for both layouts. Other Notepad versions may expose different controls.

A project licence still needs to be chosen before open-source release.
