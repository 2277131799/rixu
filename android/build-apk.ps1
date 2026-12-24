param(
  [string]$Toolchain = (Join-Path $PSScriptRoot '../dist/.android-toolchain'),
  [string]$Jdk,
  [string]$NodeRuntime
)
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$sdk = (Resolve-Path -LiteralPath $Toolchain).Path
$out = Join-Path $source 'dist'
$work = Join-Path $out ('android-build-' + [Guid]::NewGuid().ToString('N'))

function Checked {
  $program = $args[0]
  $arguments = $args[1..($args.Count - 1)]
  & $program @arguments
  if ($LASTEXITCODE) { throw "$(Split-Path -Leaf $program) failed with status $LASTEXITCODE" }
}

function Tool($directory, $name) {
  $match = Get-ChildItem -LiteralPath $directory -Recurse -File -Filter $name | Select-Object -First 1
  if (!$match) { throw "Missing $name under $directory" }
  $match.FullName
}

$java = if ($Jdk) { (Resolve-Path -LiteralPath (Join-Path $Jdk 'bin/java.exe')).Path } else { Tool (Join-Path $sdk 'jdk') 'java.exe' }
$javac = Join-Path (Split-Path $java -Parent) 'javac.exe'
$keytool = Join-Path (Split-Path $java -Parent) 'keytool.exe'
$aapt = Tool (Join-Path $sdk 'build-tools') 'aapt2.exe'
$tools = Split-Path $aapt -Parent
$androidJar = Tool (Join-Path $sdk 'platforms') 'android.jar'
$nativeTools = Join-Path $sdk 'android-ndk-r28c/toolchains/llvm/prebuilt/windows-x86_64'
$clang = Join-Path $nativeTools 'bin/clang++.exe'
$elf = Join-Path $nativeTools 'bin/llvm-readelf.exe'
$mobile = if ($NodeRuntime) { (Resolve-Path -LiteralPath $NodeRuntime).Path } else { Join-Path $sdk 'mobile' }
$nodeInclude = Split-Path (Tool $mobile 'node.h') -Parent

