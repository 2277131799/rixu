param([int]$RixuProcessId)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class VoiceTyping {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
    public static bool Open(int expectedProcess) {
        uint actualProcess;
        GetWindowThreadProcessId(GetForegroundWindow(), out actualProcess);
        if (actualProcess != expectedProcess) return false;
        keybd_event(0x5b, 0x5b, 1, UIntPtr.Zero);
        keybd_event(0x48, 0, 0, UIntPtr.Zero);
        keybd_event(0x48, 0, 2, UIntPtr.Zero);
        keybd_event(0x5b, 0x5b, 3, UIntPtr.Zero);
        return true;
    }
}
'@
if (![VoiceTyping]::Open($RixuProcessId)) { exit 1 }
