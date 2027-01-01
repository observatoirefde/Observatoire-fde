// Tests de la collecte des questions parlementaires : node tests/questions.test.mjs
// Avec --avant-collecte (workflow), les contrôles du fichier de données publié sont omis.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as Q from '../collecteur/questions.mjs';
import { ouvrirArchive, collecterQuestions } from '../collecteur/chantiers.mjs';

let ok = 0;
const test = async (nom, f) => { try { await f(); ok++; console.log('✓ ' + nom); } catch (e) { console.error('✗ ' + nom + '\n  ' + e.message); process.exitCode = 1; } };
const lire = f => JSON.parse(fs.readFileSync(new URL('../' + f, import.meta.url)));
const reglages = lire('data/questions/reglages.json'), config = lire('data/institutionnel/config.json');
const motifs = Q.compiler(reglages), elus = Q.elusFde(lire('data/deputes-2026.json').deputes), contexte = { motifs, reglages, config, elus };
const q = (titre, texte = '', plus = {}) => ({ id: 'X1', chambre: 'an', type: 'QE', numero: '1', titre, rubrique: '', auteur: 'Jeanne Dupont', acteur: 'PA1', depot: '2026-01-02', reponse: '', etat: 'en_attente', texte, url: 'https://exemple.fr', ...plus });
const niveau = (t, x) => Q.pertinence(q(t, x), motifs)?.niveau || null;
// archive ZIP minimale à un fichier, avec répertoire central
const zip = (nom, contenu) => {
  const n = Buffer.from(nom), c = zlib.deflateRawSync(contenu), l = Buffer.alloc(30), d = Buffer.alloc(46), e = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(c.length, 18); l.writeUInt16LE(n.length, 26);
  d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(8, 10); d.writeUInt32LE(c.length, 20); d.writeUInt16LE(n.length, 28);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(30 + n.length + c.length, 16);
  return Buffer.concat([l, n, c, d, n, e]);
};

