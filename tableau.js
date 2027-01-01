// Tableau de bord de la Veille (#tableau), blocs de la page d'accueil et page « Données ouvertes » (#donnees).
// Aucune donnée propre : tout est lu dans les fichiers des autres pages. Un bloc sans donnée n'est pas affiché.
(function(){
  'use strict';
  const N = '\u00a0';
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const dateFr = s => { const [a,m,j]=String(s||'').split('-'); return (j ? (+j===1?'1er':+j)+' ' : '')+(m ? MOIS[+m-1]+' ' : '')+a; };
  // date et heure de Paris, comme dans les ordres du jour
  const maintenant = (d=new Date()) => { const p=Object.fromEntries(new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x => [x.type,x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
  const CACHE = {};
  const lire = f => CACHE[f] = CACHE[f] || fetch('./data/'+f).then(r => { if(!r.ok) throw 0; return r.json(); }).catch(() => { delete CACHE[f]; return null; });
  const recents = (l, cle) => [...l].filter(x => x[cle]).sort((a,b) => b[cle].localeCompare(a[cle]));

  // ---------- Sélections (fonctions pures, testées) ----------
  const seances = (A, t) => A.agenda.map(x => ({x, d:x.dates.map(d => d.date).filter(d => d>=t.slice(0,10)).sort()[0]})).filter(e => e.d).sort((a,b) => a.d.localeCompare(b.d))
    .map(({x,d}) => ({date:d, titre:x.titre, url:x.url, sous:[x.ch==='SN'?'Sénat':'Assemblée nationale', x.lecture].filter(Boolean).join(', ')}));
  const delais = (A, t) => A.agenda.flatMap(x => x.delais.filter(d => d.limite>=t).map(d => ({date:d.limite.slice(0,10), heure:d.limite.slice(11,16).replace(':',N+'h'+N).replace(/ ?h 00$|\u00a0h\u00a000$/,N+'h'), titre:x.titre, url:x.url, tri:d.limite, sous:`${x.ch==='SN'?'Sénat':'Assemblée nationale'}, ${d.type==='commission'?'amendements de commission':'amendements de séance'}`}))).sort((a,b) => a.tri.localeCompare(b.tri));
  // échéances des chantiers : une date sans jour ou sans mois vaut pour toute la période
  const echeances = (C, t) => C.chantiers.flatMap(c => (c.echeances||[]).filter(e => e.date.slice(0,10)>=t.slice(0, e.date.length)).map(e => ({date:e.date, titre:e.texte, url:`./?chantier=${c.id}#chantiers`, sous:c.titre}))).sort((a,b) => a.date.localeCompare(b.date));
  const evolutions = C => recents(C.chantiers.map(c => ({date:(c.derniere_evolution||{}).date, titre:c.titre, url:`./?chantier=${c.id}#chantiers`, sous:(c.derniere_evolution||{}).texte})), 'date');
  const question = (q, d) => ({date:q[d], titre:q.titre, url:q.url, sous:`${q.auteur}, ${q.chambre==='senat'?'Sénat':'Assemblée nationale'}`});
  const questions = Q => recents(Q.questions.filter(q => q.niveau==='forte'), 'depot').map(q => question(q,'depot'));
  const reponses = Q => recents(Q.questions.filter(q => q.niveau==='forte'), 'reponse').map(q => question(q,'reponse'));
  const journal = J => recents(J.textes, 'date_publication').sort((a,b) => b.date_publication.localeCompare(a.date_publication) || (a.pertinence==='forte'?0:1)-(b.pertinence==='forte'?0:1)).map(x => ({date:x.date_publication, titre:x.titre, url:x.source, sous:x.ministere, forte:x.pertinence==='forte'}));
  const rapports = (B, R) => { const vus=new Set(), l=[...B.documents, ...((R&&R.rapports)||[])].filter(x => !/^jo:/.test(x.id) && x.institution!=='Journal officiel' && !vus.has(x.source||x.url) && vus.add(x.source||x.url)); return recents(l,'date').map(x => ({date:x.date, titre:x.titre, url:x.source||x.url, sous:[x.institution, x.type].filter(Boolean).join(', ')})); };
  const publications = (L, E) => { const nom=Object.fromEntries(E.membres.map(m => [m.did, m.nom])); return recents(L.filter(p => p.type!=='repost' && (p.text||'').trim()), 'date').map(p => ({date:p.date.slice(0,10), titre:p.text.length>150 ? p.text.slice(0,150).replace(/\s+\S*$/,'')+'…' : p.text, url:p.url, sous:`${nom[p.did]||''}, Bluesky`})); };

  const estRapport = x => /rapport|avis|étude|enquête/i.test(x.sous);

  // ---------- Affichage ----------
  const ligne = e => { const ext=/^https?:/.test(e.url||''); return `<li><span class="tb-date">${dateFr(e.date)}${e.heure ? `, ${e.heure}` : ''}</span><a href="${esc(e.url)}"${ext?' target="_blank" rel="noopener"':''}>${esc(e.titre)}</a>${e.sous ? `<small>${esc(e.sous)}</small>` : ''}</li>`; };
  const bloc = (titre, l, route, lien, note='') => l && l.length ? `<section class="glass tb-bloc"><h3>${titre}</h3>${note ? `<p class="tb-note">${note}</p>` : ''}<ul>${l.map(ligne).join('')}</ul><a class="lnk" href="./#${route}">${lien}</a></section>` : '';
  const panne = (S, cle) => S && S[cle] && S[cle].statut!=='ok' ? `Les données ouvertes de l'Assemblée nationale n'ont pas pu être lues${S[cle].en_panne_depuis ? ` depuis le ${dateFr(S[cle].en_panne_depuis)}` : ''}.` : '';

  async function tableau(el){
    const t=maintenant(), [A,Q,J,C,B,R,E]=await Promise.all(['legislatif/agenda.json','questions/questions.json','institutionnel/jo.json','institutionnel/chantiers.json','institutionnel/bibliotheque.json','legislatif/rapports.json','veille/bluesky/etat.json'].map(lire));
    const mois=Object.keys((E&&E.mois)||{}).sort().slice(-2);
    const P=E ? (await Promise.all(mois.map(m => lire(`veille/bluesky/${m}.json`)))).filter(Boolean).flatMap(x => Array.isArray(x) ? x : x.publications||[]) : [];
    const h = [
      A ? bloc('Prochains textes en séance', seances(A,t).slice(0,4), 'agenda', "Ouvrir l'agenda", panne(A.sources,'an')) : '',
      A ? bloc('Délais de dépôt des amendements', delais(A,t).slice(0,4), 'agenda', 'Tous les délais') : '',
      Q ? bloc('Dernières questions', questions(Q).slice(0,4), 'questions', 'Toutes les questions', panne(Q.sources,'an')) : '',
      Q ? bloc('Dernières réponses du Gouvernement', reponses(Q).slice(0,4), 'questions', 'Toutes les réponses') : '',
      J ? bloc('Journal officiel', journal(J).slice(0,4), 'jo', 'Tous les textes') : '',
      C ? bloc('Chantiers mis à jour', evolutions(C).slice(0,4), 'chantiers', 'Tous les chantiers') : '',
      C ? bloc('Échéances institutionnelles', echeances(C,t).slice(0,4), 'chantiers', 'Calendrier de chaque chantier') : '',
      E ? bloc('Publications des parlementaires', publications(P,E).slice(0,4), 'veille', 'Toutes les publications') : '',
      B ? bloc('Derniers rapports et documents', rapports(B,R).slice(0,4), 'biblio', 'Tous les documents, dans Ressources') : ''].join('');
    el.innerHTML = `<section class="first"><div class="tb-grille">${h || '<div class="vi-empty">Les données ne sont pas disponibles. Rechargez la page.</div>'}</div></section>`;
  }

  // page d'accueil : trois blocs de trois lignes
  async function accueil(el){
    const t=maintenant(), [A,Q,J,C,B,R]=await Promise.all(['legislatif/agenda.json','questions/questions.json','institutionnel/jo.json','institutionnel/chantiers.json','institutionnel/bibliotheque.json','legislatif/rapports.json'].map(lire));
    // une ligne par nature d'information, pour que les trois premières ne viennent pas toutes de la même source
    const actu=[J&&journal(J).find(x => x.forte), C&&evolutions(C)[0], Q&&questions(Q)[0]].filter(Boolean).sort((a,b) => b.date.localeCompare(a.date));
    const votes=C ? echeances({chantiers:C.chantiers.filter(c => c.id==='elections-2027')},t).slice(0,2) : [];
    const autres=[...(A ? seances({agenda:A.agenda.filter(x => x.fde)},t).slice(0,1) : []), ...(C ? echeances({chantiers:C.chantiers.filter(c => c.id!=='elections-2027')},t).filter(e => e.date.length>4) : [])];
    const ech=[...votes, ...autres.slice(0,3-votes.length)].sort((a,b) => a.date.localeCompare(b.date));
    el.innerHTML = bloc('Actualités', actu, 'tableau', 'Ouvrir le tableau de bord')+bloc('Échéances', ech, 'chantiers', 'Réformes et chantiers')+(B ? bloc('Derniers rapports', rapports(B,R).filter(estRapport).slice(0,3), 'biblio', 'Tous les rapports') : '');
  }

  // ---------- Page « Données ouvertes » ----------
  const SOURCES = [
    ["Ministère de l'Europe et des Affaires étrangères", "Résultats et élus des élections des conseillers des Français de l'étranger de 2026", 'https://www.diplomatie.gouv.fr/'],
    ["Ministère de l'Intérieur", 'Résultats des élections législatives de 2022 et de 2024', 'https://www.data.gouv.fr/'],
    ['Assemblée nationale', 'Députés, dossiers législatifs, amendements, questions et agenda', 'https://data.assemblee-nationale.fr/'],
    ['Sénat', 'Sénateurs, dossiers législatifs, amendements, questions et rapports', 'https://data.senat.fr/'],
    ["Assemblée des Français de l'étranger", 'Conseillers, rapports des commissions, résolutions et réponses', 'https://www.assemblee-afe.fr/'],
    ['DILA', "Journal officiel et échéanciers d'application des lois", 'https://echanges.dila.gouv.fr/OPENDATA/'],
    ["Conseil d'État", 'Décisions de justice en données ouvertes', 'https://opendata.justice-administrative.fr/']];
  const FICHIERS = [
    ['Élections', [['consulaires-2026.json','Conseillers des Français de l\'étranger 2026, résultats par circonscription'],['legislatives-2024.json','Législatives 2024'],['legislatives-2022.json','Législatives 2022'],['contentieux/recours.json','Recours contre les élections de 2026']]],
    ['Représentants', [['deputes-2026.json','Députés'],['senateurs-2026.json','Sénateurs'],['cfde-2026.json',"Conseillers des Français de l'étranger"],['cafe-2026.json',"Conseillers à l'Assemblée des Français de l'étranger"]]],
    ['Veille', [['legislatif/agenda.json','Agenda et délais'],['legislatif/textes-fde.json','Textes de tous les auteurs'],['legislatif/amendements.json','Amendements des élus'],['legislatif/amendements-fde.json','Amendements de tous les auteurs'],['questions/questions.json','Questions et réponses'],['institutionnel/jo.json','Journal officiel'],['institutionnel/chantiers.json','Réformes et chantiers'],['institutionnel/decrets.json','Application des lois']]],
    ['Politiques publiques et ressources', [['politiques/budget.json','Budgets et indicateurs'],['institutionnel/bibliotheque.json','Bibliothèque'],['legislatif/rapports.json','Rapports parlementaires']]]];
  function donnees(el){
    el.innerHTML = `<section class="first"><div class="sh"><div><h2>Sources officielles</h2></div></div><div class="glass notes"><ul class="tb-src">${SOURCES.map(([n,d,u]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(n)}</a><span>${esc(d)}</span></li>`).join('')}</ul></div></section>
      <section><div class="sh"><div><h2>Fichiers du site</h2><p class="lead">Données au format JSON, telles que les pages les lisent. Le rattachement des listes consulaires à un bloc politique est une appréciation de l'Observatoire, avec un indice de confiance. La réutilisation des données publiques suit les conditions de chaque source.</p></div></div>
      <div class="tb-grille">${FICHIERS.map(([t,l]) => `<div class="glass tb-bloc"><h3>${t}</h3><ul>${l.map(([f,n]) => `<li><a href="./data/${f}" target="_blank" rel="noopener">${esc(n)}</a><small>${f}</small></li>`).join('')}</ul></div>`).join('')}</div>
      <p class="hint">Les pages Questions et réponses, Journal officiel, Application des lois, Textes de loi et Budgets proposent aussi un export CSV.</p></section>`;
  }

  window.TABLEAU = {seances, delais, echeances, evolutions, questions, reponses, journal, rapports, publications, maintenant, FICHIERS, accueil, kpis: () => [], render: el => { if(!el.dataset.ok){ el.dataset.ok='1'; el.innerHTML='<section class="first"><p class="hint" role="status">Chargement…</p></section>'; } tableau(el); }};
  window.DONNEES = {kpis: () => [], render: el => { if(!el.dataset.ok){ el.dataset.ok='1'; donnees(el); } }};
})();
