/**
 * The small Windows helper behind the Bedrock HUD. It only watches: which window is in front, where
 * Bedrock's window is, whether the mouse pointer is hidden (Bedrock hides it while you play and shows
 * it on the home screen, in menus and in chat), Right Shift, and the keys the HUD displays.
 *
 * Lines it writes:
 *   mc <pid> <x> <y> <w> <h> <playing 0|1> <moving 0|1>   Bedrock is in front (client area, real pixels)
 *   rect <x> <y> <w> <h>                                  its window moved while the HUD editor is in front
 *   own | other                                           a Vanta window / something else is in front
 *   rshift                                                Right Shift was tapped on its own
 *   k <bits> <left clicks> <right clicks>                 keys held, and clicks counted since the start
 *   mem <MB> | gpu <percent> | start <unix ms> | path <pid> <exe>
 * Lines it reads: "focus" (give Bedrock the foreground back), "fg <window>" (take it for the editor).
 */
export const helperScript = (ownPid: number): string => `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Diagnostics; using System.Threading; using System.Collections.Generic; using System.Text;
using System.Runtime.InteropServices;
public static class VantaHud {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern bool ClipCursor(IntPtr r);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long made, out long exit, out long kernel, out long user);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint f, StringBuilder s, ref uint n);
  [DllImport("kernel32.dll")] static extern bool K32GetProcessMemoryInfo(IntPtr h, ref MEM m, uint size);
  struct RECT { public int L, T, R, B; }
  struct POINT { public int X, Y; }
  struct CURSORINFO { public int cbSize; public int flags; public IntPtr cursor; public POINT p; }
  [StructLayout(LayoutKind.Sequential)] struct MEM {
    public uint cb, faults; public UIntPtr peakWs, ws, qpp, qp, qnpp, qnp, page, peakPage, priv, privWs; public ulong shared;
  }

  static readonly object io = new object();
  static void Say(string s) { lock (io) { Console.WriteLine(s); } }

  // ---- GPU, memory: slow Windows counters, so on their own thread ----
  static volatile uint game = 0;
  static void Counters() {
    var gpu = new List<PerformanceCounter>(); uint forPid = 0; int age = 0;
    while (true) {
      Thread.Sleep(1000);
      uint pid = game; if (pid == 0) continue;
      IntPtr h = OpenProcess(0x1000, false, pid);
      if (h != IntPtr.Zero) {
        var m = new MEM(); uint size = (uint)Marshal.SizeOf(typeof(MEM)); m.cb = size;
        // the private working set is the number Task Manager shows (Windows 11); older: all of it
        if (K32GetProcessMemoryInfo(h, ref m, size) && m.privWs != UIntPtr.Zero) Say("mem " + (m.privWs.ToUInt64() / 1048576));
        else { m.cb = size - 16; if (K32GetProcessMemoryInfo(h, ref m, size - 16)) Say("mem " + (m.ws.ToUInt64() / 1048576)); }
        CloseHandle(h);
      }
      try {
        // the game adds and drops GPU engines while it runs: look again now and then
        if (pid != forPid || ++age >= 10 || gpu.Count == 0) {
          var keep = new Dictionary<string, PerformanceCounter>();
          foreach (var c in gpu) keep[c.InstanceName] = c;
          var next = new List<PerformanceCounter>();
          foreach (var n in new PerformanceCounterCategory("GPU Engine").GetInstanceNames()) {
            if (!n.StartsWith("pid_" + pid + "_") || !n.EndsWith("engtype_3D")) continue;
            PerformanceCounter c;
            if (keep.TryGetValue(n, out c)) keep.Remove(n);
            else { c = new PerformanceCounter("GPU Engine", "Utilization Percentage", n, true); c.NextValue(); }
            next.Add(c);
          }
          foreach (var c in keep.Values) c.Dispose();
          bool first = pid != forPid; gpu = next; forPid = pid; age = 0;
          if (first) continue;
        }
        float t = 0; foreach (var c in gpu) t += c.NextValue();
        Say("gpu " + (int)Math.Min(100, Math.Round(t)));
      } catch { gpu.Clear(); }
    }
  }

  static readonly Dictionary<uint, string> names = new Dictionary<uint, string>();
  static string NameOf(uint pid) {
    string n;
    if (names.TryGetValue(pid, out n)) return n;
    try { n = Process.GetProcessById((int)pid).ProcessName; } catch { n = ""; }
    if (names.Count > 200) names.Clear();
    names[pid] = n; return n;
  }
  static bool IsGame(uint pid) { return NameOf(pid).StartsWith("Minecraft.Windows", StringComparison.OrdinalIgnoreCase); }

  static IntPtr frame = IntPtr.Zero, frameChild = IntPtr.Zero;
  /** Bedrock's own window: the window itself, or inside Windows' app frame in older Store versions. */
  static IntPtr Game(IntPtr h, out uint pid) {
    GetWindowThreadProcessId(h, out pid);
    if (h == IntPtr.Zero) return IntPtr.Zero;
    if (IsGame(pid)) return h;
    if (NameOf(pid) != "ApplicationFrameHost") return IntPtr.Zero;
    if (h != frame || !IsWindow(frameChild)) {
      frame = h; frameChild = IntPtr.Zero;
      EnumChildWindows(h, (c, l) => { uint p; GetWindowThreadProcessId(c, out p); if (IsGame(p)) { frameChild = c; return false; } return true; }, IntPtr.Zero);
    }
    if (frameChild == IntPtr.Zero) return IntPtr.Zero;
    GetWindowThreadProcessId(frameChild, out pid);
    return frameChild;
  }
  static bool Rect(IntPtr h, out string s) {
    RECT r; POINT p = new POINT(); s = "";
    if (IsIconic(h) || !GetClientRect(h, out r) || !ClientToScreen(h, ref p)) return false;
    s = p.X + " " + p.Y + " " + (r.R - r.L) + " " + (r.B - r.T);
    return true;
  }
  static bool Down(int k) { return (GetAsyncKeyState(k) & 0x8000) != 0; }
  static bool PointerHidden() {
    var c = new CURSORINFO(); c.cbSize = Marshal.SizeOf(typeof(CURSORINFO));
    if (!GetCursorInfo(ref c)) return false;
    return (c.flags & 1) == 0 || c.cursor == IntPtr.Zero;
  }

  static IntPtr last = IntPtr.Zero, lastTop = IntPtr.Zero;
  static readonly int[] KEYS = { 0x57, 0x41, 0x53, 0x44, 0x20, 0x01, 0x02 }; // W A S D Space LMB RMB
  static void Commands() {
    string line;
    while ((line = Console.ReadLine()) != null) {
      if (line == "focus" && lastTop != IntPtr.Zero) {
        keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
        SetForegroundWindow(lastTop);
      } else if (line.StartsWith("fg ")) {
        long hw; if (long.TryParse(line.Substring(3), out hw)) {
          ClipCursor(IntPtr.Zero);
          keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
          SetForegroundWindow(new IntPtr(hw));
        }
      }
    }
    Environment.Exit(0);
  }
  public static void Run(int ownPid) {
    try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } // real pixels on every monitor
    timeBeginPeriod(1);
    var t = new Thread(Commands); t.IsBackground = true; t.Start();
    var c = new Thread(Counters); c.IsBackground = true; c.Priority = ThreadPriority.BelowNormal; c.Start();
    var clock = Stopwatch.StartNew();
    string prev = "", prevRect = "", prevKeys = "";
    long movedAt = -1000, shownAt = 0; bool playing = false;
    bool rs = false, rsAlone = false; long rsAt = 0;
    var was = new bool[KEYS.Length]; int left = 0, right = 0;
    while (true) {
      long now = clock.ElapsedMilliseconds;
      uint pid; IntPtr top = GetForegroundWindow(); IntPtr h = Game(top, out pid);
      bool mc = h != IntPtr.Zero, own = !mc && pid == (uint)ownPid;
      string s, rect;
      if (mc && Rect(h, out rect)) {
        if (h != last) {
          last = h; movedAt = -1000; prevRect = rect; playing = false; shownAt = now;
          if (pid != game) {
            game = pid;
            IntPtr ph = OpenProcess(0x1000, false, pid);
            if (ph != IntPtr.Zero) {
              long made, a, b, d; var sb = new StringBuilder(1024); uint n = 1024;
              if (GetProcessTimes(ph, out made, out a, out b, out d)) Say("start " + (made / 10000 - 11644473600000L));
              if (QueryFullProcessImageName(ph, 0, sb, ref n)) Say("path " + pid + " " + sb);
              CloseHandle(ph);
            }
          }
        }
        lastTop = top;
        if (rect != prevRect) { prevRect = rect; movedAt = now; }
        // playing = the pointer has been hidden for a moment; any menu, the home screen or chat shows it
        if (!PointerHidden()) { shownAt = now; playing = false; }
        else if (now - shownAt >= 200) playing = true;
        s = "mc " + pid + " " + rect + (playing ? " 1" : " 0") + (now - movedAt < 180 ? " 1" : " 0");
      } else {
        s = own ? "own" : "other"; playing = false; shownAt = now;
        if (own && last != IntPtr.Zero && Rect(last, out rect) && rect != prevRect) { prevRect = rect; Say("rect " + rect); }
      }
      if (s != prev) { Say(s); prev = s; }

      // Right Shift counts when it is tapped on its own, not as part of a capital letter
      bool d2 = Down(0xA1);
      if (d2 && !rs) { rsAlone = mc || own; rsAt = now; }
      if (d2 && rsAlone) for (int i = 1; i < 0xFF; i++) if (i != 0x10 && i != 0xA1 && Down(i)) { rsAlone = false; break; }
      if (!d2 && rs && rsAlone && now - rsAt < 500) Say("rshift");
      rs = d2;

      if (mc) {
        int k = 0; bool swap = GetSystemMetrics(23) != 0;
        for (int i = 0; i < KEYS.Length; i++) {
          int vk = KEYS[i]; if (swap && i >= 5) vk = vk == 1 ? 2 : 1;
          short st = GetAsyncKeyState(vk); bool dn = (st & 0x8000) != 0;
          // the low bit catches a click that went down and up between two looks
          bool hit = dn ? !was[i] : !was[i] && (st & 1) != 0;
          if (hit && i == 5) left++; if (hit && i == 6) right++;
          was[i] = dn; if (dn) k |= 1 << i;
        }
        string ks = "k " + k + " " + left + " " + right;
        if (ks != prevKeys) { Say(ks); prevKeys = ks; }
      } else if (prevKeys != "" && !prevKeys.StartsWith("k 0 ")) {
        for (int i = 0; i < was.Length; i++) was[i] = false;
        prevKeys = "k 0 " + left + " " + right; Say(prevKeys);
      }
      Thread.Sleep(mc ? 5 : own ? 15 : 60);
    }
  }
}
'@
[VantaHud]::Run(${ownPid})
`
