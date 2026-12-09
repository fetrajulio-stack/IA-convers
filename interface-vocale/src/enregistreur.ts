// Enregistre le micro du conseiller, du clic « parler » au clic « envoyer ».

const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export class Enregistreur {
  private flux?: MediaStream;
  private recorder?: MediaRecorder;
  private morceaux: Blob[] = [];

  /** Demande l'accès au micro (une seule fois par simulation). */
  async preparer(): Promise<void> {
    if (this.flux?.active) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "Ce navigateur n'autorise pas le micro ici. Ouvrez l'interface sur http://localhost ou en HTTPS.",
      );
    }
    try {
      this.flux = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      const nom = (err as DOMException)?.name;
      if (nom === 'NotAllowedError') {
        throw new Error("L'accès au micro a été refusé. Autorisez-le dans la barre d'adresse du navigateur.");
      }
      if (nom === 'NotFoundError') {
        throw new Error('Aucun micro détecté sur cet ordinateur.');
      }
      throw err;
    }
  }

  async demarrer(): Promise<void> {
    await this.preparer();
    const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    this.recorder = new MediaRecorder(this.flux!, mimeType ? { mimeType } : undefined);
    this.morceaux = [];
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.morceaux.push(e.data);
    };
    this.recorder.start();
  }

  /** Arrête l'enregistrement et renvoie l'audio. */
  arreter(): Promise<Blob> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') {
      return Promise.resolve(new Blob());
    }
    return new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(this.morceaux, { type: recorder.mimeType }));
      recorder.stop();
    });
  }

  /** Coupe le micro (fin de simulation). */
  liberer(): void {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.flux?.getTracks().forEach((t) => t.stop());
    this.flux = undefined;
    this.recorder = undefined;
  }
}
