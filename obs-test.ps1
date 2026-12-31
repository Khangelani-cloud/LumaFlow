# Requires a disposable English portable OBS with two blank scenes in Studio Mode.
param(
  [Parameter(Mandatory)][int]$ObsPid,
  [int]$Port = 4455,
  [SecureString]$Password = (Read-Host 'Disposable OBS WebSocket password' -AsSecureString)
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$exe = (Resolve-Path Native/bin/Release/net8.0-windows/Native.exe).Path
$windows = @((@{app='obs64';pid=$ObsPid} | ConvertTo-Json -Compress | & $exe Windows | ConvertFrom-Json) |
  Where-Object { $_.title -like '*Portable Mode*' })
if ($windows.Count -ne 1 -or $windows[0].minimized) { throw 'Expected one restored portable OBS window' }
$win = $windows[0]
$root = [Windows.Automation.AutomationElement]::FromHandle([IntPtr]$win.handle)
function Read-Scenes {
  $labels = $root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition) |
    ForEach-Object { $_.Current.Name }
  $program = @($labels -like 'Program: *')
  $preview = @($labels -like 'Preview: *')
  if ($program.Count -ne 1 -or $preview.Count -ne 1 -or $program[0] -eq 'Program: ' -or
      $program[0].Substring(9) -eq $preview[0].Substring(9)) { throw 'Expected two different scenes' }
  return @{program=$program[0].Substring(9);preview=$preview[0].Substring(9)}
}
$request = @{
  value='Invoke'; window=$win
  selector=@{Type=50000;Class='QPushButton';Label='Transition';WindowClass='OBSBasic';Action='Invoke'
    Id='OBSApp.OBSBasic.centralwidget.canvasEditor.QWidget.QPushButton'}
}
$form = New-Object Windows.Forms.Form
$form.Text = 'LumaFlow foreground typing test'
$box = New-Object Windows.Forms.TextBox
$form.Controls.Add($box)
$form.Show()
$form.Activate()
[void]$box.Focus()
$form.Add_Deactivate({ $form.Tag = 'lost focus' })
try {
  $initial = Read-Scenes
  $cursor = [Windows.Forms.Cursor]::Position
  foreach ($mode in 'missing','incorrect','valid','valid') {
    if ($mode -eq 'incorrect') { $request.obs = @{port=$Port;password='intentionally-invalid'} }
    if ($mode -eq 'valid') { $request.obs = @{port=$Port;password=[Net.NetworkCredential]::new('', $Password).Password} }
    $child = New-Object Diagnostics.Process
    $child.StartInfo.FileName = $exe
    $child.StartInfo.Arguments = 'Background:Click --stdin obs64'
    $child.StartInfo.UseShellExecute = $false
    $child.StartInfo.CreateNoWindow = $true
    $child.StartInfo.RedirectStandardInput = $true
    $child.StartInfo.RedirectStandardError = $true
    [void]$child.Start()
    $child.StandardInput.WriteLine(($request | ConvertTo-Json -Compress))
    $child.StandardInput.Close()
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $box.Clear()
    $typed = 0
    while (!$child.HasExited -or $clock.ElapsedMilliseconds -lt 950) {
      [Windows.Forms.Application]::DoEvents()
      if (!$box.Focused -or $form.Tag) { throw 'Lost keyboard focus' }
      if ($clock.ElapsedMilliseconds -gt 7500) { throw 'Timed out' }
      [Windows.Forms.SendKeys]::SendWait('x')
      $typed++
      Start-Sleep -Milliseconds 25
    }
    if ($box.Text.Length -ne $typed) { throw 'Typing interrupted' }
    if ([Windows.Forms.Cursor]::Position -ne $cursor) { throw 'Pointer moved' }
    $after = Read-Scenes
    if ($mode -eq 'valid') {
      if ($child.ExitCode -ne 0) { throw $child.StandardError.ReadToEnd() }
      if ($after.program -ne $initial.preview) { throw 'Program did not switch to preview' }
    } elseif ($child.ExitCode -eq 0 -or $after.program -ne $initial.program) { throw 'Unexpected transition' }
    $initial = $after
    $child.Dispose()
    Write-Output "PASS $mode connection, expected scene, focus, typing and pointer preserved"
  }
} finally { $form.Dispose() }
