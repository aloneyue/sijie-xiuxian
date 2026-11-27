﻿﻿# 构建「调试版」APK（带修改器，可与正式版并存）
#
# 用法（在 D:\mingyue\文字修仙 下）：
#   powershell -ExecutionPolicy Bypass -File android\build_apk_debug.ps1
#
# 与正式版的差别只三处：
#   1) 烤入 dist\玄衡界_调试版.html（含 debug.js 与 css/debug.css）
#   2) applicationId 改成 com.xuanheng.jie.debug（可同机并存）
#   3) 应用名改成「玄衡界·调试」，versionName 加 -debug

$ErrorActionPreference = 'Stop'

$Root      = Split-Path -Parent $PSScriptRoot
$Src       = Join-Path $Root 'android'
$Build     = 'D:\android-build\xuanheng-debug'
$Toolchain = 'D:\android-toolchain'
$DebugHtml = Join-Path $Root 'dist\玄衡界_调试版.html'
$Node      = 'C:\Users\Administrator\nodejs\node.exe'
$Gradle    = Join-Path $Toolchain 'gradle-8.9\bin\gradle.bat'
$ApkOut    = Join-Path $Root '玄衡界_调试版.apk'

$env:JAVA_HOME        = Join-Path $Toolchain 'jdk-17.0.2'
$env:ANDROID_HOME     = Join-Path $Toolchain 'sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path             = "$env:JAVA_HOME\bin;$env:Path"

Write-Host '[1/4] 生成调试版单文件'
if (-not (Test-Path $Node)) { throw "找不到 node：$Node" }
& $Node (Join-Path $Root 'tools\build_single.mjs')
& $Node (Join-Path $Root 'tools\build_single.mjs') --debug
if (-not (Test-Path $DebugHtml)) { throw "缺少调试版单文件：$DebugHtml" }

Write-Host '[2/4] 同步工程到 ASCII 路径'
if (Test-Path $Build) { Remove-Item $Build -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Build | Out-Null
robocopy $Src $Build /E /XD .gradle build .idea /XF *.apk /NFL /NDL /NJH /NJS /NP | Out-Null

$MirrorDist = Join-Path (Split-Path -Parent $Build) 'dist'
New-Item -ItemType Directory -Force -Path $MirrorDist | Out-Null
# 注意：build.gradle 里有 syncGameHtml 任务，会在编译时把 ../../dist/玄衡界.html 再拷一遍到 assets。
# 所以镜像目录里的「玄衡界.html」必须是调试版，否则会被官方版覆盖（曾因此白忙一场）。
Copy-Item $DebugHtml (Join-Path $MirrorDist '玄衡界.html') -Force

Write-Host '[3/4] 烤入调试版本体 + 改包名/应用名'
Copy-Item $DebugHtml (Join-Path $Build 'app\src\main\assets\www\index.html') -Force

$gradleFile = Join-Path $Build 'app\build.gradle'
$g = [IO.File]::ReadAllText($gradleFile, [Text.Encoding]::UTF8)
$g = $g -replace 'applicationId\s+"com\.xuanheng\.jie"', 'applicationId "com.xuanheng.jie.debug"'
$g = $g -replace 'versionName\s+"([\d.]+)"', 'versionName "$1-debug"'
# 注意：必须写无 BOM 的 UTF-8，否则 Gradle 会报 Unexpected character
[IO.File]::WriteAllText($gradleFile, $g, (New-Object Text.UTF8Encoding($false)))

$strings = Join-Path $Build 'app\src\main\res\values\strings.xml'
if (Test-Path $strings) {
    $s = [IO.File]::ReadAllText($strings, [Text.Encoding]::UTF8)
    $s = $s -replace '<string name="app_name">[^<]*</string>', '<string name="app_name">玄衡界·调试</string>'
    [IO.File]::WriteAllText($strings, $s, (New-Object Text.UTF8Encoding($false)))
}

Write-Host '[4/4] 编译'
Push-Location $Build
try {
    & $Gradle assembleDebug --no-daemon --console=plain
    if ($LASTEXITCODE -ne 0) { throw "gradle 失败（退出码 $LASTEXITCODE）" }
} finally {
    Pop-Location
}

$apk = Join-Path $Build 'app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path $apk)) { throw "没找到产物：$apk" }
Copy-Item $apk $ApkOut -Force
$mb = [math]::Round((Get-Item $ApkOut).Length / 1MB, 2)
Write-Host ""
Write-Host ("完成：{0}  ({1} MB)" -f $ApkOut, $mb) -ForegroundColor Green
