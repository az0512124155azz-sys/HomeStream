# Run with PowerShell 7 on Windows, JDK 17 and Android SDK 35.
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$sdk=$env:ANDROID_HOME
if(!$sdk){$sdk="$env:LOCALAPPDATA\Android\Sdk"}
$jar="$sdk\platforms\android-35\android.jar"
if(!(Test-Path $jar)){$jar="$sdk\platforms\android-35-2\android.jar"}
$b="$sdk\build-tools\35.0.0"
function Invoke-BuildStep {
 $tool,$arguments=$args
 & $tool @arguments
 if($LASTEXITCODE){throw "Build step failed $tool"}
}
$out=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path "$out\classes","$out\dex" | Out-Null
Invoke-BuildStep javac -encoding UTF-8 -source 8 -target 8 -classpath $jar -d "$out\classes" Pocket.java
Invoke-BuildStep jar cf "$out\app.jar" -C "$out\classes" .
Invoke-BuildStep "$b\d8.bat" --lib $jar --min-api 26 --output "$out\dex" "$out\app.jar"
Invoke-BuildStep "$b\aapt.exe" package -f -M AndroidManifest.xml -I $jar -F "$out\raw.apk"
Invoke-BuildStep jar uf "$out\raw.apk" -C "$out\dex" classes.dex
Invoke-BuildStep "$b\zipalign.exe" -f 4 "$out\raw.apk" "$out\aligned.apk"
$keys=Join-Path $env:LOCALAPPDATA 'HomePocket-Signing'
New-Item -Type Directory -Force -Path $keys|Out-Null
if(!(Test-Path "$keys\signing.p12")){
 if(Test-Path "$keys\key.txt"){throw 'Restore the missing keystore first'}
 [IO.File]::WriteAllText("$keys\key.txt",[guid]::NewGuid().ToString('N'))
 Invoke-BuildStep keytool -genkeypair -alias pocket -keyalg RSA -keysize 3072 -keystore "$keys\signing.p12" "-storepass:file" "$keys\key.txt" -validity 9000 -dname "CN=Home Pocket"
}
Invoke-BuildStep "$b\apksigner.bat" sign --ks "$keys\signing.p12" --ks-pass "file:$keys\key.txt" --out ..\HomePocket.apk "$out\aligned.apk"
Invoke-BuildStep "$b\apksigner.bat" verify --verbose ..\HomePocket.apk

