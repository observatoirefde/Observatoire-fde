// Veille institutionnelle → module « Chantiers institutionnels ». Node 20, sans dépendance.
//
// Rapproche les fiches éditoriales (data/institutionnel/chantiers.json) des documents déjà collectés par le site :
//  • bibliothèque documentaire et Journal officiel (data/institutionnel/bibliotheque.json, bibliotheque-editoriale.json, jo.json) ;
//  • propositions de loi (legislatif-data.json) et amendements des élus FDE (data/legislatif/amendements.json) ;
//  • questions des députés et réponses des ministres (données ouvertes de l'Assemblée nationale), téléchargées ici seulement si collecteur/questions.mjs ne l'a pas déjà fait.
// Résultat : data/institutionnel/chantiers-liens.json, seul fichier écrit par ce programme.
//
// Règles :
//  • un lien « confirmé » vient d'un identifiant unique inscrit par l'éditeur dans la fiche ;
//  • un rapprochement par mots-clés reste une « suggestion » à valider ; il ne modifie jamais la fiche ;
//  • l'état d'avancement d'un chantier n'est ni calculé ni modifié ici : le programme signale, l'éditeur décide.
//
// Utilisation : node collecteur/chantiers.mjs [--sans-questions | --archives dossier] (archives : fichiers .zip de l'Assemblée déjà téléchargés, par exemple par collecteur/questions.mjs ; un fichier absent est téléchargé)
// Variables : RECAP_FILE (les points à valider sont ajoutés à la fin du récapitulatif de la veille institutionnelle).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { norm, decode } from './institutionnel.mjs';
import { lireZip } from './contentieux.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'data/institutionnel');
const UA = { 'User-Agent': 'observatoire-fde-veille-institutionnelle' };
const lireJson = (f, defaut) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return defaut; throw new Error(`${path.relative(ROOT, f)} : JSON invalide (${e.message})`); } };
const ecrireJson = (f, obj) => { fs.writeFileSync(f + '.tmp', JSON.stringify(obj, null, 1) + '\n'); fs.renameSync(f + '.tmp', f); };

export const STATUTS = ['Annoncé', 'En consultation', "En cours d'élaboration", "En cours d'examen parlementaire", "En attente d'arbitrage",
  'Adopté', 'En cours de mise en œuvre', 'Mis en œuvre', 'Suspendu', 'Abandonné', 'État non confirmé'];
export const TYPES_EVENEMENT = ['annonce', 'recommandation', 'proposition', 'decision', 'mise_en_oeuvre', 'etape'];
const MAX_SUGGESTIONS = 12;                              // par fiche et par famille de documents, les plus récentes d'abord

// ---------- Questions parlementaires (données ouvertes de l'Assemblée nationale) ----------
export const BASE_AN = 'https://data.assemblee-nationale.fr/static/openData/repository/17/questions/';
export const FICHIERS_QUESTIONS = ['questions_ecrites/Questions_ecrites.json.zip', 'questions_gouvernement/Questions_gouvernement.json.zip',
  'questions_orales_sans_debat/Questions_orales_sans_debat.json.zip'];
const TYPES_Q = { QE: 'Question écrite', QG: 'Question au Gouvernement', QOSD: 'Question orale' };
// une question est retenue si elle vise les Français de l'étranger dans son titre ou dans le texte même de la question
const VISE_FDE = /francais(es)? (de l'etranger|(et francais )?(etablis|residant|vivant|installes|expatries) (hors de france|a l'etranger))|expatries francais|enseignement francais a l'etranger|\baefe\b|caisse des francais|lycees? francais a l'etranger|elections? consulaires?|entrepreneurs francais (de|a) l'etranger/;
const texte = h => decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const liste = x => Array.isArray(x) ? x : x ? [x] : [];

