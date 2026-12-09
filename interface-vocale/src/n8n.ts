import { URL_CHAT, URL_CLE_VOIX, URL_TRANSCRIRE } from './config';

export type ReponseSimulateur = {
  output: string;
  // Présent seulement dans le débrief (après « FIN »).
  note_sur_20?: number;
};

async function lireErreur(reponse: Response, action: string): Promise<never> {
  let detail = '';
  try {
    const corps = await reponse.json();
    detail = corps?.message ? ` : ${corps.message}` : '';
  } catch {
    // corps vide ou non JSON
  }
  if (reponse.status === 404) {
    throw new Error(
      `${action} : adresse introuvable dans n8n. Vérifiez que les workflows du simulateur sont publiés.`,
    );
  }
  throw new Error(`${action} (erreur ${reponse.status}${detail}).`);
}

function nomFichier(type: string): string {
  if (type.includes('mp4')) return 'audio.mp4';
  if (type.includes('ogg')) return 'audio.ogg';
  if (type.includes('wav')) return 'audio.wav';
  return 'audio.webm';
}

/** Envoie l'enregistrement du micro à n8n et renvoie le texte prononcé. */
export async function transcrire(audio: Blob): Promise<string> {
  const formulaire = new FormData();
  formulaire.append('audio', audio, nomFichier(audio.type));
  const reponse = await fetch(URL_TRANSCRIRE, { method: 'POST', body: formulaire });
  if (!reponse.ok) await lireErreur(reponse, 'Transcription impossible');
  const corps = await reponse.json();
  return String(corps?.texte ?? '').trim();
}

/** Envoie la phrase du conseiller au simulateur et renvoie la réponse du client (ou le débrief). */
export async function envoyerAuSimulateur(
  sessionId: string,
  texte: string,
): Promise<ReponseSimulateur> {
  const reponse = await fetch(URL_CHAT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'sendMessage', sessionId, chatInput: texte }),
  });
  if (!reponse.ok) await lireErreur(reponse, 'Le simulateur ne répond pas');
  const corps = await reponse.json();
  const output = String(corps?.output ?? corps?.text ?? '').trim();
  if (!output) throw new Error('Le simulateur a renvoyé une réponse vide.');
  return { output, note_sur_20: corps?.note_sur_20 };
}

/** Demande à n8n une clé temporaire pour la voix du client (API Realtime). */
export async function demanderCleVoix(): Promise<string> {
  const reponse = await fetch(URL_CLE_VOIX, { method: 'POST' });
  if (!reponse.ok) await lireErreur(reponse, 'Voix du client indisponible');
  const corps = await reponse.json();
  if (!corps?.value) throw new Error('Voix du client indisponible : clé temporaire absente.');
  return corps.value as string;
}

/** Même règle que le nœud « FIN demandé ? » du workflow. */
export function estFin(texte: string): boolean {
  return texte.trim().toLowerCase().replace(/[^a-z]/g, '') === 'fin';
}
