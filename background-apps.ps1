# Run on an interactive desktop with classic Notepad and Character Map closed.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase,System.Windows.Forms
Add-Type 'using System;using System.Runtime.InteropServices; public class BackgroundTest {
 [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr h,int m,IntPtr w,System.Text.StringBuilder b);
 [DllImport("user32",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr h,int m,IntPtr w,IntPtr l);
}'
$exe=(Resolve-Path Native/bin/Release/net8.0-windows/Native.exe).Path
$folder=New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("LFBackground"+$PID+"_"+[Guid]::NewGuid().ToString('N')))
$fixture=Join-Path $folder "LFWork$PID.exe"
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe "/out:$fixture" TestWindow.cs
try{
 foreach($name in 'notepad','charmap'){
  if(Get-Process -Name $name -ErrorAction SilentlyContinue){throw "Already open: $name"}
  $p=Start-Process "$env:windir\System32\$name.exe" -PassThru
  try{
   [void]$p.WaitForInputIdle(4000)
   Start-Sleep -Milliseconds 650
   $p.Refresh()
   $root=[Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
   $class=if($name -eq 'notepad'){'Edit'}else{'RICHEDIT50W'}
   $condition=New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ClassNameProperty),$class
   $control=$root.FindFirst([Windows.Automation.TreeScope]::Descendants,$condition)
   $info=$control.Current
   $edit=[IntPtr]$info.NativeWindowHandle
   if(!$edit -or [BackgroundTest]::SendMessageW($edit,14,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32() -ne 0){throw 'Expected empty test control'}
   if($name -eq 'charmap'){
    $byId=New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::AutomationIdProperty),'119'
    $advanced=$root.FindFirst([Windows.Automation.TreeScope]::Descendants,$byId).Current
    $button=[IntPtr]$advanced.NativeWindowHandle
    $state=[BackgroundTest]::SendMessageW($button,0xF0,[IntPtr]::Zero,[IntPtr]::Zero)
   }
   $bounds=$info.BoundingRectangle
   $x=[int]($bounds.Left+$bounds.Width/2)
   $y=[int]($bounds.Top+$bounds.Height/2)
   & $exe Focus $name $name
   if($LASTEXITCODE){throw 'Cannot focus fixture'}
   $r=New-Object Diagnostics.Process
   $r.StartInfo.FileName=$exe
   $r.StartInfo.Arguments="record $PID"
   $r.StartInfo.UseShellExecute=$false
   $r.StartInfo.CreateNoWindow=$true
   $r.StartInfo.RedirectStandardOutput=$true
   $r.StartInfo.RedirectStandardInput=$true
   [void]$r.Start()
   try{
    Start-Sleep -Milliseconds 450
    & $exe Click "$x,$y,left" $name
    if($name -eq 'charmap'){
     $bx=[int]($advanced.BoundingRectangle.Left+8)
     $by=[int]($advanced.BoundingRectangle.Top+10)
     & $exe Click "$bx,$by,left" $name
    }
    $r.StandardInput.Close()
    if(!$r.WaitForExit(3000)){throw 'Recorder timed out'}
    $request=$r.StandardOutput.ReadLine()|ConvertFrom-Json
    if(!$request.selector -or $request.app -ne $name){throw 'Control not captured'}
    $request.value='LF-test'
    if($name -eq 'charmap'){
     $toggle=$r.StandardOutput.ReadLine()|ConvertFrom-Json
     if($toggle.selector.Id -ne '119' -or [BackgroundTest]::SendMessageW($button,0xF0,[IntPtr]::Zero,[IntPtr]::Zero) -eq $state){throw 'Checkbox was not toggled during recording'}
    }
   }finally{if(!$r.HasExited){$r.Kill()}}
   $log=Join-Path $folder "$name.log"
   $front=Start-Process $fixture -ArgumentList "30 editor `"$log`"" -PassThru
   [void]$front.WaitForInputIdle(3000)
   for($i=0;$i -lt 60 -and !(Test-Path $log);$i++){Start-Sleep -Milliseconds 100}
   $front.Refresh()
   & $exe Focus "LFWork$PID" "LFWork$PID"
   if([BackgroundTest]::GetForegroundWindow() -ne $front.MainWindowHandle){throw 'Could not activate test form'}
   $typed=$false
   $pos=[Windows.Forms.Cursor]::Position
   $child=New-Object Diagnostics.Process
   $child.StartInfo.FileName=$exe
   $child.StartInfo.Arguments="Background:Text --stdin $name"
   $child.StartInfo.UseShellExecute=$false
   $child.StartInfo.CreateNoWindow=$true
   $child.StartInfo.RedirectStandardInput=$true
   [void]$child.Start()
   $child.StandardInput.WriteLine(($request | ConvertTo-Json -Compress))
   $child.StandardInput.Close()
   $watch=[Diagnostics.Stopwatch]::StartNew()
   do{
    [Windows.Forms.Application]::DoEvents()
    if([BackgroundTest]::GetForegroundWindow() -ne $front.MainWindowHandle){throw "Foreground focus changed $([BackgroundTest]::GetForegroundWindow())  $($watch.ElapsedMilliseconds)"}
    if([Windows.Forms.Cursor]::Position -ne $pos){throw 'Pointer moved'}
    if(!$typed){& $exe Text foreground "LFWork$PID"; $typed=$true}
    if($watch.ElapsedMilliseconds -gt 9000){throw 'Timed out'}
    Start-Sleep -Milliseconds 10
   }while(!$child.HasExited)
   if($child.ExitCode -or !(Select-String -Path $log -Pattern 'text foreground' -Quiet)){throw "Background run failed on $name"}
   $buffer=New-Object Text.StringBuilder 50
   [void][BackgroundTest]::SendMessageW($edit,13,[IntPtr]50,$buffer)
   if($buffer.ToString() -ne 'LF-test'){throw "Unexpected test text in $name"}
   if($name -eq 'charmap'){
    ($toggle | ConvertTo-Json -Compress) | & $exe Background:Click --stdin $name
    Start-Sleep -Milliseconds 200
    if($LASTEXITCODE -or [BackgroundTest]::SendMessageW($button,0xF0,[IntPtr]::Zero,[IntPtr]::Zero) -ne $state){throw "Background toggle failed"}
    Write-Output 'PASS Character Map checkbox restored in background'
   }
   if([BackgroundTest]::GetForegroundWindow() -ne $front.MainWindowHandle -or [Windows.Forms.Cursor]::Position -ne $pos){throw "Input was disturbed: $pos -> $([Windows.Forms.Cursor]::Position), focus $($front.MainWindowHandle) -> $([BackgroundTest]::GetForegroundWindow())"}
   Write-Output "PASS $name background text, concurrent typing, foreground focus and cursor unchanged"
   if($name -eq 'notepad'){
    $request.value=("line`r`n"*150)
    ($request|ConvertTo-Json -Compress)| & $exe Background:Text --stdin $name
    if($LASTEXITCODE){throw "Could not populate scroll test"}
    $line=[BackgroundTest]::SendMessageW($edit,0xCE,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32()
    $request.value=if($line -eq 0){'0,0,-360,vertical'}else{'0,0,360,vertical'}
    ($request|ConvertTo-Json -Compress)| & $exe Background:Scroll --stdin $name
    if($LASTEXITCODE -or $line -eq [BackgroundTest]::SendMessageW($edit,0xCE,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32()){throw "Notepad did not scroll"}
    if([BackgroundTest]::GetForegroundWindow() -ne $front.MainWindowHandle -or [Windows.Forms.Cursor]::Position -ne $pos){throw 'Scroll changed focus or pointer'}
    Write-Output 'PASS Notepad background scroll'
    # Only close the disposable document automatically when it still contains exactly our test data.
    $testContent=New-Object Text.StringBuilder 3000
    [void][BackgroundTest]::SendMessageW($edit,13,[IntPtr]3000,$testContent)
    if($testContent.ToString() -eq ('LF-test'+("line`r`n"*150))){
      [void][BackgroundTest]::SendMessageW($edit,0xB9,[IntPtr]::Zero,[IntPtr]::Zero)
    }else{throw 'Test document changed; leaving it for review.'}

   }
  }finally{
   if($front -and !$front.HasExited){[void]$front.CloseMainWindow();[void]$front.WaitForExit(1500)}
   if(!$p.HasExited){[void]$p.CloseMainWindow()}
  }
 }
}finally{if($front -and !$front.HasExited){[void]$front.CloseMainWindow()}}
