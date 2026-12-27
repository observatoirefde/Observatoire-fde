// Tests de la rubrique « Politiques publiques » : node tests/politiques.test.mjs
// Avec --avant-collecte (workflow), les contrôles du fichier de liens sont omis : la collecte qui suit le met à jour.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sourcesDe, sourcesCommunes, charger, donneesDuSite, relier, recapitulatif, RUBRIQUE } from '../collecteur/politiques.mjs';
import { TYPES_EVENEMENT } from '../collecteur/chantiers.mjs';

let ok = 0;
const test = async (nom, f) => { try { await f(); ok++; console.log('✓ ' + nom); } catch (e) { console.error('✗ ' + nom + '\n  ' + e.message); process.exitCode = 1; } };
const lire = f => JSON.parse(fs.readFileSync(new URL('../data/' + f, import.meta.url)));
const COMPLET = !process.argv.includes('--avant-collecte');
const contenu = charger(), { base, budget, fiches } = contenu;
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/, liste = x => [].concat(x || []);
const ACTEURS = ['gouvernement', 'parlementaire', 'groupe', 'afe', 'association', 'operateur', 'syndicat', 'evaluation'];
const NATURES = ['position', 'recommandation', 'decision', 'mesure'];
const CLES = ['presentation', 'objectifs', 'historique', 'gouvernance', 'cadre', 'beneficiaires', 'procedures', 'financement', 'budget', 'indicateurs', 'limites', 'debats', 'positions', 'reformes'];
const series = new Map(budget.series.map(s => [s.id, s]));

