# Run on a Windows desktop with classic Notepad and Character Map available.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
Add-Type 'using System;using System.Runtime.InteropServices;public class KeyProbe {
 [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32")] public static extern IntPtr SendMessageW(IntPtr h,int m,IntPtr w,IntPtr l);
 [DllImport("user32",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr h,int m,IntPtr w,string l);
 [DllImport("user32",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr h,int m,IntPtr w,System.Text.StringBuilder l);
}'
$exe=(Resolve-Path Native/bin/Release/net8.0-windows/Native.exe).Path
function Read-Field($h,$msg) { [KeyProbe]::SendMessageW($h,$msg,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32() }
function Get-Editor($p,$class) {
  [void]$p.WaitForInputIdle(4000)
  Start-Sleep -Milliseconds 550
  $p.Refresh()
  $root=[Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
  $byClass=New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ClassNameProperty),$class
  $info=$root.FindFirst([Windows.Automation.TreeScope]::Descendants,$byClass).Current
  if(!$info.NativeWindowHandle -or $info.ProcessId -ne $p.Id -or (Read-Field $info.NativeWindowHandle 14)){throw 'Expected an empty disposable editor'}
  return @{handle=[IntPtr]$info.NativeWindowHandle;selector=@{Type=$info.ControlType.Id;Id=$info.AutomationId;Class=$class;Label='';WindowClass=$root.Current.ClassName}}
}
function Send-Shortcut($value) {
  $keys.value=$value
  $keys|ConvertTo-Json -Compress| & $exe Background:Keys --stdin $name
  if($LASTEXITCODE){throw "Shortcut $value failed on $name"}
  [Windows.Forms.Application]::DoEvents()
  if([KeyProbe]::GetForegroundWindow() -ne $focus -or [Windows.Forms.Cursor]::Position -ne $pos -or $form.Tag){throw 'Foreground input changed'}
}
foreach($name in 'notepad','charmap'){
  if(Get-Process $name -ErrorAction SilentlyContinue){throw "Close $name before this test"}
  $second=$null
  $form=New-Object Windows.Forms.Form
  $form.Text='LumaFlow shortcut test'
  $box=New-Object Windows.Forms.TextBox
  $box.Text='foreground'
  $form.Controls.Add($box)
  $box.Add_KeyDown({$form.Tag='unexpected key'})
  $p=Start-Process "$env:windir\System32\$name.exe" -PassThru
  try{
    $class=if($name -eq 'notepad'){'Edit'}else{'RICHEDIT50W'}
    $field=Get-Editor $p $class
    $edit=$field.handle
    $win=(@{app=$name;pid=$p.Id}|ConvertTo-Json -Compress| & $exe Windows|ConvertFrom-Json)[0]
    if(!$win -or $win.handle -ne $p.MainWindowHandle.ToInt64()){throw 'Wrong instance'}
    if($name -eq 'notepad'){
      $second=Start-Process "$env:windir\System32\notepad.exe" -PassThru
      $other=Get-Editor $second 'Edit'
    }
    $form.Show()
    [void]$box.Focus()
    [Windows.Forms.Application]::DoEvents()
    $focus=[KeyProbe]::GetForegroundWindow()
    $pos=[Windows.Forms.Cursor]::Position
    if($focus -ne $form.Handle){throw 'Test form needs foreground focus'}
    $form.Add_Deactivate({$form.Tag='lost focus'})
    [void][KeyProbe]::SendMessageW($edit,12,[IntPtr]::Zero,'LF-test')
    if((Read-Field $edit 14) -ne 7){throw 'Test input failed'}
    $keys=@{window=$win}
    if($name -eq 'charmap'){$keys.selector=$field.selector}
    Send-Shortcut '^a'
    # RichEdit can count the implicit final paragraph mark in a full selection.
    $selection=Read-Field $edit 0xB0
    if($selection -ne (7 -shl 16) -and !($name -eq 'charmap' -and $selection -eq (8 -shl 16))){throw 'Expected all text selected'}
    Send-Shortcut '^{HOME}'
    if((Read-Field $edit 0xB0) -ne 0){throw 'Expected caret at start'}
    $keys.value='^+{F16}'
    try {
      $ErrorActionPreference='Continue'
      $result=$keys|ConvertTo-Json -Compress| & $exe Background:Keys --stdin $name 2>&1
    } finally { $ErrorActionPreference='Stop' }
    if(!$LASTEXITCODE -or "$result" -notmatch 'No unique background command'){throw 'Unsupported shortcut was not rejected'}
    Write-Output "PASS $name Ctrl+A and Ctrl+Home, focus and cursor preserved, test form active = $($focus -eq $form.Handle)"
    if($second){
      Send-Shortcut '{F5}'
      if((Read-Field $edit 14) -le 7){throw 'Notepad did not insert date/time'}
      Send-Shortcut '^z'
      if((Read-Field $edit 14) -ne 7 -or (Read-Field $other.handle 14) -ne 0){throw 'Undo or instance isolation failed'}
      $buf=New-Object Text.StringBuilder 10
      [void][KeyProbe]::SendMessageW($edit,13,[IntPtr]10,$buf)
      if($buf.ToString() -cne 'LF-test'){throw 'Unexpected test content'}
      [void](Read-Field $edit 0xB9)
      Write-Output 'PASS Notepad F5 and Ctrl+Z, second instance untouched'
    }
  }finally{
    $form.Dispose()
    if($second -and !$second.HasExited){[void]$second.CloseMainWindow()}
    if(!$p.HasExited){[void]$p.CloseMainWindow()}
  }
}
