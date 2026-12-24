param(
    [Parameter(Mandatory=$true)]
    [string]$Version,

    [Parameter(Mandatory=$false)]
    [string]$Notes = "功能优化与体验升级",

    [Parameter(Mandatory=$false)]
    [int]$MinNativeCode = 5,

    [Parameter(Mandatory=$false)]
    [switch]$HotOnly
)

$ErrorActionPreference = "Stop"
$Version = $Version.TrimStart('v', 'V')
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $projectRoot

$env:PATH = "D:\Git\cmd;C:\Program Files\GitHub CLI;$env:PATH"
$toolchain = "C:\Users\LQY\.gemini\antigravity\scratch\.android-toolchain"
if (Test-Path "$toolchain\jdk21") {
    $env:JAVA_HOME = "$toolchain\jdk21"
    $env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
}
if (Test-Path "$toolchain\android-sdk") {
    $env:ANDROID_HOME = "$toolchain\android-sdk"
    $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
}

Write-Output "==> 1. Updating version numbers to v$Version ..."

# Update package.json
$pkgPath = "$projectRoot\package.json"
$pkgContent = Get-Content $pkgPath -Raw -Encoding UTF8
$pkgContent = $pkgContent -replace '"version":\s*"[^"]+"', "`"version`": `"$Version`""
[System.IO.File]::WriteAllText($pkgPath, $pkgContent, (New-Object System.Text.UTF8Encoding($false)))

# Update APP_BUNDLE_VERSION in src/utils/updater.ts
$updaterPath = "$projectRoot\src\utils\updater.ts"
$updaterContent = Get-Content $updaterPath -Raw -Encoding UTF8
$updaterContent = $updaterContent -replace "APP_BUNDLE_VERSION = '[^']+'", "APP_BUNDLE_VERSION = '$Version'"
[System.IO.File]::WriteAllText($updaterPath, $updaterContent, (New-Object System.Text.UTF8Encoding($false)))

# Update versionCode (+1 if building APK) and versionName in android/app/build.gradle
$gradlePath = "$projectRoot\android\app\build.gradle"
$gradleContent = Get-Content $gradlePath -Raw -Encoding UTF8
$codeMatch = [regex]::Match($gradleContent, 'versionCode\s+(\d+)')
$currentCode = if ($codeMatch.Success) { [int]$codeMatch.Groups[1].Value } else { 3 }
$nextCode = if ($HotOnly) { $currentCode } else { $currentCode + 1 }
$gradleContent = $gradleContent -replace 'versionCode\s+\d+', "versionCode $nextCode"
$gradleContent = $gradleContent -replace 'versionName\s+"[^"]+"', "versionName `"$Version`""
[System.IO.File]::WriteAllText($gradlePath, $gradleContent, (New-Object System.Text.UTF8Encoding($false)))

# Update version.json
$todayStr = (Get-Date).ToString("yyyy-MM-dd")
$versionJsonObj = [ordered]@{
    version = $Version
    versionCode = $nextCode
    minNativeCode = $MinNativeCode
    bundleUrl = "https://github.com/Mr-QT/zhouyueji/releases/download/v$Version/web-bundle-v$Version.zip"
    apkUrl = "https://github.com/Mr-QT/zhouyueji/releases/download/v$Version/zhouyueji-v$Version.apk"
    notes = $Notes
    publishedAt = $todayStr
}
$versionJsonStr = $versionJsonObj | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText("$projectRoot\version.json", $versionJsonStr, (New-Object System.Text.UTF8Encoding($false)))

Write-Output "==> 2. Building web bundle..."
npm run build
if ($LASTEXITCODE -ne 0) { throw "Web build failed" }

# Create POSIX-slash normalized web-bundle-v$Version.zip from dist/ (~90KB)
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$bundleZip = "$projectRoot\web-bundle-v$Version.zip"
if (Test-Path $bundleZip) { Remove-Item -Force $bundleZip }
$distRoot = (Resolve-Path "$projectRoot\dist").Path
$fs = [System.IO.File]::Open($bundleZip, [System.IO.FileMode]::Create)
$za = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create)
Get-ChildItem -Path $distRoot -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($distRoot.Length).TrimStart('\', '/').Replace('\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($za, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
}
$za.Dispose()
$fs.Dispose()
$zipSizeKB = [math]::Round((Get-Item $bundleZip).Length / 1024, 1)
Write-Output "Created OTA hot-update bundle: $bundleZip (${zipSizeKB} KB)"

$releaseAssets = @($bundleZip)

if (-not $HotOnly) {
    npx cap copy android
    if ($LASTEXITCODE -ne 0) { throw "Capacitor copy failed" }

    Write-Output "==> 3. Compiling signed Android Release APK (versionCode=$nextCode, versionName=$Version)..."
    Set-Location "$projectRoot\android"
    .\gradlew.bat assembleRelease --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Gradle assembleRelease failed" }
    Set-Location $projectRoot

    $builtApk = "$projectRoot\android\app\build\outputs\apk\release\app-release.apk"
    $asciiApk = "$projectRoot\zhouyueji-v$Version.apk"
    $cnApk = "$projectRoot\周月记_v$Version.apk"
    Copy-Item $builtApk $asciiApk -Force
    Copy-Item $builtApk $cnApk -Force
    $releaseAssets += $asciiApk
}

Write-Output "==> 4. Pushing source & version.json to GitHub..."
git add -A
git commit -m "chore(release): v$Version"
git push origin main

Write-Output "==> 5. Publishing GitHub Release v$Version..."
$fullReleaseNotes = "$Notes`n`n[minNativeCode:$MinNativeCode]"
& gh release create "v$Version" @releaseAssets --repo Mr-QT/zhouyueji --title "周月记 v$Version" --notes $fullReleaseNotes

Remove-Item -Force $bundleZip -ErrorAction SilentlyContinue
Write-Output "==> RELEASE v$Version PUBLISHED! Hot-Update (${zipSizeKB} KB) is live!"
