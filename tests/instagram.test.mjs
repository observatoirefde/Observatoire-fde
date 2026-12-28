// Tests du collecteur Instagram (node tests/instagram.test.mjs).
// L'API Graph est simulée : les comptes et publications ci-dessous sont des
// exemples de structure réservés aux tests, jamais écrits dans data/.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {synchroniser, toPost, motifEcart, analyserErreur, comptesSuivis} from '../collecteur/instagram.mjs';
import {creneau, aCollecter} from '../collecteur/creneau-instagram.mjs';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok -', name); };

const media = (id, date, extra={}) => ({id, caption:'Légende '+id, media_type:'IMAGE', media_product_type:'FEED', permalink:`https://www.instagram.com/p/${id}/`, timestamp:date, ...extra});
const S = {calls:[], comptes:{}, erreurs:{}};
const graphErr = (code, msg, sub) => { const e = new Error(msg); e.graph = {code, message:msg, error_subcode:sub}; e.status = 400; return e; };
const get = async (u, {limit, after}) => {
  S.calls.push(u+(after?'@'+after:''));
  if(S.erreurs[u]) throw S.erreurs[u];
  const all = S.comptes[u]||[], start = after ? +after : 0, page = all.slice(start, start+limit);
  return {username:u, name:'Nom '+u, media_count:all.length, media:{data:page, paging:{cursors:{after: start+limit<all.length ? String(start+limit) : undefined}}}};
};
function disque(){ const f = {}; return {f, lire:async k=>f[k]?JSON.parse(f[k]):null, ecrire:async (k,v)=>{ f[k]=v; }, supprimer:async k=>{ delete f[k]; }}; }
const all = d => Object.entries(d.f).filter(([k])=>/^\d{4}-\d{2}\.json$/.test(k)).flatMap(([,v])=>JSON.parse(v).publications);
const config = {instagram:{par_page:2, pages_max:4}};
const comptes = [{pid:'PA1', nom:'Député A', username:'compte_a'}, {pid:'S1', nom:'Sénatrice B', username:'compte_b'}];

await t('conversion : date Instagram, Reel, lien', ()=>{
  const p = toPost(media('1','2026-11-20T21:23:53+0000',{media_product_type:'REELS', media_type:'VIDEO', permalink:'https://www.instagram.com/reel/AbC/'}), 'compte_a');
  assert.equal(p.date, '2026-11-20T21:23:53.000Z'); assert.equal(p.type, 'reel'); assert.equal(p.id, 'instagram:1'); assert.equal(p.url, 'https://www.instagram.com/reel/AbC/');
  assert.equal(toPost({id:'2', timestamp:'n/a', permalink:'x'}, 'a'), null);
});
await t('erreurs : jeton, compte personnel, limite', ()=>{
  assert.ok(analyserErreur(graphErr(190,'Invalid OAuth')).global);
  const p = analyserErreur(graphErr(110,'Invalid user id')); assert.equal(p.global, false); assert.equal(p.statut, 'introuvable');
  assert.ok(analyserErreur(graphErr(4,'Application request limit reached')).global);
  assert.ok(/permission/i.test(analyserErreur(graphErr(10,'Application does not have permission')).message));
});
await t('registre : comptes Instagram indiqués, vérifiés ou non, sauf collecte désactivée', ()=>{
  const reg = {parlementaires:{PA1:{comptes:[{reseau:'instagram', identifiant:'a', verification:'verifie'}, {reseau:'x', identifiant:'b', verification:'verifie'}]}, PA2:{comptes:[{reseau:'instagram', identifiant:'@c', verification:'a_verifier'}]}, PA3:{comptes:[{reseau:'instagram', identifiant:'d', verification:'a_verifier', collecte:false}]}}};
  assert.deepEqual(comptesSuivis(reg, [{pa:'PA1', prenom:'Jean', nom:'Dupont'}], []), [{pid:'PA1', nom:'Jean Dupont', username:'a', verifie:true}, {pid:'PA2', nom:'PA2', username:'c', verifie:false}]);
  const vrai = JSON.parse(fs.readFileSync(new URL('../data/veille/comptes.json', import.meta.url)));
  assert.equal(comptesSuivis(vrai, [], []).length, 16);
});