New-Item -ItemType Directory -Force -Path $work, "$work/classes", "$work/dex", "$work/assets", "$work/workbench" | Out-Null
Push-Location -LiteralPath $source
try {
  Copy-Item -LiteralPath start.mjs,package.json -Destination "$work/workbench"
  foreach ($directory in @('lib','public')) {
    Copy-Item -LiteralPath $directory -Destination "$work/workbench" -Recurse
  }
  New-Item -ItemType Directory -Force -Path "$work/workbench/supabase" | Out-Null
  Copy-Item -LiteralPath 'supabase/project.json' -Destination "$work/workbench/supabase"
  $prefix = Join-Path $source 'node_modules'
  $physicalPrefix = node -p "require('node:fs').realpathSync('node_modules')"
  $dependencies = @(npm ls --all --omit=dev --parseable)
  if ($LASTEXITCODE) { throw 'Unable to list production npm dependencies; run npm ci.' }
  foreach ($dependency in $dependencies) {
    $parent = @($prefix, $physicalPrefix) | Where-Object { $dependency.StartsWith($_ + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) } | Select-Object -First 1
    if (!$parent) { continue }
    $relative = [IO.Path]::GetRelativePath($parent, $dependency)
    $target = Join-Path "$work/workbench/node_modules" $relative
    if (Test-Path -LiteralPath $target) { continue }
    New-Item -ItemType Directory -Force -Path (Split-Path $target -Parent) | Out-Null
    Copy-Item -LiteralPath $dependency -Destination $target -Recurse
  }
  if (!(Test-Path -LiteralPath "$work/workbench/node_modules/read-excel-file/package.json")) { throw 'Missing workbook parser in Android app assets.' }
  [IO.Compression.ZipFile]::CreateFromDirectory("$work/workbench", "$work/assets/workbench.zip")
  $resources = "$work/resources.zip"
  $rawApk = "$work/unaligned.apk"
  Checked $aapt compile --dir (Join-Path $PSScriptRoot 'res') -o $resources
  Checked $aapt link -I $androidJar --manifest (Join-Path $PSScriptRoot 'AndroidManifest.xml') -A "$work/assets" -o $rawApk $resources
  $sources = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'src') -Recurse -File -Filter '*.java' | ForEach-Object FullName)
  Checked $javac -encoding UTF-8 -source 8 -target 8 -classpath $androidJar -d "$work/classes" @sources
  $classes = @(Get-ChildItem -LiteralPath "$work/classes" -Recurse -File -Filter '*.class' | ForEach-Object FullName)
  Checked $java -cp (Join-Path $tools 'lib/d8.jar') com.android.tools.r8.D8 --lib $androidJar --min-api 26 --output "$work/dex" @classes

  $targets = @{'arm64-v8a'='aarch64-linux-android26';'x86_64'='x86_64-linux-android26'}
  $libraries = [ordered]@{}
  foreach ($abi in @('arm64-v8a','x86_64')) {
    $pattern = '[\\/]' + [regex]::Escape($abi) + '[\\/]'
    $nodeLibrary = Get-ChildItem -LiteralPath $mobile -Recurse -File -Filter 'libnode.so' | Where-Object FullName -match $pattern | Select-Object -First 1
    if (!$nodeLibrary) { throw "Node Mobile is missing $abi" }
    $directory = $nodeLibrary.DirectoryName
    $bridge = "$work/librixu-$abi.so"
    Checked $clang "--target=$($targets[$abi])" -std=c++17 -shared -fPIC '-Wl,-z,max-page-size=16384' -static-libstdc++ "-I$nodeInclude" "-L$directory" (Join-Path $PSScriptRoot 'native/runtime.cpp') -lnode -o $bridge
    $libraries["lib/$abi/libnode.so"] = $nodeLibrary.FullName
    $libraries["lib/$abi/librixu.so"] = $bridge
    $needed = & $elf -d $nodeLibrary.FullName
    if ($LASTEXITCODE) { throw 'Unable to inspect Android runtime dependencies' }
    if ($needed -match 'libc\+\+_shared\.so') {
      $cpp = Join-Path $directory 'libc++_shared.so'
      if (!(Test-Path -LiteralPath $cpp)) {
        $triple = $targets[$abi] -replace '26$',''
        $cpp = Join-Path $nativeTools "sysroot/usr/lib/$triple/libc++_shared.so"
      }
      $libraries["lib/$abi/libc++_shared.so"] = $cpp
    }
  }

  $bundle = [IO.Compression.ZipFile]::Open($rawApk, [IO.Compression.ZipArchiveMode]::Update)
  try {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($bundle, "$work/dex/classes.dex", 'classes.dex') | Out-Null
    foreach ($lib in $libraries.GetEnumerator()) {
      [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($bundle, $lib.Value, $lib.Key, [IO.Compression.CompressionLevel]::Fastest) | Out-Null
    }
    $license = Get-ChildItem -LiteralPath $mobile -Recurse -File | Where-Object Name -match '^LICENSE(?:\.txt)?$' | Select-Object -First 1
    if ($license) { [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($bundle, $license.FullName, 'assets/LICENSE-node-mobile.txt') | Out-Null }
  } finally { $bundle.Dispose() }

  $aligned = "$work/aligned.apk"
  Checked (Join-Path $tools 'zipalign.exe') -P 16 -f 4 $rawApk $aligned
  $signing = Join-Path $out '.android-signing'
  New-Item -ItemType Directory -Path $signing -Force | Out-Null
  $keystore = Join-Path $signing 'rixu.p12'
  $password = Join-Path $signing 'signing-password'
  if (!(Test-Path -LiteralPath $keystore)) {
    if (!(Test-Path -LiteralPath $password)) {
      $random = [byte[]]::new(24)
      [Security.Cryptography.RandomNumberGenerator]::Fill($random)
      [IO.File]::WriteAllText($password, [Convert]::ToHexString($random))
    }
    $env:RIXU_APK_SIGNING_PASSWORD = [IO.File]::ReadAllText($password).Trim()
    Checked $keytool -genkeypair -alias rixu -keystore $keystore -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Rixu Android' '-storepass:env' RIXU_APK_SIGNING_PASSWORD '-keypass:env' RIXU_APK_SIGNING_PASSWORD
  }
  $env:RIXU_APK_SIGNING_PASSWORD = [IO.File]::ReadAllText($password).Trim()
  $apksigner = Join-Path $tools 'lib/apksigner.jar'
  $signed = "$work/rixu.apk"
  Checked $java -jar $apksigner sign --ks $keystore --ks-key-alias rixu --ks-pass 'env:RIXU_APK_SIGNING_PASSWORD' --key-pass 'env:RIXU_APK_SIGNING_PASSWORD' --out $signed $aligned
  Checked $java -jar $apksigner verify --verbose $signed
  Checked (Join-Path $tools 'zipalign.exe') -c -P 16 4 $signed
  $package = Get-Content -LiteralPath (Join-Path $source 'package.json') -Raw | ConvertFrom-Json
  $artifact = Join-Path $out ('Rixu-Android-' + $package.version + '.apk')
  Move-Item -LiteralPath $signed -Destination $artifact -Force
  Get-Item -LiteralPath $artifact | Select-Object FullName,Length
} finally {
  Remove-Item Env:RIXU_APK_SIGNING_PASSWORD -ErrorAction SilentlyContinue
  Pop-Location
}
