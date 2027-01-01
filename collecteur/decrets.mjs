// Veille institutionnelle → module « Décrets d'application ». Node 20, sans dépendance.
//
// Suit la mise en œuvre des lois qui concernent les Français établis hors de France, à partir des données ouvertes de la DILA :
//  • DOLE (dossiers législatifs de Légifrance) : échéancier des mesures d'application, mesure par mesure, et rapport du Gouvernement
//    sur la mise en application. L'export complet (environ 20 Mo) et les fichiers quotidiens sont relus à chaque passage ;
//  • JORF (Journal officiel) : décrets et arrêtés qui citent une loi suivie. Seuls les fichiers nouveaux sont lus.
// Résultat : data/institutionnel/decrets.json, seul fichier écrit par ce programme.
//
// Règles :
//  • la mention portée dans l'échéancier est conservée telle quelle ; l'état affiché en est déduit, jamais corrigé ;
//  • une loi sans échéancier publié est signalée comme telle : son application n'est ni affirmée ni niée ;
//  • un texte du Journal officiel est rattaché à une loi parce qu'il la cite, ce qui ne prouve pas qu'il l'applique entièrement.
//
// Utilisation : node collecteur/decrets.mjs [--dole dossier] [--sans-jo] [--reprise fichier.jsonl]
//   --dole    : archives DOLE_*.tar.gz et Freemium_dole_global_*.tar.gz déjà téléchargées
//   --reprise : relit l'export complet du Journal officiel (environ 1,6 Go) pour retrouver les textes anciens
// Variable : RECAP_FILE (récapitulatif de l'issue « Veille institutionnelle : nouveautés »).

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { norm, decode, classer, lireTar, lireTexteJO, entreesTarEnFlux } from './institutionnel.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'data/institutionnel');
const SORTIE = path.join(DOSSIER, 'decrets.json');
const DOLE = 'https://echanges.dila.gouv.fr/OPENDATA/DOLE/', JORF = 'https://echanges.dila.gouv.fr/OPENDATA/JORF/';
const UA = { 'User-Agent': 'observatoire-fde-veille-institutionnelle' };
export const ETATS = ['pris', 'attente', 'eventuel', 'sans_objet'];
const lireJson = (f, defaut) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT' && defaut !== undefined) return defaut; throw new Error(`${path.basename(f)} : ${e.message}`); } };
const balise = (xml, nom) => { const m = new RegExp(`<${nom}>([\\s\\S]*?)</${nom}>`).exec(xml); return m ? propre(m[1]) : ''; };
const propre = s => decode(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const legifrance = id => `https://www.legifrance.gouv.fr/jorf/id/${id}`;

async function telecharger(url) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(180000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (i >= 3) throw new Error(`${url} : ${e.message}`); await new Promise(ok => setTimeout(ok, i * 5000)); }
  }
}

export function compiler(r) {
  const oui = new RegExp(r.motifs.join('|')), non = new RegExp(r.exclusions.join('|'), 'g');
  return t => oui.test(norm(t).replace(non, ' '));         // le passage exclu est retiré : un autre passage du même texte peut suffire
}

