param([switch]$InitializeKey)

$ErrorActionPreference = 'Stop'
# npm may pass PowerShell 7 module paths to Windows PowerShell 5.1.
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1"
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$homeDir = Join-Path $env:LOCALAPPDATA 'FoodForge'
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $homeDir 'Sdk' }
$tools = Join-Path $env:ANDROID_HOME 'build-tools\37.0.0'
if ($env:JAVA_HOME) { $env:Path = "$env:JAVA_HOME\bin;$env:Path" }
$signer = Join-Path $tools 'lib\apksigner.jar'
if (!(Test-Path -LiteralPath $signer)) { throw 'Set ANDROID_HOME and install Android Build Tools 37.0.0.' }
$directory = Join-Path $homeDir 'Signing'
$key = Join-Path $directory 'FoodForge.p12'
$secret = Join-Path $directory 'password.dpapi'
$alias = 'foodforge'
if ($InitializeKey) {
    if ((Test-Path -LiteralPath $key) -or (Test-Path -LiteralPath $secret)) {
        throw 'A signing identity already exists. Refusing to replace it.'
    }
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
    $bytes = New-Object byte[] 36
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    try {
        $env:FOODFORGE_SIGNING_PASS = [Convert]::ToBase64String($bytes)
        $env:FOODFORGE_SIGNING_PASS | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $secret -Encoding ASCII
        & keytool -genkeypair -keystore $key -storetype PKCS12 -alias $alias -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=Food Forge' -storepass:env FOODFORGE_SIGNING_PASS -keypass:env FOODFORGE_SIGNING_PASS -noprompt
        if ($LASTEXITCODE) { throw 'Failed to generate the signing key.' }
    } finally { Remove-Item Env:FOODFORGE_SIGNING_PASS -ErrorAction SilentlyContinue }
    Write-Output "Signing identity created in $directory. Back it up before publishing."
    return
}

if (!(Test-Path -LiteralPath $key) -or !(Test-Path -LiteralPath $secret)) {
    throw 'Restore the existing Food Forge signing identity. No new key will be created during a release.'
}
$version = (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid release version.' }
& .\android\gradlew.bat -p android :app:assembleRelease --max-workers=4 --console=plain
if ($LASTEXITCODE) { throw 'Android build failed.' }

$inputApk = 'android\app\build\outputs\apk\release\app-release-unsigned.apk'
$meta = (Get-Content -Raw -LiteralPath 'android\app\build\outputs\apk\release\output-metadata.json' | ConvertFrom-Json)
if ($meta.elements[0].versionName -ne $version -or $meta.applicationId -ne 'ru.foodforge.app') {
    throw 'Version or application ID mismatch. Check package.json and android/app/build.gradle.'
}
New-Item -ItemType Directory -Path 'releases' -Force | Out-Null
$name = "Food-Forge-$version.apk"
$apk = Join-Path 'releases' $name
$pass = Get-Content -LiteralPath $secret | ConvertTo-SecureString
try {
    $env:FOODFORGE_SIGNING_PASS = [System.Net.NetworkCredential]::new('', $pass).Password
    & java -jar $signer sign --ks $key --ks-key-alias $alias --ks-pass env:FOODFORGE_SIGNING_PASS --v4-signing-enabled false --out $apk $inputApk
    if ($LASTEXITCODE) { throw 'Signing failed.' }
} finally { Remove-Item Env:FOODFORGE_SIGNING_PASS -ErrorAction SilentlyContinue }
& java -jar $signer verify --verbose --print-certs $apk
if ($LASTEXITCODE) { throw 'Signature check failed.' }
& "$tools\zipalign.exe" -c -P 16 4 $apk
if ($LASTEXITCODE) { throw 'APK alignment check failed.' }
$hash = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $name" | Set-Content -LiteralPath "$apk.sha256" -Encoding ASCII
Write-Output "Verified $apk ($hash)"