export function lireQuestion(brut) {
  const q = brut.question || brut, dernier = o => liste(o).at(-1);
  const tq = dernier(q.textesQuestion?.texteQuestion), tr = dernier(q.textesReponse?.texteReponse);
  const analyse = q.indexationAN?.analyses?.analyse, titre = texte([].concat(q.indexationAN?.teteAnalyse || [], analyse || []).join(' '));
  const depot = tq?.infoJO?.dateJO || '', reponse = tr?.infoJO?.dateJO || '';
  return { id: q.uid, titre, type: TYPES_Q[q.type] || 'Question', depot: depot.slice(0, 10), reponse: reponse.slice(0, 10), date: (reponse || depot).slice(0, 10),
    texte: texte(tq?.texte), corps: texte(tr?.texte), url: `https://www.assemblee-nationale.fr/dyn/17/questions/${q.uid}` };
}
// les questions orales n'ont pas de texte séparé : le début de l'échange tient lieu de question
export const viseFDE = q => VISE_FDE.test(norm(q.titre + ' ' + (q.texte || q.corps.slice(0, 1500))));

// après une coupure, le téléchargement reprend à l'octet où il s'est arrêté (en-tête Range), tant que le fichier n'a pas changé (If-Range) ;
// abandon après trois tentatives de suite sans aucun octet reçu, ou vingt tentatives en tout
export async function telecharger(url, attente = 5000) {
  let morceaux = [], recus = 0, etag = '', vides = 0, derniere;
  for (let i = 1; i <= 20 && vides < 3; i++) {
    const avant = recus;
    try {
      const reprise = recus && etag ? { Range: `bytes=${recus}-`, 'If-Range': etag } : {};
      const r = await fetch(url, { headers: { ...UA, ...reprise }, signal: AbortSignal.timeout(180000) });
      if (!r.ok) { await r.body?.cancel(); throw new Error(`HTTP ${r.status}`); }
      const plage = r.status === 206 ? /^bytes (\d+)-\d+\/(\d+)$/.exec(r.headers.get('content-range') || '') : null;
      if (r.status === 206 && (!plage || +plage[1] !== recus)) { morceaux = []; recus = 0; etag = ''; await r.body?.cancel(); throw new Error('reprise incohérente'); }
      if (!plage) { morceaux = []; recus = 0; etag = r.headers.get('etag') || ''; if (etag.startsWith('W/')) etag = ''; }
      // réponse compressée à la volée (cas de la page de maintenance) : la taille annoncée est celle du contenu compressé, elle ne se compare pas
      // aux octets reçus, et une reprise à l'octet près est impossible
      const compresse = !plage && !!r.headers.get('content-encoding'); if (compresse) etag = '';
      const total = plage ? +plage[2] : compresse ? 0 : +r.headers.get('content-length') || 0;
      for await (const m of r.body) { morceaux.push(m); recus += m.length; }
      if (total && recus !== total) throw new Error(`fichier incomplet (${recus} octets sur ${total})`);
      return Buffer.concat(morceaux);
    } catch (e) { derniere = e; }
    vides = recus > avant ? 0 : vides + 1;
    if (vides < 3) await new Promise(ok => setTimeout(ok, attente));
  }
  throw new Error(`${url} : ${derniere.message} (${recus} octets reçus)`);
}

// en maintenance, le site de l'Assemblée renvoie une page HTML à la place du fichier, avec un code de réussite (HTTP 200)
export function ouvrirArchive(buf, controleSeul = false) {
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error("le fichier reçu n'est pas une archive ZIP (site en maintenance ?)");
  return controleSeul ? [] : lireZip(buf);
}

// un fichier en panne n'empêche pas la lecture des autres : l'erreur est rendue avec les questions déjà lues
// cites : identifiants inscrits dans les fiches, toujours conservés
export async function collecterQuestions(lire = telecharger, cites = new Set()) {
  const out = [], erreurs = [];
  for (const f of FICHIERS_QUESTIONS) {
    let fichiers;
    try { fichiers = ouvrirArchive(await lire(BASE_AN + f)); } catch (e) { erreurs.push(`questions de l'Assemblée nationale : ${e.message}`); continue; }
    for (const { nom, contenu } of fichiers) {
      if (!nom.endsWith('.json')) continue;
      const q = lireQuestion(JSON.parse(contenu.toString('utf8')));
      if (q.id && (cites.has(q.id) || viseFDE(q))) out.push(q);
    }
  }
  return { questions: out.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)), erreurs };
}

