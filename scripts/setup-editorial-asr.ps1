# Optional developer setup. Production builds copy work/asr to runtime/asr.
# These are build dependencies only. The app never downloads a model at runtime.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$work = Join-Path (Split-Path $PSScriptRoot -Parent) 'work'
$root = Join-Path $work 'asr'
$cache = Join-Path $work 'asr-sources'
$licenses = Join-Path $root 'licenses'
New-Item -ItemType Directory -Force -Path $licenses,$cache | Out-Null
$files = @(
  @('https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip', "$cache/whisper-bin-x64.zip", 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b'),
  @('https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v6.2.0.bin', "$root/ggml-silero-v6.2.0.bin", '2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987'),
  @('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin', "$root/ggml-base.bin", '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe'),
  @('https://raw.githubusercontent.com/ggml-org/whisper.cpp/b5907/LICENSE', "$licenses/whisper-cpp-LICENSE.txt", '94f29bbed6a22c35b992c5c6ebf0e7c92f13b836b90f36f461c9cf2f0f1d010d'),
  @('https://raw.githubusercontent.com/openai/whisper/main/LICENSE', "$licenses/whisper-LICENSE.txt", 'b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d'),
  @('https://raw.githubusercontent.com/snakers4/silero-vad/master/LICENSE', "$licenses/silero-vad-LICENSE.txt", '2e63e9a38b6e8fc0c7bc37ce174caca1862870856c6daf5697cfb785e925520b')
)
$provenance = foreach ($item in $files) {
  $url,$file,$expected = $item
  if (-not (Test-Path -LiteralPath $file)) {
    Invoke-WebRequest -Uri $url -OutFile $file -TimeoutSec 240 -UseBasicParsing
  }
  $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($expected -ne $actual) { throw "Unexpected digest for $file" }
  "$actual  $url"
}
$provenance | Set-Content -LiteralPath "$licenses/SOURCES.sha256" -Encoding ASCII
Expand-Archive -LiteralPath "$cache/whisper-bin-x64.zip" -DestinationPath "$cache/whisper" -Force
$bin = "$cache/whisper/Release"
Copy-Item -Path "$bin/ggml*.dll","$bin/whisper.dll","$bin/whisper-cli.exe" -Destination $root
Write-Output "Verified offline speech runtime prepared in $root"
