# n8n sur Docker

Instance n8n locale avec PostgreSQL, lancée par Docker Compose.

## Démarrer

```powershell
.\n8n.ps1 start
```

Puis ouvrir **http://localhost:5678**. Au premier lancement, n8n demande de créer le compte propriétaire (email + mot de passe).

## Commandes

| Commande               | Effet                                              |
|------------------------|----------------------------------------------------|
| `.\n8n.ps1 start`      | Démarre n8n et PostgreSQL                           |
| `.\n8n.ps1 stop`       | Arrête tout (les données sont conservées)           |
| `.\n8n.ps1 restart`    | Redémarre                                           |
| `.\n8n.ps1 status`     | État des conteneurs                                 |
| `.\n8n.ps1 logs`       | Journaux de n8n en direct (Ctrl+C pour quitter)     |
| `.\n8n.ps1 update`     | Télécharge la dernière version de n8n et redémarre  |
| `.\n8n.ps1 backup`     | Sauvegarde la base dans `backups\`                  |

Sans le script : `docker compose up -d` / `docker compose down`.

Si PowerShell refuse le script, lancer une fois :

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

## Fichiers

- `docker-compose.yml` : les deux services (n8n + PostgreSQL 16).
- `.env` : mots de passe et clé de chiffrement, générés aléatoirement. **Ne pas partager.** Garder une copie de `N8N_ENCRYPTION_KEY` : sans elle, les identifiants enregistrés dans n8n deviennent illisibles.
- `.env.example` : modèle sans secrets.
- `files\` : dossier partagé avec n8n, visible dans les workflows sous le chemin `/files` (pour lire/écrire des fichiers avec les nœuds « Read/Write Files from Disk »).

## Données

Les workflows, identifiants et exécutions sont dans les volumes Docker `n8n_postgres_data` et `n8n_n8n_data`. Ils survivent à `stop` et `update`. Seul `docker compose down -v` les efface.

## Réglages courants (dans `.env`)

- `GENERIC_TIMEZONE` : fuseau horaire des déclencheurs planifiés (par défaut `Indian/Antananarivo`).
- `N8N_PORT` : port local si 5678 est déjà pris.

Après modification de `.env` : `.\n8n.ps1 start` (Compose recrée les conteneurs concernés).

## Exposer n8n sur Internet (webhooks externes)

Par défaut n8n n'est accessible que depuis ce PC. Pour recevoir des webhooks de services externes, il faut un nom de domaine en HTTPS (reverse proxy type Caddy/Traefik, ou un tunnel Cloudflare), puis changer dans `docker-compose.yml` : `N8N_HOST`, `N8N_PROTOCOL: https` et `WEBHOOK_URL`.
