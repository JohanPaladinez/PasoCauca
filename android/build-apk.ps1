param(
  [Parameter(Mandatory=$true)][string]$Jdk,
  [Parameter(Mandatory=$true)][string]$BuildTools,
  [Parameter(Mandatory=$true)][string]$Platform,
  [Parameter(Mandatory=$true)][string]$Scratch,
  [Parameter(Mandatory=$true)][string]$Output
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$project = Split-Path -Parent $root
$client = Join-Path $project 'dist/client'
if (-not (Test-Path -LiteralPath (Join-Path $client 'index.html'))) {
  throw 'Ejecuta npm run build antes de empaquetar el APK.'
}
$build = Join-Path $Scratch ([Guid]::NewGuid().ToString())
$classes = Join-Path $build 'classes'
$dex = Join-Path $build 'dex'
$artwork = Join-Path $build 'res/drawable-nodpi'
New-Item -ItemType Directory -Path $classes, $dex, $artwork -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'res/values') -Destination (Join-Path $build 'res') -Recurse
Copy-Item -LiteralPath (Join-Path $client 'icons/icon-192.png') -Destination (Join-Path $artwork 'paso_icon.png')
$java = Join-Path $Jdk 'bin/java.exe'
$sdkJar = Join-Path $Platform 'android.jar'
$source = @(Get-ChildItem -LiteralPath (Join-Path $root 'src') -Filter '*.java' -Recurse | ForEach-Object FullName)

function Invoke-Checked($Program, [string[]]$Arguments) {
  & $Program @Arguments
  if ($LASTEXITCODE -ne 0) { throw "Error en $(Split-Path -Leaf $Program) ($LASTEXITCODE)." }
}

Invoke-Checked (Join-Path $Jdk 'bin/javac.exe') (@('--release','8','-classpath',$sdkJar,'-d',$classes) + $source)
$classFiles = @(Get-ChildItem -LiteralPath $classes -Filter '*.class' -Recurse | ForEach-Object FullName)
Invoke-Checked $java (@('-cp',(Join-Path $BuildTools 'lib/d8.jar'),'com.android.tools.r8.D8','--lib',$sdkJar,'--min-api','26','--output',$dex) + $classFiles)

$aapt = Join-Path $BuildTools 'aapt2.exe'
$resources = Join-Path $build 'resources.zip'
$unsigned = Join-Path $build 'raw.apk'
$aligned = Join-Path $build 'aligned.apk'
Invoke-Checked $aapt @('compile','--dir',(Join-Path $build 'res'),'-o',$resources)
$assets = Join-Path $build 'assets'
New-Item -ItemType Directory -Path $assets | Out-Null
Copy-Item -LiteralPath $client -Destination (Join-Path $assets 'www') -Recurse
Invoke-Checked $aapt @('link','-o',$unsigned,'-I',$sdkJar,'--manifest',(Join-Path $root 'AndroidManifest.xml'),
  '--min-sdk-version','26','--target-sdk-version','34','-A',$assets,$resources)
$python = (Get-Command python).Source
Invoke-Checked $python @('-c','import sys,zipfile; from pathlib import Path; z=zipfile.ZipFile(sys.argv[1],"a",compression=zipfile.ZIP_DEFLATED); z.write(Path(sys.argv[2])/"classes.dex","classes.dex"); z.close()',$unsigned,$dex)
Invoke-Checked (Join-Path $BuildTools 'zipalign.exe') @('-P','16','-f','4',$unsigned,$aligned)

$key = Join-Path $Scratch 'paso-clinico-demo.jks'
if (-not (Test-Path -LiteralPath $key)) {
  Invoke-Checked (Join-Path $Jdk 'bin/keytool.exe') @('-genkeypair','-keystore',$key,'-storetype','JKS',
    '-alias','paso-clinico-demo','-keyalg','RSA','-keysize','2048','-validity','10000',
    '-storepass','android','-keypass','android','-dname','CN=Paso Clinico Demo')
}
$signer = Join-Path $BuildTools 'lib/apksigner.jar'
$apk = Join-Path $build 'Paso-Clinico.apk'
Invoke-Checked $java @('-jar',$signer,'sign','--ks',$key,'--ks-key-alias','paso-clinico-demo',
  '--ks-pass','pass:android','--key-pass','pass:android','--v4-signing-enabled','false','--out',$apk,$aligned)
Invoke-Checked $java @('-jar',$signer,'verify','--verbose',$apk)
Copy-Item -LiteralPath $apk -Destination $Output -Force
Invoke-Checked $aapt @('dump','badging',$Output)
