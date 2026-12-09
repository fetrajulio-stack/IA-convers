import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Markdown from 'react-markdown';
import { Enregistreur } from './enregistreur';
import { envoyerAuSimulateur, estFin, transcrire } from './n8n';
import { scenario } from './scenario';
import { VoixClient, type EtatVoix } from './voixClient';

type Role = 'conseiller' | 'client' | 'systeme';
type Message = { id: number; role: Role; texte: string };
type Phase = 'accueil' | 'simulation' | 'debrief';
type Activite = 'libre' | 'enregistrement' | 'transcription' | 'reflexion';
type Debrief = { texte: string; note?: number };

function nouvelId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// Le débrief du workflow finit par « écrivez un message pour recommencer » :
// ici, c'est le bouton « Nouvelle simulation » qui s'en charge.
function nettoyerDebrief(texte: string): string {
  return texte.split('\n\n---\n\n')[0];
}

function formaterDuree(secondes: number): string {
  const s = Math.floor(secondes);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const LIBELLE_VOIX: Record<EtatVoix, string> = {
  deconnectee: 'en attente',
  connexion: 'connexion…',
  prete: 'prête',
  parle: 'le client parle',
  erreur: 'indisponible',
};

export default function App() {
  const [phase, setPhase] = useState<Phase>('accueil');
  const [messages, setMessages] = useState<Message[]>([]);
  const [activite, setActivite] = useState<Activite>('libre');
  const [etatVoix, setEtatVoix] = useState<EtatVoix>('deconnectee');
  const [voixActive, setVoixActive] = useState(true);
  const [micro, setMicro] = useState(true);
  const [debrief, setDebrief] = useState<Debrief | null>(null);
  const [erreur, setErreur] = useState('');
  const [saisie, setSaisie] = useState('');
  const [duree, setDuree] = useState(0);

  const sessionId = useRef(nouvelId());
  const compteur = useRef(0);
  const debutEnregistrement = useRef(0);
  const finConversation = useRef<HTMLDivElement>(null);
  const enregistreur = useRef(new Enregistreur());
  const voix = useRef<VoixClient | null>(null);
  if (!voix.current) voix.current = new VoixClient();

  useEffect(() => {
    const v = voix.current!;
    const e = enregistreur.current;
    v.onEtat = setEtatVoix;
    // En développement, la console montre ce que la voix a réellement dit.
    if (import.meta.env.DEV) {
      v.onPrononce = (texte) => console.debug('[voix] prononcé :', texte);
      // Accès depuis la console du navigateur, pour les tests : voix.dire('Bonjour')
      (window as unknown as { voix: VoixClient }).voix = v;
    }
    return () => {
      v.fermer();
      e.liberer();
    };
  }, []);

  useEffect(() => {
    finConversation.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, activite]);

  useEffect(() => {
    if (activite !== 'enregistrement') return;
    const minuteur = setInterval(() => setDuree((Date.now() - debutEnregistrement.current) / 1000), 200);
    return () => clearInterval(minuteur);
  }, [activite]);

  const ajouter = (role: Role, texte: string) =>
    setMessages((liste) => [...liste, { id: ++compteur.current, role, texte }]);

  async function commencer() {
    setErreur('');
    sessionId.current = nouvelId();
    setMessages([]);
    setDebrief(null);
    try {
      await enregistreur.current.preparer();
      setMicro(true);
    } catch (e) {
      setMicro(false);
      setErreur(`${message(e)} Vous pouvez quand même écrire vos réponses.`);
    }
    setPhase('simulation');
    if (voixActive) voix.current!.connecter().catch((e) => setErreur(message(e)));
  }

  async function envoyer(texte: string) {
    const propre = texte.trim();
    if (!propre) return;
    setErreur('');
    voix.current!.interrompre();
    ajouter('conseiller', propre);
    setActivite('reflexion');
    try {
      const reponse = await envoyerAuSimulateur(sessionId.current, propre);
      if (reponse.note_sur_20 !== undefined) {
        setDebrief({ texte: nettoyerDebrief(reponse.output), note: reponse.note_sur_20 });
        setPhase('debrief');
        enregistreur.current.liberer();
        voix.current!.fermer();
      } else if (estFin(propre)) {
        ajouter('systeme', reponse.output);
      } else {
        ajouter('client', reponse.output);
        if (voixActive) voix.current!.dire(reponse.output).catch((e) => setErreur(message(e)));
      }
    } catch (e) {
      setErreur(message(e));
    } finally {
      setActivite('libre');
    }
  }

  async function basculerMicro() {
    if (activite === 'libre') {
      setErreur('');
      voix.current!.interrompre();
      try {
        await enregistreur.current.demarrer();
        debutEnregistrement.current = Date.now();
        setDuree(0);
        setActivite('enregistrement');
      } catch (e) {
        setMicro(false);
        setErreur(message(e));
      }
      return;
    }
    if (activite !== 'enregistrement') return;

    const dureeEnregistree = (Date.now() - debutEnregistrement.current) / 1000;
    const audio = await enregistreur.current.arreter();
    if (dureeEnregistree < 0.6 || audio.size < 1000) {
      setActivite('libre');
      setErreur('Enregistrement trop court : appuyez, parlez, puis appuyez de nouveau pour envoyer.');
      return;
    }
    setActivite('transcription');
    try {
      const texte = await transcrire(audio);
      if (!texte) {
        setActivite('libre');
        setErreur("Je n'ai rien entendu. Vérifiez votre micro et réessayez.");
        return;
      }
      await envoyer(texte);
    } catch (e) {
      setErreur(message(e));
      setActivite('libre');
    }
  }

  // La touche Espace fait la même chose que le bouton micro (hors zone de texte).
  const basculerMicroRef = useRef(basculerMicro);
  basculerMicroRef.current = basculerMicro;
  const surTouche = useCallback((e: KeyboardEvent) => {
    if (e.code !== 'Space' || e.repeat) return;
    const cible = e.target as HTMLElement;
    if (cible.closest('input, textarea, button, summary')) return;
    e.preventDefault();
    basculerMicroRef.current();
  }, []);
  useEffect(() => {
    if (phase !== 'simulation' || !micro) return;
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [phase, micro, surTouche]);

  function envoyerSaisie(e: FormEvent) {
    e.preventDefault();
    const texte = saisie;
    setSaisie('');
    void envoyer(texte);
  }

  function basculerVoix() {
    if (voixActive) voix.current!.interrompre();
    else voix.current!.connecter().catch((e) => setErreur(message(e)));
    setVoixActive(!voixActive);
  }

  const occupe = activite === 'transcription' || activite === 'reflexion';
  const clientParle = etatVoix === 'parle';

  let libelleMicro = 'Appuyez pour parler';
  let detailMicro = 'ou touche Espace';
  if (activite === 'enregistrement') {
    libelleMicro = 'Appuyez pour envoyer';
    detailMicro = `Enregistrement… ${formaterDuree(duree)}`;
  } else if (activite === 'transcription') {
    libelleMicro = 'Transcription…';
    detailMicro = 'on écrit ce que vous avez dit';
  } else if (activite === 'reflexion') {
    libelleMicro = 'Le client réfléchit…';
    detailMicro = 'quelques secondes';
  } else if (clientParle) {
    libelleMicro = 'Couper et répondre';
    detailMicro = 'le client parle…';
  }

  const consignes = (
    <>
      <p>{scenario.situation}</p>
      <div className="regles">
        <div>
          <h3>Vous pouvez</h3>
          <ul>
            {scenario.vousPouvez.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Vous ne pouvez pas</h3>
          <ul>
            {scenario.vousNePouvezPas.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );

  return (
    <div className="page">
      <header className="entete">
        <div>
          <h1>Simulateur vocal</h1>
          <p className="sous-titre">{scenario.titre} · formation des conseillers clientèle</p>
        </div>
        {phase === 'simulation' && (
          <button
            type="button"
            className={`bouton-voix ${voixActive ? '' : 'coupee'}`}
            onClick={basculerVoix}
            title={voixActive ? 'Couper la voix du client' : 'Remettre la voix du client'}
          >
            {voixActive ? `🔊 Voix : ${LIBELLE_VOIX[etatVoix]}` : '🔇 Voix coupée'}
          </button>
        )}
      </header>

      {erreur && (
        <div className="erreur" role="alert">
          <span>{erreur}</span>
          <button type="button" onClick={() => setErreur('')} aria-label="Fermer le message">
            ✕
          </button>
        </div>
      )}

      {phase === 'accueil' && (
        <main className="accueil">
          <section className="carte">
            <h2>🎓 La situation</h2>
            {consignes}
          </section>
          <section className="carte">
            <h2>🎙️ Comment ça marche</h2>
            <ol>
              <li>Appuyez sur le micro (ou la touche Espace) et accueillez le client à voix haute.</li>
              <li>Appuyez de nouveau pour envoyer. Le client vous répond à voix haute.</li>
              <li>Pour lui couper la parole, appuyez simplement sur le micro.</li>
              <li>
                Quand vous avez fini, appuyez sur <strong>Terminer et voir ma note</strong> : vous recevez une
                note sur 20 et un débrief.
              </li>
            </ol>
            <button type="button" className="bouton-principal" onClick={commencer}>
              Commencer la simulation
            </button>
            <p className="discret">Le navigateur va demander l'accès au micro.</p>
          </section>
        </main>
      )}

      {phase === 'simulation' && (
        <>
          <details className="rappel">
            <summary>📋 Rappel de la situation et de ce que vous pouvez proposer</summary>
            {consignes}
          </details>

          <main className="conversation" aria-live="polite">
            {messages.length === 0 && (
              <p className="vide">Le client est au guichet, furieux. À vous de l'accueillir.</p>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`bulle ${m.role}`}>
                {m.role !== 'systeme' && (
                  <span className="auteur">{m.role === 'conseiller' ? 'Vous' : 'M. Rakotomalala'}</span>
                )}
                <p>{m.texte}</p>
              </div>
            ))}
            {activite === 'reflexion' && (
              <div className="bulle client attente">
                <span className="auteur">M. Rakotomalala</span>
                <p>
                  <span className="points">
                    <i />
                    <i />
                    <i />
                  </span>
                </p>
              </div>
            )}
            <div ref={finConversation} />
          </main>

          <footer className="commandes">
            {micro && (
              <button
                type="button"
                className={`micro ${activite} ${clientParle ? 'client-parle' : ''}`}
                onClick={basculerMicro}
                disabled={occupe}
                aria-label={libelleMicro}
              >
                <span className="icone">{activite === 'enregistrement' ? '■' : '🎙️'}</span>
                <span className="texte">
                  <strong>{libelleMicro}</strong>
                  <small>{detailMicro}</small>
                </span>
              </button>
            )}
            <form className="saisie" onSubmit={envoyerSaisie}>
              <input
                value={saisie}
                onChange={(e) => setSaisie(e.target.value)}
                placeholder={micro ? '…ou écrivez votre réponse' : 'Écrivez votre réponse au client'}
                disabled={occupe || activite === 'enregistrement'}
              />
              <button type="submit" disabled={occupe || activite === 'enregistrement' || !saisie.trim()}>
                Envoyer
              </button>
            </form>
            <button
              type="button"
              className="terminer"
              onClick={() => void envoyer('FIN')}
              disabled={occupe || activite === 'enregistrement'}
            >
              Terminer et voir ma note
            </button>
          </footer>
        </>
      )}

      {phase === 'debrief' && debrief && (
        <main className="debrief">
          <section className="carte">
            <Markdown>{debrief.texte}</Markdown>
            <button type="button" className="bouton-principal" onClick={commencer}>
              Nouvelle simulation
            </button>
          </section>
          <details className="carte">
            <summary>Revoir la conversation</summary>
            {messages
              .filter((m) => m.role !== 'systeme' && !(m.role === 'conseiller' && estFin(m.texte)))
              .map((m) => (
                <p key={m.id} className="ligne">
                  <strong>{m.role === 'conseiller' ? 'Vous' : 'Client'} :</strong> {m.texte}
                </p>
              ))}
          </details>
        </main>
      )}
    </div>
  );
}
