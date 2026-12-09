// Adresses des workflows n8n. Vite les transmet à n8n (voir vite.config.ts).

// Workflow « Simulateur client difficile · BOA Madagascar », nœud « Chat simulateur ».
// L'identifiant est la fin de sa Chat URL.
const CHAT_WEBHOOK_ID = 'f46b8b69-1871-4a04-9fde-0db3397e128e';

export const URL_CHAT = `/webhook/${CHAT_WEBHOOK_ID}/chat`;

// Workflow « Simulateur client difficile · BOA · Voix ».
export const URL_TRANSCRIRE = '/webhook/simulateur-boa/transcrire';
export const URL_CLE_VOIX = '/webhook/simulateur-boa/voix';

// Adresse de l'API Realtime d'OpenAI, appelée directement par le navigateur
// avec la clé temporaire fournie par n8n.
export const URL_REALTIME = 'https://api.openai.com/v1/realtime/calls';
