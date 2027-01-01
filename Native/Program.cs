using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;

partial class Native
{
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] static extern bool ShowWindowAsync(IntPtr h, int cmd);
    [DllImport("user32")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
    static string Front()
    {
        var handle = GetForegroundWindow();
        if (bound != null && handle != (nint)bound.handle) return "";
        return Owner(handle);
    }
    [DllImport("user32")] static extern IntPtr WindowFromPoint(Point p);
    static string Owner(IntPtr h)
    {
        GetWindowThreadProcessId(h, out int id);
        try { using var p = Process.GetProcessById(id); return p.ProcessName; } catch { return ""; }
    }
    static bool Down(int k) => GetAsyncKeyState(k) < 0;
    static void Record(int parent)
    {
        using var host = Process.GetProcessById(parent);
        var keys = new[] { 9, 13, 27, 33, 34, 35, 36, 37, 38, 39, 40, 46, 65, 67, 86, 88, 90, 83, 80, 70, 78, 84, 87, 89 };
        var held = new HashSet<int>();
        // Stop sampling before draining outstanding UI Automation lookups.
        var stopRecording = Task.Run(() => Console.ReadLine());
        var hook = SetWindowsHookExW(14, callback, GetModuleHandleW(null), 0);
        if (hook == 0) throw new System.ComponentModel.Win32Exception();
        try
        {
            while (!host.HasExited && !stopRecording.IsCompleted)
            {
                Application.DoEvents();
                foreach (int k in keys)
                {
                    if (!Down(k)) { held.Remove(k); continue; }
                    if (!held.Add(k) || Down(18) || Down(91) || Down(92)) continue;
                    bool ctrl = Down(17);
                    if (k >= 65 && !ctrl) continue;
                    string app = Front(); if (!Allowed(app)) continue;
                    string value = (ctrl ? "^" : "") + (Down(16) ? "+" : "") + (k >= 65 ? ((char)k).ToString().ToLowerInvariant() : "{" + (k == 33 ? "PGUP" : k == 34 ? "PGDN" : k == 27 ? "ESC" : ((Keys)k).ToString().ToUpperInvariant()) + "}");
                    Emit("Keys", value, app);
                }
                while (pending.TryPeek(out var line) && line.IsCompleted) Console.WriteLine(pending.Dequeue().Result);
                Thread.Sleep(5);
            }
        }
        finally { UnhookWindowsHookEx(hook); }
        while (pending.TryDequeue(out var remaining)) Console.WriteLine(remaining.Result);
    }
    // INPUT uses the size of the largest union member (MOUSEINPUT) on x86 and x64.
    [StructLayout(LayoutKind.Sequential)]
    struct Input
    {
        public uint type;
        public InputData data;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Keyboard
    {
        public ushort key, scan;
        public uint flags, time;
        public nuint extra;
    }
    [StructLayout(LayoutKind.Explicit)]
    struct InputData
    {
        [FieldOffset(0)] public Keyboard keyboard;
        [FieldOffset(0)] public MouseInfo mouse;
        public static implicit operator InputData(Keyboard k) => new InputData { keyboard = k };
    }
    [DllImport("user32", SetLastError = true)]
    static extern uint SendInput(uint count, Input[] inputs, int size);
    static void PlayText(string text, string target)
    {
        foreach (var c in text)
        {
            if (!Front().Equals(target, StringComparison.OrdinalIgnoreCase)) throw new Exception("Text target lost focus");
            Input[] pair = [new Input { type = 1, data = new Keyboard { scan = c, flags = 4 } }, new Input { type = 1, data = new Keyboard { scan = c, flags = 6 } }];
            if (SendInput(2, pair, Marshal.SizeOf<Input>()) != 2) throw new Exception("Windows rejected text input");
        }
    }
    [STAThread]
    static int Main(string[] args)
    {
        Console.InputEncoding = System.Text.Encoding.UTF8;
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        try
        {
            var op = args[0]; if (op == "record") { Record(int.Parse(args[1])); return 0; }
            if (op == "Pick") { PickWindow(); return 0; }
            if (op == "Windows") { var q = JsonSerializer.Deserialize<Query>(Console.ReadLine()!.TrimStart('\uFEFF')); Console.WriteLine(JsonSerializer.Serialize(Windows(q))); return 0; }
            int timeout = 3000;
            ElementTarget selector = null;
            ObsConnection obs = null;
            string value = args[1], target = args[2];
            if (value == "--stdin")
            {
                using var input = JsonDocument.Parse(Console.ReadLine()!.TrimStart('\uFEFF'));
                var payload = input.RootElement;
                if (payload.ValueKind == JsonValueKind.String) value = payload.GetString();
                else
                {
                    if (payload.TryGetProperty("obs", out var connection)) obs = connection.Deserialize<ObsConnection>();
                    value = payload.GetProperty("value").GetString(); if (payload.TryGetProperty("selector", out var element)) selector = element.Deserialize<ElementTarget>();
                    if (payload.TryGetProperty("window", out var win) && win.ValueKind == JsonValueKind.Object)
                    {
                        bound = win.Deserialize<WindowInfo>(); Verify(bound);
                        string app = op.StartsWith("Background:") || op is "Click" or "Text" or "Keys" or "Drag" or "Scroll" ? target : value;
                        if (!bound.app.Equals(app, StringComparison.OrdinalIgnoreCase)) throw new Exception("Selected application changed.");
                    }
                    if (payload.TryGetProperty("timeout", out var ms)) timeout = Math.Clamp(ms.GetInt32(), 200, 60000);
                }
                if (op == "Drag") Task.Run(() => { Console.ReadLine(); cancelled = true; });
            }
            if (op.StartsWith("Background:", StringComparison.Ordinal))
            {
                if (op == "Background:Keys") BackgroundKeys(value, selector, obs);
                else BackgroundAction(op.Substring(11), value, target, selector, obs);
                return 0;
            }
            if (op is "Drag" or "Scroll" || op == "Click" || op == "Keys" || op == "Text")
            {
                if (target.Length == 0 || !Front().Equals(target, StringComparison.OrdinalIgnoreCase)) throw new Exception("Expected foreground app: " + target);
                if (op == "Click" && selector?.Action != null)
                {
                    var root = GetForegroundWindow();
                    var window = System.Windows.Automation.AutomationElement.FromHandle(root);
                    if (window.Current.ClassName != selector.WindowClass || !Front().Equals(target, StringComparison.OrdinalIgnoreCase))
                        throw new Exception("Expected a different window for " + target);
                    var element = ResolveControl(window, selector);
                    if (element.Current.ProcessId != window.Current.ProcessId || GetForegroundWindow() != root)
                        throw new Exception("Target window changed");
                    ActivateControl(element, root, selector, value, false);
                }
                else if (op is "Click" or "Drag" or "Scroll") PlayPointer(op, selector == null ? value : Retarget(op, value, selector, target), target);
                else if (op == "Keys") SendKeys.SendWait(value);
                else PlayText(value, target);
                return 0;
            }
            if (op == "Close")
            {
                var name = value.Trim();
                if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
                if (!Allowed(name) || name.Equals("LumaFlow", StringComparison.OrdinalIgnoreCase))
                    throw new Exception("Choose another application to close.");
                var windows = bound == null ? Windows(new Query(name)) : new List<WindowInfo> { bound };
                if (windows.Count != 1) throw new Exception($"Close needs one visible {name} window. Found {windows.Count}.");
                CloseWindow(windows[0], timeout);
                return 0;
            }
            var candidates = bound != null ? new List<WindowInfo> { bound } : Windows(new Query(value));
            if (candidates.Count > 1 && op != "If open" && op != "If minimized") throw new Exception("More than one matching window.");
            nint h = candidates.Count == 0 ? 0 : Verify(candidates[0]);
            if (op == "If open" || op == "If minimized") { Console.WriteLine(h != 0 && (op == "If open" || IsIconic(h)) ? "yes" : "no"); return 0; }
            if (h == 0) throw new Exception("Window unavailable: " + value);
            if (op == "Focus")
            {
                if (IsIconic(h)) ShowWindowAsync(h, 9);
                SetForegroundWindow(h); Thread.Sleep(100);
                if (GetForegroundWindow() != h) throw new Exception("Windows blocked focus");
            }
            else ShowWindowAsync(h, op switch { "Minimize" => 6, "Maximize" => 3, "Restore" => 9, _ => throw new Exception("Unknown action") });
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