await test('sélection : questions visant les Français de l\'étranger', () => {
  assert.equal(niveau("Vote par internet des Français de l’étranger"), 'forte');
  assert.equal(niveau('Bourses', "Mme X interroge M. le ministre sur les frais de scolarité dans le réseau de l'AEFE."), 'forte');
  assert.equal(niveau('Retraites', "Elle l'alerte sur les retraités résidant à l'étranger."), 'forte');
  assert.equal(niveau('Visas', 'Il évoque les délais du consulat de France à Alger.'), 'moyenne');
  assert.equal(niveau('Cantines', 'Il évoque le prix des repas.'), null);
});
await test('sélection : intitulés de ministres et de circonscriptions, emplois comme adjectif non retenus', () => {
  assert.equal(niveau('Cognac', "M. X interroge M. le ministre délégué auprès du ministre de l'Europe et des affaires étrangères, chargé du commerce extérieur et des Français de l'étranger, sur les taxes chinoises."), null);
  assert.equal(niveau('Passeports', "M. X interroge Mme la ministre déléguée chargée des Français de l'étranger sur la situation des Français établis hors de France."), 'forte');
  assert.equal(niveau('Passeports', "M. X interroge M. le ministre des affaires étrangères sur la situation des Français de l'étranger."), 'forte');
  assert.equal(niveau('Texte', "Mme Y, députée de la 8e circonscription des Français de l'étranger, a déposé un texte."), null);
  assert.equal(niveau('Bénin', "L'intervention des forces armées françaises à l'étranger."), null);
});
await test('sélection : motif et passage dans la forme d\'origine', () => {
  const p = Q.pertinence(q('Banques', "M. X alerte sur l'accès au compte bancaire, refusé à des Français établis hors de France, à Cuba."), motifs);
  assert.equal(p.motif, 'Français établis hors de France'); assert.match(p.extrait, /refusé à des Français établis hors de France, à Cuba/); assert.equal(p.ou, 'texte');
});
await test('sélection : élus FDE, questions écartées et ajoutées par l\'éditeur', () => {
  assert.equal(Q.retenir(q('Cantines', '', { acteur: 'PA721004' }), contexte).niveau, 'elu');
  assert.equal(Q.retenir(q('Cantines', '', { auteur: 'Eléonore Caroit' }), contexte).fde, true);
  assert.equal(Q.retenir(q('Cantines', '', { chambre: 'senat', fde: true }), contexte).niveau, 'elu');
  assert.equal(Q.retenir(q('Cantines'), contexte), null);
  const r = { ...reglages, ecartees: { X1: 'hors sujet' } };
  assert.equal(Q.retenir(q('AEFE'), { ...contexte, reglages: r }), null);
  assert.equal(Q.retenir(q('Cantines'), { ...contexte, reglages: { ...reglages, ajoutees: { X1: 'vise les lycées français' } } }).ou, 'editeur');
  assert.ok(!('texte' in Q.retenir(q('AEFE', 'long texte'), contexte)), 'le texte intégral n\'est pas publié');
});
await test('thèmes : ceux de la Veille institutionnelle ; « retraite » n\'est pas un traité', () => {
  assert.deepEqual(Q.retenir(q("Retraites des Français de l'étranger"), contexte).themes, ['Protection sociale et santé']);
  assert.ok(Q.retenir(q("Convention fiscale et Français de l'étranger"), contexte).themes.includes('Accords internationaux'));
});
await test('noms des auteurs lus dans le texte officiel', () => {
  for (const [t, n] of [['M. Karim Ben Cheikh attire', 'Karim Ben Cheikh'], ["Mme Annaïg Le Meur appelle", 'Annaïg Le Meur'], ['M. Charles de Courson interroge', 'Charles de Courson'],
    ["RETRAITES M. le président. La parole est à M. Loïc Prud'homme. M. Loïc", "Loïc Prud'homme"], ['Texte sans auteur', '']]) assert.equal(Q.nomDansTexte(t), n);
});
await test('Assemblée : notice lue, état et dates', () => {
  const b = { uid: 'QANR5L17QE1', type: 'QE', identifiant: { numero: '1' }, indexationAN: { rubrique: "Français de l'étranger", analyses: { analyse: 'certificats de vie' } }, auteur: { identite: { acteurRef: 'PA9' }, groupe: { abrege: 'SOC' } },
    minInt: { developpe: 'Ministère du travail' }, textesQuestion: { texteQuestion: { infoJO: { dateJO: '2026-02-03' }, texte: '<p>Mme Anne Martin interroge&nbsp;M. le ministre</p>' } }, textesReponse: null, cloture: null };
  const r = Q.lireQuestionAN({ question: b });
  assert.deepEqual([r.titre, r.auteur, r.groupe, r.ministere, r.depot, r.etat], ['Certificats de vie', 'Anne Martin', 'SOC', 'Ministère du travail', '2026-02-03', 'en_attente']);
  assert.equal(Q.lireQuestionAN({ ...b, cloture: { codeCloture: 'FM' } }).etat, 'caduque');
  assert.equal(Q.lireQuestionAN({ ...b, textesReponse: { texteReponse: { infoJO: { dateJO: '2026-04-01' }, texte: 'Réponse' } } }).etat, 'repondue');
});
await test('Assemblée : page de maintenance refusée, aucune lecture partielle', async () => {
  const html = Buffer.from('<html><body>Site en cours de maintenance</body></html>');
  assert.throws(() => ouvrirArchive(html), /maintenance/);
  await assert.rejects(Q.collecterAN(async () => html, '2024-07-01'), /maintenance/);
  const r = await collecterQuestions(async () => html);
  assert.equal(r.questions.length, 0); assert.equal(r.erreurs.length, 3);
});

