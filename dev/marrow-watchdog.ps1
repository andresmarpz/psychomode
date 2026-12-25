# Watches the one hidden game with Marrow of a folder, and ends it as soon as it shows a window, takes the focus or holds
# the mouse. It ends with that game. With -Close it instead asks a game to quit, as the close button of its window would.
param([string]$Dir, [string]$Log, [string]$Image = 'java.exe', [int]$Appear = 120, [int]$Close = 0)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Eye {
  delegate bool Each(IntPtr w, IntPtr p);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Rect r);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool GetClipCursor(out Rect r);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  static string Title(IntPtr w) { var s = new StringBuilder(200); GetWindowText(w, s, 200); return s.ToString(); }
  public static List<string> Windows(uint pid, bool visible) {
    var found = new List<string>();
    EnumWindows((w, p) => { uint o; GetWindowThreadProcessId(w, out o);
      if (o == pid && IsWindowVisible(w) == visible) { Rect r; GetWindowRect(w, out r);
        found.Add("'" + Title(w) + "' " + (r.R - r.L) + "x" + (r.B - r.T)); } return true; }, IntPtr.Zero);
    return found; }
  // The game's own window has its version in the title; its helpers do not.
  public static int Ask(uint pid) {
    var asked = 0;
    EnumWindows((w, p) => { uint o; GetWindowThreadProcessId(w, out o); var t = Title(w);
      if (o == pid && t.StartsWith("Minecraft ") && t.Length > 10 && char.IsDigit(t[10])) { PostMessage(w, 0x10, IntPtr.Zero, IntPtr.Zero); asked++; }
      return true; }, IntPtr.Zero);
    return asked; }
  public static uint Front() { uint o; GetWindowThreadProcessId(GetForegroundWindow(), out o); return o; }
  public static string Clip() { Rect r; GetClipCursor(out r);
    return r.L + "," + r.T + " to " + r.R + "," + r.B + " of " + GetSystemMetrics(78) + "x" + GetSystemMetrics(79); }
  [StructLayout(LayoutKind.Sequential)] struct Screen { public int Size; public Rect All, Work; public uint Flags; }
  [DllImport("user32.dll")] static extern IntPtr MonitorFromRect(ref Rect r, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref Screen s);
  // While somebody moves or sizes any window, Windows holds the mouse on the desktop without the taskbar. A game holds it
  // in its own window, which has that size only when it can be seen, and that ends it anyway.
  public static bool IsDesk(int l, int t, int r, int b) {
    var c = new Rect { L = l, T = t, R = r, B = b }; var s = new Screen(); s.Size = Marshal.SizeOf(typeof(Screen));
    return GetMonitorInfo(MonitorFromRect(ref c, 2), ref s) && s.Work.L == l && s.Work.T == t && s.Work.R == r && s.Work.B == b; }
  public static bool Clipped() { Rect r; GetClipCursor(out r);
    return ((r.R - r.L) < GetSystemMetrics(78) || (r.B - r.T) < GetSystemMetrics(79)) && !IsDesk(r.L, r.T, r.R, r.B); }
}
'@
if ($Close) { "asked $([Eye]::Ask([uint32]$Close))"; exit }
if (-not $Dir) { throw 'give the folder of the game with -Dir' }
if (-not $Log) { $Log = Join-Path $Dir 'watchdog.log' }
# Whoever reads the log can hold it for a moment. A line that can't be written is no reason to stop watching.
function Say($text) {
  $line = "$(Get-Date -Format 'HH:mm:ss.fff') $text"
  foreach ($try in 1..10) { try { Add-Content -Path $Log -Value $line; return } catch { Start-Sleep -Milliseconds 10 } }
}
# The player's own game holds the mouse while it is played; that is theirs, not ours.
function Theirs { $front = Get-Process -Id ([Eye]::Front()) -ErrorAction SilentlyContinue; $front -and $front.ProcessName -match '^(javaw|Minecraft.*)$' }

# Only the game that was started from this folder's arguments, so that each copy of the repository watches its own.
$mine = "@$Dir\java.args"
Set-Content -Path $Log -Value ''
$before = [Eye]::Clipped()
Say "watching $mine as $PID, mouse clipped before: $before"
$end = (Get-Date).AddSeconds($Appear)
$game = $null
while (-not $game) {
  if ((Get-Date) -gt $end) { Say 'no game came'; exit 1 }
  $game = Get-CimInstance Win32_Process -Filter "Name='$Image'" | Where-Object {
    $_.CommandLine -and $_.CommandLine.IndexOf($mine, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.CommandLine.Contains('-Dpsychomode.marrow=true') } | Select-Object -First 1
  if (-not $game) { Start-Sleep -Milliseconds 150 }
}
$id = [uint32]$game.ProcessId
$process = Get-Process -Id $id -ErrorAction SilentlyContinue
if (-not $process) { Say "game $id was gone at once"; exit }
$looks = 0; $hidden = ''
Say "game $id began"
try {
  while (-not $process.HasExited) {
    $looks++
    $shown = [Eye]::Windows($id, $true); $front = [Eye]::Front() -eq $id; $clip = [Eye]::Clipped() -and -not $before -and -not (Theirs)
    # Windows tells that the mouse is held, not by whom, and a screen that changes its size looks the same for a moment.
    # So it has to be held for longer than one look, and the log says what there was to see.
    if ($clip -and -not $shown.Count -and -not $front) {
      $seen = "$([Eye]::Clip()), in front $((Get-Process -Id ([Eye]::Front()) -ErrorAction SilentlyContinue).ProcessName)"
      Start-Sleep -Milliseconds 100
      $clip = [Eye]::Clipped() -and -not (Theirs)
      Say "mouse held at look ${looks}: $seen; 100 ms later: $clip, $([Eye]::Clip())"
    }
    if ($shown.Count -or $front -or $clip) {
      $process.Kill()
      Say "KILLED $id at look ${looks}: visible [$($shown -join '; ')] focus $front mouse held $clip"
      exit 2
    }
    $now = [Eye]::Windows($id, $false) -join '; '
    if ($now -ne $hidden) { $hidden = $now; Say "hidden windows: $now" }
    Start-Sleep -Milliseconds 50
  }
  Say "game $id ended after $looks looks"
} catch {
  # A game that can't be watched does not run.
  Say "KILLED ${id}: watching failed: $_"
  if (-not $process.HasExited) { $process.Kill() }
  exit 3
}
