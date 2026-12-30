$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase,System.Windows.Forms
Add-Type 'using System;using System.Runtime.InteropServices; public class LayoutTest {
 [DllImport("user32")] public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int height,bool paint);
 [DllImport("user32")] public static extern bool SetProcessDPIAware();}'
[void][LayoutTest]::SetProcessDPIAware()
$exe=(Resolve-Path Native/bin/Release/net8.0-windows/Native.exe).Path
function Invoke-TestAction($op,$value,$target){
 ($value | ConvertTo-Json -Compress -Depth 6) | & $exe $op --stdin $target
 if($LASTEXITCODE -ne 0){throw "$op failed"}
}
foreach($name in 'notepad','charmap'){
 if(Get-Process -Name $name -ErrorAction SilentlyContinue){throw "Already open: $name"}
 $proc=Start-Process "$env:windir\System32\$name.exe" -PassThru
 $r=$null
 try {
 [void]$proc.WaitForInputIdle(4000)
 Start-Sleep -Milliseconds 700
 $proc.Refresh()
 $h=$proc.MainWindowHandle
 if(!$h){throw "No test window"}
 $initial=[Windows.Automation.AutomationElement]::FromHandle($h).Current.BoundingRectangle
 $width=if($name -eq 'notepad'){490}else{$initial.Width}
 $height=if($name -eq 'notepad'){340}else{$initial.Height}
 [void][LayoutTest]::MoveWindow($h,30,70,$width,$height,$true)
 Invoke-TestAction Focus $name $name
 $root=[Windows.Automation.AutomationElement]::FromHandle($h)
 $class=if($name -eq 'notepad'){'Edit'}else{'RICHEDIT50W'}
 $condition=New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ClassNameProperty),$class
 $control=$root.FindFirst([Windows.Automation.TreeScope]::Descendants,$condition)
 if(!$control){$root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition) | ForEach-Object {$_.Current.ClassName+" "+$_.Current.AutomationId+" "+$_.Current.ControlType.ProgrammaticName};throw "No expected control in $name"}
 $box=$control.Current.BoundingRectangle
 $x=[int]($box.Left+$box.Width*0.4)
 $y=[int]($box.Top+$box.Height*0.5)
 $r=New-Object Diagnostics.Process
 $r.StartInfo.FileName=$exe
 $r.StartInfo.Arguments="record $PID"
 $r.StartInfo.UseShellExecute=$false
 $r.StartInfo.CreateNoWindow=$true
 $r.StartInfo.RedirectStandardOutput=$true
 $r.StartInfo.RedirectStandardInput=$true
 [void]$r.Start()
 Start-Sleep -Milliseconds 600
 Invoke-TestAction Click "$x,$y,left" $name
 $r.StandardInput.Close()
 $read=$r.StandardOutput.ReadLineAsync()
 if(!$read.Wait(4000)){throw 'Recorder timed out'}
 $ev=$read.Result | ConvertFrom-Json
 if(!$r.WaitForExit(2000)){throw 'Recorder failed to stop'}
 if(!$ev.selector -or $ev.app -ne $name -or $ev.type -ne 'Click'){throw "Missing selector for $name"}
 Write-Output "$name $($ev.selector.Class) ID $($ev.selector.Id) at $x,$y"
 if($name -eq 'notepad'){$width=660;$height=450}
 [void][LayoutTest]::MoveWindow($h,540,160,$width,$height,$true)
 Start-Sleep -Milliseconds 400
 $after=$control.Current.BoundingRectangle
 if($name -eq 'notepad' -and $after.Width -eq $box.Width){throw 'No resize'}
 Invoke-TestAction Click $ev $name
 Start-Sleep -Milliseconds 200
 $pos=[Windows.Forms.Cursor]::Position
 if(!$after.Contains($pos.X,$pos.Y) -or $pos.X -eq $x){throw "Wrong destination $pos"}
 if(!$control.Current.HasKeyboardFocus){throw 'Editor not focused'}
 $ev.selector.Id='LF-absent-id'
 $ev.value="$($pos.X),$($pos.Y),left"
 $ErrorActionPreference='Continue'
 $errorMessage=($ev | ConvertTo-Json -Depth 6 -Compress) | & $exe Click --stdin $name 2>&1
 $ErrorActionPreference='Stop'
 if(!$LASTEXITCODE -or "$errorMessage" -notmatch 'Recorded control not found'){throw 'Missing selector was not rejected'}
 Write-Output "PASS missing selector rejected"
 Write-Output "PASS $name $pos width $($box.Width) -> $($after.Width)"
 } finally {
 if($r -and !$r.HasExited){$r.Kill()}
 if(!$proc.HasExited){[void]$proc.CloseMainWindow()}
 }
}
