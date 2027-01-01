// Tests du module « Chantiers institutionnels » : node tests/chantiers.test.mjs
// Avec --avant-collecte (workflow), les contrôles du fichier de liens sont omis : la collecte qui suit le met à jour.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
import zlib from 'node:zlib';
import { STATUTS, TYPES_EVENEMENT, lireQuestion, viseFDE, collecterQuestions, indexer, identifiantsCites, suggerer, rapprocher, recapitulatif, telecharger } from '../collecteur/chantiers.mjs';
import { pertinenceJO } from '../collecteur/institutionnel.mjs';

let ok = 0;
const test = async (nom, f) => { try { await f(); ok++; console.log('✓ ' + nom); } catch (e) { console.error('✗ ' + nom + '\n  ' + e.message); process.exitCode = 1; } };
const lire = f => JSON.parse(fs.readFileSync(new URL('../data/institutionnel/' + f, import.meta.url)));
const base = lire('chantiers.json'), liens = lire('chantiers-liens.json');
const COMPLET = !process.argv.includes('--avant-collecte');
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

// ---------- Fiches éditoriales ----------
await test('fiches : champs obligatoires, identifiants uniques, états et types reconnus', () => {
  const ids = new Set();
  for (const c of base.chantiers) {
    assert.match(c.id, /^[a-z0-9-]+$/); assert.ok(!ids.has(c.id), 'identifiant en double : ' + c.id); ids.add(c.id);
    for (const k of ['titre', 'nature', 'resume', 'contexte']) assert.ok(c[k], `${c.id} : champ « ${k} » vide`);
    assert.ok(base.thematiques.includes(c.thematique), `${c.id} : thématique inconnue`);
    assert.ok(STATUTS.includes(c.statut), `${c.id} : état inconnu « ${c.statut} »`);
    assert.ok(c.institutions.length, `${c.id} : institution manquante`);
    for (const e of c.chronologie) assert.ok(TYPES_EVENEMENT.includes(e.type), `${c.id} : type « ${e.type} »`);
    for (const e of c.en_attente) assert.ok(TYPES_EVENEMENT.includes(e.type), `${c.id} : type « ${e.type} »`);
    assert.match(c.verifie_le, /^\d{4}-\d{2}-\d{2}$/);
    (c.recherche.motifs || []).forEach(m => new RegExp(m));
  }
});
await test('fiches : chaque état et chaque fait daté cite au moins une source', () => {
  for (const c of base.chantiers) {
    for (const e of [c.statut_justification, c.derniere_evolution]) { assert.ok(e.texte && [].concat(e.source || []).length, `${c.id} : source manquante`); assert.match(e.date, DATE); }
    for (const k of ['chronologie', 'decisions', 'en_attente', 'echeances']) for (const e of c[k]) {
      assert.ok(e.texte && [].concat(e.source || []).length, `${c.id} : source manquante (${k})`);
      if (k !== 'en_attente') assert.match(e.date, DATE, `${c.id} : date (${k})`);
    }
    assert.ok([].concat(c.contexte_sources || []).length, `${c.id} : contexte sans source`);
  }
});
await test('fiches : aucun fait postérieur à la vérification, échéances postérieures', () => {
  for (const c of base.chantiers) {
    for (const e of [...c.chronologie, ...c.decisions, c.derniere_evolution]) assert.ok(e.date <= c.verifie_le, `${c.id} : ${e.date}`);
    for (const e of c.echeances) assert.ok(e.date > c.verifie_le.slice(0, e.date.length), `${c.id} : échéance ${e.date}`);
  }
});
if (COMPLET) await test('fiches : tous les identifiants cités mènent à une adresse officielle', () => {
  const officiel = /^https:\/\/([a-z0-9-]+\.)*(assemblee-nationale\.fr|senat\.fr|legifrance\.gouv\.fr|assemblee-afe\.fr|diplomatie\.gouv\.fr|igas\.gouv\.fr|igf\.gouv\.fr|ccomptes\.fr|aefe\.gouv\.fr|cfe\.fr|conseil-etat\.fr|conseil-constitutionnel\.fr|info\.gouv\.fr|debatpublic\.fr|service-public\.(gouv\.)?fr)\//;
  for (const c of base.chantiers) for (const id of identifiantsCites(c)) {
    const r = liens.references[id]; assert.ok(r, `${c.id} : identifiant introuvable ${id}`); assert.match(r.url, officiel, `${c.id} : ${r.url}`);
  }
});
await test("fiches : une proposition n'est jamais une décision, un état adopté repose sur une décision", () => {
  for (const c of base.chantiers) {
    for (const e of c.decisions) assert.ok(!/^Dépôt/.test(e.texte), `${c.id} : dépôt classé en décision`);
    for (const e of c.chronologie) for (const id of [].concat(e.source)) if (liens.references[id]?.famille === 'dossiers') assert.ok(e.type === 'proposition' || e.type === 'etape', `${c.id} : proposition de loi typée « ${e.type} »`);
    if (c.statut === 'Adopté') assert.ok(c.decisions.length, `${c.id} : adopté sans décision`);
    if (c.statut === "En cours d'examen parlementaire") assert.ok(c.liens.dossiers, `${c.id} : examen sans dossier`);
  }
});
await test('fiches : typographie (espaces insécables, apostrophes)', () => {
  const s = JSON.stringify(base.chantiers.map(({ recherche, ...c }) => c));
  assert.ok(!/’/.test(s), 'apostrophe courbe'); assert.ok(!/[a-zé0-9»] [;:!?%»€]/i.test(s), 'espace insécable manquante : ' + (/.{30}[a-zé0-9»] [;:!?%»€]/i.exec(s) || [''])[0]);
});

