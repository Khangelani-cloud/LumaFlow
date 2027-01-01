using System.Runtime.InteropServices;
using System.Windows.Automation;

partial class Native
{
    delegate bool EnumWindow(nint hwnd, nint data);
    [DllImport("user32")] static extern bool EnumWindows(EnumWindow callback, nint data);
    [DllImport("user32")] static extern bool IsWindowVisible(nint hwnd);
    [DllImport("user32")] static extern int GetWindowLongW(nint hwnd, int index);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint SendMessageTimeoutW(nint hwnd, uint message, nint w, nint l, uint flags, uint timeout, out nint result);

    [DllImport("user32")] static extern int GetDlgCtrlID(nint child);
    [DllImport("user32")] static extern nint GetParent(nint child);
    // Only fixed, synchronous control operations; never forward a user-supplied message.
    static nint ControlMessage(nint hwnd, uint message, nint w = 0, nint l = 0)
    {
        if (SendMessageTimeoutW(hwnd, message, w, l, 2, 1200, out var result) == 0)
            throw new Exception("The text field did not respond.");
        return result;
    }
    static void AppendText(AutomationElement element, nint root, string value)
    {
        var info = element.Current;
        nint hwnd = info.NativeWindowHandle;
        if (hwnd == 0 || GetAncestor(hwnd, 2) != root ||
          !(info.ClassName.Equals("Edit", StringComparison.OrdinalIgnoreCase) || info.ClassName.StartsWith("RichEdit", StringComparison.OrdinalIgnoreCase))
          || (GetWindowLongW(hwnd, -16) & 0x820) != 0 || info.IsPassword)
            throw new Exception("Background text needs a writable, non-password Windows edit control.");
        if (string.IsNullOrEmpty(value) || value.IndexOf('\0') >= 0) throw new Exception("Invalid text");
        var before = ControlMessage(hwnd, 0x000E); // WM_GETTEXTLENGTH, no document contents
        if (GetForegroundWindow() == root) throw new Exception("Target is in use");
        ControlMessage(hwnd, 0xB1, before, before); // EM_SETSEL at end
        var text = Marshal.StringToHGlobalUni(value);
        try { ControlMessage(hwnd, 0xC2, 1, text); } // EM_REPLACESEL with undo
        finally { Marshal.FreeHGlobal(text); }
        if (ControlMessage(hwnd, 0x000E) <= before) throw new Exception("Text was not appended.");
    }

