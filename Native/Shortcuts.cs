using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Automation;

partial class Native
{
    record Shortcut(bool Ctrl, bool Alt, bool Shift, string Key)
    {
        public string ObsKey => Key switch {
            "`" => "ASCIITILDE", // Windows VK_OEM_3 in OBS
            "ESC" => "ESCAPE", "PGUP" => "PAGEUP", "PGDN" => "PAGEDOWN", " " => "SPACE", _ => Key
        };
        public static Shortcut Parse(string value)
        {
            var match = Regex.Match(value, @"\A([+^%]{0,3})([a-z0-9` ]|\{(?:F(?:[1-9]|1[0-6])|ENTER|TAB|ESC|BACKSPACE|DELETE|INSERT|HOME|END|PGUP|PGDN|LEFT|RIGHT|UP|DOWN)\})\z");
            string mods = match.Groups[1].Value;
            if (!match.Success || mods.Distinct().Count() != mods.Length)
                throw new Exception("Use one recorded shortcut per background Keys step.");
            return new(mods.Contains('^'), mods.Contains('%'), mods.Contains('+'),
                match.Groups[2].Value.Trim('{', '}').ToUpperInvariant());
        }
        public bool Matches(string accelerator)
        {
            var parts = accelerator.ToUpperInvariant().Split('+', StringSplitOptions.TrimEntries);
            return parts.Length == 1 + (Ctrl ? 1 : 0) + (Alt ? 1 : 0) + (Shift ? 1 : 0) &&
                parts.Contains("CTRL") == Ctrl && parts.Contains("ALT") == Alt && parts.Contains("SHIFT") == Shift &&
                parts[^1] == Key;
        }
    }

    [DllImport("user32")] static extern nint GetMenu(nint hwnd);
    [DllImport("user32")] static extern int GetMenuItemCount(nint menu);
    [DllImport("user32")] static extern nint GetSubMenu(nint menu, int position);
    [DllImport("user32")] static extern uint GetMenuItemID(nint menu, int position);
    [DllImport("user32")] static extern uint GetMenuState(nint menu, int position, uint flags);
    [DllImport("user32", CharSet = CharSet.Unicode)]
    static extern int GetMenuStringW(nint menu, int position, StringBuilder text, int size, uint flags);

    static IEnumerable<uint> MenuCommands(nint menu, Shortcut shortcut, int depth = 0)
    {
        if (menu == 0 || depth > 8) yield break;
        const uint byPosition = 0x400;
        int count = GetMenuItemCount(menu);
        for (int i = 0; i < count; i++)
        {
            if ((GetMenuState(menu, i, byPosition) & 3) != 0) continue;
            var sub = GetSubMenu(menu, i);
            if (sub != 0)
            {
                foreach (var id in MenuCommands(sub, shortcut, depth + 1)) yield return id;
                continue;
            }
            var label = new StringBuilder(512);
            if (GetMenuStringW(menu, i, label, label.Capacity, byPosition) <= 0) continue;
            var parts = label.ToString().Split('\t');
            uint command = GetMenuItemID(menu, i);
            if (command is > 0 and <= 65535 && parts.Length == 2 && shortcut.Matches(parts[1]))
                yield return command;
        }
    }

    static void BackgroundKeys(string value, ElementTarget selector, ObsConnection obs)
    {
        if (bound == null) throw new Exception("Choose a window for background Keys.");
        var key = Shortcut.Parse(value);
        var root = Verify(bound);
        if (bound.app.Equals("obs64", StringComparison.OrdinalIgnoreCase))
        {
            ObsCommand(obs, bound, key).GetAwaiter().GetResult();
            return;
        }
        void CheckTarget()
        {
            if (Verify(bound) == GetForegroundWindow() || IsIconic(root))
                throw new Exception("Keep the selected window restored behind your work.");
        }
        CheckTarget();
        // Use app commands instead of posting modifier keys, which depend on shared keyboard state.
        bool editCommand = value is "^a" or "^c" or "^x" or "^v" or "^z" or "^{HOME}" or "^{END}";
        if (editCommand)
        {
            var window = AutomationElement.FromHandle(root);
            AutomationElement field = null;
            if (selector != null)
            {
                if (selector.WindowClass != window.Current.ClassName) throw new Exception("Recorded window changed.");
                field = ResolveControl(window, selector);
            }
            else
            {
                var fields = window.FindAll(TreeScope.Descendants, Condition.TrueCondition)
                    .Cast<AutomationElement>().Where(e =>
                    {
                        var info = e.Current;
                        return (info.ClassName == "Edit" || info.ClassName.StartsWith("RichEdit", StringComparison.OrdinalIgnoreCase))
                            && !info.IsOffscreen && info.NativeWindowHandle != 0;
                    }).DistinctBy(e => e.Current.NativeWindowHandle).Take(2).ToList();
                if (fields.Count > 1) throw new Exception("Record a field click before Keys to choose one text field.");
                field = fields.SingleOrDefault();
            }
            if (field != null)
            {
                var info = field.Current;
                nint hwnd = info.NativeWindowHandle;
                if (info.ProcessId != bound.pid || !info.IsEnabled || info.IsPassword || hwnd == 0 ||
                    GetAncestor(hwnd, 2) != root || (GetWindowLongW(hwnd, -16) & 0x20) != 0 ||
                    !(info.ClassName == "Edit" || info.ClassName.StartsWith("RichEdit", StringComparison.OrdinalIgnoreCase)))
                    throw new Exception("Choose a standard non-password Windows text field.");
                if ((GetWindowLongW(hwnd, -16) & 0x800) != 0 && value is "^v" or "^x" or "^z")
                    throw new Exception("This field is read-only.");
                CheckTarget();
                switch (value)
                {
                    case "^a": ControlMessage(hwnd, 0xB1, 0, -1); break; // EM_SETSEL
                    case "^{HOME}": ControlMessage(hwnd, 0xB1, 0, 0); break;
                    case "^{END}":
                        var end = ControlMessage(hwnd, 0xE);
                        ControlMessage(hwnd, 0xB1, end, end);
                        break;
                    case "^c": ControlMessage(hwnd, 0x301); break;
                    case "^x": ControlMessage(hwnd, 0x300); break;
                    case "^v": ControlMessage(hwnd, 0x302); break;
                    case "^z":
                        if (ControlMessage(hwnd, 0x304) == 0) throw new Exception("Cannot undo this edit.");
                        break;
                }
                CheckTarget();
                return;
            }
        }
        var commands = MenuCommands(GetMenu(root), key).Take(2).ToList();
        if (commands.Count != 1) throw new Exception("No unique background command for this shortcut. Use Foreground mode.");
        CheckTarget();
        ControlMessage(root, 0x111, (nint)commands[0]); // WM_COMMAND
        CheckTarget();
    }
}
