param(
  [Parameter(Mandatory = $true)][int]$ProcessId,
  [Parameter(Mandatory = $true)][string]$IconPath
)

# Applies the JEDD icon to the Minecraft window owned by $ProcessId.
# The icon handles are owned by this process, so it stays alive (sleeping)
# until the game exits; that keeps the window/taskbar icon valid.

$ErrorActionPreference = 'SilentlyContinue'

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class JeddGameIcon
{
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")]
    public static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr LoadImage(IntPtr instance, string name, uint type, int cx, int cy, uint flags);
    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    public static List<IntPtr> FindWindows(uint targetProcessId)
    {
        var result = new List<IntPtr>();
        EnumWindows((hWnd, lParam) =>
        {
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            if (pid == targetProcessId && IsWindowVisible(hWnd))
            {
                RECT r;
                GetWindowRect(hWnd, out r);
                if ((r.Right - r.Left) >= 200 && (r.Bottom - r.Top) >= 120) result.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);
        return result;
    }
}
"@

$WM_SETICON = 0x0080
$IMAGE_ICON = 2
$LR_LOADFROMFILE = 0x0010
$ICON_SMALL = [IntPtr]0
$ICON_BIG = [IntPtr]1

# SM_CXSMICON=49, SM_CYSMICON=50, SM_CXICON=11, SM_CYICON=12
$small = [JeddGameIcon]::LoadImage(
  [IntPtr]::Zero, $IconPath, $IMAGE_ICON,
  [JeddGameIcon]::GetSystemMetrics(49), [JeddGameIcon]::GetSystemMetrics(50), $LR_LOADFROMFILE)
$big = [JeddGameIcon]::LoadImage(
  [IntPtr]::Zero, $IconPath, $IMAGE_ICON,
  [JeddGameIcon]::GetSystemMetrics(11), [JeddGameIcon]::GetSystemMetrics(12), $LR_LOADFROMFILE)
if ($small -eq [IntPtr]::Zero -or $big -eq [IntPtr]::Zero) { exit 1 }

$target = [uint32]$ProcessId
$applied = New-Object 'System.Collections.Generic.HashSet[Int64]'

while ($true) {
  if (-not (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)) { break }
  foreach ($h in [JeddGameIcon]::FindWindows($target)) {
    $key = $h.ToInt64()
    if (-not $applied.Contains($key)) {
      [JeddGameIcon]::SendMessage($h, $WM_SETICON, $ICON_SMALL, $small) | Out-Null
      [JeddGameIcon]::SendMessage($h, $WM_SETICON, $ICON_BIG, $big) | Out-Null
      [void]$applied.Add($key)
    }
  }
  Start-Sleep -Milliseconds 500
}
