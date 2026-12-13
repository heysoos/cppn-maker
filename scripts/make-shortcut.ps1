# Creates a "CPPN Maker" shortcut that opens the app without a console window.
#   scripts\make-shortcut.ps1            -> in this folder
#   scripts\make-shortcut.ps1 -Desktop   -> on the Desktop
#   scripts\make-shortcut.ps1 -StartMenu -> in the Start menu
param([switch]$Desktop, [switch]$StartMenu)

$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root ".venv\Scripts\cppn-maker-app.exe"
if (-not (Test-Path $exe)) {
    Write-Error "$exe is missing. Run:  .venv\Scripts\python -m pip install -e ."
    exit 1
}

$folders = @()
if ($Desktop) { $folders += [Environment]::GetFolderPath("Desktop") }
if ($StartMenu) { $folders += [Environment]::GetFolderPath("Programs") }
if ($folders.Count -eq 0) { $folders += $root }

$shell = New-Object -ComObject WScript.Shell
foreach ($folder in $folders) {
    $link = $shell.CreateShortcut((Join-Path $folder "CPPN Maker.lnk"))
    $link.TargetPath = $exe
    $link.WorkingDirectory = $root
    $link.IconLocation = (Join-Path $root "src\cppn_maker\app\cppn-maker.ico")
    $link.Description = "Layered CPPN art"
    $link.Save()
    Write-Output "Created $(Join-Path $folder 'CPPN Maker.lnk')"
}
