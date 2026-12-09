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
| `.\n8n.ps1 voix`       | Lance l'interface vocale du simulateur BOA          |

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
- `files\simulateur-boa-madagascar.json` : le simulateur client difficile BOA (le client joué par l'IA et l'évaluateur).
- `files\simulateur-boa-voix.json` : la partie vocale de ce simulateur (transcription et voix du client).
- `interface-vocale\` : l'interface web pour parler au simulateur (React + Vite).

## Données

Les workflows, identifiants et exécutions sont dans les volumes Docker `n8n_postgres_data` et `n8n_n8n_data`. Ils survivent à `stop` et `update`. Seul `docker compose down -v` les efface.

## Réglages courants (dans `.env`)

- `GENERIC_TIMEZONE` : fuseau horaire des déclencheurs planifiés (par défaut `Indian/Antananarivo`).
- `N8N_PORT` : port local si 5678 est déjà pris.

Après modification de `.env` : `.\n8n.ps1 start` (Compose recrée les conteneurs concernés).

## Interface vocale du simulateur BOA

L'apprenant parle au client difficile au micro, et le client lui répond à voix haute.

```powershell
.\n8n.ps1 voix
```

Puis ouvrir **http://localhost:5173** dans Chrome ou Edge et autoriser le micro.

Fonctionnement :

1. Le navigateur enregistre l'apprenant et envoie l'audio au workflow **Simulateur client difficile · BOA · Voix**, qui le transcrit (OpenAI `gpt-transcribe`).
2. Le texte part au workflow **Simulateur client difficile · BOA Madagascar**, comme avec le chat : même client, même mémoire, même évaluateur.
3. Le workflow Voix fournit une clé temporaire, et le navigateur fait lire la réponse du client par l'API Realtime d'OpenAI (`gpt-realtime-2.1-mini`, voix `cedar`).
4. « Terminer et voir ma note » envoie `FIN` : la note /20 et le débrief s'affichent à l'écran.

La clé OpenAI reste dans n8n : le navigateur ne reçoit qu'une clé temporaire, valable quelques minutes.

À savoir :

- **Les deux workflows doivent être publiés** dans n8n. Sur une nouvelle installation, importer le workflow Voix puis le publier :
  `docker compose exec n8n n8n import:workflow --input=/files/simulateur-boa-voix.json`, puis
  `docker compose exec n8n n8n publish:workflow --id=VxBoaVoixSim2026`.
  Vérifier ensuite dans n8n que ses deux nœuds HTTP utilisent bien l'identifiant OpenAI.
- **Changer de scénario** : en plus du workflow du simulateur, mettre à jour `interface-vocale\src\scenario.ts` (consignes affichées), le nœud **Réglages · voix** (description du personnage) et le contexte du nœud **Transcription OpenAI**.
- **Micro** : les navigateurs ne l'autorisent que sur `localhost` ou en HTTPS. Pour des apprenants sur d'autres postes, il faut servir l'interface et n8n en HTTPS (voir ci-dessous). Les adresses de la partie vocale sont publiques, comme le chat : les protéger avant d'exposer n8n sur Internet.
- **Sans micro**, l'apprenant peut taper ses réponses : le client répond quand même à voix haute.
- L'ancienne API de synthèse vocale d'OpenAI (`/v1/audio/speech`) s'arrête le 6 janvier 2027 : c'est pour ça que la voix passe par l'API Realtime.

## Exposer n8n sur Internet (webhooks externes)

Par défaut n8n n'est accessible que depuis ce PC. Pour recevoir des webhooks de services externes, il faut un nom de domaine en HTTPS (reverse proxy type Caddy/Traefik, ou un tunnel Cloudflare), puis changer dans `docker-compose.yml` : `N8N_HOST`, `N8N_PROTOCOL: https` et `WEBHOOK_URL`.