    static void ActivateControl(AutomationElement element, nint root, ElementTarget selector, string value, bool background)
    {
        var action = selector.Action;
        if (action != null && (action != value || action != ControlAction(element)))
            throw new Exception("Recorded control action is no longer available.");
        if ((GetForegroundWindow() == root) == background)
            throw new Exception("Target window focus changed.");
        var info = element.Current;
        nint hwnd = info.NativeWindowHandle;
        // Legacy UIA providers can implement Toggle by moving the real pointer.
        if (info.ClassName.Equals("Button", StringComparison.OrdinalIgnoreCase) && hwnd != 0 && GetAncestor(hwnd, 2) == root)
        {
            int kind = GetWindowLongW(hwnd, -16) & 15;
            if (kind is not (0 or 1 or 2 or 3 or 4 or 5 or 6 or 9)) throw new Exception("Unsupported button style");
            if (kind is 2 or 3)
            { // BS_CHECKBOX or BS_AUTOCHECKBOX: BM_CLICK can be ignored on inactive dialogs
                var next = ControlMessage(hwnd, 0xF0) == 0 ? 1 : 0;
                if (kind == 3) ControlMessage(hwnd, 0xF1, next);
                ControlMessage(GetParent(hwnd), 0x111, GetDlgCtrlID(hwnd) & 0xffff, hwnd); // BN_CLICKED
                if (ControlMessage(hwnd, 0xF0) != next) throw new Exception("The app rejected the checkbox change.");
            }
            else ControlMessage(hwnd, 0xF5); // BM_CLICK
        }
        else if (info.FrameworkId == "Win32") throw new Exception("This Windows control may require the physical pointer.");
        else if ((action == null || action == "Toggle") && element.TryGetCurrentPattern(TogglePattern.Pattern, out var toggle)) ((TogglePattern)toggle).Toggle();
        else if ((action == null || action == "Select") && element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out var select)) ((SelectionItemPattern)select).Select();
        else if ((action == null || action == "Invoke") && element.TryGetCurrentPattern(InvokePattern.Pattern, out var invoke)) ((InvokePattern)invoke).Invoke();
        else throw new Exception("This control has no supported click action.");
    }

    static void BackgroundAction(string action, string value, string app, ElementTarget selector, ObsConnection obs)
    {
        if (selector == null || string.IsNullOrWhiteSpace(app)) throw new Exception("Missing UI Automation target");
        var windows = new List<nint>();
        EnumWindows((h, _) =>
        {
            if ((bound == null || h == (nint)bound.handle) && IsWindowVisible(h) && Owner(h).Equals(app, StringComparison.OrdinalIgnoreCase)) windows.Add(h);
            return true;
        }, 0);
        var matches = windows.Where(h => AutomationElement.FromHandle(h).Current.ClassName == selector.WindowClass).Take(2).ToList();
        if (matches.Count != 1) throw new Exception("Expected exactly one open " + app + " window matching this recording.");
        var root = matches[0];
        bool obsButton = action == "Click" && app.Equals("obs64", StringComparison.OrdinalIgnoreCase) &&
            selector.WindowClass == "OBSBasic" && selector.Class == "QPushButton" && selector.Type == ControlType.Button.Id;
        if (obsButton && selector.Label == "Transition" && selector.Action == "Invoke" && value == "Invoke")
        {
            ObsCommand(obs, bound ?? Describe(root)).GetAwaiter().GetResult();
            return;
        }
        if (IsIconic(root)) throw new Exception("Restore " + app + " first. It can stay behind other windows.");
        var window = AutomationElement.FromHandle(root);
        var element = ResolveControl(window, selector);
        if (obsButton && element.Current.Name == "Transition" && value.EndsWith(",left"))
        {
            ObsCommand(obs, bound ?? Describe(root)).GetAwaiter().GetResult();
            return;
        }
        if (element.Current.ProcessId != window.Current.ProcessId || GetForegroundWindow() == root)
            throw new Exception("Background target is active or belongs to a different process.");
        if (action == "Text") AppendText(element, root, value);
        else if (action == "Click" && (selector.Action != null || value.EndsWith(",left")))
            ActivateControl(element, root, selector, value, true);
        else if (action == "Scroll")
        {
            var args = value.Split(',');
            bool horizontal = args[3] == "horizontal";
            int delta = int.Parse(args[2]);
            int ticks = (int)Math.Ceiling(Math.Abs((double)delta) / 120);
            if (ticks > 100) throw new Exception("Split this scroll step into smaller steps");
            var info = element.Current;
            nint hwnd = info.NativeWindowHandle;
            if (!horizontal && info.ClassName.Equals("Edit", StringComparison.OrdinalIgnoreCase) && hwnd != 0 && GetAncestor(hwnd, 2) == root)
            {
                if (ControlMessage(hwnd, 0xB6, 0, delta > 0 ? -ticks : ticks) == 0) throw new Exception("The field cannot scroll.");
                return;
            }
            if (info.FrameworkId == "Win32") throw new Exception("This Windows control cannot scroll independently.");
            if (!element.TryGetCurrentPattern(ScrollPattern.Pattern, out var provider)) throw new Exception("This control does not support background scrolling.");
            var scroll = (ScrollPattern)provider;
            if (horizontal ? !scroll.Current.HorizontallyScrollable : !scroll.Current.VerticallyScrollable) throw new Exception("Cannot scroll in this direction");
            var amount = (horizontal ? delta > 0 : delta < 0) ? ScrollAmount.SmallIncrement : ScrollAmount.SmallDecrement;
            for (int i = 0; i < ticks; i++)
            {
                if (GetForegroundWindow() == root) throw new Exception("Target is in use");
                scroll.Scroll(horizontal ? amount : ScrollAmount.NoAmount, horizontal ? ScrollAmount.NoAmount : amount);
            }
        }
        else throw new Exception("Unsupported background action");
        if (GetForegroundWindow() == root) throw new Exception("The target application activated itself. Playback stopped.");
    }
}
