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

## Limits

The recorder tracks left, right and middle clicks, horizontal and vertical wheel deltas, timed drag paths, navigation keys and selected Ctrl shortcuts. The mouse path is sampled and capped at 3,000 intermediate points. Drags longer than 60 seconds cannot be replayed. The recorder can miss very short key presses and does not capture hover movement, touch gestures or general typing. Timing is approximate. Playback needs the foreground for input. Use Pause before entering private information. App names, timings, click positions, steps, explicit text and recent history stay in plaintext in Electron profile local storage. No cloud sync. No installer, signing, import/export or unrestricted node graph yet.

The interface uses Electron and local Lucide icons. Native/ contains the Windows helper. Design/v2 contains the reference images. ## Integration checks

On an unlocked Windows desktop, run **npm run test:desktop**. Leave the mouse and keyboard alone during this opt-in test. It opens two temporary executable windows using standard and rich text fields, moves the pointer, exercises native recording and replay, then closes the fixtures. It verifies mouse positions, wheel delta, Unicode input, shortcut handling and release on drag cancellation. The renderer smoke test uses simulated events in a separate profile. Neither suite guarantees compatibility with third-party apps.

Run real-apps.ps1 with Windows PowerShell on an unlocked desktop with classic Notepad and Character Map closed. The test opens fresh windows, records and replays clicks after repositioning, resizes Notepad and checks that a missing ID fails. It moves the cursor and requires space for both layouts. Other Notepad versions may expose different controls.

A project licence still needs to be chosen before open-source release.
