// Navigation : description unique des rubriques (navigation.js), anciennes adresses, liens internes, sélections du tableau de bord.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const lire = f => fs.readFileSync(new URL('../'+f, import.meta.url), 'utf8');
const json = f => JSON.parse(lire(f));
const ctx = vm.createContext({window:{}, document:undefined, URLSearchParams, Intl, Date, console});
for(const f of ['navigation.js','tableau.js']) vm.runInContext(lire(f), ctx, {filename:f});
const N = ctx.window.NAVIGATION, T = ctx.window.TABLEAU;
const app = lire('app.js'), index = lire('index.html');

// Description : clés uniques, intitulés présents, page d'arrivée affichée
const toutes = N.RUBRIQUES.flatMap(r => r.groupes.flatMap(g => g.pages));
assert.equal(new Set(toutes.map(p => p.k)).size, toutes.length, 'clé de page en double');
assert.deepEqual([...N.RUBRIQUES.map(r => r.l)], ['Élections','Représentants','Veille','Politiques publiques','Ressources']);
for(const r of N.RUBRIQUES) assert.ok(N.PAGES.get(r.arrivee)?.r===r.id, `page d'arrivée de ${r.l}`);
for(const p of toutes){ assert.ok(p.l); if(!p.aVenir) assert.ok(p.d, `description manquante : ${p.k}`); }

// Pages à venir : absentes des menus, des adresses et de la recherche
const avenir = toutes.filter(p => p.aVenir).map(p => p.k);
assert.ok(avenir.length);
for(const k of avenir){ assert.ok(!N.PAGES.has(k)); assert.equal(N.resoudre(k), null); assert.ok(!N.index().some(x => x.k===k)); }
assert.ok(N.RUBRIQUES.every(r => N.groupesVisibles(r).every(g => g.pages.length && g.pages.every(p => !p.aVenir))));

// Chaque page a une vue, créée par index.html ou par app.js
for(const p of N.PAGES.values()) assert.ok(index.includes(`id="v-${p.vue}"`) || app.includes(`id="v-${p.vue}"`), `vue absente : ${p.vue}`);

// Les 21 adresses d'avant la refonte et leurs paramètres
const P = s => new URLSearchParams(s);
for(const k of ['home','leg22','leg24','cfde','sim','contentieux','rep-cfde','cafe','dep','sen','politiques','pol-budget','pol-positions','pol-recherche','veille','veille-comptes','agenda','questions','apropos']) assert.equal(N.resoudre(k, P('')), k);
assert.equal(N.resoudre('legislatif', P('')), 'textes');
assert.equal(N.resoudre('scen', P('')), 'cfde');
assert.equal(N.resoudre('institutionnel', P('')), 'jo');
assert.equal(N.resoudre('institutionnel', P('?chantier=budget-2027')), 'chantiers');
assert.equal(N.resoudre('institutionnel', P('?module=application')), 'lois');
assert.equal(N.resoudre('constructor', P('')), null);

// Thématiques : mêmes identifiants, même ordre et mêmes noms que politiques.json
const th = json('data/politiques/politiques.json').thematiques, pages = toutes.filter(p => /^th-/.test(p.k) && !p.aVenir);
assert.deepEqual([...pages.map(p => p.k.slice(3)+p.l)], th.map(t => t.id+t.nom));

// Liens internes écrits dans le code et les données éditoriales : chacun mène à une page
const fichiers = [...fs.readdirSync(new URL('..', import.meta.url)).filter(f => /\.(js|html)$/.test(f) && f!=='index.html'), 'data/a-propos.json','data/elections-presentations.json'];
for(const f of fichiers) for(const m of lire(f).matchAll(/\.\/(\?[^#"'`\s]*)?#([a-z][a-z0-9-]*)(?=["'`&])/g)) assert.ok(N.resoudre(m[2], P((m[1]||'').replace(/\$\{[^}]*\}?/g,'x'))), `${f} : lien vers une page inconnue, ${m[0]}`);
for(const m of (app+lire('veille.js')+lire('politiques.js')).matchAll(/(?:showTab|homeGo|showPolitiques)\('([a-z0-9-]+)'\s*[,)]/g)) assert.ok(N.resoudre(m[1]), `page inconnue : ${m[1]}`);

// Fichiers proposés dans « Données ouvertes » : tous présents
for(const [,l] of T.FICHIERS) for(const [f] of l) assert.ok(fs.existsSync(new URL('../data/'+f, import.meta.url)), f);

// Tableau de bord : seules les dates à venir, dans l'ordre
const t='2027-01-04T11:00', A={agenda:[
  {ch:'SN',titre:'b',url:'u',lecture:'',dates:[{date:'2027-01-02'},{date:'2027-01-09'}],delais:[{type:'seance',limite:'2027-01-04T12:00'},{type:'commission',limite:'2027-01-04T10:00'}]},
  {ch:'AN',titre:'a',url:'u',lecture:'',dates:[{date:'2027-01-04'}],delais:[]},{ch:'AN',titre:'c',url:'u',dates:[{date:'2026-12-01'}],delais:[]}]};
assert.deepEqual([...T.seances(A,t).map(x => x.titre)], ['a','b']);
assert.deepEqual([...T.delais(A,t).map(x => x.heure)], ['12\u00a0h']);
const C={chantiers:[{id:'x',titre:'X',echeances:[{date:'2027',texte:'année'},{date:'2026-12',texte:'passé'},{date:'2027-01',texte:'mois'},{date:'2027-01-03',texte:'hier'}]}]};
assert.deepEqual([...T.echeances(C,t).map(x => x.titre)], ['année','mois']);
assert.equal(T.maintenant(new Date('2026-12-31T23:30:00Z')), '2027-01-01T00:30');
const B=T.rapports(json('data/institutionnel/bibliotheque.json'), json('data/legislatif/rapports.json'));
assert.ok(B.length && B.every(x => x.titre && x.url && x.date));
console.log('Navigation : tous les tests passent.');
