#Requires -Version 7.0
# Run with pwsh on x64 Windows with Python, Clang, lld-link, MSVC and the Windows SDK.
param(
    [ValidatePattern('\A[a-zA-Z][a-zA-Z0-9_-]*\z')]
    [string] $Game = 'sund',
    [ValidateSet('native', 'both', 'test', 'vulkan')]
    [string] $Target = 'native'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if (-not $IsWindows -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'This build requires Windows x86-64.'
}

$Game = $Game.ToLowerInvariant()
$Target = $Target.ToLowerInvariant()
$games = switch ($Game) {
    'all'  { 'sund', 'duet', 'squad', 'probe', 'sand', 'echo', 'atlas', 'atlas-ridge', 'relay', 'prism', 'quarry', 'quarry-tree', 'arcana', 'spectrum', 'kinetic', 'silk', 'shoal', 'probe-adaptive', 'crowd', 'lantern', 'helio', 'valley', 'city', 'frontier', 'frontier-adaptive', 'frontier-partition', 'patrol', 'patrol-control', 'crossing', 'crossing-full', 'terrace', 'yieldway', 'quarry-hiz', 'quarry-hiz-control', 'quarry-many', 'quarry-many-control', 'atlas-ridge-hiz' }
    'both' { 'sund', 'probe' }
    default { $Game }
}
if ($Game -eq 'all' -and $Target -eq 'vulkan') {
    $games = 'relay', 'lantern', 'squad', 'helio'
}
foreach ($name in $games) {
    $folder = switch ($name) {
        { $_ -in 'quarry-tree', 'quarry-hiz', 'quarry-hiz-control', 'quarry-many', 'quarry-many-control' } { 'quarry' }
        'patrol-control' { 'patrol' }
        'crossing-full' { 'crossing' }
        { $_ -in 'frontier-adaptive', 'frontier-partition' } { 'frontier' }
        'probe-adaptive' { 'probe' }
        { $_ -in 'atlas-static', 'atlas-reference', 'atlas-ridge', 'atlas-ridge-full', 'atlas-ridge-control', 'atlas-ridge-hiz' } { 'atlas' }
        default { $name }
    }
    if ($name -match '^(con|prn|aux|nul|(com|lpt)[1-9])$' -or
        -not (Test-Path -LiteralPath "$PSScriptRoot/samples/$folder/game.json" -PathType Leaf)) {
        throw "Unknown or reserved game name: $name"
    }
}

function Get-VerifiedFile([string] $Url, [string] $Sha256, [string] $Destination) {
    Invoke-WebRequest -Uri $Url -OutFile $Destination -MaximumRetryCount 2 -RetryIntervalSec 3
    if ((Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash -ne $Sha256) {
        throw "Unexpected SHA-256 for $Url"
    }
}

function Expand-VerifiedRelease([string] $Url, [string] $Sha256, [string] $Destination) {
    $archive = "$Destination.zip"
    Get-VerifiedFile $Url $Sha256 $archive
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $Destination)
}

function Initialize-VulkanTools([string] $Directory) {
    # Keep the build independent of global SDK installations. Only headers,
    # the Vulkan loader's x64 import library and a shader compiler are needed.
    Expand-VerifiedRelease 'https://codeload.github.com/KhronosGroup/Vulkan-Headers/zip/refs/tags/v1.4.309' `
        '51cd37049511e0ba24f6ce3c70a4e6557620a33c83945cce9b28560206dfed86' "$Directory/headers"
    Expand-VerifiedRelease 'https://github.com/KhronosGroup/glslang/releases/download/16.7.0/glslang-16.7.0-windows-x86_64-release.zip' `
        '33ac52645145fe2f31f4d7bd451d9b5b8843a38d43efb8945aab49cc9fe28ae1' "$Directory/compiler"
    Get-VerifiedFile 'https://raw.githubusercontent.com/KhronosGroup/Vulkan-Loader/v1.4.309/loader/vulkan-1.def' `
        '9ba339b7f5ee2df28487698a6840ecf095fac58b415c2c89ad9f161e9d316378' "$Directory/vulkan-1.def"

    $sdk = "$Directory/headers/Vulkan-Headers-1.4.309"
    New-Item -ItemType Directory -Path "$sdk/Lib", "$sdk/Bin" | Out-Null
    Copy-Item -LiteralPath "$Directory/compiler/bin/glslang.exe" -Destination "$sdk/Bin"
    lld-link /lib /machine:x64 "/def:$Directory/vulkan-1.def" "/out:$sdk/Lib/vulkan-1.lib"
    if ($LASTEXITCODE -ne 0) { throw 'Vulkan loader import library creation failed' }
    $env:VULKAN_SDK = $sdk
}

# Keep the compiler and its standard library outside the checkout and game.
$work = Join-Path ([IO.Path]::GetTempPath()) "roina-$([IO.Path]::GetRandomFileName())"
$outputRoot = Join-Path (Split-Path $PSScriptRoot -Parent) 'dist-native'
$previousPath = $env:PATH
$previousStore = $env:BLOOD_STD_STORE
$previousCPU = $env:BLOOD_CPU
$previousVulkan = $env:VULKAN_SDK
Push-Location -LiteralPath $PSScriptRoot
try {
    New-Item -ItemType Directory -Path $work | Out-Null
    Expand-VerifiedRelease 'https://github.com/anomalyco/blood/releases/download/v0.0.28/blood-0.0.28-windows-x86_64.zip' `
        '096ab95093b94792736121437f43f5eed7a240d14030196c126db79dd1f6aa0b' "$work/blood"
    Expand-VerifiedRelease 'https://github.com/libsdl-org/SDL/releases/download/release-2.32.10/SDL2-devel-2.32.10-VC.zip' `
        'af347939395a58b365846aaea27391e69f9ec9d4dd650d6ac40802159b418a6e' "$work/sdl"

    $sdl = "$work/sdl/SDL2-2.32.10"
    New-Item -ItemType Directory -Force -Path 'vendor/include', 'vendor/lib' | Out-Null
    Copy-Item "$sdl/include/*.h" 'vendor/include' -Force
    Copy-Item -LiteralPath "$sdl/lib/x64/SDL2.lib" -Destination 'vendor/lib' -Force
    $env:PATH = "$work/blood/bin$([IO.Path]::PathSeparator)$env:PATH"
    $env:BLOOD_STD_STORE = "$work/blood/share/blood/std-store"
    $env:BLOOD_CPU = 'generic'
    if ($Target -eq 'vulkan') {
        Initialize-VulkanTools $work
    }
    foreach ($name in $games) {
        if ($Target -eq 'test') {
            python ../tools/blood.py test $name
            if ($LASTEXITCODE -ne 0) { throw "Blood tests for $name failed ($LASTEXITCODE)" }
            continue
        }
        python ../tools/blood.py build $name $Target
        if ($LASTEXITCODE -ne 0) { throw "Blood build for $name failed ($LASTEXITCODE)" }

        $package = if ($Target -eq 'vulkan') { "$name-vulkan" } else { $name }
        $dist = Join-Path $outputRoot $package
        New-Item -ItemType Directory -Force -Path "$dist/notices/Blood" | Out-Null
        Copy-Item -LiteralPath "$sdl/lib/x64/SDL2.dll" -Destination $dist -Force
        Copy-Item -LiteralPath "$sdl/LICENSE.txt" -Destination "$dist/notices/SDL2-LICENSE.txt" -Force
        foreach ($notice in 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'UNICODE-LICENSE.txt') {
            Copy-Item -LiteralPath "$work/blood/$notice" -Destination "$dist/notices/Blood" -Force
        }

        # Run from the actual package. No display or GPU is needed for this path.
        $process = Start-Process -FilePath "$dist/Roina.exe" -WorkingDirectory $dist `
            -ArgumentList '--self-test' -NoNewWindow -PassThru
        if (-not $process.WaitForExit(30000)) {
            $process.Kill()
            throw 'Roina --self-test timed out'
        }
        if ($process.ExitCode -ne 0) { throw "Roina --self-test failed ($($process.ExitCode))" }
        Get-FileHash -LiteralPath "$dist/Roina.exe", "$dist/SDL2.dll" -Algorithm SHA256
    }
} finally {
    $env:PATH = $previousPath
    $env:BLOOD_STD_STORE = $previousStore
    $env:BLOOD_CPU = $previousCPU
    $env:VULKAN_SDK = $previousVulkan
    Pop-Location
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
