// Rubrique « Politiques publiques ». Node 20, sans dépendance, aucun téléchargement.
//
// Relie les fiches éditoriales (data/politiques/fiches/*.json) et les séries budgétaires (data/politiques/budget.json) aux données déjà collectées
// par le site : bibliothèque documentaire, Journal officiel, propositions de loi, amendements et questions parlementaires.
// Résultat : data/politiques/liens.json, seul fichier écrit par ce programme.
//
// Règles (identiques à celles des chantiers institutionnels, dont le moteur de rapprochement est réutilisé) :
//  • un document cité par une fiche l'est par son identifiant unique, jamais par une adresse recopiée ;
//  • un rapprochement par mots-clés reste une suggestion à valider ; il ne modifie jamais une fiche ;
//  • la publication d'une loi de finances ou une nouvelle étape d'un texte cité signale la fiche, l'éditeur décide.
//
// À lancer après collecteur/chantiers.mjs, qui fournit les notices des questions parlementaires : node collecteur/politiques.mjs
// Variable : RECAP_FILE (les points à valider sont ajoutés au récapitulatif de la veille institutionnelle).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rapprocher } from './chantiers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'data/politiques');
export const RUBRIQUE = '_rubrique';                      // sources des séries budgétaires et des repères par thématique
const lire = (f, defaut) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { if (e.code === 'ENOENT' && defaut !== undefined) return defaut; throw new Error(`${f} : ${e.code === 'ENOENT' ? 'fichier introuvable' : `JSON invalide (${e.message})`}`); } };

// identifiants inscrits dans les champs « source » et « liens » d'un objet, à tous les niveaux
export function sourcesDe(o, ids = new Set()) {
  if (Array.isArray(o)) o.forEach(x => sourcesDe(x, ids));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (k === 'source' || k === 'liens') [].concat(v || []).forEach(x => ids.add(x)); else sourcesDe(v, ids);
  }
  return ids;
}

// une fiche est présentée au moteur des chantiers sous la forme qu'il attend ; les articles de loi (politiques.json, « textes ») ont leur propre notice
export const enDossier = (f, textes) => ({ id: f.id, titre: f.titre, verifie_le: f.verifie_le, recherche: f.recherche, liens: { tout: [...sourcesDe(f)].filter(id => !textes[id]) } });

export function charger() {
  const base = lire('data/politiques/politiques.json');
  const budget = lire('data/politiques/budget.json');
  // mesures et conséquences du tableau de bord : lues dans le chantier, jamais recopiées
  const chantier = lire('data/institutionnel/chantiers.json').chantiers.find(c => c.id === budget.tableau?.chantier);
  return { base, budget, chantier, fiches: base.fiches.map(id => lire(`data/politiques/fiches/${id}.json`)) };
}

export function donneesDuSite() {
  const bib = new Map((lire('data/institutionnel/bibliotheque.json', {}).documents || []).map(d => [d.id, d]));
  for (const f of ['data/institutionnel/bibliotheque-editoriale.json', 'data/politiques/documents.json']) for (const d of lire(f, {}).documents || []) bib.set(d.id, d);
  // les questions ne sont pas téléchargées une seconde fois : notices déjà retenues pour les chantiers
  const questions = Object.entries(lire('data/institutionnel/chantiers-liens.json', {}).references || {}).filter(([, r]) => r.famille === 'questions')
    .map(([id, r]) => ({ id, titre: r.titre, type: r.type, date: r.date, reponse: r.etape === 'Réponse publiée' ? r.date : '', texte: '', url: r.url }));
  return { bibliotheque: [...bib.values()], jo: lire('data/institutionnel/jo.json', {}).textes || [], dossiers: lire('legislatif-data.json', {}).dossiers || [],
    amendements: lire('data/legislatif/amendements.json', {}).amendements || [], questions };
}

// sources citées par les écrans communs : séries, analyses, tableau de bord, repères par thématique
export const sourcesCommunes = ({ base, budget, chantier }) => sourcesDe([budget.actualite, budget.series, budget.analyses, budget.inflation, base.thematiques, chantier?.mesures, chantier?.consequences, chantier?.comparatif]);

export function relier({ base, budget, chantier, fiches }, donnees, precedent, aujourdhui) {
  const dossiers = [...fiches.map(f => enDossier(f, base.textes || {})), { id: RUBRIQUE, titre: 'Politiques publiques : budget et thématiques', verifie_le: base.maj, recherche: {}, liens: { tout: [...sourcesCommunes({ base, budget, chantier })] } }];
  return rapprocher(dossiers, donnees, precedent, aujourdhui);
}

export function recapitulatif(alertes) {
  if (!alertes.length) return '';
  const l = ['', '### Politiques publiques : points à valider', ''], par = new Map();
  for (const a of alertes) par.set(a.titre, [...(par.get(a.titre) || []), a.message]);
  for (const [t, m] of par) { l.push(`**${t}**`); m.slice(0, 10).forEach(x => l.push(`- ${x}`)); if (m.length > 10) l.push(`- et ${m.length - 10} autre(s)`); l.push(''); }
  l.push("Aucune fiche n'a été modifiée : elles se mettent à jour dans `data/politiques/fiches/`.");
  return l.join('\n') + '\n';
}

function main() {
  const aujourdhui = new Date().toISOString().slice(0, 10), precedent = lire('data/politiques/liens.json', null);
  const contenu = charger(), r = relier(contenu, donneesDuSite(), precedent, aujourdhui);
  const limite = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);          // journal des signalements : 90 jours
  const sortie = path.join(DOSSIER, 'liens.json');
  fs.writeFileSync(sortie + '.tmp', JSON.stringify({ note: 'Produit par collecteur/politiques.mjs (workflow « Veille institutionnelle »). Ne pas modifier à la main : les fiches sont dans data/politiques/fiches/.',
    controle_le: aujourdhui, fiches: r.fiches, references: r.references, alertes: [...r.alertes, ...(precedent?.alertes || []).filter(a => a.le >= limite)] }, null, 1) + '\n');
  fs.renameSync(sortie + '.tmp', sortie);
  console.log(`politiques publiques : ${contenu.fiches.length} fiches, ${Object.keys(r.references).length} références, ${r.alertes.length} signalement(s)`);
  for (const [id, f] of Object.entries(r.fiches)) if (f.introuvables.length) console.warn(`  ${id} : identifiant(s) introuvable(s) ${f.introuvables.join(', ')}`);
  if (process.env.RECAP_FILE) fs.appendFileSync(process.env.RECAP_FILE, recapitulatif(r.alertes));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error('Échec : ' + e.message); process.exit(1); }
}
