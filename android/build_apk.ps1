# 一键构建「四界」APK
# 用法（在 D:\mingyue\四界演示版 下）：
#   powershell -ExecutionPolicy Bypass -File android\build_apk.ps1
#
# 和玄衡界同样的绕路原因：AGP 拒绝含中文的项目路径，
# 所以先把工程复制到 D:\android-build\sijie 再编译。

$ErrorActionPreference = 'Stop'

$Root      = Split-Path -Parent $PSScriptRoot          # D:\mingyue\四界演示版
$Src       = Join-Path $Root 'android'
$Build     = 'D:\android-build\sijie'
$Toolchain = 'D:\android-toolchain'
$DistHtml  = Join-Path $Root 'dist\四界.html'
$Node      = 'C:\Users\Administrator\nodejs\node.exe'
$Gradle    = Join-Path $Toolchain 'gradle-8.9\bin\gradle.bat'
$ApkOut    = Join-Path $Root '四界.apk'

$env:JAVA_HOME        = Join-Path $Toolchain 'jdk-17.0.2'
$env:ANDROID_HOME     = Join-Path $Toolchain 'sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path             = "$env:JAVA_HOME\bin;$env:Path"

Write-Host '[1/4] 生成单文件'
if (-not (Test-Path $Node)) { throw "找不到 node：$Node" }
& $Node (Join-Path $Root 'tools\打包单文件.mjs')
if (-not (Test-Path $DistHtml)) { throw "缺少单文件：$DistHtml" }

Write-Host '[2/4] 同步工程到 ASCII 路径'
if (Test-Path $Build) { Remove-Item $Build -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Build | Out-Null
robocopy $Src $Build /E /XD .gradle build .idea /XF *.apk /NFL /NDL /NJH /NJS /NP | Out-Null

# build.gradle 的 syncGameHtml 按 projectDir 相对找 ../../dist/四界.html
$MirrorDist = Join-Path (Split-Path -Parent $Build) 'dist'
New-Item -ItemType Directory -Force -Path $MirrorDist | Out-Null
Copy-Item $DistHtml (Join-Path $MirrorDist '四界.html') -Force

Write-Host '[3/4] 烤入游戏本体'
Copy-Item $DistHtml (Join-Path $Build 'app\src\main\assets\www\index.html') -Force
$html = Get-Content (Join-Path $Build 'app\src\main\assets\www\index.html') -Raw -Encoding UTF8
if ($html -match 'src="js/|href="css/') { throw '单文件里还残留外链，先修 tools\打包单文件.mjs' }
Write-Host ("      assets = {0:N1} KB" -f ((Get-Item (Join-Path $Build 'app\src\main\assets\www\index.html')).Length / 1KB))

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
