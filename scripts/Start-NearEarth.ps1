[CmdletBinding()]
param(
    [ValidateSet("start", "stop")]
    [string] $Action = "start",
    [switch] $NoBrowser
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$composeArgs = @("compose", "--project-directory", $root, "-f", (Join-Path $root "compose.yaml"))
$overrideFile = $null

function Get-DockerEngine {
    $ErrorActionPreference = "SilentlyContinue"
    $output = & docker.exe info --format "{{.OSType}}" 2>$null
    if ($LASTEXITCODE -eq 0) { return $output }
}

try {
    if (-not (Get-Command docker.exe -ErrorAction SilentlyContinue)) {
        throw "Zainstaluj Docker Desktop, a potem uruchom plik ponownie."
    }

    & docker.exe compose version --short | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose jest niedostepny. Sprawdz instalacje Docker Desktop." }

    $engine = Get-DockerEngine
    if ($Action -eq "stop") {
        if (-not $engine) { throw "Silnik Dockera jest niedostepny. Sprawdz Docker Desktop." }
        & docker.exe @composeArgs stop
        if ($LASTEXITCODE -ne 0) { throw "Nie udalo sie zatrzymac kontenerow NearEarth." }
        exit 0
    }

    if (-not $engine) {
        $desktop = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"
        if (-not (Get-Process -Name "Docker Desktop" -ErrorAction SilentlyContinue)) {
            if (-not (Test-Path -LiteralPath $desktop -PathType Leaf)) {
                throw "Otworz Docker Desktop i uruchom ten plik ponownie."
            }
            Write-Host "Uruchamiam Docker Desktop..."
            Start-Process -FilePath $desktop -WindowStyle Hidden
        }
        Write-Host "Czekam na gotowosc silnika Dockera..."
        $deadline = (Get-Date).AddMinutes(3)
        do {
            Start-Sleep -Seconds 2
            $engine = Get-DockerEngine
        } until ($engine -or (Get-Date) -ge $deadline)
    }

    if (-not $engine) { throw "Docker nie jest gotowy. Sprawdz, czy Docker Desktop zakonczyl konfiguracje." }
    if ($engine -ne "linux") { throw "Przelacz Docker Desktop na kontenery Linux i uruchom plik ponownie." }

    # Mount this project's settings directly. Keep credentials outside the build context.
    $api = Join-Path $root "backend\NearEarth.Api"
    [xml] $project = Get-Content -LiteralPath (Join-Path $api "NearEarth.Api.csproj") -Raw
    $secretId = [string] $project.Project.PropertyGroup.UserSecretsId
    $localFiles = @(
        @{
            source = Join-Path $api "appsettings.Development.json"
            target = "/app/appsettings.Development.json"
        }
    )
    if ($env:APPDATA -and $secretId) {
        $localFiles += @{
            source = Join-Path $env:APPDATA "Microsoft\UserSecrets\$secretId\secrets.json"
            target = "/root/.microsoft/usersecrets/$secretId/secrets.json"
        }
    }

    $mounts = @(
        foreach ($file in $localFiles) {
            if (Test-Path -LiteralPath $file.source -PathType Leaf) {
                @{
                    type = "bind"
                    source = $file.source.Replace("\", "/")
                    target = $file.target
                    read_only = $true
                    bind = @{ create_host_path = $false }
                }
            }
        }
    )
    if ($mounts.Count) {
        $overrideFile = [IO.Path]::GetTempFileName()
        @{ services = @{ api = @{ volumes = $mounts } } } |
            ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $overrideFile -Encoding UTF8
        $composeArgs += @("-f", $overrideFile)
    }

    Write-Host "Buduje i uruchamiam backend oraz frontend NearEarth..."
    & docker.exe @composeArgs up --build --detach --wait --wait-timeout 120
    if ($LASTEXITCODE -ne 0) {
        throw "NearEarth nie wystartowal. W katalogu projektu uruchom: docker compose logs --tail=80"
    }

    $address = & docker.exe @composeArgs port web 80
    if ($LASTEXITCODE -ne 0 -or -not $address) {
        throw "NearEarth wystartowal, ale nie udalo sie odczytac adresu frontendu."
    }
    $port = ([uri] "http://$address").Port
    $url = "http://localhost:$port/"
    Write-Host "NearEarth jest gotowy: $url"
    if (-not $NoBrowser) {
        try { Start-Process $url }
        catch { Write-Warning "Otworz powyzszy adres w przegladarce." }
    }
}
catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
finally {
    if ($overrideFile) { Remove-Item -LiteralPath $overrideFile -Force -ErrorAction SilentlyContinue }
}
