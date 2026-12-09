// Voix du client : le navigateur se connecte à l'API Realtime d'OpenAI (WebRTC)
// avec une clé temporaire fournie par n8n, puis lui fait lire chaque réponse du client.
// Le texte vient toujours du workflow n8n : la voix ne fait que le prononcer.

import { URL_REALTIME } from './config';
import { demanderCleVoix } from './n8n';

export type EtatVoix = 'deconnectee' | 'connexion' | 'prete' | 'parle' | 'erreur';

type EvenementRealtime = { type: string; [cle: string]: unknown };

const journal = (...args: unknown[]) => {
  if (import.meta.env.DEV) console.debug('[voix]', ...args);
};

export class VoixClient {
  private pc?: RTCPeerConnection;
  private canal?: RTCDataChannel;
  private audio: HTMLAudioElement;
  private connexion?: Promise<void>;
  private etat: EtatVoix = 'deconnectee';

  // Suivi des lectures. Chaque nouvelle lecture (ou interruption) rend les précédentes obsolètes.
  private generation = 0;
  // Lectures demandées dont OpenAI n'a pas encore confirmé la création (dans l'ordre d'envoi).
  private demandesEnAttente: number[] = [];
  // Lectures encore en cours de génération chez OpenAI (identifiants de réponse).
  private reponsesEnCours = new Set<string>();
  // Le son est-il en train d'être joué ?
  private sonEnCours = false;

  /** Appelé à chaque changement d'état (pour l'affichage). */
  onEtat: (etat: EtatVoix) => void = () => {};
  /** Ce que la voix a réellement prononcé (utile pour vérifier qu'elle lit mot pour mot). */
  onPrononce: (texte: string) => void = () => {};

  constructor() {
    this.audio = new Audio();
    this.audio.autoplay = true;
  }

  private changerEtat(etat: EtatVoix) {
    this.etat = etat;
    this.onEtat(etat);
  }

  /** Ouvre la connexion si besoin (à appeler après un clic, pour que le son soit autorisé). */
  connecter(): Promise<void> {
    const etatPc = this.pc?.connectionState;
    if (this.connexion && etatPc !== 'failed' && etatPc !== 'closed') {
      return this.connexion;
    }
    this.fermer();
    this.connexion = this.ouvrir().catch((err) => {
      this.fermer();
      this.changerEtat('erreur');
      throw err;
    });
    return this.connexion;
  }

  private async ouvrir(): Promise<void> {
    const debut = performance.now();
    const ecoule = () => `${Math.round(performance.now() - debut)} ms`;
    this.changerEtat('connexion');
    const cle = await demanderCleVoix();
    journal('clé temporaire reçue', ecoule());

    const pc = new RTCPeerConnection();
    this.pc = pc;
    pc.ontrack = (e) => {
      this.audio.srcObject = e.streams[0];
      this.audio.play().catch(() => {});
    };
    // On reçoit seulement la voix : le micro du conseiller ne passe pas par ici.
    pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.onconnectionstatechange = () => {
      journal('connexion', pc.connectionState, ecoule());
      if (pc !== this.pc) return;
      // « disconnected » est souvent une coupure passagère qui se rétablit seule :
      // on ne réagit qu'aux vraies fins de connexion.
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.oublierLectures();
        this.changerEtat('deconnectee');
      }
    };

    const canal = pc.createDataChannel('oai-events');
    this.canal = canal;
    canal.onmessage = (e) => {
      try {
        this.surEvenement(JSON.parse(e.data));
      } catch {
        // message illisible : ignoré
      }
    };

    const offre = await pc.createOffer();
    await pc.setLocalDescription(offre);
    const reponse = await fetch(URL_REALTIME, {
      method: 'POST',
      body: offre.sdp,
      headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/sdp' },
    });
    if (!reponse.ok) {
      throw new Error(`Connexion à la voix refusée par OpenAI (erreur ${reponse.status}).`);
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: await reponse.text() });
    journal('réponse SDP reçue', ecoule());

    await new Promise<void>((resolve, reject) => {
      if (canal.readyState === 'open') return resolve();
      const delai = setTimeout(() => reject(new Error('La voix ne répond pas (délai dépassé).')), 20000);
      canal.onopen = () => {
        clearTimeout(delai);
        resolve();
      };
    });
    journal('prête', ecoule());
    this.changerEtat('prete');
  }

  private envoyer(evenement: EvenementRealtime) {
    if (this.canal?.readyState === 'open') this.canal.send(JSON.stringify(evenement));
  }

  private surEvenement(ev: EvenementRealtime) {
    if (!ev.type.endsWith('.delta')) journal('événement', ev.type, ev);
    const idReponse = (ev.response as { id?: string } | undefined)?.id;

    switch (ev.type) {
      case 'response.created': {
        if (!idReponse) break;
        const generation = this.demandesEnAttente.shift();
        if (generation === this.generation) {
          this.reponsesEnCours.add(idReponse);
        } else {
          // Lecture devenue obsolète avant même de commencer : on l'annule.
          this.envoyer({ type: 'response.cancel', response_id: idReponse });
        }
        break;
      }
      case 'response.done': {
        if (idReponse) this.reponsesEnCours.delete(idReponse);
        if (!this.sonEnCours && this.etat === 'parle') this.changerEtat('prete');
        break;
      }
      case 'output_audio_buffer.started':
        this.sonEnCours = true;
        this.changerEtat('parle');
        break;
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
        this.sonEnCours = false;
        if (this.etat === 'parle') this.changerEtat('prete');
        break;
      case 'response.output_audio_transcript.done':
        if (typeof ev.transcript === 'string') this.onPrononce(ev.transcript);
        break;
      case 'error': {
        // Annuler une lecture qui venait juste de finir : sans conséquence.
        const code = (ev.error as { code?: string } | undefined)?.code;
        if (code !== 'response_cancel_not_active') console.warn('[voix] erreur Realtime', ev.error);
        break;
      }
    }
  }

  /** Fait prononcer un texte par la voix du client (coupe la lecture précédente). */
  async dire(texte: string): Promise<void> {
    this.interrompre();
    const generation = this.generation;
    await this.connecter();
    // Pendant la connexion, le conseiller a pu reprendre la parole : on ne lit plus rien.
    if (generation !== this.generation) return;
    this.demandesEnAttente.push(generation);
    this.envoyer({
      type: 'response.create',
      response: {
        // Réponse hors conversation : chaque lecture repart de zéro, sans mémoire.
        conversation: 'none',
        output_modalities: ['audio'],
        input: [
          {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: texte }],
          },
        ],
      },
    });
  }

  /** Coupe la voix (quand le conseiller reprend la parole). */
  interrompre(): void {
    this.generation++;
    for (const id of this.reponsesEnCours) {
      this.envoyer({ type: 'response.cancel', response_id: id });
    }
    this.reponsesEnCours.clear();
    if (this.sonEnCours) this.envoyer({ type: 'output_audio_buffer.clear' });
    if (this.etat === 'parle') this.changerEtat('prete');
  }

  private oublierLectures() {
    this.generation++;
    this.demandesEnAttente = [];
    this.reponsesEnCours.clear();
    this.sonEnCours = false;
  }

  fermer(): void {
    this.oublierLectures();
    this.canal?.close();
    this.pc?.close();
    this.canal = undefined;
    this.pc = undefined;
    this.connexion = undefined;
    this.audio.srcObject = null;
    if (this.etat !== 'deconnectee') this.changerEtat('deconnectee');
  }
}
