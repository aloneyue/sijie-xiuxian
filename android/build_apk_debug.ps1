# 打包「四界」调试版 APK
# 与正式版的差异：applicationId 加 .debug、versionName 加 -debug、assets 用调试版单文件（调试模式=true）
$ErrorActionPreference = 'Stop'

$Root      = 'D:\mingyue\四界演示版'
$Src       = Join-Path $Root 'android'
$Build     = 'D:\android-build-debug\sijie'
$Toolchain = 'D:\android-toolchain'
$DebugHtml = Join-Path $Root 'dist\四界_调试版.html'
$Gradle    = Join-Path $Toolchain 'gradle-8.9\bin\gradle.bat'
$ApkOut    = Join-Path $Root '四界_调试版.apk'

$env:JAVA_HOME        = Join-Path $Toolchain 'jdk-17.0.2'
$env:ANDROID_HOME     = Join-Path $Toolchain 'sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path             = "$env:JAVA_HOME\bin;$env:Path"

if (-not (Test-Path $DebugHtml)) { throw "缺少调试版单文件：$DebugHtml" }

Write-Host '[1/4] 同步工程到 ASCII 路径'
if (Test-Path $Build) { Remove-Item $Build -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Build | Out-Null
robocopy $Src $Build /E /XD .gradle build .idea /XF *.apk /NFL /NDL /NJH /NJS /NP | Out-Null

Write-Host '[2/4] 改包名与版本号'
$g = Join-Path $Build 'app\build.gradle'
$t = [IO.File]::ReadAllText($g, [Text.Encoding]::UTF8)
$t = $t.Replace('applicationId "com.sijie.demo"', 'applicationId "com.sijie.demo.debug"')
$t = [regex]::Replace($t, 'versionName\s+"[^"]*"', 'versionName "' + ((Select-String -InputObject $t -Pattern 'versionName\s+"([^"]*)"').Matches[0].Groups[1].Value) + '-debug"')
[IO.File]::WriteAllText($g, $t, (New-Object Text.UTF8Encoding($false)))

Write-Host '[3/4] 烤入调试版单文件'
New-Item -ItemType Directory -Force -Path (Join-Path $Build 'app\src\main\assets\www') | Out-Null
Copy-Item $DebugHtml (Join-Path $Build 'app\src\main\assets\www\index.html') -Force
# build.gradle 的 syncGameHtml 在 preBuild 时会把 <projectDir>/../../dist/四界.html 拷到 assets，
# 所以镜像目录里必须放调试版，否则会被正式版覆盖（踩过的坑）
$MirrorDist = Join-Path (Split-Path -Parent $Build) 'dist'
New-Item -ItemType Directory -Force -Path $MirrorDist | Out-Null
Copy-Item $DebugHtml (Join-Path $MirrorDist '四界.html') -Force

Write-Host '[4/4] 编译'
Push-Location $Build
try {
    & $Gradle assembleDebug --no-daemon --console=plain
    if ($LASTEXITCODE -ne 0) { throw "gradle 失败（退出码 $LASTEXITCODE）" }
} finally { Pop-Location }

$apk = Join-Path $Build 'app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path $apk)) { throw "没找到产物：$apk" }
Copy-Item $apk $ApkOut -Force
Write-Host ("完成：{0}  ({1:N0} KB)" -f $ApkOut, ((Get-Item $ApkOut).Length / 1KB)) -ForegroundColor Green