// ---------- DOLE ----------
// état déduit de la mention de l'échéancier (« Décret n° … du … », « Publication envisagée en … », « Publication éventuelle »…)
export function etatMesure(mention) {
  const t = norm(mention);
  if (/^(decrets?|arretes?|ordonnances?|circulaires?|deliberations?)( en conseil d'etat)? n° ?\d|^(decrets?|arretes?) (du|des) \d/.test(t)) return 'pris';
  if (/sans objet|aucune? (mesure|decret)|(n'est|pas) (donc )?(pas )?necessaire|n'appelle pas|application directe|supprim|abrog|non pris|deja (appliquee?|satisfaite?)/.test(t)) return 'sans_objet';
  if (/eventuel/.test(t)) return 'eventuel';
  return 'attente';
}

export function lireDossier(xml) {
  const d = { dole: balise(xml, 'ID'), id: balise(xml, 'ID_TEXTE_1'), titre: balise(xml, 'TITRE').replace(/^LOI\b/, 'Loi'), type: balise(xml, 'TYPE') };
  d.date = dateDuTitre(d.titre);
  d.echeancier_maj = (/<ECHEANCIER[^>]*derniere_maj="([^"]*)"/.exec(xml) || [])[1] || '';
  d.mesures = [...xml.matchAll(/<LIGNE>([\s\S]*?)<\/LIGNE>/g)].map(([, l]) => {
    const mention = balise(l, 'DECRET'), cible = balise(l, 'CID_LOI_CIBLE');
    return { n: balise(l, 'NUMERO_ORDRE'), article: balise(l, 'ARTICLE'), base: balise(l, 'BASE_LEGALE'), objet: balise(l, 'OBJET'), mention, etat: etatMesure(mention), ...(/^JORFTEXT\d+$/.test(cible) ? { url: legifrance(cible) } : {}) };
  });
  const rapport = [...xml.matchAll(/<LIEN\b[^>]*>/g)].map(m => m[0]).filter(l => /libelle="Rapport sur la mise en application/.test(l)).pop();
  if (rapport) { const a = n => decode((new RegExp(`${n}="([^"]*)"`).exec(rapport) || [])[1] || ''); if (/^https:\/\//.test(a('lien'))) d.rapport = { titre: a('libelle').trim(), url: a('lien') }; }
  return d;
}
const MOIS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
export function dateDuTitre(t) { const m = / du (\d{1,2})(?:er)? ([a-z]+) (\d{4})/.exec(norm(t)); return m && MOIS[m[2]] ? `${m[3]}-${String(MOIS[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; }

// une loi est suivie parce que son titre vise les Français de l'étranger, parce que l'éditeur l'a inscrite, ou pour certaines mesures seulement
export function retenirLoi(d, vise, reglages) {
  if (d.type !== 'LOI_PUBLIEE' || !d.id || d.date < reglages.depuis) return null;
  const edito = reglages.lois.find(l => l.id === d.id), titre = vise(d.titre), entiere = edito ? edito.portee === 'entiere' : titre;
  const mesures = d.mesures.filter(m => (entiere || vise(m.objet)) && !reglages.ecartees[`${d.id}#${m.n}`]);
  if (!titre && !edito && !mesures.length) return null;
  const { type: _, mesures: toutes, ...loi } = d;
  return { ...loi, url: legifrance(d.id), portee: entiere ? 'entiere' : 'partielle', raison: edito?.raison || (titre ? "Le titre de la loi vise les Français de l'étranger." : "Certaines mesures visent les Français de l'étranger ou les postes consulaires."), total_mesures: toutes.length, mesures };
}

async function lireDOLE(dossier) {
  let noms, lire;
  if (dossier) { noms = fs.readdirSync(dossier).filter(n => n.endsWith('.tar.gz')); lire = n => fs.readFileSync(path.join(dossier, n)); }
  else { noms = (await telecharger(DOLE)).toString('utf8').match(/(?:Freemium_dole_global|DOLE)_\d{8}-\d{6}\.tar\.gz/g) || []; lire = n => telecharger(DOLE + n); }
  const date = n => n.match(/\d{8}-\d{6}/)[0], complet = [...new Set(noms)].filter(n => n.startsWith('Freemium')).sort().pop();
  if (!complet) throw new Error('export complet des dossiers législatifs introuvable');
  const jours = [...new Set(noms)].filter(n => n.startsWith('DOLE') && date(n) >= date(complet)).sort(), par = new Map();
  const liste = [complet, ...jours], archives = [];
  for (let i = 0; i < liste.length; i += 6) archives.push(...await Promise.all(liste.slice(i, i + 6).map(lire)));   // six téléchargements à la fois ; lecture dans l'ordre des dates
  for (const a of archives) for (const f of lireTar(zlib.gunzipSync(a))) if (f.nom.endsWith('.xml') && f.nom.includes('JORFDOLE')) { const d = lireDossier(f.contenu.toString('utf8')); if (d.dole) par.set(d.dole, d); }
  const lois = [...par.values()].filter(d => d.type === 'LOI_PUBLIEE');
  if (lois.length < 300 || !lois.some(l => l.mesures.length)) throw new Error(`dossiers législatifs incomplets (${lois.length} lois lues)`);
  return { lois, fichier: jours.pop() || complet };
}

// ---------- Journal officiel ----------
const NATURES = new Set(['DECRET', 'ARRETE', 'ORDONNANCE']);
export function texteCitant(xml) {
  const nature = (/<NATURE>([A-Z_]+)</.exec(xml) || [])[1];
  if (!NATURES.has(nature) || !xml.includes('naturetexte="LOI')) return null;
  const lois = new Set();
  for (const [l] of xml.matchAll(/<LIEN\b[^>]*naturetexte="LOI[^>]*>/g)) { const m = /cidtexte="(JORFTEXT\d+)"/.exec(l); if (m && /sens="source"/.test(l)) lois.add(m[1]); }
  if (!lois.size) return null;
  const t = lireTexteJO(xml), notice = propre((/<NOTICE>([\s\S]*?)<\/NOTICE>/.exec(xml) || [])[1] || '');
  const objet = (/Objet : (.*?)(?= (?:Entrée en vigueur|Notice|Application|Références?) :|$)/.exec(notice) || [])[1] || '';
  return { id: t.id, nature, titre: t.titre, date: t.date_publication, nor: t.nor, objet: objet.slice(0, 400), lois: [...lois] };
}

export function rattacher(t, suivies, vise, reglages) {
  const lois = t.lois.filter(id => { const l = suivies.get(id); return l && t.date >= l.date && t.date < '2900' && (l.portee === 'entiere' || vise(`${t.titre} ${t.objet}`)); });
  // mesures individuelles (nominations, délégations) écartées par les exclusions communes
  return lois.length && !reglages.ecartees[t.id] && !/portant nomination|delegation de signature|cessation de fonctions|changement de nom/.test(norm(t.titre)) ? { ...t, lois, url: legifrance(t.id) } : null;
}

async function lireJO(dernier) {
  const noms = [...new Set((await telecharger(JORF)).toString('utf8').match(/JORF_\d{8}-\d{6}\.tar\.gz/g) || [])].sort();
  if (!noms.length) throw new Error('liste des fichiers du Journal officiel illisible');
  const textes = [], aLire = dernier ? noms.filter(n => n > dernier) : noms.slice(-3);
  const archives = [];
  for (let i = 0; i < aLire.length; i += 6) archives.push(...await Promise.all(aLire.slice(i, i + 6).map(n => telecharger(JORF + n))));
  for (const a of archives) for (const f of lireTar(zlib.gunzipSync(a))) if (f.nom.includes('/texte/version/')) { const t = texteCitant(f.contenu.toString('utf8')); if (t) textes.push(t); }
  return { textes, dernier: aLire.at(-1) || dernier, lus: aLire.length };
}

// export complet : chaque texte citant une loi est écrit dans un fichier local, relu ensuite sans nouveau téléchargement
async function reprise(fichier) {
  if (!fs.existsSync(fichier)) {
    const nom = ((await telecharger(JORF)).toString('utf8').match(/Freemium_jorf_global_\d{8}-\d{6}\.tar\.gz/g) || []).sort().pop();
    const r = await fetch(JORF + nom, { headers: UA }), out = fs.createWriteStream(fichier + '.part'); let lus = 0;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    for await (const f of entreesTarEnFlux(Readable.fromWeb(r.body).pipe(zlib.createGunzip()))) { lus++; const t = texteCitant(f.contenu.toString('utf8')); if (t && t.date >= '2011') out.write(JSON.stringify(t) + '\n'); }
    await new Promise(ok => out.end(ok)); fs.renameSync(fichier + '.part', fichier); console.log(`reprise : ${lus} textes lus`);
  }
  return fs.readFileSync(fichier, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
}

// ---------- Nouveautés ----------
export function nouveautes(avant, apres) {
  if (!avant?.lois?.length) return [];
  const connues = new Map(avant.lois.map(l => [l.id, l])), textes = new Set((avant.textes || []).map(t => t.id)), out = [];
  for (const l of apres.lois) {
    const a = connues.get(l.id);
    if (!a) { out.push(`Nouvelle loi suivie : ${l.titre} · ${l.url}`); continue; }
    const etats = new Map(a.mesures.map(m => [m.n, m]));
    for (const m of l.mesures) if (etats.has(m.n) && etats.get(m.n).mention !== m.mention) out.push(`${l.titre}, ${m.article} : « ${m.mention || 'mention retirée'} »`);
  }
  for (const t of apres.textes) if (!textes.has(t.id)) out.push(`Texte citant une loi suivie : ${t.titre} · ${t.url}`);
  return out;
}

async function main() {
  const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; }, jour = new Date().toISOString().slice(0, 10);
  const reglages = lireJson(path.join(DOSSIER, 'application-lois.json')), config = lireJson(path.join(DOSSIER, 'config.json')), avant = lireJson(SORTIE, null);
  const vise = compiler(reglages), sources = { ...(avant?.sources || {}) }, erreurs = [];
  const noter = (s, e, plus = {}) => {
    if (e && sources[s]?.statut !== 'erreur') erreurs.push(`${s === 'dole' ? 'Échéanciers de la DILA' : 'Journal officiel'} : collecte en échec (${e.message}). Les données précédentes restent affichées.`);
    sources[s] = e ? { ...sources[s], statut: 'erreur', erreur: e.message } : { statut: 'ok', derniere_verification: jour, ...plus };
  };
  let lois = avant?.lois || [], stat = avant?.echeanciers || null, textes = avant?.textes || [];
  try {
    const r = await lireDOLE(arg('--dole'));
    lois = r.lois.map(d => retenirLoi(d, vise, reglages)).filter(Boolean).map(l => ({ ...l, themes: classer(l.titre + ' ' + l.mesures.map(m => m.objet).join(' '), config) })).sort((a, b) => b.date.localeCompare(a.date));
    // dernière année pour laquelle la DILA publie des échéanciers : explique les lois récentes sans mesure détaillée
    const avec = r.lois.filter(l => l.mesures.length).map(l => l.date.slice(0, 4)).filter(Boolean).sort().pop();
    stat = { derniere_annee: avec, lois_posterieures: r.lois.filter(l => l.date.slice(0, 4) > avec).length };
    noter('dole', null, { fichier: r.fichier });
  } catch (e) { noter('dole', e); }
  const suivies = new Map(lois.map(l => [l.id, l]));
  if (!process.argv.includes('--sans-jo')) try {
    // après une reprise, tous les fichiers quotidiens disponibles (postérieurs à l'export complet) sont relus
    const r = await lireJO(arg('--reprise') ? 'JORF_0' : sources.jo?.dernier_fichier), anciens = arg('--reprise') ? await reprise(arg('--reprise')) : [];
    const par = new Map(textes.map(t => [t.id, t]));
    for (const t of [...anciens, ...r.textes]) { const x = rattacher(t, suivies, vise, reglages); if (x) par.set(x.id, x); }
    textes = [...par.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    noter('jo', null, { dernier_fichier: r.dernier });
  } catch (e) { noter('jo', e); }
  const sortie = { note: "Produit par collecteur/decrets.mjs (workflow « Veille institutionnelle »). Ne pas modifier à la main : réglages dans application-lois.json.", sources, echeanciers: stat, lois, textes };
  if (!lois.length) throw new Error('aucune loi suivie : rien n\'est écrit');
  fs.writeFileSync(SORTIE + '.tmp', JSON.stringify(sortie, null, 1) + '\n'); fs.renameSync(SORTIE + '.tmp', SORTIE);
  const n = [...erreurs, ...nouveautes(avant, sortie)];
  console.log(`décrets : ${lois.length} lois suivies, ${lois.reduce((s, l) => s + l.mesures.length, 0)} mesures, ${textes.length} textes du Journal officiel, ${n.length} signalement(s)`);
  if (n.length && process.env.RECAP_FILE) fs.appendFileSync(process.env.RECAP_FILE, `\n### Décrets d'application\n\n${n.slice(0, 20).map(x => `- ${x}`).join('\n')}\n${n.length > 20 ? `- et ${n.length - 20} autre(s)\n` : ''}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error('Échec : ' + e.message); process.exit(1); });
}
