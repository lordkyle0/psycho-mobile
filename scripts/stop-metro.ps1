# Arrete tous les serveurs Metro, quel que soit le projet, avant d'en lancer un nouveau.
# Ne vise que les processus node "react-native start" ou "metro serve" : Docker et les bases restent intacts.
$metro = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
  $_.CommandLine -match 'react-native.*cli\.js"?\s+start\b' -or
  $_.CommandLine -match 'metro(\.js)?"?\s+(serve|start)\b'
}

foreach ($process in $metro) {
  Write-Host "Arret de Metro (PID $($process.ProcessId))" -ForegroundColor Yellow
  Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
}
