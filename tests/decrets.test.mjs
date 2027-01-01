// Tests du module « Application des lois » : node tests/decrets.test.mjs (collecteur et fichiers de données, sans réseau).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ETATS, compiler, etatMesure, lireDossier, dateDuTitre, retenirLoi, texteCitant, rattacher, nouveautes } from '../collecteur/decrets.mjs';
const lire = f => JSON.parse(fs.readFileSync(new URL('../data/institutionnel/' + f, import.meta.url), 'utf8'));
let n = 0; const test = (nom, f) => { f(); n++; console.log('✓ ' + nom); };
const R = lire('application-lois.json'), vise = compiler(R);

test('état déduit de la mention de l\'échéancier', () => {
  assert.equal(etatMesure('Décret n° 2018-1214 du 24/12/2018'), 'pris');
  assert.equal(etatMesure('Arrêté du 5 mars 2019'), 'pris');
  assert.equal(etatMesure('Publication envisagée en juin 2017'), 'attente');
  assert.equal(etatMesure('Publication éventuelle'), 'eventuel');
  assert.equal(etatMesure('Décret non pris, les élections se sont tenues.'), 'sans_objet');
  assert.equal(etatMesure(''), 'attente');
  assert.equal(dateDuTitre('Loi n° 2013-659 du 22 juillet 2013 relative à…'), '2013-07-22');
  assert.equal(dateDuTitre('Loi du 1er août 2016'), '2016-08-01');
});

const dossier = (titre, lignes) => lireDossier(`<DOSSIER_LEGISLATIF><ID>JORFDOLE1</ID><TITRE>${titre}</TITRE><TYPE>LOI_PUBLIEE</TYPE><ID_TEXTE_1>JORFTEXT000000000001</ID_TEXTE_1><ECHEANCIER derniere_maj="2022-01-02">${lignes.map(([a, o, d], i) => `<LIGNE><NUMERO_ORDRE>${i + 1}</NUMERO_ORDRE><ARTICLE>${a}</ARTICLE><OBJET>${o}</OBJET><DECRET>${d}</DECRET></LIGNE>`).join('')}</ECHEANCIER></DOSSIER_LEGISLATIF>`);
test('une loi étrangère au sujet n\'est suivie que pour les mesures qui le visent', () => {
  const d = dossier('LOI n° 2020-1 du 2 janvier 2020 relative au logement', [['Article 1', 'Aides aux communes', ''], ['Article 2', 'Aides aux Français établis hors de France', 'Décret n° 2020-2 du 3/1/2020']]);
  const l = retenirLoi(d, vise, { ...R, lois: [], ecartees: {} });
  assert.equal(l.portee, 'partielle'); assert.equal(l.total_mesures, 2); assert.deepEqual(l.mesures.map(m => [m.article, m.etat]), [['Article 2', 'pris']]);
  assert.equal(retenirLoi(dossier('LOI n° 2020-1 du 2 janvier 2020 relative au logement', [['Article 1', 'Aides', '']]), vise, { ...R, lois: [], ecartees: {} }), null);
  assert.equal(retenirLoi(dossier("LOI n° 2020-1 du 2 janvier 2020 relative à la Caisse des Français de l'étranger", [['Article 1', 'Cotisations', '']]), vise, { ...R, lois: [], ecartees: {} }).mesures.length, 1);
});

test('un texte du Journal officiel est rattaché à la loi qu\'il cite', () => {
  const t = { id: 'JORFTEXT000000000009', titre: "Décret relatif à la Caisse des Français de l'étranger", objet: '', date: '2021-05-01', lois: ['L1', 'L2'] };
  const s = new Map([['L1', { id: 'L1', date: '2020-01-01', portee: 'partielle' }]]);
  assert.deepEqual(rattacher(t, s, vise, R).lois, ['L1']);
  assert.equal(rattacher({ ...t, titre: 'Décret relatif à la pêche' }, s, vise, R), null);          // loi partielle : le texte doit viser le sujet
  assert.equal(rattacher({ ...t, date: '2999-01-01' }, s, vise, R), null);                           // date fictive des textes anciens
  assert.equal(rattacher({ ...t, date: '2019-01-01' }, s, vise, R), null);                           // antérieur à la loi
  assert.equal(rattacher({ ...t, titre: t.titre + ' portant nomination' }, s, vise, R), null);
  assert.equal(texteCitant('<NATURE>DECRET</NATURE><LIEN cidtexte="JORFTEXT1" naturetexte="DECRET" sens="source"/>'), null);
});

test('signalements : changement de mention et nouveau texte, rien au premier passage', () => {
  const l = m => ({ id: 'L1', titre: 'Loi', url: 'u', mesures: [{ n: '1', article: 'Article 1', mention: m }] });
  assert.equal(nouveautes(null, { lois: [l('a')], textes: [] }).length, 0);
  assert.equal(nouveautes({ lois: [l('a')], textes: [] }, { lois: [l('b')], textes: [{ id: 'T', titre: 'T', url: 'u' }] }).length, 2);
});

test('données publiées', () => {
  const D = lire('decrets.json'), ids = new Set(D.lois.map(l => l.id));
  assert.ok(D.lois.length >= 10 && ids.size === D.lois.length);
  for (const l of D.lois) { assert.match(l.date, /^\d{4}-\d\d-\d\d$/, l.titre); assert.ok(l.raison && ['entiere', 'partielle'].includes(l.portee)); assert.ok(l.mesures.every(m => ETATS.includes(m.etat))); }
  for (const t of D.textes) { assert.ok(t.lois.length && t.lois.every(i => ids.has(i)), t.titre); assert.ok(t.date < '2900'); assert.match(t.url, /^https:\/\/www\.legifrance\.gouv\.fr\//); }
  for (const l of R.lois) assert.match(l.id, /^JORFTEXT\d+$/);
});
console.log(`\n${n} tests réussis.`);