const D = disque();
S.comptes.compte_a = [media('a3','2026-11-21T08:00:00+0000',{media_product_type:'REELS', media_type:'VIDEO'}), media('a2','2026-11-10T08:00:00+0000'), media('a1','2026-10-05T08:00:00+0000')];
S.erreurs.compte_b = graphErr(110, 'Invalid user id', 2207013);
await t('1er passage : historique initial paginé, compte personnel signalé', async ()=>{
  const {run, etat, nouvelles, recap} = await synchroniser({comptes, config, get, ...D, maintenant:()=>new Date('2026-11-22T06:17:00Z')});
  assert.equal(run.ok, true); assert.equal(run.comptes_lus, 1);
  assert.equal(all(D).length, 3); assert.deepEqual(Object.keys(etat.mois), ['2026-11','2026-10']);
  assert.equal(nouvelles.length, 0);                                     // historique initial : pas listé comme « nouveau »
  assert.equal(etat.comptes.compte_b.statut, 'introuvable');
  assert.match(recap, /Comptes collectés pour la première fois/); assert.match(recap, /@compte\\_a → Député A/);
  assert.match(recap, /Comptes non lus/); assert.match(recap, /non professionnel/);
});
await t('2e passage : nouvelle publication détectée, aucun doublon, une seule requête', async ()=>{
  S.calls = []; S.comptes.compte_a.unshift(media('a4','2026-11-22T12:00:00+0000'));
  const {run, nouvelles, recap} = await synchroniser({comptes, config, get, ...D, maintenant:()=>new Date('2026-11-22T17:17:00Z')});
  assert.equal(run.nouvelles, 1); assert.equal(nouvelles[0].id, 'instagram:a4'); assert.equal(all(D).length, 4);
  assert.deepEqual(S.calls, ['compte_a','compte_b']);                   // pas de pagination inutile
  assert.match(recap, /1 nouvelle publication/); assert.match(recap, /https:\/\/www\.instagram\.com\/p\/a4\//); assert.match(recap, /22\/11\/2026 13:00/);
});
await t('rattrapage : si toute la page est nouvelle, la page suivante est lue', async ()=>{
  S.calls = []; S.comptes.compte_a.unshift(media('a6','2026-11-23T10:00:00+0000',{media_product_type:'REELS'}), media('a5','2026-11-23T09:00:00+0000'));
  const {nouvelles, recap} = await synchroniser({comptes, config, get, ...D, maintenant:()=>new Date('2026-11-23T17:17:00Z')});
  assert.equal(nouvelles.length, 2); assert.ok(S.calls.includes('compte_a@2')); assert.match(recap, /dont 1 Reel/);
});
await t('collecte horaire sans récapitulatif, puis récapitulatif cumulé', async ()=>{
  S.comptes.compte_a.unshift(media('a7','2026-11-23T20:00:00+0000'));
  let r = await synchroniser({comptes, config, get, ...D, recap:false, maintenant:()=>new Date('2026-11-23T20:23:00Z')});
  assert.equal(r.run.nouvelles, 1); assert.equal(r.recap, '');
  S.comptes.compte_a.unshift(media('a8','2026-11-23T21:00:00+0000'));
  r = await synchroniser({comptes, config, get, ...D, recap:false, maintenant:()=>new Date('2026-11-23T21:23:00Z')});
  r = await synchroniser({comptes, config, get, ...D, recap:true, maintenant:()=>new Date('2026-11-24T07:23:00Z')});
  assert.equal(r.run.nouvelles, 0);
  assert.match(r.recap, /2 nouvelles publications/); assert.match(r.recap, /p\/a7\//); assert.match(r.recap, /p\/a8\//);
  assert.match(r.recap, /depuis le récapitulatif du 23\/11\/2026 18:17/);
  r = await synchroniser({comptes, config, get, ...D, recap:true, maintenant:()=>new Date('2026-11-24T08:23:00Z')});
  assert.match(r.recap, /Aucune nouvelle publication/);              // rien n'est répété
});
await t('publication supprimée : retirée après deux passages', async ()=>{
  S.comptes.compte_a = S.comptes.compte_a.filter(m=>m.id!=='a7');
  let r = await synchroniser({comptes, config, get, ...D, maintenant:()=>new Date('2026-11-24T09:17:00Z')});
  assert.equal(r.run.supprimees, 0); assert.ok(all(D).some(p=>p.id==='instagram:a7'));
  r = await synchroniser({comptes, config, get, ...D, maintenant:()=>new Date('2026-11-24T17:18:00Z')});
  assert.equal(r.run.supprimees, 1); assert.ok(!all(D).some(p=>p.id==='instagram:a7'));
});
await t('jeton invalide : collecte interrompue, historique intact, alerte', async ()=>{
  const avant = all(D).length; S.erreurs.compte_a = graphErr(190, 'Error validating access token');
  const {run, etat, recap} = await synchroniser({comptes, config, get, ...D, maintenant:()=>new Date('2026-11-25T06:17:00Z')});
  delete S.erreurs.compte_a;
  assert.equal(run.ok, false); assert.equal(all(D).length, avant);
  assert.equal(etat.derniere_synchro_reussie, '2026-11-24T17:18:00.000Z');
  assert.match(recap, /Collecte interrompue/); assert.match(recap, /IG\\?_TOKEN/);
});
await t('compte retiré du registre : historique conservé, plus de collecte', async ()=>{
  S.calls = [];
  const {etat} = await synchroniser({comptes:[comptes[1]], config, get, ...D, maintenant:()=>new Date('2026-11-25T17:17:00Z')});
  assert.equal(etat.comptes.compte_a.actif, false); assert.ok(!S.calls.includes('compte_a'));
  assert.ok(all(D).some(p=>p.compte==='compte_a'));
});
await t('contrôle : publication comptée par Meta et jamais transmise, annoncée une fois au second passage', async ()=>{
  const d = disque(), cs = [comptes[0]], liste = [media('b1','2026-12-01T08:00:00+0000')]; let total = 11, req = 0, h = 0;
  const g = async () => { req++; return {username:'compte_a', name:'A', media_count:total, media:{data:liste.slice()}}; };
  const passe = (recap = true) => synchroniser({comptes:cs, config, get:g, ...d, recap, maintenant:()=>new Date(+new Date('2026-12-02T08:00:00Z') + 12*36e5*h++)});
  const muet = r => assert.doesNotMatch(r.recap, /Publications manquantes/);
  muet(await passe()); muet(await passe());                              // dix publications antérieures à l'historique : pas une alerte
  liste.unshift(media('b2','2026-12-03T08:00:00+0000')); total++; muet(await passe()); muet(await passe());
  total++; muet(await passe());                                          // retard possible : on attend le passage suivant
  liste.unshift(media('b3','2026-12-04T08:00:00+0000')); muet(await passe()); muet(await passe());
  total += 2; muet(await passe());
  assert.equal((await passe(false)).recap, '');                          // sans récapitulatif : l'alerte est gardée pour le suivant
  const r = await passe(); assert.match(r.recap, /Publications manquantes/); assert.match(r.recap, /@compte\\_a .* : 2 publications comptées par Meta et non enregistrées .*aucune reçue puis écartée/);
  muet(await passe());                                                   // annoncée une seule fois
  assert.equal(req, h);                                                  // aucune requête supplémentaire
});
await t('contrôle : une suppression ne crée pas de fausse alerte', async ()=>{
  const d = disque(); let liste = ['04','03','02','01'].map(j=>media('c'+j,`2026-12-${j}T08:00:00+0000`)), h = 0;
  const g = async () => ({media_count:liste.length+5, media:{data:liste.slice()}});
  const passe = () => synchroniser({comptes:[comptes[0]], config, get:g, ...d, maintenant:()=>new Date(+new Date('2026-12-05T08:00:00Z') + 12*36e5*h++)});
  await passe(); liste = liste.filter(m=>m.id!=='c03');
  for(let i=0;i<4;i++) assert.doesNotMatch((await passe()).recap, /Publications manquantes/);
  assert.equal(all(d).length, 3);
});
await t('contrôle : publication reçue sans lien ou sans date, signalée avec son motif', async ()=>{
  assert.equal(motifEcart(media('x','2026-12-01T08:00:00+0000')), null); assert.equal(motifEcart({id:'x'}), 'sans lien et sans date valide');
  const d = disque(), liste = [media('e2','2026-12-02T08:00:00+0000',{permalink:undefined}), media('e1','2026-12-01T08:00:00+0000')];
  const g = async () => ({media_count:2, media:{data:liste}});
  let r = await synchroniser({comptes:[comptes[0]], config, get:g, ...d, maintenant:()=>new Date('2026-12-03T08:00:00Z')});
  assert.match(r.recap, /1 publication reçue de Meta mais écartée : sans lien, 02\/12\/2026 09:00 \(identifiant e2\)/); assert.equal(all(d).length, 1);
  r = await synchroniser({comptes:[comptes[0]], config, get:g, ...d, maintenant:()=>new Date('2026-12-03T20:00:00Z')});
  assert.doesNotMatch(r.recap, /Publications manquantes/);
  liste.unshift({id:'e3'}); const g2 = async () => ({media_count:3, media:{data:liste}}); const passe = j => synchroniser({comptes:[comptes[0]], config, get:g2, ...d, maintenant:()=>new Date(j)});
  assert.match((await passe('2026-12-04T08:00:00Z')).recap, /écartée : sans lien et sans date valide \(identifiant e3\)/);
  assert.match((await passe('2026-12-04T20:00:00Z')).recap, /1 publication comptée .*\(reçues mais écartées par le collecteur : 2\)/);
});
await t('créneaux : bornes à 8 h et 19 h (Paris), hiver et été, nuit rattachée à la veille', ()=>{
  const c = d => creneau(new Date(d));
  assert.equal(c('2026-12-22T06:59:00Z'), '2026-12-21 soir');  assert.equal(c('2026-12-22T07:00:00Z'), '2026-12-22 matin');
  assert.equal(c('2026-12-22T17:59:00Z'), '2026-12-22 matin'); assert.equal(c('2026-12-22T18:00:00Z'), '2026-12-22 soir');
  assert.equal(c('2026-07-14T06:00:00Z'), '2026-07-14 matin'); assert.equal(c('2026-07-14T17:00:00Z'), '2026-07-14 soir');
  assert.equal(c('2026-12-31T23:30:00Z'), '2026-12-31 soir');  // 0 h 30 le 1er janvier à Paris
});
await t('créneaux : un lancement chaque demi-heure pendant trois jours donne deux collectes par jour au maximum', ()=>{
  let etat = null; const faites = [];
  for(let d = +new Date('2026-12-28T07:00:00Z'); d < +new Date('2026-12-31T07:00:00Z'); d += 18e5) if(aCollecter(etat, new Date(d))){ faites.push(new Date(d).toISOString().slice(0, 16)); etat = {journal:[{date:new Date(d).toISOString()}]}; }
  assert.deepEqual(faites, ['28T07', '28T18', '29T07', '29T18', '30T07', '30T18'].map(x=>`2026-12-${x}:00`));
});
await t('créneaux : lancements tardifs du 22/12/2026 collectés, une seule fois par créneau', ()=>{
  const faits = []; let dernier = '2026-12-21T18:00:25Z';
  for(const d of ['2026-12-22T00:52:47Z','2026-12-22T14:26:16Z','2026-12-22T15:26:16Z','2026-12-22T22:14:34Z','2026-12-23T05:23:00Z'])
    if(aCollecter({journal:[{date:dernier}]}, new Date(d))){ faits.push(d); dernier = d; }
  assert.deepEqual(faits, ['2026-12-22T14:26:16Z','2026-12-22T22:14:34Z']);
  assert.ok(aCollecter(null, new Date())); assert.ok(aCollecter({journal:[]}, new Date()));
});
console.log(`\n${n} tests réussis`);
