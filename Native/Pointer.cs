using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;

partial class Native
{
    delegate nint MouseProc(int code, nint message, nint info);
    [DllImport("user32", SetLastError = true)] static extern nint SetWindowsHookExW(int kind, MouseProc callback, nint module, uint thread);
    [DllImport("user32")] static extern bool UnhookWindowsHookEx(nint hook);
    [DllImport("user32")] static extern nint CallNextHookEx(nint hook, int code, nint msg, nint data);
    [DllImport("kernel32")] static extern nint GetModuleHandleW(string name);

    [StructLayout(LayoutKind.Sequential)]
    struct MouseInfo { public Point pt; public uint data, flags, time; public nuint extra; }
    static readonly MouseProc callback = Mouse;
    static readonly List<int[]> trail = new();
    static string owner = "", button = "";
    static uint start; static nint mouseRoot;
    static Task<ElementTarget> anchor;
    static readonly Queue<Task<string>> pending = new();
    static async Task<string> SerializeEvent(string type, string value, string app, int duration, Task<ElementTarget> probe)
    {
        var root = type == "Keys" ? GetForegroundWindow() : type == "Scroll" ? GetAncestor(WindowFromPoint(Cursor.Position), 2) : mouseRoot;
        var window = Task.Run(() => RecordedWindow(root));
        ElementTarget selector = null;
        if (probe != null)
        {
            try { selector = await probe.WaitAsync(TimeSpan.FromMilliseconds(600)); }
            catch (TimeoutException) { }
        }
        if (type == "Click" && selector?.Action != null)
        {
            var control = new { selector.Type, selector.Id, selector.Class, selector.Label, selector.WindowClass, selector.Action };
            return JsonSerializer.Serialize(new { type, value = selector.Action, app, duration, selector = control, window = await window });
        }
        if (selector?.Action != null) selector = selector with { Action = null };
        return JsonSerializer.Serialize(new { type, value, app, duration, selector, window = await window });
    }
    static void Emit(string type, string value, string app, int duration = 0, Task<ElementTarget> probe = null) =>
        pending.Enqueue(SerializeEvent(type, value, app, duration, probe));

    static bool Allowed(string name) => name.Length > 0 && !name.Equals("electron", StringComparison.OrdinalIgnoreCase) && name != "LumaFlow";
    static nint Mouse(int code, nint msg, nint ptr)
    {
        if (code >= 0 && (msg != 0x200 || trail.Count != 0))
        {
            var info = Marshal.PtrToStructure<MouseInfo>(ptr);
            Point p = info.pt;
            int elapsed = (int)(info.time - start);
            switch ((int)msg)
            {
                case 0x201:
                case 0x204:
                case 0x207:
                    mouseRoot = GetAncestor(WindowFromPoint(p), 2); owner = Owner(mouseRoot); trail.Clear();
                    if (!Allowed(owner)) break;
                    anchor = Locate(p, msg == 0x201);
                    button = msg == 0x201 ? "left" : msg == 0x204 ? "right" : "middle";
                    start = info.time; trail.Add([p.X, p.Y, 0]); break;
                case 0x200:
                    if (trail.Count < 3000 && elapsed - trail[^1][2] >= 12) trail.Add([p.X, p.Y, elapsed]);
                    break;
                case 0x202:
                case 0x205:
                case 0x208:
                    if (trail.Count == 0) break;
                    trail.Add([p.X, p.Y, elapsed]);
                    var first = trail[0];
                    if (elapsed >= 500 || trail.Any(a => Math.Abs(a[0] - first[0]) >= 3 || Math.Abs(a[1] - first[1]) >= 3))
                        Emit("Drag", button + ":" + JsonSerializer.Serialize(trail), owner, elapsed, anchor);
                    else Emit("Click", $"{first[0]},{first[1]},{button}", owner, 0, anchor);
                    trail.Clear(); break;
                case 0x20a:
                case 0x20e:
                    var app = Owner(WindowFromPoint(p));
                    if (Allowed(app)) Emit("Scroll", $"{p.X},{p.Y},{(short)(info.data >> 16)},{(msg == 0x20a ? "vertical" : "horizontal")}", app, 0, Locate(p));
                    break;
            }
        }
        return CallNextHookEx(0, code, msg, ptr);
    }

    static void CheckPoint(Point p, string target)
    {
        if (bound != null && GetAncestor(WindowFromPoint(p), 2) != (nint)bound.handle) throw new Exception("Recorded window is covered");
        if (!Screen.AllScreens.Any(s => s.Bounds.Contains(p)) || !Owner(WindowFromPoint(p)).Equals(target, StringComparison.OrdinalIgnoreCase))
            throw new Exception("Pointer target moved or covered");
    }

    static void PlayPointer(string op, string value, string target)
    {
        var parts = value.Split(':', 2);
        int[][] path;
        string key;
        if (op == "Drag")
        {
            key = parts[0]; path = JsonSerializer.Deserialize<int[][]>(parts[1])!;
            if (path.Length < 2 || path.Length > 3001 || path.Any(a => a.Length != 3 || a[2] < 0 || a[2] > 60000))
                throw new Exception("Invalid path or drag longer than 60 seconds");
        }
        else
        {
            var a = value.Split(',');
            var p = new Point(int.Parse(a[0]), int.Parse(a[1]));
            CheckPoint(p, target);
            if (op == "Scroll")
            {
                Cursor.Position = p;
                mouse_event(a.Last() == "horizontal" ? 4096u : 2048u, 0, 0, unchecked((uint)int.Parse(a[2])), 0);
                return;
            }
            path = [[p.X, p.Y, 0]]; key = a.Last();
        }
        Point origin = new(path[0][0], path[0][1]);
        CheckPoint(origin, target);
        uint down = key switch { "right" => 8u, "middle" => 32u, "left" => 2u, _ => throw new Exception("Unknown mouse button") };
        Cursor.Position = origin;
        var clock = Stopwatch.StartNew();
        mouse_event(down, 0, 0, 0, 0);
        try
        {
            foreach (var point in path.Skip(1))
            {
                while (clock.ElapsedMilliseconds < point[2])
                {
                    if (cancelled) throw new Exception("Stopped");
                    Thread.Sleep(2);
                }
                if (cancelled || !Front().Equals(target, StringComparison.OrdinalIgnoreCase)) throw new Exception("Drag interrupted");
                Cursor.Position = new Point(point[0], point[1]);
            }
        }
        finally { mouse_event(down * 2, 0, 0, 0, 0); }
    }
    static volatile bool cancelled;
}