// ---------- Index commun : un identifiant unique → une référence ----------
export function indexer({ bibliotheque = [], jo = [], dossiers = [], amendements = [], questions = [] }) {
  const ix = new Map();
  for (const d of bibliotheque) ix.set(d.id, { famille: 'bibliotheque', titre: d.titre, institution: d.institution, type: d.type, date: d.date || '', url: d.source });
  for (const t of jo) ix.set(t.id, { famille: 'jo', titre: t.titre, institution: 'Journal officiel', type: t.nature, date: t.date_publication || '', url: t.source });
  for (const d of dossiers) ix.set(d.id, { famille: 'dossiers', titre: d.title.charAt(0).toUpperCase() + d.title.slice(1), institution: d.chamber, type: 'Proposition de loi', auteur: d.author, date: d.deposit || '', etape: d.status, etape_le: d.when || d.deposit || '', clos: !!d.closed, url: d.url });
  for (const a of amendements) ix.set(a.id, { famille: 'amendements', titre: `Amendement n° ${a.num}${a.article ? ', ' + a.article.replace(/^(Article|Après|Avant)/, m => m.toLowerCase()) : ''} (${a.texte})`, institution: a.ch === 'SN' ? 'Sénat' : 'Assemblée nationale', type: 'Amendement', auteur: a.auteur, date: a.date || '', etape: a.statut, final: a.final?.sort, objet: a.objet, url: a.url });
  // une question déjà inscrite dans la bibliothèque garde sa notice : pas de doublon
  for (const q of questions) if (!ix.has(q.id)) ix.set(q.id, { famille: 'questions', titre: q.titre, institution: 'Assemblée nationale', type: q.type, date: q.date, etape: q.reponse ? 'Réponse publiée' : 'Sans réponse', url: q.url });
  return ix;
}

// identifiants cités par une fiche (liens et sources des faits), sans répétition
export function identifiantsCites(c) {
  const ids = new Set(Object.values(c.liens || {}).flat());
  const ajoute = s => liste(s).forEach(x => ids.add(x));
  ajoute(c.statut_justification?.source); ajoute(c.derniere_evolution?.source);
  for (const k of ['chronologie', 'decisions', 'en_attente', 'echeances']) for (const e of c[k] || []) ajoute(e.source);
  for (const k of ['resume_sources', 'contexte_sources', 'enjeux_sources']) ajoute(c[k]);
  for (const e of [...(c.mesures || []), ...(c.consequences || []), ...(c.comparatif?.etapes || [])]) ajoute(e.source);
  return [...ids].filter(Boolean);
}

// ---------- Suggestions par mots-clés : jamais confirmées automatiquement ----------
export function suggerer(c, donnees) {
  const motifs = (c.recherche?.motifs || []).map(m => new RegExp(m));
  if (!motifs.length) return {};
  const exclus = (c.recherche?.exclure || []).map(m => new RegExp(m));
  const vus = new Set([...identifiantsCites(c), ...(c.recherche?.ecartes || [])]);
  const ok = t => { const n = norm(t); return motifs.some(m => m.test(n)) && !exclus.some(m => m.test(n)); };
  const garder = (l, date) => { const r = l.filter(x => !vus.has(x.id)).sort((a, b) => (b[date] || '').localeCompare(a[date] || '') || a.id.localeCompare(b.id)); return { total: r.length, ids: r.slice(0, MAX_SUGGESTIONS).map(x => x.id) }; };
  const out = {
    bibliotheque: garder((donnees.bibliotheque || []).filter(d => ok(d.titre + ' ' + (d.resume || ''))), 'date'),
    jo: garder((donnees.jo || []).filter(t => ok(t.titre)), 'date_publication'),
    dossiers: garder((donnees.dossiers || []).filter(d => ok(d.title)), 'when'),
    amendements: garder((donnees.amendements || []).filter(a => a.fde && ok(a.objet)), 'date'),
    questions: garder((donnees.questions || []).filter(q => ok(q.titre + ' ' + q.texte.slice(0, 600))), 'date'),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v.total));
}

