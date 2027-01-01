// Veille → « Questions parlementaires » (route #questions). Node 20, sans dépendance.
//
// Retient, pour tous les auteurs, les questions des deux chambres qui concernent les Français de l'étranger :
//  • Assemblée nationale : trois archives de la XVIIe législature (questions écrites, orales, au Gouvernement) ;
//  • Sénat : base complète des questions (export PostgreSQL). La table des questions vient en premier dans le fichier :
//    la lecture s'arrête à sa fin, soit environ 130 Mo reçus sur 285.
// Les questions des élus des Français de l'étranger sont aussi conservées quand elles portent sur un autre sujet (niveau « elu »).
// Résultat : data/questions/questions.json, seul fichier de données écrit par ce programme.
//
// Règles :
//  • chaque question garde le motif qui l'a fait retenir et la phrase où il figure ;
//  • les motifs, les questions écartées ou ajoutées par l'éditeur sont dans data/questions/reglages.json ;
//  • les thèmes sont ceux de la Veille institutionnelle (data/institutionnel/config.json) ;
//  • une source en panne garde ses données précédentes ; la panne et le retour à la normale sont signalés une fois chacun.
//
// Utilisation : node collecteur/questions.mjs [--archives dossier] [--senat fichier.zip] [--sans-senat] [--sans-assemblee]
//   --archives : dossier partagé avec collecteur/chantiers.mjs. Une archive absente du dossier est téléchargée et y est rangée.
// Variables : RECAP_FILE (récapitulatif de l'issue « Veille institutionnelle : nouveautés »).

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { norm, decode, classer } from './institutionnel.mjs';
import { BASE_AN, FICHIERS_QUESTIONS, lireQuestion, ouvrirArchive, telecharger } from './chantiers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SORTIE = path.join(ROOT, 'data/questions/questions.json');
const URL_SENAT = 'https://data.senat.fr/data/questions/questions.zip';
const UA = { 'User-Agent': 'observatoire-fde-veille-institutionnelle' };
const lireJson = (f, defaut) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return defaut; throw new Error(`${path.relative(ROOT, f)} : JSON invalide (${e.message})`); } };
const texte = h => decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const dernier = o => [].concat(o || []).at(-1);
const majuscule = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';

export const NIVEAUX = ['forte', 'moyenne', 'elu'];
export const ETATS = ['en_attente', 'repondue', 'retiree', 'caduque'];
export const SOURCES = { an: "Assemblée nationale", senat: 'Sénat' };

// ---------- Assemblée nationale ----------
// le nom de l'auteur n'est pas dans la notice (seul son identifiant y figure) : il est lu au début du texte officiel
const MOT_NOM = "(?:[A-ZÀ-ÖØ-Þ]\\.|[A-ZÀ-ÖØ-Þ][\\p{L}'’-]*|d['’][A-ZÀ-ÖØ-Þ][\\p{L}'’-]*)", LIEN = '(?:de|du|des|la|le|van|von|el|da|dos)';
const NOM = new RegExp(`(?:^|La parole est à )(?:M\\.|Mme)\\s+(${MOT_NOM}(?:\\s+(?:${LIEN}\\s+)*${MOT_NOM})+)`, 'u');
export const nomDansTexte = t => (NOM.exec(String(t || '')) || [])[1] || '';

export function lireQuestionAN(brut) {
  const b = brut.question || brut, q = lireQuestion(b), cl = b.cloture?.codeCloture || '';
  const ministere = b.minInt?.developpe || dernier(b.minAttribs?.minAttrib)?.denomination?.developpe || '';
  const etat = q.reponse || cl === 'REP_PUB' ? 'repondue' : cl === 'FM' ? 'caduque' : cl ? 'retiree' : 'en_attente';
  return { id: q.id, chambre: 'an', type: b.type, numero: b.identifiant?.numero || '', titre: majuscule(texte(dernierTitre(b)) || q.titre), rubrique: texte(b.indexationAN?.rubrique),
    auteur: nomDansTexte(q.texte || q.corps), acteur: b.auteur?.identite?.acteurRef || '', groupe: b.auteur?.groupe?.abrege || '', ministere, depot: q.depot, reponse: q.reponse, etat,
    texte: q.texte || q.corps.slice(0, 1500), url: q.url };
}
const dernierTitre = b => [].concat(b.indexationAN?.analyses?.analyse || []).join(' ');

