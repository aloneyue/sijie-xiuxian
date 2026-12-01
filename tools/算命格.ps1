$env:Path = "C:\Users\Administrator\nodejs;" + $env:Path
Set-Location 'D:\mingyue\四界演示版'
foreach ($g in @('', '绝命孤煞', '天纵之资', '天煞孤星')) {
    $env:SJ_MINGE = $g
    $名 = if ($g) { $g } else { '无命格' }
    Write-Output ("== " + $名)
    node tools\战斗回合统计.mjs 2>&1 | Select-String -Pattern '八档平均'
}