// ---------- Rapprochement complet ----------
export function rapprocher(chantiers, donnees, precedent, aujourdhui) {
  const ix = indexer(donnees), prec = precedent?.fiches || {}, premier = !precedent;
  const anciennes = precedent?.references || {}, fiches = {}, utiles = new Set(), alertes = [];
  for (const c of chantiers) {
    const cites = identifiantsCites(c), avant = prec[c.id] || {};
    const signaler = (type, id, message) => { if (!premier && prec[c.id]) alertes.push({ chantier: c.id, titre: c.titre, type, id, message, le: aujourdhui }); };
    // étapes et sorts des textes rattachés : tout changement est signalé, le statut de la fiche reste inchangé
    const etapes = {};
    for (const id of cites) {
      const r = ix.get(id); if (!r) continue;
      if (!r.etape || (r.famille !== 'dossiers' && r.famille !== 'amendements')) continue;
      etapes[id] = r.etape + (r.etape_le ? '|' + r.etape_le : '');
      if (avant.etapes?.[id] && avant.etapes[id] !== etapes[id]) signaler('etape', id, `Nouvelle étape : ${r.titre} : ${r.etape}`);
    }
    const suggestions = suggerer(c, donnees), dejaVus = new Set(Object.values(avant.suggestions || {}).flatMap(s => s.ids));
    for (const s of Object.values(suggestions)) for (const id of s.ids) {
      const r = ix.get(id), nouveau = !dejaVus.has(id) && r.date > (precedent?.controle_le || aujourdhui).slice(0, 7);
      if (nouveau) signaler('suggestion', id, `À rapprocher ? ${r.type} : ${r.titre}`);
    }
    // un texte rattaché a évolué après la dernière vérification éditoriale : la fiche est signalée jusqu'à sa mise à jour
    const a_revoir = cites.filter(id => { const r = ix.get(id); return r?.famille === 'dossiers' && r.etape_le > c.verifie_le; });
    // publication attendue au Journal officiel (promulgation d'une loi) : la fiche est signalée jusqu'à sa mise à jour
    const attendus = (c.recherche?.actualiser_si || []).map(m => new RegExp(m));
    for (const t of attendus.length ? donnees.jo || [] : []) {
      if (t.date_publication < c.verifie_le || cites.includes(t.id) || !attendus.some(m => m.test(norm(t.titre)))) continue;
      a_revoir.push(t.id);
      if (!(avant.a_revoir || []).includes(t.id)) signaler('promulgation', t.id, `Publié au Journal officiel : ${t.titre} : montants et état de la fiche à mettre à jour`);
    }
    const echues = (c.echeances || []).filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.date < aujourdhui && e.date >= c.verifie_le).map(e => e.date);
    for (const d of echues) if (!(avant.echues || []).includes(d)) signaler('echeance', d, `Échéance passée le ${d.split('-').reverse().join('/')} : fiche à vérifier`);
    const introuvables = cites.filter(id => !ix.has(id) && !anciennes[id]);
    for (const id of introuvables) if (!(avant.introuvables || []).includes(id)) alertes.push({ chantier: c.id, titre: c.titre, type: 'introuvable', id, message: `Identifiant introuvable dans les données du site : ${id}`, le: aujourdhui });
    fiches[c.id] = { etapes, suggestions, a_revoir, echues, introuvables };
    [...cites, ...a_revoir, ...Object.values(suggestions).flatMap(s => s.ids)].forEach(id => utiles.add(id));
  }
  // une référence confirmée qui disparaît d'une source conserve sa dernière notice connue
  const references = {};
  for (const id of [...utiles].sort()) { const r = ix.get(id) || anciennes[id]; if (r) references[id] = Object.fromEntries(Object.entries(r).filter(([k, v]) => k !== 'objet' && v !== '' && v != null)); }
  return { fiches, references, alertes };
}