// ---------- Sénat ----------
// colonnes lues par leur nom : un ajout de colonne ne décale rien, une disparition arrête la lecture avec un message
const COLONNES = ['natquecod', 'numero', 'reference', 'titre', 'nom', 'prenom', 'circonscription', 'groupe', 'datejodepot', 'mindepotlib', 'mintranlib', 'minreplib1', 'datejorep1', 'sorquecod', 'etaquecod', 'txtque'];
const ECHAPPE = { n: ' ', t: ' ', r: ' ', '\\': '\\' };
export const champCopie = v => v === undefined || v === '\\N' ? '' : v.replace(/\\(.)/g, (m, c) => ECHAPPE[c] ?? c);

export function lireQuestionSenat(l) {
  const depot = l.datejodepot.slice(0, 10), reponse = l.datejorep1.slice(0, 10), s = l.sorquecod;
  const etat = reponse || s === '10' || l.etaquecod === '80' ? 'repondue' : s === '0' ? 'en_attente' : s === '70' || s === '100' ? 'caduque' : 'retiree';
  return { id: 'SN-' + l.reference, chambre: 'senat', type: l.natquecod, numero: l.numero, titre: texte(l.titre), rubrique: '', auteur: `${l.prenom} ${l.nom}`.trim(), acteur: '', groupe: l.groupe,
    ministere: l.minreplib1 || l.mintranlib || l.mindepotlib, depot, reponse, etat, texte: texte(l.txtque), fde: /hors de france/i.test(l.circonscription),
    url: `https://www.senat.fr/questions/base/${depot.slice(0, 4)}/q${l.reference}.html` };
}

// lit la table tam_questions au fil de l'eau ; rend les questions déposées depuis la date donnée
export async function lireBaseSenat(flux, depuis) {
  const inflate = zlib.createInflateRaw(), out = [];
  let entete = Buffer.alloc(0), saut = 0, reste = Buffer.alloc(0), idx = null, n = 0;
  const source = (async function* () {
    for await (const m of flux) {
      if (saut) { yield m; continue; }
      entete = Buffer.concat([entete, m]);
      if (entete.length < 30) continue;
      if (entete.readUInt32LE(0) !== 0x04034b50) throw new Error("le fichier reçu n'est pas une archive ZIP (site en maintenance ?)");
      const debut = 30 + entete.readUInt16LE(26) + entete.readUInt16LE(28);
      if (entete.length > debut) { saut = debut; yield entete.subarray(debut); }
    }
  })();
  const entree = Readable.from(source);
  entree.on('error', e => inflate.destroy(e));
  entree.pipe(inflate);
  try {
    for await (const d of inflate) {
      const b = reste.length ? Buffer.concat([reste, d]) : d;
      let p = 0, i;
      while ((i = b.indexOf(10, p)) >= 0) {
        if (!idx) {
          if (b[p] === 67) {                                       // « C » de COPY
            const m = /^COPY (?:\w+\.)?tam_questions \((.*)\) FROM/.exec(b.toString('utf8', p, i));
            if (m) {
              const cols = m[1].split(', '); idx = Object.fromEntries(COLONNES.map(c => [c, cols.indexOf(c)]));
              const absentes = COLONNES.filter(c => idx[c] < 0); if (absentes.length) throw new Error(`base du Sénat : colonne(s) absente(s) ${absentes.join(', ')}`);
            }
          }
        } else if (b[p] === 92 && b[p + 1] === 46 && i - p <= 3) {   // « \. » : fin de la table
          if (!out.length) throw new Error(`base du Sénat : aucune question depuis le ${depuis} sur ${n} lues`);
          return out;
        } else {
          n++;
          const v = b.toString('utf8', p, i).split('\t');
          if ((v[idx.datejodepot] || '') >= depuis && v[idx.datejodepot] !== '\\N') out.push(lireQuestionSenat(Object.fromEntries(COLONNES.map(c => [c, champCopie(v[idx[c]])]))));
        }
        p = i + 1;
      }
      reste = Buffer.from(b.subarray(p));
    }
  } finally { entree.destroy(); inflate.destroy(); }
  throw new Error(idx ? 'base du Sénat : fichier interrompu avant la fin de la table des questions' : 'base du Sénat : table des questions introuvable');
}