await test('structure : fiches, thématiques, chantiers et séries cités existent', () => {
  const chantiers = new Set(lire('institutionnel/chantiers.json').chantiers.map(c => c.id)), themes = new Set(base.thematiques.map(t => t.id));
  assert.equal(new Set(base.fiches).size, base.fiches.length, 'fiche en double');
  assert.equal(base.thematiques.length, 6); assert.equal(series.size, budget.series.length, 'série en double');
  for (const t of base.thematiques) { for (const id of t.fiches) assert.ok(base.fiches.includes(id), `${t.id} : fiche ${id}`); for (const c of t.chantiers || []) assert.ok(chantiers.has(c), `${t.id} : chantier ${c}`); }
  if (budget.actualite) { assert.ok(chantiers.has(budget.actualite.chantier), 'actualité : chantier'); for (const x of budget.actualite.textes) assert.ok(x.texte && liste(x.source).length, 'actualité : source'); }
  for (const f of fiches) {
    assert.ok(base.fiches.includes(f.id)); assert.ok(themes.has(f.thematique), f.id + ' : thématique');
    assert.ok(base.thematiques.find(t => t.id === f.thematique).fiches.includes(f.id), f.id + ' : absente de sa thématique');
    for (const c of f.sections.reformes.chantiers) assert.ok(chantiers.has(c), `${f.id} : chantier ${c}`);
    for (const s of [...f.sections.budget.series, ...f.sections.indicateurs.series]) assert.ok(series.has(s), `${f.id} : série ${s}`);
  }
});
await test('fiches : les quinze sections sont présentes et renseignées', () => {
  assert.equal(base.sections.length, 15);
  for (const f of fiches) {
    for (const k of CLES) assert.ok(f.sections[k] && Object.keys(f.sections[k]).length, `${f.id} : section « ${k} » vide`);     // la quinzième, « Sources », est calculée
    assert.ok(f.chiffres.length && f.resume && f.publics.length && f.institutions.length, f.id); assert.match(f.verifie_le, /^\d{4}-\d{2}-\d{2}$/);
  }
});
await test('fiches : dates, types et natures reconnus, chaque fait daté et chaque position cite une source', () => {
  for (const f of fiches) {
    for (const h of f.sections.historique) { assert.match(h.date, DATE); assert.ok(TYPES_EVENEMENT.includes(h.type), `${f.id} : type « ${h.type} »`); assert.ok(h.texte && liste(h.source).length, `${f.id} : source (${h.date})`); assert.ok(h.date <= f.verifie_le, `${f.id} : ${h.date} postérieur à la vérification`); }
    for (const p of f.sections.positions.liste) {
      assert.ok(ACTEURS.includes(p.type), `${f.id} : acteur « ${p.type} »`); assert.ok(NATURES.includes(p.nature), `${f.id} : nature « ${p.nature} »`);
      assert.match(p.date, DATE); assert.ok(p.date <= f.verifie_le); assert.ok(p.acteur && p.argument && liste(p.source).length, `${f.id} : position incomplète (${p.acteur})`);
    }
    for (const c of [...f.chiffres, ...f.sections.cadre]) assert.ok(liste(c.source).length, `${f.id} : source (${c.libelle || c.ref})`);
  }
});
if (COMPLET) await test("positions : l'auteur et la date d'un amendement cité concordent avec la base des amendements", () => {
  const am = new Map(lire('legislatif/amendements.json').amendements.map(a => [a.id, a])); let n = 0;
  for (const f of fiches) for (const p of f.sections.positions.liste) if (p.type === 'parlementaire') for (const id of liste(p.source)) { const a = am.get(id); if (!a) continue; n++; assert.equal(a.auteur, p.acteur, `${f.id} : ${id}`); assert.equal(a.date, p.date, `${f.id} : ${id}`); }
  assert.ok(n > 20, `${n} amendements contrôlés`);
});
await test('budget : mesures déclarées, montants numériques, une source par point, étapes jamais confondues', () => {
  for (const s of budget.series) {
    const k = new Set(s.mesures.map(m => m.k)), vus = new Set();
    for (const p of s.points) { assert.ok(k.has(p.m), `${s.id} : mesure ${p.m}`); assert.ok(Number.isFinite(p.v), `${s.id} : ${p.x}`); assert.ok(p.ae === undefined || Number.isFinite(p.ae)); assert.ok(liste(p.source).length, `${s.id} : source ${p.x}`); const c = p.x + p.m; assert.ok(!vus.has(c), `${s.id} : ${c} en double`); vus.add(c); }
    for (const r of s.ruptures || []) assert.ok(r.texte && liste(r.source).length, `${s.id} : rupture ${r.x}`);
    if (s.type === 'credits') for (const p of s.points) if (p.m === 'lfi') assert.ok(!/^\d{4}$/.test(p.x) || +p.x <= 2026 || liste(p.source).some(x => x.startsWith('JORFTEXT')), `${s.id} : loi de finances ${p.x} sans texte promulgué`);
  }
});
await test('tableau de bord et analyses : fiches, séries, chantiers, points et pays cités existent', () => {
  const ch = new Set(lire('institutionnel/chantiers.json').chantiers.map(c => c.id)), { tableau, analyses, carte, inflation } = budget;
  assert.ok(ch.has(tableau.chantier));
  for (const d of tableau.domaines) { for (const f of d.fiches) assert.ok(base.fiches.includes(f), `${d.id} : fiche ${f}`); for (const s of d.series) assert.ok(series.has(s), `${d.id} : série ${s}`); for (const c of d.chantiers) assert.ok(ch.has(c), `${d.id} : chantier ${c}`); }
  for (const f of base.fiches) assert.ok(tableau.domaines.some(d => d.fiches.includes(f)), `${f} : aucun domaine`);
  for (const r of analyses.ratios) for (const k of [r.depense, r.beneficiaires]) assert.ok(series.get(k.serie)?.points.some(p => p.x === k.x && p.m === k.m && p.v > 0), `ratio ${r.nom} ${r.annee} : ${k.serie}`);
  inflation.indices.forEach((p, i, l) => assert.ok(p.indice > 0 && (!i || p.annee === l[i - 1].annee + 1), `indice ${p.annee}`)); assert.ok(inflation.source && inflation.points[0].annee === inflation.indices.at(-1).annee + 1, 'inflation : années non continues');
  for (const p of inflation.points) assert.ok(Number.isFinite(p.taux) && p.etat && p.source, `inflation ${p.annee}`);
  const hors = new Set(budget.series.filter(s => s.pays).flatMap(s => s.points.map(p => p.x)).filter(x => !carte.pays[x])); assert.deepEqual([...hors].sort(), ['Jérusalem', 'Monaco', 'Taïwan']);
  const total = id => series.get(id).points.reduce((n, p) => n + p.v, 0); assert.equal(total('oles-pays'), 1290500); assert.equal(total('stafe-pays'), 1506815); assert.equal(total('cms-pays'), 188450);
});
await test('textes : espaces insécables, apostrophes, guillemets et expressions à proscrire', () => {
  const s = JSON.stringify([fiches.map(({ recherche, ...f }) => f), budget, base]);
  for (const [r, quoi] of [[/.{0,30}’/, 'apostrophe courbe'], [/.{0,30}[a-zà-ü0-9»] [;:!?%»€]/i, 'espace insécable manquante'], [/.{0,30}« \S/, 'espace insécable après guillemet'], [/.{0,20}—/, 'tiret cadratin'],
    [/.{0,30}(témoigne de|rôle (crucial|clé|essentiel)|s'inscrit dans|marque un tournant|incontournable|mettre en (lumière|exergue)|robuste|synergie|holistique|il (convient|est important) de|force est de|en conclusion|en définitive|ouvre la voie|découvrir|en savoir plus)/i, 'expression à proscrire']]) assert.ok(!r.test(s), `${quoi} : ${(r.exec(s) || [''])[0]}`);
});
if (COMPLET) await test('liens : chaque source citée mène à une adresse officielle', () => {
  const refs = lire('politiques/liens.json').references;
  const officiel = /^https:\/\/([a-z0-9-]+\.)*(assemblee-nationale\.fr|senat\.fr|legifrance\.gouv\.fr|assemblee-afe\.fr|diplomatie\.gouv\.fr|igas\.gouv\.fr|igf\.(finances\.)?gouv\.fr|ccomptes\.fr|aefe\.gouv\.fr|cfe\.fr|conseil-etat\.fr|conseil-constitutionnel\.fr|info\.gouv\.fr|data\.gouv\.fr|debatpublic\.fr|service-public\.(gouv\.)?fr|impots\.gouv\.fr)\//;
  for (const o of [...fiches, { id: RUBRIQUE, liens: [...sourcesCommunes(contenu)] }]) for (const id of sourcesDe(o)) { const r = base.textes[id] || refs[id]; assert.ok(r, `${o.id} : identifiant introuvable ${id}`); assert.match(r.url, officiel, `${o.id} : ${r.url}`); }
});

await test('collecteur : lecture des sources à tous les niveaux', () => {
  assert.deepEqual([...sourcesDe({ a: { source: 'x' }, b: [{ source: ['y', 'x'] }], liens: ['z'], texte: 'source' })], ['x', 'y', 'z']);
});
await test('collecteur : un second passage sans nouveauté ne signale rien, une publication au JO signale la fiche', () => {
  const d = donneesDuSite(), un = relier(contenu, d, null, '2026-12-23');
  const pre = { references: un.references, fiches: un.fiches };
  assert.equal(relier(contenu, d, pre, '2026-12-24').alertes.length, 0);
  const f = fiches.find(x => liste(x.recherche.actualiser_si).length); assert.ok(f, 'aucune fiche ne suit une promulgation');
  const loi = { id: 'JORFTEXT000099999999', titre: 'LOI n° 2026-9999 du 30 décembre 2026 de finances pour 2027', date: '2026-12-31', nature: 'LOI', url: 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000099999999' };
  const r = relier(contenu, { ...d, jo: [...d.jo, loi] }, pre, '2026-12-31');
  assert.ok(r.alertes.some(a => a.titre === f.titre), 'promulgation non signalée'); assert.match(recapitulatif(r.alertes), /Politiques publiques : points à valider/);
  assert.equal(recapitulatif([]), '');
});
console.log(`${ok} test(s) réussi(s)`);