await test('budget : totaux exacts, étapes sourcées, sort final de chaque mesure renseigné', () => {
  for (const c of base.chantiers) {
    const k = c.comparatif;
    if (k) {
      assert.ok(k.note && k.etapes.every(e => e.nom && DATE.test(e.date) && e.source), `${c.id} : étape incomplète`);
      for (const cle of ['ae', 'cp']) for (let i = 0; i < k.etapes.length; i++) {
        assert.ok(k.lignes.every(l => l[cle].length === k.etapes.length), `${c.id} : colonne manquante`);
        assert.equal(k.lignes.filter(l => !l.total).reduce((n, l) => n + (l[cle][i] || 0), 0), k.lignes.find(l => l.total)[cle][i], `${c.id} : total ${cle} ${k.etapes[i].nom}`);
      }
    }
    for (const m of c.mesures || []) assert.ok(['retenue', 'modifiee', 'ecartee'].includes(m.issue) && m.texte && m.debats && m.source.length, `${c.id} : mesure incomplète`);
    for (const e of c.consequences || []) assert.ok(e.domaine && e.texte && e.source.length, `${c.id} : conséquence sans source`);
  }
});

if (COMPLET) await test('budget 2027 : sort des mesures concordant avec le texte définitif des amendements cités, tous les domaines couverts', () => {
  const am = new Map(JSON.parse(fs.readFileSync(new URL('../data/legislatif/amendements.json', import.meta.url), 'utf8')).amendements.map(a => [a.id, a]));
  const { tableau } = JSON.parse(fs.readFileSync(new URL('../data/politiques/budget.json', import.meta.url), 'utf8')), c = base.chantiers.find(x => x.id === tableau.chantier), ids = new Set(tableau.domaines.map(d => d.id));
  assert.equal(ids.size, 10);
  for (const x of [...c.mesures, ...c.consequences]) assert.ok(x.domaines?.length && x.domaines.every(d => ids.has(d)), `domaine : ${x.texte}`);
  for (const d of ids) assert.ok(c.consequences.some(e => e.domaines.includes(d)), `${d} : aucune conséquence`);
  for (const m of c.mesures) { const s = m.source.map(id => am.get(id)?.final?.sort).filter(Boolean); if (!s.length) continue;
    assert.ok(m.issue === 'ecartee' ? !s.includes('Retenu') : m.issue === 'retenue' ? s.some(x => x.startsWith('Retenu')) : true, `${m.issue}, amendements ${s.join(', ')} : ${m.texte}`); }
});

// ---------- Collecteur ----------
const fiche = (o = {}) => ({ id: 'x', titre: 'X', statut: 'Annoncé', verifie_le: '2026-12-01', statut_justification: { source: 'afe:a' }, derniere_evolution: { source: 'SN-1' }, liens: { dossiers: ['SN-1'] }, recherche: { motifs: ['passeports?'], ecartes: ['b2'] }, ...o });
const donnees = (o = {}) => ({ bibliotheque: [{ id: 'afe:a', titre: 'Rapport', institution: 'AFE', type: 'Rapport', date: '2026-01', source: 'https://www.assemblee-afe.fr/a.pdf' }, { id: 'b1', titre: 'Les Passeports à distance', institution: 'MEAE', type: 'Rapport', date: '2026-12-05', source: 'u' }, { id: 'b2', titre: 'Passeport écarté', institution: 'MEAE', type: 'Rapport', date: '2026-12-05', source: 'u' }],
  dossiers: [{ id: 'SN-1', title: 'proposition de loi', chamber: 'Sénat', author: 'A', deposit: '2026-01-01', status: 'Première lecture', when: '2026-01-01', url: 'u' }], ...o });
