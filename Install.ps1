#requires -RunAsAdministrator
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$name='HomeStream-7417'
if(Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue){throw 'Task already exists. Follow the update instructions in README.md.'}
$node=(Get-Command node.exe).Source
if([int](& $node -p 'parseInt(process.versions.node)') -lt 24){throw 'Install Node.js 24 first'}
if(!(Test-Path node_modules\pm2\bin\pm2-runtime)){throw 'Run npm ci as a standard user first'}
if(!(Test-Path .env)){Copy-Item .env.example .env}
$action=New-ScheduledTaskAction -Execute $node -Argument 'run.cjs' -WorkingDirectory $PSScriptRoot
$principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType S4U -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Settings $settings -Principal $principal -Trigger (New-ScheduledTaskTrigger -AtStartup) | Out-Null
Start-ScheduledTask -TaskName $name
for($i=0;$i -lt 30;$i++){
 Start-Sleep 1
 try {
  $key=(Get-Content access.key -Raw).Trim()
  $manifest=Invoke-RestMethod "http://127.0.0.1:7417/$key/manifest.json" -TimeoutSec 2
  if($manifest.id -eq 'local.stream.lan'){Write-Host 'Ready. Open Stremio.txt privately.';return}
 }catch{}
}
throw 'Check Task Scheduler and .pm2 logs. This check assumes the default bind address and port.'
