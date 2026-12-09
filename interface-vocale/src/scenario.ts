// Consignes affichées à l'apprenant avant et pendant la simulation.
// ⚠️ Elles reprennent le message d'accueil du nœud « Chat simulateur » :
//    si vous changez de scénario dans n8n, mettez aussi ce fichier à jour.

export const scenario = {
  titre: 'Client difficile · BOA Madagascar',
  situation:
    "Vous êtes conseiller(ère) clientèle à l'agence BOA Madagascar d'Analakely. Un client très mécontent arrive au guichet après 40 minutes de queue. Nous sommes jeudi, 10 h.",
  vousPouvez: [
    'Ouvrir une réclamation GAB prioritaire : réponse sous 48 h ouvrées, recrédit au plus tard sous 5 jours ouvrés si l’anomalie est confirmée.',
    'Proposer un retrait au guichet sur le solde disponible du client.',
    'Proposer un rappel du chef d’agence aujourd’hui après 15 h.',
  ],
  vousNePouvezPas: [
    'Recréditer le compte ou rembourser en espèces avant la fin du contrôle.',
    'Promettre le résultat du contrôle.',
  ],
};
