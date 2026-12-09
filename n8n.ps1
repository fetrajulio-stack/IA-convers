# Gestion de n8n sous Docker
# Utilisation : .\n8n.ps1 <start|stop|restart|status|logs|update|backup|voix>

param(
    [Parameter(Position = 0)]
    [ValidateSet('start', 'stop', 'restart', 'status', 'logs', 'update', 'backup', 'voix')]
    [string]$Action = 'start'
)

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

if (-not (Test-Path '.env')) {
    Write-Host "Fichier .env introuvable. Copiez .env.example en .env et remplissez-le." -ForegroundColor Red
    exit 1
}

$port = (Get-Content '.env' | Where-Object { $_ -match '^N8N_PORT=' }) -replace '^N8N_PORT=', ''
if (-not $port) { $port = '5678' }

switch ($Action) {
    'start' {
        docker compose up -d
        Write-Host "n8n demarre : http://localhost:$port" -ForegroundColor Green
    }
    'stop' {
        docker compose down
    }
    'restart' {
        docker compose restart
    }
    'status' {
        docker compose ps
    }
    'logs' {
        docker compose logs -f --tail 100 n8n
    }
    'update' {
        docker compose pull
        docker compose up -d
        Write-Host "n8n mis a jour." -ForegroundColor Green
    }
    'backup' {
        New-Item -ItemType Directory -Force -Path 'backups' | Out-Null
        $stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
        $file = "backups\n8n_$stamp.sql"
        $user = (Get-Content '.env' | Where-Object { $_ -match '^POSTGRES_USER=' }) -replace '^POSTGRES_USER=', ''
        $db = (Get-Content '.env' | Where-Object { $_ -match '^POSTGRES_DB=' }) -replace '^POSTGRES_DB=', ''
        # Dump fait dans le conteneur puis copie tel quel (evite les problemes d'encodage de PowerShell)
        docker compose exec -T postgres pg_dump -U $user -d $db -f /tmp/n8n_backup.sql
        docker compose cp postgres:/tmp/n8n_backup.sql $file
        docker compose exec -T postgres rm -f /tmp/n8n_backup.sql
        Write-Host "Sauvegarde creee : $file" -ForegroundColor Green
    }
    'voix' {
        # Interface vocale du simulateur BOA (React) : http://localhost:5173
        if (-not (Test-Path 'interface-vocale\node_modules')) {
            npm --prefix interface-vocale install
        }
        $env:N8N_URL = "http://localhost:$port"
        Write-Host "Interface vocale : http://localhost:5173 (Ctrl+C pour arreter)" -ForegroundColor Green
        npm --prefix interface-vocale run dev
    }
}
