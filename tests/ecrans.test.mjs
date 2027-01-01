// Tests des écrans « Agenda législatif », « Recherche par politique publique » et « Amendements similaires » : node tests/ecrans.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const lire = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), json = f => JSON.parse(lire(f));
let n = 0; const test = (nom, f) => { f(); n++; console.log('✓ ' + nom); };
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function charger(f) { const ctx = { window: {}, document: undefined, TextEncoder, URLSearchParams, Intl, Date, console, norm, esc }; vm.runInNewContext(lire(f), ctx); return ctx.window; }

const { AGENDA } = charger('agenda.js');
test('agenda : heure de Paris en hiver et en été', () => {
  assert.equal(AGENDA.utc('2027-01-11T12:00').toISOString(), '2027-01-11T11:00:00.000Z');
  assert.equal(AGENDA.utc('2027-07-01T17:00').toISOString(), '2027-07-01T15:00:00.000Z');
  assert.equal(AGENDA.maintenant(new Date('2027-01-11T11:00:00Z')), '2027-01-11T12:00');
});
test('agenda : fichier de calendrier limité aux échéances à venir', () => {
  const x = { id: 'SN-a', ch: 'SN', titre: 'Projet de loi, à l\'épreuve ; ' + 'é'.repeat(80), lecture: 'Première lecture', url: 'https://www.senat.fr/x.html', delais: [{ type: 'commission', limite: '2027-01-04T12:00', origine: 'odj', releve_le: '2027-01-01' }, { type: 'seance', limite: '2027-01-11T12:00', origine: 'ameli' }], dates: [{ date: '2027-01-12', eventuel: true }] };
  const t = AGENDA.ics([x], new Date('2027-01-05T08:00:00Z'));
  assert.equal(t.match(/BEGIN:VEVENT/g).length, 2); assert.match(t, /DTEND:20270111T110000Z/); assert.match(t, /DTSTART;VALUE=DATE:20270112\r\nDTEND;VALUE=DATE:20270113/); assert.match(t, /Examen éventuel/);
  assert.ok(t.split('\r\n').every(l => Buffer.byteLength(l) <= 75)); assert.match(t.replace(/\r\n /g, ''), /Projet de loi\\, à l'épreuve \\;/);
});

const { RECHERCHE_PO: RP } = charger('recherche-politiques.js'), pol = json('data/politiques/recherche.json').politiques, P = RP.preparer(pol);
const classe = (titre, texte = '') => [...RP.classer({ titre, texte }, P).pol];
test('recherche : politiques reconnues par les mots des documents', () => {
  assert.deepEqual(classe('Gouvernance de l\'AEFE'), ['enseignement']);
  assert.ok(classe('Tarifs de la CFE').includes('cfe')); assert.deepEqual(classe('Syndicat CFE-CGC'), []);
  assert.ok(classe('Certificats d’existence des retraités').includes('retraites')); assert.ok(classe('CSG des non-résidents').includes('fiscalite'));
  assert.ok(classe('Fermeture du consulat général').includes('consulats')); assert.deepEqual(classe('Prix des repas à la cantine'), []);
});
test('recherche : identifiants uniques et fiches existantes', () => {
  const fiches = new Set(json('data/politiques/politiques.json').fiches);
  assert.equal(new Set(pol.map(p => p.id)).size, pol.length); for (const p of pol) assert.ok(p.motifs.length && p.fiches.every(f => fiches.has(f)), p.id);
});

const { TEXTES_FDE: T } = charger('legislatif-textes.js'), A = json('data/legislatif/amendements-fde.json').amendements;
const a = (id, dispositif, objet, plus = {}) => ({ id, dispositif, objet, h: id, date: '2026-01-01', texte: 'X', article: '1', ...plus });
test('similarité : classement, rédaction identique et formule brève', () => {
  const long = 'Après le mot « étranger », insérer les mots « et après consultation de l\'Assemblée des Français de l\'étranger dans un délai de deux mois ».';
  const L = [a('1', long, 'Consulter les élus.'), a('2', long, 'Consulter.', { h: '1', texte: 'Y' }), a('3', long.replace('deux', 'trois'), 'Consulter les élus.'), a('4', 'La contribution sociale généralisée ne s\'applique pas aux revenus fonciers.', 'Fiscalité.'),
    a('5', 'Supprimer cet article.', 'Bourses scolaires.', { h: 's' }), a('6', 'Supprimer cet article.', 'Tabac.', { h: 's', article: '2' }), a('7', 'Supprimer cet article.', 'Bourses.', { h: 's' })];
  const I = T.indexer(L), r = T.proches(L[0], L, I);
  assert.deepEqual([...r.map(x => x.a.id)].slice(0, 2), ['2', '3']); assert.ok(r[0].meme && !r[1].meme && r[1].s < 1); assert.ok(!r.some(x => x.a.id === '4'));
  const s = T.proches(L[4], L, I); assert.ok(s.find(x => x.a.id === '7').meme); assert.ok(!s.find(x => x.a.id === '6')?.meme);   // même formule, autre article
  assert.equal(T.proches({ dispositif: long, objet: '', h: '' }, L, I)[0].a.dispositif, long);                                     // texte collé par le visiteur
});
test('similarité : différences mot à mot, texte échappé', () => {
  assert.deepEqual([...T.differences('un délai de deux mois', 'un délai de trois mois')].map(x => x[0]), [0, 0, 0, 1, 0]);
  const m = T.marquer('un <b> deux', 'un <b> trois'); assert.ok(!m.includes('<b>') && /<mark>/.test(m) && m.includes('trois'));
});
test('similarité : comparaison sur la base publiée', () => {
  const t0 = Date.now(), I = T.indexer(A), d = A.find(x => A.some(y => y !== x && y.h === x.h && x.dispositif.length > 80)), r = T.proches(d, A, I);
  assert.ok(r[0].meme && r.every((x, i) => !i || x.s <= r[i - 1].s)); assert.ok(Date.now() - t0 < 15000);
});
test('navigation : routes, vues et scripts présents', () => {
  const app = lire('app.js'); for (const k of ['agenda', 'pol-recherche']) { assert.ok(lire('navigation.js').includes(`{k:'${k}'`)); assert.ok(app.includes(`id="v-${k}"`)); }
  assert.ok(lire('suivi-legislatif-fde.html').includes('src="./legislatif-textes.js"')); assert.ok(lire('institutionnel.js').includes('./decrets.js'));
});
console.log(`\n${n} tests réussis.`);