async function collecterSenat(depuis, fichier) {
  if (fichier) return lireBaseSenat(fs.createReadStream(fichier, { highWaterMark: 1 << 20 }), depuis);
  let derniere;
  for (let i = 1; i <= 3; i++) {
    const arret = new AbortController(), minuteur = setTimeout(() => arret.abort(new Error('délai de 8 minutes dépassé')), 480000);
    try {
      const r = await fetch(URL_SENAT, { headers: UA, signal: arret.signal });
      if (!r.ok) { await r.body?.cancel(); throw new Error(`HTTP ${r.status}`); }
      return await lireBaseSenat(r.body, depuis);
    } catch (e) { derniere = e; if (i < 3) await new Promise(ok => setTimeout(ok, 15000)); } finally { clearTimeout(minuteur); arret.abort(); }
  }
  throw derniere;
}

// ---------- Sélection ----------
// le titre du ministre et celui de l'auteur citent souvent les Français de l'étranger sans que la question les concerne : ils sont retirés
const TITRES = [/(ministre|ministere|secretaire d'etat)(?:(?! (sur|concernant|quant|que|si|au sujet|a propos) )[^.;]){0,260}?francais(es)? (de l'etranger|etablis hors de france|a l'etranger)/g,
  /(senat(eur|rice)s?|deputee?s?|circonscription) (des |representant les |elue?s? (par )?(les |des ))francais(es)? (de l'etranger|etablis hors de france)/g];
const sansTitres = t => TITRES.reduce((s, r) => s.replace(r, m => ' '.repeat(m.length)), t);

// norm() réduit les espaces et les accents : la position d'un motif se retrouve dans le texte d'origine mot par mot
function situer(original, r) {
  const rang = r.input.slice(0, r.index).split(' ').length - 1, mots = original.split(' ');
  const a = Math.max(0, rang - 14), z = Math.min(mots.length, rang + 20);
  return { motif: mots.slice(rang, rang + r[0].split(' ').length).join(' ').replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''),
    extrait: (a ? '… ' : '') + mots.slice(a, z).join(' ') + (z < mots.length ? ' …' : '') };
}

export function compiler(reglages) { return { forts: reglages.motifs_forts.map(m => new RegExp(m)), moyens: reglages.motifs_moyens.map(m => new RegExp(m)) }; }

// rend { niveau, motif, ou, extrait } ou null. Un motif fort suffit ; un motif moyen ne donne jamais un niveau « forte »
export function pertinence(q, motifs) {
  const original = `${q.titre}${q.rubrique ? ' | ' + q.rubrique : ''}`, titre = norm(original), corps = sansTitres(norm(q.texte));
  for (const [niveau, liste] of [['forte', motifs.forts], ['moyenne', motifs.moyens]]) {
    for (const m of liste) { const r = m.exec(titre); if (r) return { niveau, ou: 'titre', ...situer(original, r), extrait: '' }; }
    let premier = null;
    for (const m of liste) { const r = m.exec(corps); if (r && (!premier || r.index < premier.index)) premier = r; }
    if (premier) return { niveau, ou: 'texte', ...situer(q.texte, premier) };
  }
  return null;
}

// élus des Français de l'étranger : au Sénat, la circonscription figure dans la base ; à l'Assemblée, députés en fonction (identifiant) et élus de 2024 (nom)
export function elusFde(deputes) {
  return { ids: new Set(deputes.map(d => d.pa)), noms: new Set(deputes.flatMap(d => [d.elu2024, `${d.prenom} ${d.nom}`]).filter(Boolean).map(norm)) };
}

export function retenir(q, { motifs, reglages, config, elus }) {
  if (reglages.ecartees[q.id]) return null;
  const fde = q.chambre === 'senat' ? !!q.fde : elus.ids.has(q.acteur) || elus.noms.has(norm(q.auteur));
  let p = pertinence(q, motifs);
  if (reglages.ajoutees[q.id]) p = { niveau: 'forte', motif: reglages.ajoutees[q.id], ou: 'editeur', extrait: '' };
  if (!p && fde) p = { niveau: 'elu', motif: '', ou: 'auteur', extrait: '' };
  if (!p) return null;
  let themes = classer(`${q.titre} ${q.rubrique}`, config);
  if (themes[0] === 'Autres' && p.extrait) themes = classer(p.extrait, config);
  const { texte: _, acteur: __, rubrique: ___, fde: ____, ...reste } = q;
  return { ...reste, fde, ...p, themes };
}

// noms des députés : le plus fréquent parmi les questions du même identifiant (une lecture isolée peut être tronquée)
export function completerAuteurs(questions) {
  const par = new Map();
  for (const q of questions) if (q.acteur && q.auteur) { const c = par.get(q.acteur) || new Map(); c.set(q.auteur, (c.get(q.auteur) || 0) + 1); par.set(q.acteur, c); }
  for (const q of questions) if (q.acteur) q.auteur = [...(par.get(q.acteur) || [])].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  return questions;
}

// ---------- Récapitulatif ----------
const TYPES = { QE: 'Question écrite', QG: 'Question au Gouvernement', QOSD: 'Question orale' };
export function nouveautes(avant, apres) {
  if (!avant) return { questions: [], reponses: [] };
  const connus = new Map(avant.map(q => [q.id, q])), f = apres.filter(q => q.niveau === 'forte');
  return { questions: f.filter(q => !connus.has(q.id)), reponses: f.filter(q => connus.has(q.id) && connus.get(q.id).etat !== 'repondue' && q.etat === 'repondue') };
}
export function recapitulatif({ questions, reponses }, changements = []) {
  if (!questions.length && !reponses.length && !changements.length) return '';
  const l = ['', '### Questions parlementaires', ''], MAX = 15;
  const ligne = q => `- ${SOURCES[q.chambre]} · ${TYPES[q.type] || 'Question'} n° ${q.numero} · ${q.auteur || 'auteur non identifié'} · ${q.titre} · ${q.url}`;
  for (const [nom, liste] of [['Nouvelles questions', questions], ['Réponses publiées', reponses]]) if (liste.length) {
    l.push(`**${nom}** (${liste.length})`, ...liste.slice(0, MAX).map(ligne)); if (liste.length > MAX) l.push(`- et ${liste.length - MAX} autre(s)`); l.push('');
  }
  changements.forEach(c => l.push(`- ${c}`));
  return l.join('\n') + '\n';
}

// ---------- Collecte ----------
// lire(fichier) rend l'archive ; les trois archives doivent être lues pour remplacer les données de l'Assemblée
export async function collecterAN(lire, depuis) {
  const out = [];
  for (const f of FICHIERS_QUESTIONS) {
    const lues = ouvrirArchive(await lire(f)).filter(x => x.nom.endsWith('.json')).map(x => lireQuestionAN(JSON.parse(x.contenu.toString('utf8'))));
    if (!lues.length) throw new Error(`${path.basename(f)} ne contient aucune question`);
    out.push(...lues.filter(q => q.id && q.depot >= depuis));
  }
  return completerAuteurs(out);
}

// état d'une source après un passage : en cas d'échec, la date de dernière réussite est conservée
export function etatSource(avant, erreur, total, jour) {
  return erreur ? { ...avant, statut: 'erreur', erreur, en_panne_depuis: avant?.en_panne_depuis || jour } : { statut: 'ok', derniere_verification: jour, total };
}

async function main() {
  const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; }, jour = new Date().toISOString().slice(0, 10);
  const reglages = lireJson(path.join(ROOT, 'data/questions/reglages.json')), config = lireJson(path.join(ROOT, 'data/institutionnel/config.json'));
  const contexte = { reglages, config, motifs: compiler(reglages), elus: elusFde(lireJson(path.join(ROOT, 'data/deputes-2026.json')).deputes) };
  const precedent = lireJson(SORTIE, null), dossier = arg('--archives'), sources = { ...(precedent?.sources || {}) }, changements = [];
  const dates = { an: jour, senat: jour };                                // date des données : celle du fichier quand il a été téléchargé auparavant
  const dater = (c, f) => { const d = fs.statSync(f).mtime.toISOString().slice(0, 10); if (d < dates[c]) dates[c] = d; };
  const lireAN = async f => {
    const local = dossier && path.join(dossier, path.basename(f));
    if (local && fs.existsSync(local)) { dater('an', local); return fs.readFileSync(local); }
    const buf = await telecharger(BASE_AN + f);
    ouvrirArchive(buf, true);                                          // seule une archive valide est rangée dans le dossier partagé
    if (local) { fs.mkdirSync(dossier, { recursive: true }); fs.writeFileSync(local, buf); }
    return buf;
  };
  const taches = { an: process.argv.includes('--sans-assemblee') ? null : () => collecterAN(lireAN, reglages.depuis),
    senat: process.argv.includes('--sans-senat') ? null : () => { if (arg('--senat')) dater('senat', arg('--senat')); return collecterSenat(reglages.depuis, arg('--senat')); } };
  const parChambre = await Promise.all(Object.entries(taches).map(async ([c, tache]) => {
    // données précédentes : les décisions de l'éditeur (questions écartées) s'y appliquent aussi
    const anciennes = (precedent?.questions || []).filter(q => q.chambre === c && !reglages.ecartees[q.id]);
    if (!tache) return anciennes;
    try {
      const lues = await tache(), gardees = lues.map(q => retenir(q, contexte)).filter(Boolean);
      // une chute brutale du nombre de questions signale un fichier incomplet plutôt qu'une actualité
      if (anciennes.length > 50 && gardees.length < anciennes.length * 0.7) throw new Error(`${gardees.length} questions retenues contre ${anciennes.length} au passage précédent : données non remplacées`);
      if (sources[c]?.statut === 'erreur') changements.push(`${SOURCES[c]} : collecte rétablie.`);
      sources[c] = etatSource(sources[c], '', gardees.length, dates[c]);
      console.log(`questions ${c} : ${lues.length} lues, ${gardees.length} retenues`);
      return gardees;
    } catch (e) {
      if (sources[c]?.statut !== 'erreur') changements.push(`${SOURCES[c]} : collecte en échec (${e.message}). Les données précédentes restent affichées.`);
      sources[c] = etatSource(sources[c], e.message, 0, jour);
      console.warn(`questions ${c} : ${e.message}`);
      return anciennes;
    }
  }));
  const questions = parChambre.flat().sort((a, b) => b.depot.localeCompare(a.depot) || a.id.localeCompare(b.id));
  const sortie = { note: 'Produit par collecteur/questions.mjs (workflow « Veille institutionnelle »). Ne pas modifier à la main : réglages et exclusions dans reglages.json.', depuis: reglages.depuis, sources, questions };
  // une question par ligne : fichier lisible et modifications quotidiennes limitées aux lignes concernées
  const { questions: _, ...tete } = sortie;
  fs.writeFileSync(SORTIE + '.tmp', JSON.stringify(tete, null, 1).replace(/\n}$/, '') + ',\n "questions": [\n' + questions.map(q => '  ' + JSON.stringify(q)).join(',\n') + '\n ]\n}\n');
  fs.renameSync(SORTIE + '.tmp', SORTIE);
  const n = nouveautes(precedent?.questions, questions);
  console.log(`questions : ${questions.length} au total, ${n.questions.length} nouvelle(s), ${n.reponses.length} réponse(s)`);
  if (process.env.RECAP_FILE) fs.appendFileSync(process.env.RECAP_FILE, recapitulatif(n, changements));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error('Échec : ' + e.message); process.exit(1); });
}
