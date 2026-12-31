using System.IO;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

partial class Native
{
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(nint h, StringBuilder text, int size);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassNameW(nint h, StringBuilder text, int size);
    [DllImport("user32")] static extern bool PostMessageW(nint h, uint msg, nint w, nint l);
    record WindowInfo(long handle, int pid, string started, string app, string title, string kind, string path, bool active, bool minimized);
    record Query(string app = "", string match = "", string title = "", string kind = "", string path = "", int pid = 0, long handle = 0);
    static WindowInfo bound;
    static WindowInfo Describe(nint h)
    {
        if (h == 0 || !IsWindowVisible(h)) return null;
        try
        {
            GetWindowThreadProcessId(h, out int pid);
            using var process = Process.GetProcessById(pid);
            var app = process.ProcessName;
            if (!Allowed(app)) return null;
            var title = new StringBuilder(1024);
            var kind = new StringBuilder(256);
            GetWindowTextW(h, title, title.Capacity);
            GetClassNameW(h, kind, kind.Capacity);
            if (kind.ToString() is "Shell_TrayWnd" or "Progman" or "WorkerW") return null;
            string path = "";
            try { path = process.MainModule?.FileName ?? ""; } catch { }
            return new WindowInfo(h, pid, process.StartTime.ToUniversalTime().Ticks.ToString(), app, title.ToString(), kind.ToString(), path, h == GetForegroundWindow(), IsIconic(h));
        }
        catch { return null; }
    }
    static bool Same(WindowInfo a, WindowInfo b) => a != null && b != null && a.handle == b.handle && a.pid == b.pid && a.started == b.started && a.kind == b.kind && a.app == b.app;
    static nint Verify(WindowInfo info)
    {
        var h = (nint)info.handle;
        if (!Same(info, Describe(h))) throw new Exception("The selected window is gone.");
        return h;
    }
    static List<WindowInfo> Windows(Query q)
    {
        string name = Path.GetFileNameWithoutExtension(q.app.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? q.app : q.app + ".exe");
        var list = new List<WindowInfo>();
        Regex regex = null;
        if (q.title.Length > 0 && q.match is "Wildcard" or "Regex")
        {
            var pattern = q.match == "Regex" ? q.title : "^" + Regex.Escape(q.title).Replace("\\*", ".*").Replace("\\?", ".") + "$";
            regex = new Regex(pattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(75));
        }
        EnumWindows((h, _) =>
        {
            if (!IsWindowVisible(h) || q.handle != 0 && q.handle != h) return true;
            if (name != "" && !Owner(h).Equals(name, StringComparison.OrdinalIgnoreCase)) return true;
            var w = Describe(h);
            if (w == null || q.pid != 0 && w.pid != q.pid || q.kind != "" && q.kind != w.kind ||
                q.path != "" && !w.path.Equals(q.path, StringComparison.OrdinalIgnoreCase)) return true;
            if (w.title.Length > 0 || name != "" || q.handle != 0) list.Add(w);
            return true;
        }, 0);
        return list.Where(w => q.title == "" || (regex != null ? regex.IsMatch(w.title) : q.match == "Contains" ?
            w.title.Contains(q.title, StringComparison.OrdinalIgnoreCase) : w.title.Equals(q.title, StringComparison.OrdinalIgnoreCase))).OrderBy(w => w.started).ThenBy(w => w.handle).ToList();
    }
    static object RecordedWindow(nint h)
    {
        var w = Describe(h);
        if (w == null) return null;
        bool duplicate = w.title.Length == 0 || Windows(new Query(w.app, "Exact", w.title, w.kind)).Count > 1;
        return new { w.handle, w.pid, w.started, w.app, w.title, w.kind, w.path, duplicate };
    }
    static void PickWindow()
    {
        // No click is injected into the target. F6 selects the top-level window under the pointer.
        using var banner = new Form
        {
            Text = "LumaFlow window picker",
            FormBorderStyle = FormBorderStyle.None,
            TopMost = true,
            ShowInTaskbar = true,
            StartPosition = FormStartPosition.Manual,
            BackColor = Color.FromArgb(16, 44, 66),
            ForeColor = Color.White,
            Size = new Size(460, 72)
        };
        using var label = new Label { Dock = DockStyle.Fill, Padding = new Padding(10, 8, 8, 4), AutoEllipsis = true, UseMnemonic = false };
        banner.Controls.Add(label);
        banner.Show(); banner.Activate();
        var timer = Stopwatch.StartNew();
        while (timer.ElapsedMilliseconds < 20000)
        {
            Application.DoEvents();
            if (Down(27) || banner.IsDisposed) break;
            var cursor = Cursor.Position;
            var area = Screen.FromPoint(cursor).WorkingArea;
            banner.Location = new Point(Math.Max(area.Left, Math.Min(cursor.X + 16, area.Right - banner.Width)),
                cursor.Y + banner.Height + 30 < area.Bottom ? cursor.Y + 20 : cursor.Y - banner.Height - 16);
            var h = GetAncestor(WindowFromPoint(cursor), 2);
            var info = Describe(h);
            label.Text = "LumaFlow   ·   F6 to select   ·   Esc to cancel\n" + (info == null ? "Hover over an application" : info.app + "   ·   PID " + info.pid + "\n" + info.title);
            if (Down(117) && info != null)
            {
                Console.WriteLine(JsonSerializer.Serialize(RecordedWindow(h)));
                return;
            }
            Thread.Sleep(30);
        }
        Console.WriteLine("null");
    }
    static void CloseWindow(WindowInfo info, int timeout)
    {
        var h = Verify(info);
        if (Describe(h)?.title != info.title) throw new Exception("Window title changed before closing. Review the target.");
        if (!PostMessageW(h, 0x10, 0, 0)) throw new Exception("Windows rejected the close request.");
        var timer = Stopwatch.StartNew();
        while (timer.ElapsedMilliseconds < timeout)
        {
            if (!IsWindowVisible(h)) return;
            Thread.Sleep(75);
        }
        if (Same(info, Describe(h))) throw new Exception(info.app + " remains open. Check for a save prompt.");
    }
}
