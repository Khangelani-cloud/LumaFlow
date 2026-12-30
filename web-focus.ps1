# Interactive regression test. Use a desktop with no other typing or pointer movement.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type 'using System;using System.Runtime.InteropServices;public class ForegroundWebTest{
[DllImport("user32")]public static extern IntPtr GetForegroundWindow();}'
$dir=New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("LFWeb-"+[Guid]::NewGuid()))
$fixture=Join-Path $dir "LFWeb$PID.exe"
$log=Join-Path $dir "test.log"
$native=(Resolve-Path Native/bin/Release/net8.0-windows/Native.exe).Path
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe "/out:$fixture" TestWindow.cs
$front=Start-Process $fixture -ArgumentList "40 editor `"$log`"" -PassThru
try{
 for($i=0;$i -lt 60 -and !(Test-Path $log);$i++){Start-Sleep -Milliseconds 100}
 $front.Refresh()
 & $native Focus "LFWeb$PID" "LFWeb$PID"
 if($LASTEXITCODE){throw 'Cannot focus test form'}
 $pos=[Windows.Forms.Cursor]::Position
 $process=Start-Process '.\node_modules\electron\dist\electron.exe' -ArgumentList '. --check --live-web' -WindowStyle Hidden -PassThru -RedirectStandardOutput "$dir/out.log" -RedirectStandardError "$dir/err.log"
 $timer=[Diagnostics.Stopwatch]::StartNew()
 $typed=0
 do{
  if([ForegroundWebTest]::GetForegroundWindow() -ne $front.MainWindowHandle){throw 'Foreground focus changed'}
  if([Windows.Forms.Cursor]::Position -ne $pos){throw 'Pointer moved'}
  if($timer.Elapsed.TotalSeconds -gt (2+$typed*3)){
   & $native Text 'x' "LFWeb$PID"
   if($LASTEXITCODE){throw 'Foreground text failed'}
   $typed++
  }
  if($timer.Elapsed.TotalSeconds -gt 150){throw 'Timeout'}
  Start-Sleep -Milliseconds 40
 }while(!$process.HasExited)
 Get-Content "$dir/out.log"
 if($process.ExitCode){Get-Content "$dir/err.log";throw 'Browser test failed'}
 if(!$typed -or (Get-Content $log -Tail 1) -ne ('text '+('x'*$typed))){throw 'Input mismatch'}
 Write-Output "PASS $typed typing checks. Foreground app and pointer stayed in place."
}finally{
 if(!$front.HasExited){[void]$front.CloseMainWindow()}
}
