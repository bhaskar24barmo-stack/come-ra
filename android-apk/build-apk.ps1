$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
$BuildTools = Join-Path $Sdk "build-tools\34.0.0"
$AndroidJar = Join-Path $Sdk "platforms\android-34\android.jar"

$Aapt2 = Join-Path $BuildTools "aapt2.exe"
$D8Jar = Join-Path $BuildTools "lib\d8.jar"
$ZipAlign = Join-Path $BuildTools "zipalign.exe"
$ApkSignerJar = Join-Path $BuildTools "lib\apksigner.jar"

$OutDir = Join-Path $Root "build"
$DistDir = Join-Path $Root "dist"
if (Test-Path $OutDir) { Remove-Item -Recurse -Force $OutDir }
New-Item -ItemType Directory -Force -Path "$OutDir\res", "$OutDir\gen", "$OutDir\classes", "$OutDir\dex", $DistDir | Out-Null

# 1. Compile Android XML resources
Write-Output "[1/6] Compiling resources..."
& $Aapt2 compile --dir (Join-Path $Root "res") -o (Join-Path $OutDir "res\compiled.zip")
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

# 2. Link resources & generate R.java + unaligned APK
Write-Output "[2/6] Linking APK..."
$UnalignedApk = Join-Path $OutDir "app-unaligned.apk"
& $Aapt2 link `
  -I $AndroidJar `
  --manifest (Join-Path $Root "AndroidManifest.xml") `
  --java (Join-Path $OutDir "gen") `
  -o $UnalignedApk `
  (Join-Path $OutDir "res\compiled.zip")
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

# 3. Compile Java sources
Write-Output "[3/6] Compiling Java..."
$JavaFiles = Get-ChildItem -Recurse -Filter "*.java" -Path (Join-Path $Root "src"), (Join-Path $OutDir "gen") | ForEach-Object { $_.FullName }
& javac --release 8 -classpath $AndroidJar -d (Join-Path $OutDir "classes") @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

# 4. Convert .class files to classes.dex directly via d8.jar
Write-Output "[4/6] Building classes.dex..."
$ClassFiles = Get-ChildItem -Recurse -Filter "*.class" -Path (Join-Path $OutDir "classes") | ForEach-Object { $_.FullName }
& java -cp $D8Jar com.android.tools.r8.D8 --min-api 24 --lib $AndroidJar --output (Join-Path $OutDir "dex") @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

# 5. Add classes.dex into the APK zip using JDK jar tool
Write-Output "[5/6] Packaging & aligning APK..."
& jar -uf $UnalignedApk -C (Join-Path $OutDir "dex") classes.dex
if ($LASTEXITCODE -ne 0) { throw "jar update failed" }

$AlignedApk = Join-Path $OutDir "app-aligned.apk"
& $ZipAlign -f -p 4 $UnalignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

# 6. Ensure debug keystore & sign APK
Write-Output "[6/6] Signing APK..."
$Keystore = Join-Path $Root "debug.keystore"
if (!(Test-Path $Keystore)) {
  & keytool -genkeypair -noprompt -keystore $Keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=BARMO,O=COME RA,C=IN"
  if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

$FinalApk = Join-Path $DistDir "come-ra-shooter.apk"
& java -jar $ApkSignerJar sign --ks $Keystore --ks-pass pass:android --ks-key-alias androiddebugkey --key-pass pass:android --out $FinalApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

& java -jar $ApkSignerJar verify $FinalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

Write-Output "APK BUILT & VERIFIED: $FinalApk"
Get-Item $FinalApk | Select-Object FullName, Length