await test('rapprochement : suggestions par mots-clés, hors documents déjà cités ou écartés', () => {
  assert.deepEqual(suggerer(fiche(), donnees()), { bibliotheque: { total: 1, ids: ['b1'] } });
  assert.deepEqual(suggerer(fiche({ recherche: {} }), donnees()), {});
});
await test("nouvelle étape législative : signalée, sans toucher à l'état de la fiche", () => {
  const c = fiche(), copie = structuredClone(c), avant = { controle_le: '2026-12-01', ...rapprocher([c], donnees(), null, '2026-12-01') };
  assert.equal(avant.alertes.length, 0, 'premier passage muet');
  const d = donnees(); d.dossiers[0] = { ...d.dossiers[0], status: 'Adoptée en séance', when: '2026-12-10' };
  const r = rapprocher([c], d, avant, '2026-12-11');
  assert.deepEqual(r.alertes.map(a => a.type), ['etape']); assert.deepEqual(r.fiches.x.a_revoir, ['SN-1']);
  assert.deepEqual(c, copie, 'fiche modifiée'); assert.ok(!JSON.stringify(r.fiches).includes('statut'));
  assert.equal(rapprocher([c], d, { controle_le: '2026-12-11', ...r }, '2026-12-12').alertes.length, 0, 'pas de répétition');
  assert.match(recapitulatif(r.alertes), /Aucun état d'avancement n'a été modifié/); assert.equal(recapitulatif([]), '');
});
await test('échéance passée signalée ; référence disparue conservée ; identifiant inconnu relevé', () => {
  const c = fiche({ echeances: [{ date: '2026-12-10', texte: 'e', source: 'afe:a' }] }), avant = { controle_le: '2026-12-01', ...rapprocher([c], donnees(), null, '2026-12-01') };
  const r = rapprocher([c], { ...donnees(), dossiers: [] }, avant, '2026-12-11');
  assert.deepEqual(r.fiches.x.echues, ['2026-12-10']); assert.ok(r.alertes.some(a => a.type === 'echeance')); assert.ok(r.references['SN-1']); assert.deepEqual(r.fiches.x.introuvables, []);
  assert.deepEqual(rapprocher([fiche({ liens: { jo: ['JORFTEXT0'] } })], donnees(), null, '2026-12-01').fiches.x.introuvables, ['JORFTEXT0']);
});
await test('promulgation : loi publiée au Journal officiel signalée une seule fois, fiche inchangée', () => {
  const c = fiche({ recherche: { motifs: [], actualiser_si: ['^loi n.* de finances pour 2027'] } }), copie = structuredClone(c);
  const avant = { controle_le: '2026-12-23', ...rapprocher([c], donnees(), null, '2026-12-23') }, titre = 'LOI n° 2026-1300 du 30 décembre 2026 de finances pour 2027 (1)';
  const jo = [{ id: 'JORFTEXT1', titre, nature: 'LOI', date_publication: '2026-12-31', source: 'u' }, { id: 'JORFTEXT2', titre: "Arrêté pris en application de la loi de finances pour 2027", nature: 'ARRETE', date_publication: '2026-12-31', source: 'u' }];
  const r = rapprocher([c], donnees({ jo }), avant, '2026-12-31');
  assert.deepEqual(r.alertes.map(a => [a.type, a.id]), [['promulgation', 'JORFTEXT1']]); assert.deepEqual(r.fiches.x.a_revoir, ['JORFTEXT1']); assert.ok(r.references.JORFTEXT1); assert.deepEqual(c, copie);
  assert.equal(rapprocher([c], donnees({ jo }), { controle_le: '2026-12-31', ...r }, '2027-01-01').alertes.length, 0, 'pas de répétition');
  const config = lire('config.json'); assert.equal(pertinenceJO({ titre, nature: 'LOI' }, config), 'moyenne');
  assert.equal(pertinenceJO({ titre: 'LOI n° 2026-1301 du 30 décembre 2026 de financement de la sécurité sociale pour 2027', nature: 'LOI' }, config), 'moyenne');
});
await test('téléchargement coupé : reprise au bon octet, nouveau départ si le fichier change, abandon sinon', async () => {
  const v1 = Buffer.from(Array.from({ length: 200000 }, (_, i) => i * 7 % 251)), v2 = Buffer.from(v1).reverse(), plages = [], page = Buffer.from('<html>' + 'Site en cours de maintenance '.repeat(20) + '</html>');
  let mode = 'coupe', n = 0;
  const serveur = http.createServer((q, r) => {
    n++; plages.push(q.headers.range || '');
    if (mode === 'panne') { r.writeHead(503); return r.end(); }
    if (mode === 'compresse') { const z = zlib.gzipSync(page); r.writeHead(200, { etag: '"c"', 'content-encoding': 'gzip', 'content-length': z.length }); return r.end(z); }
    const corps = mode === 'change' && n > 1 ? v2 : v1, etag = corps === v1 ? '"a"' : '"b"';
    const debut = q.headers.range && q.headers['if-range'] === etag ? +/\d+/.exec(q.headers.range)[0] : 0, reste = corps.subarray(debut);
    r.writeHead(debut ? 206 : 200, { etag, 'content-length': reste.length, ...(debut ? { 'content-range': `bytes ${debut}-${corps.length - 1}/${corps.length}` } : {}) });
    if (reste.length > 70000 && !(mode === 'change' && n > 1)) r.write(reste.subarray(0, 70000), () => setTimeout(() => r.destroy(), 30)); else r.end(reste);
  });
  await new Promise(ok => serveur.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${serveur.address().port}/f.zip`;
  try {
    assert.ok((await telecharger(url, 1)).equals(v1), 'fichier reconstitué à l\'identique');
    assert.deepEqual(plages, ['', 'bytes=70000-', 'bytes=140000-']);
    mode = 'change'; n = 0; assert.ok((await telecharger(url, 1)).equals(v2), 'pas de mélange entre deux versions');
    mode = 'panne'; n = 0; await assert.rejects(telecharger(url, 1), /HTTP 503/); assert.equal(n, 3);
    mode = 'compresse'; n = 0; assert.ok((await telecharger(url, 1)).equals(page), 'taille annoncée après compression : pas de faux « fichier incomplet »'); assert.equal(n, 1);
  } finally { serveur.closeAllConnections(); serveur.close(); }
});
await test('questions parlementaires : lecture, sélection, panne isolée', async () => {
  const q = lireQuestion({ question: { uid: 'QANR5L17QE1', type: 'QE', indexationAN: { analyses: { analyse: 'Vote des Français de l’étranger' } }, textesQuestion: { texteQuestion: { infoJO: { dateJO: '2026-01-02' }, texte: '<p>Texte</p>' } } } });
  assert.equal(q.date, '2026-01-02'); assert.equal(q.type, 'Question écrite'); assert.equal(q.reponse, ''); assert.ok(viseFDE(q));
  assert.ok(!viseFDE({ titre: 'Prix du blé', texte: 'Agriculture', corps: '' }));
  const r = await collecterQuestions(async () => { throw new Error('panne'); });
  assert.deepEqual(r.questions, []); assert.equal(r.erreurs.length, 3);
  assert.equal(indexer({ questions: [q] }).get('QANR5L17QE1').etape, 'Sans réponse');
});
if (COMPLET) await test('fichier de liens : cohérent avec les fiches', () => {
  assert.deepEqual(Object.keys(liens.fiches), base.chantiers.map(c => c.id));
  for (const [id, f] of Object.entries(liens.fiches)) { assert.deepEqual(f.introuvables, [], id); for (const s of Object.values(f.suggestions)) for (const i of s.ids) assert.ok(liens.references[i], i); }
});

// ---------- Export CSV ----------
await test('export CSV : BOM, séparateur, guillemets et formules neutralisées', () => {
  const ctx = { window: {}, document: {}, fetch() {}, Intl, URL }; vm.runInNewContext(fs.readFileSync(new URL('../chantiers.js', import.meta.url), 'utf8'), ctx);
  const c = { ...structuredClone(base.chantiers[0]), titre: '=1+1 "test"; suite' }, s = ctx.window.CHANTIERS.csv([c]);
  assert.equal(s[0], '\ufeff'); const l = s.trim().split('\r\n'); assert.equal(l.length, 2);
  assert.ok(l[1].includes(`"'=1+1 ""test""; suite"`)); assert.equal(l[0].split('";"').length, l[1].split('";"').length);
});
console.log(`\n${ok} tests réussis`);