export function recapitulatif(alertes, erreurs = []) {
  if (!alertes.length && !erreurs.length) return '';
  const l = ['', '### Chantiers institutionnels : points à valider', ''];
  const par = new Map(); for (const a of alertes) par.set(a.titre, [...(par.get(a.titre) || []), a.message]);
  for (const [t, m] of par) { l.push(`**${t}**`); m.slice(0, 10).forEach(x => l.push(`- ${x}`)); if (m.length > 10) l.push(`- et ${m.length - 10} autre(s)`); l.push(''); }
  if (alertes.length) l.push("Aucun état d'avancement n'a été modifié : les fiches se mettent à jour dans `data/institutionnel/chantiers.json`.");
  erreurs.forEach(e => l.push(`- Erreur : ${e}`));
  return l.join('\n') + '\n';
}

// ---------- Programme principal ----------
async function main() {
  const aujourdhui = new Date().toISOString().slice(0, 10), sortie = path.join(DOSSIER, 'chantiers-liens.json');
  const base = lireJson(path.join(DOSSIER, 'chantiers.json'), null);
  if (!base) throw new Error('data/institutionnel/chantiers.json introuvable');
  const precedent = lireJson(sortie, null), erreurs = [];
  const bib = new Map((lireJson(path.join(DOSSIER, 'bibliotheque.json'), {}).documents || []).map(d => [d.id, d]));
  for (const d of lireJson(path.join(DOSSIER, 'bibliotheque-editoriale.json'), {}).documents || []) bib.set(d.id, d);
  let questions = [], questions_le = precedent?.questions_le || null;
  if (!process.argv.includes('--sans-questions')) {
    const i = process.argv.indexOf('--archives'), dossier = i > 0 && process.argv[i + 1];
    const q = await collecterQuestions(dossier ? u => { const f = path.join(dossier, path.basename(u)); return fs.existsSync(f) ? fs.readFileSync(f) : telecharger(u); } : undefined, new Set(base.chantiers.flatMap(identifiantsCites)));
    questions = q.questions; erreurs.push(...new Set(q.erreurs));   // même cause pour les trois fichiers : une seule ligne
    if (!q.erreurs.length) questions_le = aujourdhui;
  }
  const donnees = { bibliotheque: [...bib.values()], jo: lireJson(path.join(DOSSIER, 'jo.json'), {}).textes || [],
    dossiers: lireJson(path.join(ROOT, 'legislatif-data.json'), {}).dossiers || [], amendements: lireJson(path.join(ROOT, 'data/legislatif/amendements.json'), {}).amendements || [], questions };
  const r = rapprocher(base.chantiers, donnees, precedent, aujourdhui);
  // source des questions absente ou incomplète : les rapprochements précédents restent affichés
  if ((!questions.length || erreurs.length) && precedent) for (const [id, f] of Object.entries(r.fiches)) {
    const q = precedent.fiches?.[id]?.suggestions?.questions; if (!q) continue;
    f.suggestions.questions = q; q.ids.forEach(i => { if (!r.references[i] && precedent.references[i]) r.references[i] = precedent.references[i]; });
  }
  // journal des signalements : 90 jours
  const limite = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const journal = [...r.alertes, ...(precedent?.alertes || []).filter(a => a.le >= limite)];
  ecrireJson(sortie, { note: 'Produit par collecteur/chantiers.mjs (workflow « Veille institutionnelle »). Ne pas modifier à la main : les fiches sont dans chantiers.json.',
    controle_le: aujourdhui, questions_le, erreurs, fiches: r.fiches, references: r.references, alertes: journal });
  const nb = Object.values(r.fiches).reduce((n, f) => n + Object.values(f.suggestions).reduce((m, s) => m + s.total, 0), 0);
  console.log(`chantiers : ${base.chantiers.length} fiches, ${Object.keys(r.references).length} références, ${nb} rapprochements à valider, ${r.alertes.length} signalement(s)${erreurs.length ? ' ; ' + erreurs.join(' ; ') : ''}`);
  const manquants = Object.entries(r.fiches).filter(([, f]) => f.introuvables.length);
  manquants.forEach(([id, f]) => console.warn(`  ${id} : identifiant(s) introuvable(s) ${f.introuvables.join(', ')}`));
  if (process.env.RECAP_FILE) fs.appendFileSync(process.env.RECAP_FILE, recapitulatif(r.alertes, erreurs));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error('Échec : ' + e.message); process.exit(1); });
}