const COLS = ['id', 'sorquecod', 'natquecod', 'etaquecod', 'numero', 'reference', 'titre', 'nom', 'prenom', 'circonscription', 'groupe', 'datejodepot', 'mindepotlib', 'mintranlib', 'minreplib1', 'datejorep1', 'txtque'];
const ligne = o => COLS.map(c => o[c] ?? '\\N').join('\t');
const sql = (lignes, fin = '\\.\n\nCOPY tam_reponses (idque) FROM stdin;\n1\n\\.\n', cols = COLS) => `SET x;\nCOPY sortquestion (a, b) FROM stdin;\n0\tEn cours\n\\.\n\nCOPY tam_questions (${cols.join(', ')}) FROM stdin;\n${lignes.join('\n')}\n${fin}`;
const base = { sorquecod: '0', natquecod: 'QE', etaquecod: '50', numero: '7', reference: 'SEQ26010007', titre: 'Titre', nom: 'Ruelle', prenom: 'Jean-Luc', circonscription: 'Français établis hors de France', groupe: 'Les Républicains', datejodepot: '2026-01-08 00:00:00', mindepotlib: 'Intérieur', txtque: 'Ligne une\\nligne deux' };
const flux = function* (b, pas = 37) { for (let i = 0; i < b.length; i += pas) yield b.subarray(i, i + pas); };
await test('Sénat : table lue par petits morceaux, lecture arrêtée à la fin de la table', async () => {
  let servis = 0; const b = zip('questions.sql', sql([ligne(base), ligne({ ...base, reference: 'SEQ20010001', datejodepot: '2020-01-01 00:00:00' }), ligne({ ...base, reference: 'SEQ26010008', sorquecod: '10', etaquecod: '100', datejorep1: '2026-03-01 00:00:00', minreplib1: 'Justice' })]));
  const r = await Q.lireBaseSenat((function* () { for (const m of flux(b)) { servis += m.length; yield m; } })(), '2024-07-01');
  assert.deepEqual(r.map(x => [x.id, x.etat, x.reponse, x.ministere, x.fde]), [['SN-SEQ26010007', 'en_attente', '', 'Intérieur', true], ['SN-SEQ26010008', 'repondue', '2026-03-01', 'Justice', true]]);
  assert.equal(r[0].texte, 'Ligne une ligne deux'); assert.equal(r[0].url, 'https://www.senat.fr/questions/base/2026/qSEQ26010007.html');
});
await test('Sénat : fichier coupé, colonne disparue ou page HTML signalés', async () => {
  const entier = zip('q.sql', sql([ligne(base)], ''));
  await assert.rejects(Q.lireBaseSenat(flux(entier), '2024-07-01'), /interrompu/);
  await assert.rejects(Q.lireBaseSenat(flux(entier.subarray(0, 120)), '2024-07-01'));
  await assert.rejects(Q.lireBaseSenat(flux(zip('q.sql', sql([ligne(base)], undefined, COLS.map(c => c === 'txtque' ? 'autre' : c)))), '2024-07-01'), /txtque/);
  await assert.rejects(Q.lireBaseSenat(flux(Buffer.from('<html>'.repeat(20))), '2024-07-01'), /maintenance/);
});
await test('Sénat : états de retrait et de caducité', () => {
  const e = (s, t = '100') => Q.lireQuestionSenat(Object.fromEntries(Object.entries({ ...base, minreplib1: '', mintranlib: '', datejorep1: '', sorquecod: s, etaquecod: t }))).etat;
  assert.deepEqual(['0', '10', '20', '50', '70', '100'].map(s => e(s, s === '0' ? '50' : '100')), ['en_attente', 'repondue', 'retiree', 'retiree', 'caduque', 'caduque']);
});
await test('récapitulatif : nouvelles questions et réponses, rien au premier passage', () => {
  const a = { ...q('A'), id: 'A', niveau: 'forte' }, b = { ...a, id: 'B' }, c = { ...a, id: 'C', niveau: 'elu' };
  assert.equal(Q.recapitulatif(Q.nouveautes(null, [a, b])), '');
  const n = Q.nouveautes([a], [{ ...a, etat: 'repondue' }, b, c]);
  assert.deepEqual([n.questions.map(x => x.id), n.reponses.map(x => x.id)], [['B'], ['A']]);
  assert.match(Q.recapitulatif(n), /Nouvelles questions\*\* \(1\)/);
});
await test('panne : date de dernière réussite et début de panne conservés', () => {
  const s1 = Q.etatSource(undefined, '', 10, '2027-01-01'), s2 = Q.etatSource(s1, 'HTTP 503', 0, '2027-01-02'), s3 = Q.etatSource(s2, 'HTTP 503', 0, '2027-01-03');
  assert.deepEqual([s3.derniere_verification, s3.en_panne_depuis, s3.total, s3.statut], ['2027-01-01', '2027-01-02', 10, 'erreur']);
  assert.deepEqual(Q.etatSource(s3, '', 11, '2027-01-04'), { statut: 'ok', derniere_verification: '2027-01-04', total: 11 });
});
if (!process.argv.includes('--avant-collecte')) await test('données publiées : identifiants uniques, champs reconnus, liens officiels', () => {
  const d = lire('data/questions/questions.json'), ids = new Set();
  assert.ok(d.questions.length > 500);
  for (const x of d.questions) {
    assert.ok(!ids.has(x.id), 'doublon ' + x.id); ids.add(x.id);
    assert.ok(Q.SOURCES[x.chambre] && Q.NIVEAUX.includes(x.niveau) && Q.ETATS.includes(x.etat), x.id);
    assert.ok(x.titre && x.auteur && x.numero && x.themes.length, x.id + ' : champ vide');
    assert.match(x.depot, /^\d{4}-\d\d-\d\d$/); assert.match(x.reponse, /^(\d{4}-\d\d-\d\d)?$/); assert.ok(!x.reponse || x.reponse >= x.depot, x.id + ' : réponse avant la question');
    assert.match(x.url, /^https:\/\/www\.(senat|assemblee-nationale)\.fr\//); assert.ok(!reglages.ecartees[x.id]);
  }
});
console.log(`${ok} tests réussis`);
