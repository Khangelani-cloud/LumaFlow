using System.Windows.Automation;
using System.Runtime.InteropServices;
using System.Text.Json;

partial class Native
{
    // Persist control identity and fractional offsets, never the control's Value or document text.
    record ElementTarget(int Type, string Id, string Class, string Label, string WindowClass,
        double X, double Y, double Width, double Height, string Action = null);

    static string ControlAction(AutomationElement element)
    {
        var info = element.Current;
        var type = info.ControlType;
        if (type != ControlType.Button && type != ControlType.CheckBox &&
            type != ControlType.RadioButton && type != ControlType.TabItem &&
            type != ControlType.MenuItem && type != ControlType.Hyperlink) return null;
        if (info.ClassName == "Button" && info.NativeWindowHandle != 0)
            return (GetWindowLongW(info.NativeWindowHandle, -16) & 15) switch
            {
                0 or 1 => "Invoke", 2 or 3 or 5 or 6 => "Toggle", 4 or 9 => "Select", _ => null
            };
        if (info.FrameworkId == "Win32") return null;
        if (element.TryGetCurrentPattern(TogglePattern.Pattern, out _)) return "Toggle";
        if (element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out _)) return "Select";
        return element.TryGetCurrentPattern(InvokePattern.Pattern, out _) ? "Invoke" : null;
    }

    [DllImport("user32")] static extern nint GetAncestor(nint window, uint flags);
    static readonly SemaphoreSlim probes = new(3);
    static Task<ElementTarget> Locate(Point point, bool left = false)
    {
        var handle = WindowFromPoint(point);
        var root = GetAncestor(handle, 2);
        if (!probes.Wait(0)) return Task.FromResult<ElementTarget>(null);
        return Task.Run(() =>
        {
            try
            {
                var pos = new System.Windows.Point(point.X, point.Y);
                var element = AutomationElement.FromPoint(pos);
                var info = element.Current;
                var window = AutomationElement.FromHandle(root).Current;
                var box = info.BoundingRectangle;
                if (info.ProcessId != window.ProcessId || info.IsPassword ||
                    info.ControlType == ControlType.Window || box.Width < 2 || box.Height < 2 ||
                    !box.Contains(pos) || GetAncestor(WindowFromPoint(point), 2) != root) return null;
                var type = info.ControlType;
                var label = "";
                // A button can disable itself during the operation it just started.
                // Check availability at playback, when the action is dispatched.
                var action = left ? ControlAction(element) : null;
                if (action != null || string.IsNullOrEmpty(info.AutomationId) && (type == ControlType.Button ||
                    type == ControlType.CheckBox || type == ControlType.RadioButton || type == ControlType.TabItem))
                    label = info.Name;
                if (string.IsNullOrEmpty(info.AutomationId) && string.IsNullOrEmpty(label) &&
                    type != ControlType.Edit && type != ControlType.Document) return null;
                return new ElementTarget(type.Id, info.AutomationId, info.ClassName, label, window.ClassName,
                    (point.X - box.Left) / box.Width, (point.Y - box.Top) / box.Height, box.Width, box.Height, action);
            }
            catch (Exception) { return null; } // inaccessible or transient provider
            finally { probes.Release(); }
        });
    }

    static string Retarget(string op, string value, ElementTarget selector, string app)
    {
        var handle = GetForegroundWindow();
        var window = AutomationElement.FromHandle(handle);
        if (window.Current.ClassName != selector.WindowClass || !Front().Equals(app, StringComparison.OrdinalIgnoreCase))
            throw new Exception("Expected a different window for " + app);
        var element = ResolveControl(window, selector);
        var box = element.Current.BoundingRectangle;
        int x = (int)(box.Left + selector.X * box.Width), y = (int)(box.Top + selector.Y * box.Height);
        var hit = AutomationElement.FromPoint(new System.Windows.Point(x, y));
        if (GetForegroundWindow() != handle || !Automation.Compare(hit, element))
            throw new Exception("Recorded control is covered or changed");
        return AdjustPointer(op, value, selector, box, x, y);
    }
    static AutomationElement ResolveControl(AutomationElement window, ElementTarget selector)
    {
        var conditions = new List<Condition>{
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.LookupById(selector.Type)),
            new PropertyCondition(AutomationElement.ClassNameProperty,selector.Class)
        };
        if (!string.IsNullOrEmpty(selector.Id)) conditions.Add(new PropertyCondition(AutomationElement.AutomationIdProperty, selector.Id));
        if (!string.IsNullOrEmpty(selector.Label)) conditions.Add(new PropertyCondition(AutomationElement.NameProperty, selector.Label));
        var matches = window.FindAll(TreeScope.Descendants, new AndCondition(conditions.ToArray()))
            .Cast<AutomationElement>().Where(e => !e.Current.IsOffscreen).Take(2).ToList();
        if (matches.Count != 1) throw new Exception(matches.Count == 0 ? "Recorded control not found" : "Multiple controls match. Record a more specific target.");
        var element = matches[0];
        var box = element.Current.BoundingRectangle;
        if (!element.Current.IsEnabled || element.Current.IsPassword || box.IsEmpty || box.Width < 2 || box.Height < 2)
            throw new Exception("Recorded control unavailable");
        return element;
    }

    static string AdjustPointer(string op, string value, ElementTarget selector, System.Windows.Rect box, int x, int y)
    {
        if (op == "Drag")
        {
            var pair = value.Split(':', 2);
            var path = JsonSerializer.Deserialize<int[][]>(pair[1])!;
            int sx = path[0][0], sy = path[0][1];
            foreach (var p in path)
            {
                p[0] = x + (int)Math.Round((p[0] - sx) * box.Width / selector.Width);
                p[1] = y + (int)Math.Round((p[1] - sy) * box.Height / selector.Height);
            }
            return pair[0] + ":" + JsonSerializer.Serialize(path);
        }
        var parts = value.Split(',');
        parts[0] = x.ToString(); parts[1] = y.ToString();
        return string.Join(",", parts);
    }
}
