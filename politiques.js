// Rubrique « Politiques publiques » (chargée à la demande par app.js ; vue « v-politiques »).
// Contenu éditorial, modifiable sans code : data/politiques/politiques.json (thématiques), fiches/<identifiant>.json (fiches), budget.json (séries chiffrées).
// Notices des documents cités et rapprochements automatiques : data/politiques/liens.json (collecteur/politiques.mjs).
// Tableau de bord du budget 2027 : mesures et conséquences lues dans data/institutionnel/chantiers.json, domaines et analyses décrits dans budget.json.
// Trois écrans : « politiques » (accueil, catalogue et fiches), « pol-budget » (données budgétaires), « pol-positions » (positions comparées).
(function(){
  'use strict';
  const ND = 'Donnée non disponible';
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,"'").replace(/œ/g,'oe').replace(/\u00a0/g,' ');
  const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const dateFr = s => { const m=/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(s||''); if(!m) return s||''; return m[3] ? `${+m[3]===1?'1er':+m[3]} ${MOIS[+m[2]-1]} ${m[1]}` : m[2] ? `${MOIS[+m[2]-1]} ${m[1]}` : m[1]; };
  const $ = id => document.getElementById(id);
  const doux = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const charger = f => fetch('./data/'+f, {cache:'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null);

  const TYPES = {annonce:'Annonce', recommandation:'Recommandation', proposition:'Proposition législative', decision:'Décision', mise_en_oeuvre:'Mise en œuvre', etape:'Étape'};
  const ACTEURS = [['gouvernement','Gouvernement'],['parlementaire',"Parlementaires des Français de l'étranger"],['groupe','Groupes politiques'],['afe',"Assemblée des Français de l'étranger"],['association','Associations et organismes de solidarité'],['operateur','Opérateurs publics'],['syndicat','Organisations syndicales'],['evaluation',"Organismes d'évaluation et d'inspection"]];
  const NATURES = {position:'Position politique', recommandation:'Recommandation', decision:'Décision officielle', mesure:'Mesure mise en œuvre'};
  const FAMILLES = [['bibliotheque','Bibliothèque documentaire'],['jo','Journal officiel'],['dossiers','Propositions de loi'],['amendements','Amendements'],['questions','Questions parlementaires']];
  // couleur fixe par étape budgétaire, identique dans tous les graphiques (palette contrôlée pour le daltonisme)
  const PALETTE = ['#2a78d6','#1baf7a','#eda100','#008300','#4a3aa7','#e34948'];
  const ETAPES = {plf:0, lfi:1, ouverts:2, senat:3, execute:4, definitif:5};

  let P=null, F=[], S=[], L=null, C=null, ELUS=[], EL=null, VUE='politiques', FICHE=null, PRET=null, ACTU=null, BUD=null, VOLET='synthese', SERIE=null, DOMAINE=null, MAJ=null, SPY=null;
  const GRAPHES = new Map();                              // conteneur → graphique ECharts
  const fiche = id => F.find(f => f.id===id), serie = id => S.find(s => s.id===id), theme = id => P.thematiques.find(t => t.id===id);

  // ---------- Références : un identifiant unique → une notice ----------
  const ref = id => (L && L.references && L.references[id]) || (P.textes[id] ? {famille:'textes', titre:P.textes[id].titre, institution:'Légifrance', type:'Texte en vigueur', date:P.textes[id].date||'', url:P.textes[id].url} : null);
  const numero = r => /^Amendement/.test(r.type||'') && (/n° ?([\w-]+)/.exec(r.titre||'')||[])[1];
  const article = r => (/article ([LRD]\. )?[\d-]+( ?[A-Z]( bis)?| bis [A-Z])?$/.exec(r.titre)||[])[0];
  const libelle = r => numero(r) ? `${/Gouvernement/.test(r.type) ? 'Gouvernement' : r.institution}, amendement n° ${numero(r)}`
    : r.famille==='textes' ? (article(r) ? r.titre.replace('Code général des impôts','CGI') : (/^.*?n° ?[\d-]+/.exec(r.titre)||[r.titre])[0])
    : `${r.institution}${r.famille==='jo' ? '' : ', '+(r.type||'document').toLowerCase()}, ${dateFr((r.date||'').slice(0,7))}`;
  const puce = id => { const r=ref(id); return r ? `<a class="ch-src" href="${esc(r.url)}" target="_blank" rel="noopener" title="${esc(r.titre)}">${esc(libelle(r))}</a>` : ''; };
  const sources = s => [].concat(s||[]).map(puce).filter(Boolean).join(' ');
  function citees(o, ids=new Set()){                      // identifiants des champs « source » et « liens »
    if(Array.isArray(o)) o.forEach(x => citees(x, ids));
    else if(o && typeof o==='object') for(const [k,v] of Object.entries(o)){ if(k==='source'||k==='liens') [].concat(v||[]).forEach(x => ids.add(x)); else if(k==='texte_id') ids.add(v); else citees(v, ids); }
    return ids;
  }
  const seriesDe = f => [...new Set([...f.sections.budget.series, ...f.sections.indicateurs.series])];
  const idsDe = f => { if(!f._ids) f._ids=[...citees([f, seriesDe(f).map(serie)])].filter(ref); return f._ids; };
  const texteDe = f => { if(!f._t){ const m=[]; (function v(o,k){ if(typeof o==='string'){ if(k!=='source'&&k!=='texte_id') m.push(o); } else if(Array.isArray(o)) o.forEach(x => v(x,k)); else if(o) for(const [a,b] of Object.entries(o)) if(!['recherche','liens','_ids','_t'].includes(a)) v(b,a); })(f); f._t=norm([...m, theme(f.thematique).nom].join(' ')); } return f._t; };

  // ---------- Chargement ----------
  function preparer(el){
    EL=el;
    if(PRET) return PRET;
    el.innerHTML='<section class="first"><div class="glass notes" role="status">Chargement des fiches…</div></section>';
    PRET = Promise.all([charger('politiques/politiques.json'), charger('politiques/budget.json'), charger('politiques/liens.json'), charger('institutionnel/chantiers.json'), charger('deputes-2026.json'), charger('senateurs-2026.json')])
      .then(([p,b,l,c,d,s]) => { if(!p||!b) throw new Error('données absentes'); [P,S,L,C]=[p,b.series,l,c]; ACTU=b.actualite||null; BUD=b; ELUS=[...liste(d),...liste(s)].map(e => `${e.prenom} ${e.nom}`); return Promise.all(p.fiches.map(id => charger(`politiques/fiches/${id}.json`))); })
      .then(l => { F=l.filter(Boolean); })
      .catch(e => { PRET=null; throw e; });
    el.addEventListener('click', clic);
    addEventListener('resize', () => GRAPHES.forEach(g => g.resize()));
    return PRET;
  }
  const liste = x => Array.isArray(x) ? x : x ? Object.values(x).find(Array.isArray) || [] : [];
  const demandee = () => { const id=new URLSearchParams(location.search).get('politique'); return id && fiche(id) ? id : null; };
  // adresse partageable : ?politique=identifiant#politiques
  function adresse(id, pousser){ try{ const u=new URL(location.href); if(id) u.searchParams.set('politique',id); else u.searchParams.delete('politique'); if(VUE==='pol-budget' && VOLET!=='synthese') u.searchParams.set('volet',VOLET); else u.searchParams.delete('volet'); u.hash=VUE; if(u.href!==location.href){ if(pousser){ history.replaceState({y:scrollY},''); history.pushState(null,'',u); } else history.replaceState(history.state,'',u); } }catch(e){} }

  function dessiner(){
    GRAPHES.forEach(g => g.dispose()); GRAPHES.clear(); if(SPY){ SPY.disconnect(); SPY=null; }
    EL.classList.toggle('po-uni', VUE==='politiques' || /^th-/.test(VUE));      // écran des fiches : cartes à fond uni, sans dégradé
    if(VUE==='pol-budget') vueBudget(); else if(VUE==='pol-positions') vuePositions(); else if(/^th-/.test(VUE)) vueTheme(theme(VUE.slice(3))); else if(FICHE) vueFiche(fiche(FICHE)); else vueAccueil();
    if(MAJ) MAJ();
  }
  function ouvrir(id, pousser=true){ if(!fiche(id)) return; VUE='politiques'; FICHE=id; adresse(id,pousser); dessiner(); haut(); const t=$('poTitre'); if(t) t.focus({preventScroll:true}); }
  const haut = () => { const y=EL.getBoundingClientRect().top+scrollY-110; if(scrollY>y) scrollTo({top:Math.max(0,y), behavior:'auto'}); };
  function clic(e){
    const b=e.target.closest('[data-fiche],[data-theme],[data-sec],[data-somm],[data-route],[data-act],[data-volet],[data-serie],[data-domaine]'); if(!b) return;
    if(b.dataset.fiche){ if(VUE!=='politiques' && window.showPolitiques){ VOULUE=b.dataset.fiche; window.showPolitiques('politiques'); } else ouvrir(b.dataset.fiche); }
    else if(b.dataset.theme!=null) window.showPolitiques('th-'+b.dataset.theme);
    else if(b.dataset.somm!=null){ EL.querySelector('.po-somm').scrollIntoView({behavior:doux(), block:'start'}); $('poAller').focus({preventScroll:true}); }
    else if(b.dataset.sec){ $('po-s-'+b.dataset.sec).scrollIntoView({behavior:doux(), block:'start'}); $('po-s-'+b.dataset.sec).querySelector('h3').focus({preventScroll:true}); }
    else if(b.dataset.volet) volet(b.dataset.volet);
    else if(b.dataset.serie){ SERIE=b.dataset.serie; versBudget('series'); }
    else if(b.dataset.domaine){ DOMAINE=b.dataset.domaine; versBudget('synthese'); }
    else if(b.dataset.route) window.showPolitiques(b.dataset.route);
    else if(b.dataset.act==='lien') copier(b);
  }
  function copier(b){
    const t0=b.textContent, fini = t => { b.textContent=t; setTimeout(() => { b.textContent=t0; }, 2000); };
    if(navigator.clipboard) navigator.clipboard.writeText(location.href).then(() => fini('Lien copié'), () => fini('Copie impossible')); else fini('Copie impossible');
  }

  // ---------- Accueil et catalogue ----------
  const options = (l, vide) => `<option value="">${vide}</option>`+l.map(([v,n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('');
  const uniques = l => [...new Set(l)].sort((a,b) => a.localeCompare(b,'fr')).map(x => [x,x]);
  function vueAccueil(){
    EL.innerHTML = `<section class="first"><div class="sh"><div><h2>Les six thématiques</h2><p class="lead">Sélectionnez une thématique pour afficher ses fiches, ses repères et les chantiers en cours.</p></div></div>
      <div class="po-themes">${P.thematiques.map(t => { const n=t.fiches.length; return `<button type="button" class="glass po-theme" data-theme="${t.id}"><b>${esc(t.nom)}</b><span>${esc(t.texte)}</span><em>${n ? `${n} fiche${n>1?'s':''}` : 'Fiche à venir'} · ${t.chantiers.length} chantier${t.chantiers.length>1?'s':''}</em></button>`; }).join('')}</div>
      <div class="po-acces"><button type="button" class="lnk" data-route="pol-budget">Comparer les budgets par année</button><button type="button" class="lnk" data-route="pol-positions">Comparer les positions des acteurs</button></div></section>
      <section id="poCat"><div class="sh"><div><h2>Catalogue des dispositifs</h2></div></div>
      <div class="glass rtools"><input type="search" id="poQ" placeholder="Rechercher un mot dans les fiches" aria-label="Rechercher un mot dans les fiches">
        <select id="poTh" aria-label="Thématique">${options(P.thematiques.map(t => [t.id,t.nom]),'Toutes les thématiques')}</select>
        <select id="poPub" aria-label="Public concerné">${options(uniques(F.flatMap(f => f.publics)),'Tous les publics')}</select>
        <select id="poInst" aria-label="Institution">${options(uniques(F.flatMap(f => f.institutions)),'Toutes les institutions')}</select>
        <button type="button" class="lnk" id="poRaz" hidden>Effacer les filtres</button></div>
      <p class="small ch-nb" id="poNb" aria-live="polite"></p><div id="poThDetail"></div><div class="ch-grille" id="poListe"></div>
      <p class="hint">${esc(P.methode)}${L&&L.controle_le ? ` Dernier contrôle automatique des documents : ${dateFr(L.controle_le)}.` : ''}</p></section>`;
    ['poTh','poPub','poInst'].forEach(id => $(id).addEventListener('change', catalogue)); $('poQ').addEventListener('input', catalogue);
    $('poRaz').addEventListener('click', () => { ['poQ','poTh','poPub','poInst'].forEach(id => { $(id).value=''; }); catalogue(); });
    catalogue();
  }
  function catalogue(){
    const q=norm($('poQ').value).split(/\s+/).filter(Boolean), th=$('poTh').value, pub=$('poPub').value, ins=$('poInst').value;
    const l=F.filter(f => (!th||f.thematique===th||(f.themes_lies||[]).includes(th)) && (!pub||f.publics.includes(pub)) && (!ins||f.institutions.includes(ins)) && q.every(m => texteDe(f).includes(m)));
    $('poRaz').hidden = !(q.length||th||pub||ins);
    $('poNb').textContent = `${l.length} fiche${l.length>1?'s':''} sur ${F.length}`;
    $('poThDetail').innerHTML = th ? detailTheme(theme(th)) : '';
    $('poListe').innerHTML = l.length ? l.map(carte).join('') : '<div class="vi-empty">Aucune fiche ne correspond à ces critères.</div>';
  }
  // page d'une thématique (#th-identifiant) : repères, fiches, chantiers et accès aux documents
  function vueTheme(t){
    const l=F.filter(f => f.thematique===t.id || (f.themes_lies||[]).includes(t.id)).concat((t.associees||[]).map(fiche).filter(Boolean)).filter((f,i,a) => a.indexOf(f)===i);
    EL.innerHTML = `<section class="first">${t.reperes ? `<div class="glass po-detail"><h3>Repères</h3><ul class="ch-faits">${t.reperes.map(e => `<li>${esc(e.texte)} ${sources(e.source)}</li>`).join('')}</ul></div>` : ''}
      <div class="sh"><div><h2>Dispositifs</h2></div></div><div class="ch-grille">${l.length ? l.map(carte).join('') : '<div class="vi-empty">Aucune fiche publiée à ce jour.</div>'}</div></section>
      <section><div class="glass po-detail">${chantiers(t.chantiers, 'Réformes et chantiers en cours')}</div></section>`;
  }
  const carte = f => `<article class="glass ch-carte po-carte"><div class="ch-tete"><span class="ch-tag">${esc(f.nature)}</span></div>
      <h4><button type="button" data-fiche="${f.id}">${esc(f.titre)}${f.sigle ? ` (${esc(f.sigle)})` : ''}</button></h4><div class="vi-sub">${esc(theme(f.thematique).nom)}</div>
      <p class="ch-res">${esc(f.resume)}</p><p class="po-cle"><b>${esc(f.chiffres[0].valeur)}</b> ${esc(f.chiffres[0].libelle)} <span class="vi-sub">(${esc(f.chiffres[0].date)})</span></p>
      <div class="ch-pied">${f.sections.positions.liste.length} positions · ${idsDe(f).length} sources · vérifiée le ${dateFr(f.verifie_le)}</div></article>`;
  function detailTheme(t){
    return `<div class="glass po-detail"><h3>${esc(t.nom)}</h3>${t.reperes ? `<p>${esc(t.texte)}</p><ul class="ch-faits">${t.reperes.map(e => `<li>${esc(e.texte)} ${sources(e.source)}</li>`).join('')}</ul>` : ''}${chantiers(t.chantiers, 'Chantiers institutionnels suivis')}</div>`;
  }
  function chantiers(ids, titre){
    const l=ids.map(id => C && C.chantiers.find(c => c.id===id)).filter(Boolean);
    return l.length ? `<h5>${titre}</h5><ul class="po-chantiers">${l.map(c => `<li><a href="./?chantier=${encodeURIComponent(c.id)}#chantiers">${esc(c.titre)}</a><span class="ch-tag">${esc(c.statut)}</span><span class="vi-sub">${dateFr(c.derniere_evolution.date)} : ${esc(c.derniere_evolution.texte)}</span></li>`).join('')}</ul>` : `<p class="ch-vide">Aucun chantier suivi.</p>`;
  }

  // ---------- Fiche ----------
  const paras = l => (l&&l.length) ? l.map(p => `<p>${esc(p.texte)} ${sources(p.source)}</p>`).join('') : `<p class="ch-vide">${ND}</p>`;
  const puces = l => (l&&l.length) ? `<ul class="ch-faits">${l.map(p => `<li>${esc(p.texte)} ${sources(p.source)}</li>`).join('')}</ul>` : `<p class="ch-vide">${ND}</p>`;
  const defile = (nom, html) => `<div class="ch-defile" tabindex="0" role="region" aria-label="${esc(nom)}">${html}</div>`;
  function lignes(ids){ return `<ul class="ch-docs">${ids.map(id => { const r=ref(id); return r ? `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.titre)}</a><span>${[r.institution, r.famille==='jo'||r.famille==='textes' ? '' : r.type, r.auteur, dateFr(r.date)].filter(Boolean).map(esc).join(' · ')}${r.etape ? ` · <b>${esc(r.etape)}</b>` : ''}</span></li>` : ''; }).join('')}</ul>`; }
  function corps(f){
    const s=f.sections, a=(L&&L.fiches&&L.fiches[f.id])||{suggestions:{},a_revoir:[]}, sg=a.suggestions||{};
    const chrono=[...s.historique].sort((x,y) => x.date.localeCompare(y.date)), parF=k => idsDe(f).filter(id => ref(id).famille===k).sort((x,y) => (ref(y).date||'').localeCompare(ref(x).date||''));
    const auto=FAMILLES.filter(([k]) => sg[k]), n=auto.reduce((t,[k]) => t+sg[k].total, 0);
    return [
      paras(s.presentation), paras(s.objectifs),
      `<ol class="ch-chrono">${chrono.map(e => `<li class="ch-t-${esc(e.type)}"><div><span class="ch-quand">${dateFr(e.date)}</span><span class="ch-type ch-t-${esc(e.type)}">${esc(TYPES[e.type])}</span></div><p>${esc(e.texte)} ${sources(e.source)}</p></li>`).join('')}</ol>`,
      `<dl class="po-gouv">${s.gouvernance.map(g => `<dt>${esc(g.nom)}</dt><dd>${esc(g.role)} ${sources(g.source)}</dd>`).join('')}</dl>`,
      defile('Cadre juridique', `<table class="ch-table po-large"><thead><tr><th scope="col">Texte</th><th scope="col">Portée</th><th scope="col">Source</th></tr></thead><tbody>${s.cadre.map(c => `<tr><th scope="row">${c.texte_id ? `<a href="${esc(P.textes[c.texte_id].url)}" target="_blank" rel="noopener">${esc(c.ref)}</a>` : esc(c.ref)}</th><td data-t="Portée">${esc(c.portee)}</td><td data-t="Source">${sources(c.source)}</td></tr>`).join('')}</tbody></table>`)+`<p class="hint">Liens vers la version en vigueur sur Légifrance. Cette présentation ne remplace pas l'avis d'un professionnel du droit.</p>`,
      paras(s.beneficiaires),
      `<h4>Démarches</h4>${paras(s.procedures.etapes)}<h4>Recours</h4>${paras(s.procedures.recours)}`,
      paras(s.financement),
      paras(s.budget.textes)+(s.budget.series.length ? `<div class="po-graphe" data-series="${s.budget.series.join(' ')}"></div>` : `<p class="ch-vide">Série budgétaire : ${ND.toLowerCase()}.</p>`)+budgetFiche(f),
      paras(s.indicateurs.textes)+(s.indicateurs.series.length ? `<div class="po-graphe" data-series="${s.indicateurs.series.join(' ')}"></div>` : ''),
      puces(s.limites), puces(s.debats),
      positionsFiche(f),
      paras(s.reformes.textes)+chantiers(s.reformes.chantiers,'Réformes et chantiers suivis dans la Veille'),
      [['textes','Textes juridiques'],...FAMILLES].map(([k,nom]) => { const l=parF(k); return l.length ? `<h4>${nom} (${l.length})</h4>${lignes(l)}` : ''; }).join('')
        +(n ? `<details class="ch-auto"><summary>Afficher ${n} rapprochement${n>1?'s':''} automatique${n>1?'s':''} non vérifié${n>1?'s':''}</summary><p class="hint">Repérés par mots-clés dans les données du site. Ils peuvent être hors sujet et ne modifient pas la fiche.</p>${auto.map(([k,nom]) => `<h5>${nom} (${sg[k].total}${sg[k].total>sg[k].ids.length ? `, ${sg[k].ids.length} plus récents affichés` : ''})</h5>${lignes(sg[k].ids)}`).join('')}</details>` : '')
    ];
  }
  function vueFiche(f){
    const a=(L&&L.fiches&&L.fiches[f.id])||{a_revoir:[]}, i=F.indexOf(f), C15=corps(f);
    const voisin = (x,t) => x ? `<button type="button" class="lnk" data-fiche="${x.id}">${t} : ${esc(x.sigle||x.titre)}</button>` : '<span></span>';
    EL.innerHTML = `<section class="first po-fiche">
      <header class="glass po-entete"><div class="ch-tete"><span class="ch-tag">${esc(f.nature)}</span></div><h1 id="poTitre" tabindex="-1">${esc(f.titre)}${f.sigle ? ` <span>${esc(f.sigle)}</span>` : ''}</h1><p class="ch-lead">${esc(f.resume)}</p>
        <div class="po-chiffres">${f.chiffres.map(c => `<div><b>${esc(c.valeur)}</b><span>${esc(c.libelle)} (${esc(c.date)})</span>${sources(c.source)}</div>`).join('')}</div>
        <div class="po-meta"><span>Fiche vérifiée le ${dateFr(f.verifie_le)}.</span><button type="button" class="lnk" data-act="lien">Copier le lien de la fiche</button></div>
        ${(a.a_revoir||[]).length ? '<p class="ch-alerte">Un texte lié a franchi une étape ou a été publié au Journal officiel depuis la dernière vérification de la fiche.</p>' : ''}</header>
      <div class="po-cols"><aside class="glass po-somm"><label for="poAller">Aller à la section</label><select id="poAller">${P.sections.map((t,k) => `<option value="${k+1}">${k+1}. ${esc(t)}</option>`).join('')}</select>
        <nav aria-label="Sections de la fiche"><ol>${P.sections.map((t,k) => `<li><button type="button" data-sec="${k+1}">${esc(t)}</button></li>`).join('')}</ol></nav></aside>
        <div class="po-corps">${P.sections.map((t,k) => `<section class="glass po-sec" id="po-s-${k+1}" data-n="${k+1}"><h3 tabindex="-1"><i aria-hidden="true">${k+1}</i>${esc(t)}</h3>${C15[k]}<button type="button" class="po-lien po-remonter" data-somm>Revenir au sommaire</button></section>`).join('')}
        ${f.a_verifier.length ? `<div class="glass po-sec po-averif"><h3>Points à vérifier</h3><ul class="ch-faits">${f.a_verifier.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
        <div class="po-voisins">${voisin(F[i-1],'Fiche précédente')}${voisin(F[i+1],'Fiche suivante')}</div></div></div></section>`;
    $('poAller').addEventListener('change', e => $('po-s-'+e.target.value).scrollIntoView({behavior:doux(), block:'start'}));
    EL.querySelectorAll('.po-graphe').forEach(d => panneauSeries(d, d.dataset.series.split(' ')));
    // section lue : mise en évidence dans le sommaire
    SPY = new IntersectionObserver(es => es.forEach(e => { if(!e.isIntersecting) return; const n=e.target.dataset.n; EL.querySelectorAll('[data-sec]').forEach(b => { const on=b.dataset.sec===n; b.classList.toggle('on',on); if(on) b.setAttribute('aria-current','true'); else b.removeAttribute('aria-current'); }); $('poAller').value=n; }), {rootMargin:'-22% 0px -68% 0px'});
    EL.querySelectorAll('.po-sec[data-n]').forEach(x => SPY.observe(x));
  }

  // ---------- Positions ----------
  const sort = p => { const r=[].concat(p.source).map(ref).filter(r => r && r.etape && (r.famille==='amendements'||r.famille==='dossiers')); const e=[...new Set(r.map(x => x.etape))]; return e.length ? `<span class="po-sort">${e.map(esc).join(', ')}</span>${definitif(r)}` : ''; };
  // sort dans la loi définitive (data/legislatif/sorts-definitifs.json, repris par la base des amendements)
  const definitif = r => { const f=[...new Set(r.map(x => x.final).filter(Boolean))]; return f.length ? ` <span class="po-final">Texte définitif : ${f.map(x => esc(x.toLowerCase())).join(', ')}</span>` : ''; };
  const ligneP = (p, f) => `<tr><th scope="row">${esc(p.acteur)}<span>${esc(p.qualite)}</span></th>${f ? `<td data-t="Dispositif"><button type="button" class="po-lien" data-fiche="${f.id}" data-vers="1">${esc(f.sigle||f.titre)}</button></td>` : ''}<td class="po-date" data-t="Date">${dateFr(p.date)}</td><td data-t="Nature"><span class="po-nat po-n-${p.nature}">${NATURES[p.nature]}</span></td><td data-t="Argument">${esc(p.argument)}</td><td data-t="Proposition">${p.proposition ? esc(p.proposition) : '<span class="ch-vide">Non précisée</span>'}</td><td data-t="Source">${sources(p.source)} ${sort(p)}</td></tr>`;
  const tableP = (l, avecFiche, nom) => defile(nom, `<table class="ch-table po-large po-pos"><thead><tr><th scope="col">Acteur</th>${avecFiche ? '<th scope="col">Dispositif</th>' : ''}<th scope="col">Date</th><th scope="col">Nature</th><th scope="col">Argument principal</th><th scope="col">Proposition</th><th scope="col">Source et sort du texte</th></tr></thead><tbody>${ACTEURS.map(([k,t]) => { const x=l.filter(p => p.type===k); return x.length ? `<tr class="po-grp"><th colspan="${avecFiche?7:6}" scope="colgroup">${t}</th></tr>${x.map(p => ligneP(p, avecFiche&&p.f)).join('')}` : ''; }).join('')}</tbody></table>`);
  function positionsFiche(f){
    const p=f.sections.positions, vides=ACTEURS.filter(([k]) => !p.liste.some(x => x.type===k)).map(x => x[1].charAt(0).toLowerCase()+x[1].slice(1));
    return `<p class="hint">Les arguments résument la source citée. La date d'un amendement est celle de son dépôt ; le premier sort concerne le texte en discussion dans une chambre. La mention « Texte définitif » concerne le budget 2027, promulgué le 30 décembre 2026.</p>${tableP(p.liste, false, 'Positions des acteurs')}
      ${vides.length ? `<p class="ch-vide">Position non relevée dans les sources consultées (donnée non disponible) : ${esc(vides.join(', '))}.</p>` : ''}
      <div class="po-duo"><div><h4>Convergences</h4>${puces(p.convergences)}</div><div><h4>Divergences</h4>${puces(p.divergences)}</div></div>`;
  }
  const toutes = () => F.flatMap(f => f.sections.positions.liste.map(p => Object.assign({}, p, {f})));
  function vuePositions(){
    const T=toutes(), sans=ELUS.filter(n => !T.some(p => norm(p.acteur)===norm(n)));
    EL.innerHTML = `<section class="first"><div class="sh"><div><h2>Qui s'est exprimé sur quoi</h2><p class="lead">Nombre de positions relevées par type d'acteur et par dispositif. Un tiret signale qu'aucune position n'a été trouvée dans les sources consultées.</p></div></div>
      ${defile("Positions par type d'acteur et par dispositif", `<table class="ch-table po-matrice"><thead><tr><th scope="col">Acteur</th>${F.map(f => `<th scope="col">${esc(f.sigle||f.titre)}</th>`).join('')}</tr></thead><tbody>${ACTEURS.map(([k,t]) => `<tr><th scope="row">${t}</th>${F.map(f => { const n=f.sections.positions.liste.filter(p => p.type===k).length; return `<td data-t="${esc(f.sigle||f.titre)}">${n ? `<button type="button" data-ty="${k}" data-fi="${f.id}" aria-label="Afficher ${n} position${n>1?'s':''} : ${esc(t)}, ${esc(f.titre)}">${n}</button>` : '<span aria-label="aucune">–</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`)}
      ${sans.length ? `<p class="hint">Parlementaires des Français de l'étranger sans position relevée à ce jour : ${esc(sans.join(', '))}. Leurs textes figurent dans la page « Textes de loi ».</p>` : ''}</section>
      <section id="poPosListe"><div class="sh"><div><h2>Positions des acteurs</h2></div></div>
      <div class="glass rtools"><input type="search" id="ppQ" placeholder="Rechercher un acteur ou un mot" aria-label="Rechercher un acteur ou un mot">
        <select id="ppF" aria-label="Dispositif">${options(F.map(f => [f.id,f.titre]),'Tous les dispositifs')}</select><select id="ppT" aria-label="Type d'acteur">${options(ACTEURS,"Tous les types d'acteur")}</select><select id="ppN" aria-label="Nature">${options(Object.entries(NATURES),'Toutes les natures')}</select>
        <button type="button" class="lnk ch-csv" id="ppCsv">Exporter en CSV</button></div><p class="small ch-nb" id="ppNb" aria-live="polite"></p><div id="ppListe"></div>
      <p class="hint">Une position politique engage son auteur. Une recommandation vient d'un organisme d'évaluation ou d'une assemblée consultative. Une décision officielle est prise par l'autorité compétente. Une mesure mise en œuvre est déjà appliquée.</p></section>`;
    const filtres = () => { const q=norm($('ppQ').value).split(/\s+/).filter(Boolean), v=id => $(id).value; return T.filter(p => (!v('ppF')||p.f.id===v('ppF')) && (!v('ppT')||p.type===v('ppT')) && (!v('ppN')||p.nature===v('ppN')) && q.every(m => norm([p.acteur,p.qualite,p.argument,p.proposition,p.f.titre].join(' ')).includes(m))).sort((a,b) => b.date.localeCompare(a.date)); };
    let vus=20;      // affichage par vingt ; l'export CSV contient toujours toute la sélection
    const maj = e => { if(e!=='suite') vus=20; const l=filtres(); $('ppNb').textContent=`${l.length} position${l.length>1?'s':''} sur ${T.length}`; $('ppListe').innerHTML = l.length ? tableP(l.slice(0,vus), true, 'Positions des acteurs')+(l.length>vus ? `<button type="button" class="lnk" id="ppSuite">Afficher les positions suivantes (${l.length-vus})</button>` : '') : '<div class="vi-empty">Aucune position ne correspond à ces critères.</div>'; };
    $('ppListe').addEventListener('click', e => { if(e.target.id!=='ppSuite') return; const n=vus; vus+=20; maj('suite'); const r=$('ppListe').querySelectorAll('tbody tr')[n]; if(r){ r.tabIndex=-1; r.focus({preventScroll:true}); } });
    $('ppQ').addEventListener('input', maj); ['ppF','ppT','ppN'].forEach(id => $(id).addEventListener('change', maj));
    EL.querySelector('.po-matrice').addEventListener('click', e => { const b=e.target.closest('[data-ty]'); if(!b) return; $('ppT').value=b.dataset.ty; $('ppF').value=b.dataset.fi; $('ppN').value=''; $('ppQ').value=''; maj(); $('poPosListe').scrollIntoView({behavior:doux(), block:'start'}); });
    $('ppCsv').addEventListener('click', () => exporter('positions', [['Acteur','Qualité','Type','Dispositif','Date','Nature','Argument','Proposition','Sources'], ...filtres().map(p => [p.acteur,p.qualite,ACTEURS.find(x => x[0]===p.type)[1],p.f.titre,p.date,NATURES[p.nature],p.argument,p.proposition||'',liens(p.source)])]));
    maj();
  }

  // ---------- Séries chiffrées : graphique, tableau, comparaison ----------
  const nombre = (v,u) => v==null ? '–' : (u==='M€' ? v.toLocaleString('fr-FR',{minimumFractionDigits:1, maximumFractionDigits:2}) : u==='%' ? v.toLocaleString('fr-FR',{minimumFractionDigits:1, maximumFractionDigits:1}) : Math.round(v).toLocaleString('fr-FR')).replace('-','−');
  const avecUnite = (v,u) => v==null ? ND : `${nombre(v,u)}\u00a0${u}`;
  const compact = (v,u) => (u==='€' && Math.abs(v)>=1e6 ? (v/1e6).toLocaleString('fr-FR')+'\u00a0M' : v.toLocaleString('fr-FR')).replace('-','−');
  const couleur = (s,k) => PALETTE[k in ETAPES ? ETAPES[k] : s.mesures.findIndex(m => m.k===k) % PALETTE.length];
  function panneauSeries(el, ids){
    el.innerHTML = `${ids.length>1 ? `<div class="po-choix" role="group" aria-label="Choisir une série">${ids.map((id,i) => `<button type="button" data-s="${id}" aria-pressed="${!i}" class="${i?'':'on'}">${esc(serie(id).titre)}</button>`).join('')}</div>` : ''}<div class="po-zone"></div>`;
    const zone=el.querySelector('.po-zone');
    el.addEventListener('click', e => { const b=e.target.closest('[data-s]'); if(!b) return; el.querySelectorAll('[data-s]').forEach(x => { x.classList.toggle('on',x===b); x.setAttribute('aria-pressed',x===b); }); afficher(zone, serie(b.dataset.s)); });
    afficher(zone, serie(ids[0]));
  }
  function afficher(zone, s){
    const ae=s.points.some(p => p.ae!=null), xs=[...new Set(s.points.map(p => p.x))], annees=xs.every(x => /^\d{4}$/.test(x)), nm=k => s.mesures.find(m => m.k===k).nom;
    if(annees) xs.sort();
    const haut15 = s.forme==='horizontal' && xs.length>15 ? xs.slice(0,15) : xs;      // longue liste de pays : le tableau reste complet
    const val=(x,k,m) => { const p=s.points.find(p => p.x===x && p.m===k); return p ? (m==='ae' ? p.ae : p.v) : null; };
    zone.innerHTML = `<h4 class="po-gt">${esc(s.titre)}</h4><p class="vi-sub">${esc(s.definition)} Unité : ${esc(s.unite)}.</p>
      ${ae ? `<div class="po-choix po-mode" role="group" aria-label="Type de crédits"><button type="button" data-m="cp" class="on" aria-pressed="true">Crédits de paiement</button><button type="button" data-m="ae" aria-pressed="false">Autorisations d'engagement</button></div>` : ''}
      <div class="po-defg" tabindex="0" role="region" aria-label="${esc(s.titre)} : graphique"><div class="po-canvas" role="img" aria-label="${esc(s.titre)}. Les valeurs figurent dans le tableau qui suit."></div></div>
      ${haut15!==xs ? `<p class="hint">Le graphique montre les 15 montants les plus élevés. Le tableau donne les ${xs.length} pays.</p>` : ''}
      ${s.ruptures.length ? `<div class="po-rupt"><b>Ruptures de méthode ou de périmètre</b><ul class="ch-faits">${s.ruptures.map(r => `<li><span class="ch-quand">${esc(r.x)}</span> ${esc(r.texte)} ${sources(r.source)}</li>`).join('')}</ul></div>` : ''}
      ${annees && xs.length>1 ? `<div class="po-comp"><b>Comparer deux années</b><label>De <select data-c="a">${xs.map(x => `<option>${x}</option>`).join('')}</select></label><label>à <select data-c="b">${xs.map(x => `<option>${x}</option>`).join('')}</select></label><div class="po-res" aria-live="polite"></div></div>` : ''}
      <details class="po-tab"><summary>Afficher le tableau et les sources</summary><div class="po-table"></div><button type="button" class="lnk po-csv">Exporter la série en CSV</button></details>
      ${s.absences.length ? `<p class="ch-vide po-abs">${s.absences.map(esc).join('<br>')}</p>` : ''}`;
    let mode='cp';
    const canvas=zone.querySelector('.po-canvas'), q=x => zone.querySelector(x);
    const dessin = () => { if(!window.echarts) { canvas.innerHTML='<p class="ch-vide">Le graphique ne peut pas être affiché. Les valeurs figurent dans le tableau.</p>'; return; }
      const horiz=s.forme==='horizontal', col=xs.length*(s.forme==='empile' ? 34 : Math.max(26, s.mesures.length*15)); canvas.style.minWidth = horiz ? '' : Math.min(1100,col+70)+'px'; canvas.style.height = horiz ? Math.max(200, haut15.length*(s.mesures.length*16+16)+80)+'px' : '330px';
      // un graphique dont l'élément a quitté la page est libéré
      GRAPHES.forEach((g,d) => { if(!document.contains(d)){ g.dispose(); GRAPHES.delete(d); } });
      const g=GRAPHES.get(canvas)||echarts.init(canvas); GRAPHES.set(canvas,g); g.setOption(option(s,haut15,val,mode,horiz), true); };
    const tableau = () => { q('.po-table').innerHTML = defile(s.titre, `<table class="ch-table"><caption>${esc(s.titre)}, en ${esc(s.unite)}${ae ? (mode==='ae' ? ", autorisations d'engagement" : ', crédits de paiement') : ''}</caption><thead><tr><th scope="col">${annees?'Année':'Répartition'}</th>${s.mesures.map(m => `<th scope="col">${esc(m.nom)}</th>`).join('')}<th scope="col">Sources</th></tr></thead><tbody>${xs.map(x => { const ps=s.points.filter(p => p.x===x), notes=[...new Set(ps.map(p => p.note).filter(Boolean))]; return `<tr><th scope="row">${esc(x)}</th>${s.mesures.map(m => `<td data-t="${esc(m.nom)}">${nombre(val(x,m.k,mode),s.unite)}</td>`).join('')}<td class="po-srcs" data-t="Sources">${sources([...new Set(ps.flatMap(p => p.source))])}${notes.length ? `<span class="vi-sub">${notes.map(esc).join(' ; ')}</span>` : ''}</td></tr>`; }).join('')}</tbody></table>`); };
    const comparer = () => { const a=q('[data-c=a]'); if(!a) return; const b=q('[data-c=b]').value, r=s.mesures.map(m => [m, val(a.value,m.k,mode), val(b,m.k,mode)]).filter(x => x[1]!=null && x[2]!=null), entre=s.ruptures.some(z => z.x>=a.value && z.x<=b || z.x>=b && z.x<=a.value);
      q('.po-res').innerHTML = a.value===b ? '<p class="ch-vide">Choisissez deux années différentes.</p>' : r.length ? `<ul class="ch-faits">${r.map(([m,u,v]) => { const d=v-u, pc=u>0&&v>=0 ? ` (${d<0?'−':'+'}${Math.abs(d/u*100).toLocaleString('fr-FR',{maximumFractionDigits:1})}\u00a0%)` : ''; return `<li>${esc(m.nom)} : de ${avecUnite(u,s.unite)} à ${avecUnite(v,s.unite)}, soit <b>${d<0?'−':'+'}${s.unite==='%' ? nombre(Math.abs(d),'%')+' point' : avecUnite(Math.abs(d),s.unite)+pc}</b></li>`; }).join('')}</ul>${entre ? '<p class="hint">Une rupture signalée ci-dessus concerne cette période : la comparaison est à lire avec prudence.</p>' : ''}${/€/.test(s.unite) ? `<p class="hint">${s.constants ? `Montants corrigés de l'inflation, aux prix de ${s.constants}.` : "Montants en euros courants, sans correction de l'inflation."}</p>` : ''}` : `<p class="ch-vide">Aucune mesure commune à ces deux années : ${ND.toLowerCase()}.</p>`; };
    // par défaut, les deux dernières années qui partagent une même mesure
    if(q('[data-c=a]')){ let best=[xs[0],xs[xs.length-1]]; boucle: for(let j=xs.length-1;j>0;j--) for(let i=j-1;i>=0;i--) if(s.mesures.some(m => val(xs[i],m.k,'cp')!=null && val(xs[j],m.k,'cp')!=null)){ best=[xs[i],xs[j]]; break boucle; } q('[data-c=a]').value=best[0]; q('[data-c=b]').value=best[1]; zone.querySelectorAll('[data-c]').forEach(x => x.addEventListener('change', comparer)); }
    zone.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => { mode=b.dataset.m; zone.querySelectorAll('[data-m]').forEach(x => { x.classList.toggle('on',x===b); x.setAttribute('aria-pressed',x===b); }); dessin(); tableau(); comparer(); }));
    q('.po-csv').addEventListener('click', () => exporter(s.id, [['Série','Année ou répartition','Mesure','Valeur','Unité',"Autorisations d'engagement",'Note','Sources'], ...s.points.map(p => [s.titre,p.x,nm(p.m),String(p.v).replace('.',','),s.unite,p.ae==null?'':String(p.ae).replace('.',','),p.note||'',liens(p.source)])]));
    dessin(); tableau(); comparer();
  }
  function option(s, xs, val, mode, horiz){
    const encre='#46566a', police='Inter, sans-serif', pile=s.forme==='empile', reduit=doux()==='auto', cats=horiz ? xs.slice().reverse() : xs;
    const cat={type:'category', data:cats, axisLine:{lineStyle:{color:'#c3ccd8'}}, axisTick:{show:false}, axisLabel:{color:encre, fontFamily:police, fontSize:11, interval:0}}, num={type:'value', axisLine:{show:false}, axisTick:{show:false}, splitNumber:horiz && innerWidth<640 ? 2 : 4, splitLine:{lineStyle:{color:'#e6ebf2'}}, axisLabel:{color:encre, fontFamily:police, fontSize:11, formatter:v => compact(v,s.unite)}};
    const ms=s.mesures.filter(m => xs.some(x => val(x,m.k,mode)!=null));
    return { animation:!reduit, textStyle:{fontFamily:police}, color:ms.map(m => couleur(s,m.k)),
      legend: ms.length>1 ? {data:ms.map(m => m.nom), left:0, top:0, icon:'roundRect', itemWidth:12, itemHeight:12, textStyle:{color:encre, fontSize:12}} : {show:false},
      grid:{left:8, right:horiz?60:12, top:ms.length>1 ? (ms.length>3 ? 62 : 44) : 16, bottom:6, containLabel:true},
      tooltip:{trigger:'axis', confine:true, axisPointer:{type:'shadow', shadowStyle:{color:'rgba(70,86,106,.08)'}}, backgroundColor:'#fff', borderColor:'#d6dee8', borderWidth:1, textStyle:{color:'#1d2b3e', fontSize:12}, extraCssText:'box-shadow:0 6px 20px rgba(40,62,92,.16);border-radius:10px;',
        formatter:l => `<b>${esc(l[0].name)}</b><br>`+l.filter(x => x.value!=null && x.value!=='-').map(x => `${x.marker}${esc(x.seriesName)} : <b>${avecUnite(+x.value,s.unite)}</b>`).join('<br>')},
      xAxis:horiz ? num : cat, yAxis:horiz ? cat : num,
      series:ms.map((m,i) => ({name:m.nom, type:'bar', stack:pile ? 'total' : undefined, barMaxWidth:pile ? 30 : horiz ? 16 : 22, barGap:'12%', barCategoryGap:'28%', itemStyle:{color:couleur(s,m.k), barBorderRadius:pile ? 0 : horiz ? [0,4,4,0] : [3,3,0,0], borderColor:'#fff', borderWidth:pile ? 1 : 0},
        label:horiz && ms.length===1 ? {show:true, position:'right', color:encre, formatter:p => nombre(p.value,s.unite)} : {show:false},
        data:cats.map(x => { const v=val(x,m.k,mode); return v==null ? '-' : v; }),
        markLine:i || horiz ? undefined : {silent:true, symbol:'none', label:{show:false}, lineStyle:{color:'#8a97a8', type:'dashed', width:1}, data:[...new Set(s.ruptures.map(r => r.x))].filter(x => cats.includes(x)).map(x => ({xAxis:x}))}})) };
  }
  // encadré d'actualité : textes de budget.json, montants lus dans le comparatif du chantier cité
  function encadre(){
    if(!ACTU) return '';
    const c=(C&&C.chantiers||[]).find(x => x.id===ACTU.chantier), k=c&&c.comparatif, der=k ? k.etapes.length-1 : 0;
    const m = v => v==null ? '–' : nombre(v/1e6,'M€')+'\u00a0M€', diff = v => v[0]==null||v[der]==null ? '–' : (v[der]>v[0]?'+':'')+m(v[der]-v[0]);
    return `<div class="glass po-sec po-actu"><h3>${esc(ACTU.titre)}</h3><div class="po-actu-duo"><div>${ACTU.textes.map(t => `<p>${esc(t.texte)} ${sources(t.source)}</p>`).join('')}${c && (c.en_attente||[]).length ? `<h4>Informations en attente</h4><ul class="ch-faits">${c.en_attente.map(e => `<li>${esc(e.texte)} ${sources(e.source)}</li>`).join('')}</ul>` : ''}</div>
      ${c && (c.chronologie||[]).length ? `<div class="po-parcours"><h4>Calendrier du budget 2027</h4><ol>${c.chronologie.map(e => `<li><time datetime="${e.date}">${dateFr(e.date)}</time><span>${esc(e.texte)}</span></li>`).join('')}</ol></div>` : ''}</div>
      ${k ? defile('Crédits de paiement par étape', `<table class="ch-table po-etapes"><caption>Crédits de paiement par étape</caption><thead><tr><th scope="col">Crédits</th>${k.etapes.map(e => `<th scope="col">${esc(e.nom)}</th>`).join('')}<th scope="col">Écart avec le projet</th></tr></thead><tbody>${k.lignes.map(l => `<tr><th scope="row">${esc(l.programme)}</th>${l.cp.map((v,i) => `<td data-t="${esc(k.etapes[i].nom)}">${m(v)}</td>`).join('')}<td data-t="Écart avec le projet"><b>${diff(l.cp)}</b></td></tr>`).join('')}</tbody></table>`)+`<p class="hint">${esc(k.note)} ${sources(k.etapes.map(e => e.source))}</p>` : ''}
      ${c ? `<a class="lnk" href="./?chantier=${encodeURIComponent(c.id)}#chantiers">Ouvrir le chantier du budget dans la Veille</a>` : ''}</div>`;
  }
  // ---------- Budgets : quatre volets ----------
  const VOLETS=[['synthese','Budget 2027'],['series','Séries par année'],['analyses','Analyses'],['pays','Financements par pays']];
  const cherche = (l,x) => (l||[]).find(e => e.id===x);
  const chantierBudget = () => cherche(C&&C.chantiers, BUD.tableau&&BUD.tableau.chantier);
  function volet(v){ VOLET=v; adresse(null,false); dessiner(); const b=EL.querySelector(`[data-volet="${v}"]`); if(b) b.focus({preventScroll:true}); }
  function versBudget(v){ VOLET=v; if(VUE==='pol-budget'){ adresse(null,false); dessiner(); } else { VOLETV=v; window.showPolitiques('pol-budget'); } if(v==='series') haut(); }
  function vueBudget(){
    EL.innerHTML = `<section class="first"><div class="sh"><div><p class="lead">Chaque montant est rattaché à une étape : projet, vote d'une chambre, texte définitif, loi promulguée, crédits disponibles, crédits consommés.</p></div></div>
      <div class="po-choix po-volets" role="group" aria-label="Choisir un écran">${VOLETS.map(([k,t]) => `<button type="button" data-volet="${k}" aria-pressed="${k===VOLET}" class="${k===VOLET?'on':''}">${t}</button>`).join('')}</div>
      <div id="pbVolet"></div></section>`;
    ({synthese:voletSynthese, series:voletSeries, analyses:voletAnalyses, pays:voletPays})[VOLET]($('pbVolet'));
  }

  // ---------- Volet « Budget 2027 » : chiffres, arbitrages, conséquences par domaine ----------
  const ISSUES=[['retenue','Retenues','retenue'],['modifiee','Modifiées','modifiée'],['ecartee','Écartées','écartée']];
  const court = l => l.total ? 'Mission «\u00a0Action extérieure de l\'État\u00a0»' : l.programme.split(',')[0];
  const signe = (v,u) => (v>0?'+':v<0?'−':'')+avecUnite(Math.abs(v),u);
  const pluriel = (n,m) => `${n} ${m}${n>1?'s':''}`;
  // tout ce que le site sait d'un domaine, par identifiant : aucune donnée n'est recopiée
  function domaine(d){
    const c=chantierBudget(), dans=x => (x.domaines||[]).includes(d.id), debut=c.comparatif.etapes[0].date;
    const mesures=(c.mesures||[]).filter(dans), consequences=(c.consequences||[]).filter(dans), fiches=d.fiches.map(fiche).filter(Boolean);
    const positions=fiches.flatMap(f => f.sections.positions.liste.filter(p => p.date>=debut).map(p => Object.assign({}, p, {f}))).sort((a,b) => b.date.localeCompare(a.date));
    const ids=[...citees([mesures, consequences, positions.map(p => p.source).map(source => ({source}))])].filter(ref);
    return Object.assign({}, d, {mesures, consequences, fiches, positions, amendements:ids.filter(i => ref(i).famille==='amendements'), documents:ids.filter(i => ref(i).famille!=='amendements')});
  }
  const ligneMesure = m => `<li class="po-m po-m-${m.issue}"><span class="po-issue">${ISSUES.find(x => x[0]===m.issue)[2]}</span> ${esc(m.texte)}<span class="vi-sub">${esc(m.debats)}</span> ${sources(m.source)}</li>`;
  const ligneAmdt = id => { const r=ref(id); return `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.titre)}</a><span>${[r.institution, r.auteur, dateFr(r.date)].filter(Boolean).map(esc).join(' · ')}${r.etape ? ` · <b>${esc(r.etape)}</b>` : ''}${definitif([r])}</span></li>`; };
  function voletSynthese(z){
    const c=chantierBudget(), k=c&&c.comparatif;
    if(!k){ z.innerHTML=encadre()+`<p class="ch-vide">Tableau de bord : ${ND.toLowerCase()}.</p>`; return; }
    const der=k.etapes.length-1, D=BUD.tableau.domaines.map(domaine), nb=i => c.mesures.filter(m => m.issue===i).length;
    const tuile = l => { const f=l.cp[der], d=f-l.cp[0]; return `<div><b>${avecUnite(f/1e6,'M€')}</b><span>${esc(court(l))}</span><em>${signe(d/1e6,'M€')} par rapport au projet</em></div>`; };
    z.innerHTML = `<div class="po-chiffres po-tuiles">${[...k.lignes].sort((a,b) => (b.total?1:0)-(a.total?1:0)).filter(l => l.cp[der]!=null).map(tuile).join('')}</div>
      <p class="hint">Crédits de paiement votés dans la loi de finances promulguée. Les montants disponibles après la mise en réserve, puis consommés, peuvent être différents. ${sources(k.etapes[der].source)}</p>
      ${encadre()}
      <div class="sh po-sh"><div><h2>Mesures et conséquences par domaine</h2><p class="lead">${c.mesures.length} mesures relevées : ${nb('retenue')} retenues, ${nb('modifiee')} modifiées, ${nb('ecartee')} écartées. Une mesure peut concerner plusieurs domaines.</p></div></div>
      <div class="glass rtools"><select id="pdI" aria-label="Sort de la mesure">${options(ISSUES.map(x => [x[0],x[1]]),'Tous les sorts')}</select><select id="pdD" aria-label="Domaine">${options(D.map(d => [d.id,d.nom]),'Tous les domaines')}</select><button type="button" class="lnk" id="pdTout">Ouvrir tous les domaines</button><button type="button" class="lnk ch-csv" id="pdCsv">Exporter les mesures en CSV</button></div>
      <p class="small ch-nb" id="pdNb" aria-live="polite"></p><div id="pdListe" class="po-doms"></div>
      <p class="hint">Le sort est celui de la loi promulguée, après la décision du Conseil constitutionnel. Les amendements des élus se consultent dans la <a class="po-lien" href="./suivi-legislatif-fde.html?vue=amendements&amp;texte=plf-2027">base des amendements</a>. Cette présentation ne remplace pas l'avis d'un professionnel du droit.</p>`;
    if(DOMAINE && D.some(d => d.id===DOMAINE)) $('pdD').value=DOMAINE;
    const carteD = (d,ouvert,i) => { const ms=d.mesures.filter(m => !i||m.issue===i);
      return `<details class="glass po-dom" id="pd-${d.id}"${ouvert?' open':''}><summary><h3>${esc(d.nom)}</h3><span class="po-puces">${ISSUES.map(([x,,s]) => { const n=d.mesures.filter(m => m.issue===x).length; return n ? `<span class="po-issue po-i-${x}">${pluriel(n,s)}</span>` : ''; }).join('')||'<span class="ch-vide">Aucune mesure relevée</span>'}</span></summary>
        <h4>Conséquences</h4>${d.consequences.length ? d.consequences.map(e => `<p>${d.consequences.length>1 ? `<b>${esc(e.domaine)}.</b> ` : ''}${esc(e.texte)} ${sources(e.source)}</p>`).join('') : `<p class="ch-vide">${ND}</p>`}
        <h4>Mesures</h4>${ms.length ? `<ul class="po-mesures">${ms.map(ligneMesure).join('')}</ul>` : '<p class="ch-vide">Aucune mesure relevée dans les documents consultés.</p>'}
        <div class="po-liens">${d.fiches.map(f => `<button type="button" class="lnk" data-fiche="${f.id}">Fiche : ${esc(f.sigle||f.titre)}</button>`).join('')}${d.series.map(serie).filter(Boolean).map(s => `<button type="button" class="lnk" data-serie="${s.id}">Série : ${esc(s.titre)}</button>`).join('')}</div>
        ${d.fiches.length ? '' : '<p class="ch-vide">Ce domaine n\'a pas encore de fiche.</p>'}
        ${d.positions.length ? `<details class="ch-plus"><summary>Afficher ${pluriel(d.positions.length,'position')} depuis le dépôt du projet</summary>${tableP(d.positions, true, `Positions : ${d.nom}`)}</details>` : ''}
        ${d.amendements.length ? `<details class="ch-plus"><summary>Afficher ${pluriel(d.amendements.length,'amendement')} et leur sort</summary><ul class="ch-docs">${d.amendements.map(ligneAmdt).join('')}</ul></details>` : ''}
        ${d.documents.length ? `<details class="ch-plus"><summary>Afficher ${pluriel(d.documents.length,'document')} officiel${d.documents.length>1?'s':''}</summary>${lignes(d.documents)}</details>` : ''}
        ${chantiers(d.chantiers,'Réformes et chantiers suivis dans la Veille')}</details>`; };
    const maj = tout => { const i=$('pdI').value, x=$('pdD').value, l=D.filter(d => (!x||d.id===x) && (!i||d.mesures.some(m => m.issue===i))), n=new Set(l.flatMap(d => d.mesures.filter(m => !i||m.issue===i)));
      $('pdNb').textContent=`${pluriel(l.length,'domaine')}, ${pluriel(n.size,'mesure')}`; $('pdListe').innerHTML = l.length ? l.map((d,j) => carteD(d, tout===true||l.length===1, i)).join('') : '<div class="vi-empty">Aucune mesure ne correspond à ces critères.</div>'; $('pdTout').textContent='Ouvrir tous les domaines'; };
    ['pdI','pdD'].forEach(x => $(x).addEventListener('change', maj));
    $('pdTout').addEventListener('click', () => { const l=[...EL.querySelectorAll('.po-dom')], o=!l.every(x => x.open); l.forEach(x => { x.open=o; }); $('pdTout').textContent = o ? 'Fermer tous les domaines' : 'Ouvrir tous les domaines'; });
    $('pdCsv').addEventListener('click', () => { const i=$('pdI').value, x=$('pdD').value; exporter('mesures-budget-2027', [['Domaines','Sort','Mesure','Examen','Sources'], ...c.mesures.filter(m => (!i||m.issue===i) && (!x||m.domaines.includes(x))).map(m => [m.domaines.map(q => D.find(d => d.id===q).nom).join(', '), ISSUES.find(q => q[0]===m.issue)[2], m.texte, m.debats, liens(m.source)])]); });
    maj();
    if(DOMAINE){ const e=$('pd-'+DOMAINE); DOMAINE=null; if(e) e.scrollIntoView({block:'start'}); }
  }
  // rappel dans une fiche : mesures du budget 2027 des domaines auxquels elle est rattachée
  function budgetFiche(f){
    const c=chantierBudget(), D=(BUD.tableau&&c ? BUD.tableau.domaines : []).filter(d => d.fiches.includes(f.id)); if(!D.length) return '';
    const l=(c.mesures||[]).filter(m => (m.domaines||[]).some(x => D.some(d => d.id===x)));
    return `<h4>Budget 2027 : mesures relevées</h4>${l.length ? `<ul class="po-mesures">${l.map(ligneMesure).join('')}</ul>` : '<p class="ch-vide">Aucune mesure relevée.</p>'}<p class="hint">Sort dans la loi promulguée, après la décision du Conseil constitutionnel.</p>${D.map(d => `<button type="button" class="lnk" data-domaine="${d.id}">Afficher les conséquences : ${esc(d.nom)}</button>`).join(' ')}`;
  }

  // ---------- Volet « Séries par année » ----------
  function voletSeries(z){
    const cred=S.filter(s => s.type==='credits'), ind=S.filter(s => s.type!=='credits'), lies=id => F.filter(f => seriesDe(f).includes(id)||(serie(id).fiches||[]).includes(f.id)), doms=id => ((BUD.tableau||{}).domaines||[]).filter(d => d.series.includes(id));
    z.innerHTML = `<div class="glass rtools"><select id="pbS" aria-label="Série"><optgroup label="Crédits budgétaires">${cred.map(s => `<option value="${s.id}">${esc(s.titre)}</option>`).join('')}</optgroup><optgroup label="Résultats, bénéficiaires et recettes">${ind.map(s => `<option value="${s.id}">${esc(s.titre)}</option>`).join('')}</optgroup></select><button type="button" class="lnk ch-csv" id="pbCsv">Exporter toutes les séries en CSV</button></div>
      <div class="glass po-sec po-graphe" id="pbZone"></div><div id="pbFiches" class="po-acces"></div>
      <div class="glass notes po-lexique"><h3>Lire les montants</h3><dl class="po-gouv"><dt>Projet de loi de finances</dt><dd>Montant proposé par le Gouvernement. Il peut changer au Parlement.</dd><dt>Texte voté par le Sénat</dt><dd>Vote d'une seule chambre. Il n'a pas d'effet si le texte final est différent.</dd><dt>Texte définitif</dt><dd>Version adoptée à la fin de l'examen. Elle s'applique après la promulgation.</dd><dt>Loi de finances initiale</dt><dd>Montant promulgué pour l'année.</dd><dt>Crédits disponibles</dt><dd>Montant utilisable après la réserve de précaution et les mouvements en cours d'année.</dd><dt>Crédits consommés</dt><dd>Dépense constatée.</dd><dt>Autorisations d'engagement</dt><dd>Plafond des dépenses que l'État peut engager, y compris pour les années suivantes.</dd><dt>Crédits de paiement</dt><dd>Plafond des sommes que l'État peut verser dans l'année.</dd></dl></div>`;
    if(SERIE && serie(SERIE)) $('pbS').value=SERIE;
    const maj = () => { const id=$('pbS').value; SERIE=id; afficher($('pbZone'), serie(id)); $('pbFiches').innerHTML = lies(id).map(f => `<button type="button" class="lnk" data-fiche="${f.id}" data-vers="1">Ouvrir la fiche : ${esc(f.titre)}</button>`).join('')+doms(id).map(d => `<button type="button" class="lnk" data-domaine="${d.id}">Budget 2027 : ${esc(d.nom)}</button>`).join(''); };
    $('pbS').addEventListener('change', maj);
    $('pbCsv').addEventListener('click', () => exporter('series', [['Série','Année ou répartition','Mesure','Valeur','Unité',"Autorisations d'engagement",'Note','Sources'], ...S.flatMap(s => s.points.map(p => [s.titre,p.x,s.mesures.find(m => m.k===p.m).nom,String(p.v).replace('.',','),s.unite,p.ae==null?'':String(p.ae).replace('.',','),p.note||'',liens(p.source)]))]));
    maj();
  }

  // ---------- Volet « Analyses » : calculs faits à l'affichage, à partir des séries et du comparatif ----------
  const point = (id,x,m) => { const s=serie(id); return s && s.points.find(p => p.x===String(x) && p.m===m); };
  const derivee = o => Object.assign({unite:'M€', forme:'groupes', type:'indicateur', ruptures:[], absences:[]}, o);
  const srcs = (...p) => [...new Set(p.flatMap(x => x ? x.source : []))];
  const arrondi = (v,n) => Math.round(v*10**n)/10**n;
  // crédits du programme 151 séparés en deux : élections et autres dépenses
  function serieHorsElections(){
    const pts=[], noms={plf:'projet de loi', lfi:'loi de finances initiale'};
    for(const e of serie('p151-elections').points){
      const b=point('p151-avec-personnel',e.x,e.m)||point('p151-hors-personnel',e.x,e.m); if(!b || (e.m==='lfi' && point('p151-elections',e.x,'plf'))) continue;
      const note=`${noms[e.m]}${e.note ? ', '+e.note : ''}`;
      pts.push({x:e.x, m:'hors', v:arrondi(b.v-e.v,2), source:srcs(b,e), note:'calcul : '+note}, {x:e.x, m:'elections', v:e.v, source:srcs(e), note});
    }
    return derivee({id:'p151-hors-elections', titre:'Programme 151 avec et sans dépenses électorales', forme:'empile', mesures:[{k:'hors',nom:'Hors élections'},{k:'elections',nom:'Élections'}], points:pts,
      definition:"Crédits inscrits au projet de loi, ou à la loi de finances initiale pour 2026. La part hors élections est obtenue par soustraction.", ruptures:serie('p151-avec-personnel').ruptures.filter(r => r.x==='2024').map(r => Object.assign({}, r, {x:'2026'})), absences:serie('p151-elections').absences});
  }
  function serieExecution(){
    const def=[['p151','Programme 151',['p151-avec-personnel','p151-hors-personnel'],'execute'],['p185','Programme 185',['p185'],'execute'],['aefe',"Subvention de l'AEFE",['aefe-subvention'],'verse']], pts=[], rup=[];
    for(const [k,,ids,ex] of def) for(const id of ids){ for(const p of serie(id).points.filter(p => p.m===ex)){ const l=point(id,p.x,'lfi'); if(l) pts.push({x:p.x, m:k, v:arrondi(p.v/l.v*100,1), source:srcs(p,l), note:p.note}); } }
    serie('p151-avec-personnel').ruptures.forEach(r => rup.push(r.x==='2024' ? Object.assign({}, r, {x:'2025'}) : r));   // premier exercice calculé après le changement
    return derivee({id:'taux-execution', titre:"Taux d'exécution par rapport à la loi de finances initiale", unite:'%', mesures:def.map(([k,nom]) => ({k,nom})), points:pts, ruptures:rup,
      definition:"Crédits consommés, ou versés pour l'AEFE, divisés par les crédits de la loi initiale. Un taux supérieur à 100 % signale des crédits ajoutés en cours d'année.".replace('100 %','100\u00a0%'), absences:["Les années sans loi initiale ou sans montant consommé dans les documents consultés ne sont pas calculées. Le montant versé à l'AEFE en 2026 est provisoire."]});
  }
  function serieExecutionSociale(){
    const s=serie('affaires-sociales-2025'), xs=[...new Set(s.points.map(p => p.x))], v=(x,m) => point(s.id,x,m);
    return derivee({id:'taux-execution-affaires-sociales-2025', titre:"Affaires sociales en 2025 : taux d'exécution par dispositif", unite:'%', forme:'horizontal', mesures:[{k:'t_lfi',nom:'Par rapport à la loi initiale'},{k:'t_ouv',nom:'Par rapport aux crédits disponibles'}], definition:"Crédits consommés divisés par les crédits votés, puis par les crédits disponibles après la réserve de précaution.",
      points:xs.flatMap(x => [['t_lfi','lfi'],['t_ouv','ouverts']].map(([k,m]) => ({x, m:k, v:arrondi(v(x,'execute').v/v(x,m).v*100,1), source:srcs(v(x,'execute')), note:v(x,'execute').note})))});
  }
  // montants aux prix de la dernière année connue ; une année sans indice n'est jamais convertie
  function coefficient(x){
    const I=BUD.inflation, der=I.indices[I.indices.length-1], b=I.indices.find(p => p.annee===+x);
    if(!b && !(+x>der.annee && +x<=I.prix)) return null;
    let c=b ? der.indice/b.indice : 1;
    for(let a=Math.max(+x,der.annee)+1; a<=I.prix; a++){ const t=I.points.find(p => p.annee===a); if(!t) return null; c*=1+t.taux/100; }
    return c;
  }
  const convertibles = () => S.filter(s => s.type==='credits' && s.unite==='M€' && s.id!=='p151-elections' && new Set(s.points.filter(p => /^\d{4}$/.test(p.x) && coefficient(p.x)!=null).map(p => p.x)).size>1);
  function serieConstante(s){
    const I=BUD.inflation, pts=s.points.filter(p => coefficient(p.x)!=null).map(p => ({x:p.x, m:p.m, v:arrondi(p.v*coefficient(p.x),2), source:srcs(p, +p.x<=I.indices[I.indices.length-1].annee ? I : null, ...I.points.filter(q => q.annee>+p.x)), note:p.note})), a0=I.indices[0].annee, xs=new Set(pts.map(p => p.x));
    return derivee({id:s.id+'-euros-constants', titre:`${s.titre}, aux prix de ${I.prix}`, forme:s.forme, constants:I.prix, mesures:s.mesures.filter(m => pts.some(p => p.m===m.k)), points:pts, ruptures:s.ruptures.filter(r => xs.has(r.x)),
      definition:`Montants convertis en euros de ${I.prix} avec l'inflation hors tabac.`, absences:s.points.some(p => +p.x<a0) ? [`Années antérieures à ${a0} : non converties, car l'indice n'est pas repris sur le site.`] : []});
  }
  function serieParBeneficiaire(){
    const R=BUD.analyses.ratios, an=[...new Set(R.map(r => r.annee))], xs=[...new Set(R.map(r => r.nom))], pts=[];
    for(const r of R){ const d=point(r.depense.serie,r.depense.x,r.depense.m), b=point(r.beneficiaires.serie,r.beneficiaires.x,r.beneficiaires.m); if(d&&b&&b.v) pts.push({x:r.nom, m:'a'+r.annee, v:Math.round(d.v/b.v), source:srcs(d,b), note:`${avecUnite(b.v, 'bénéficiaires')} en ${r.annee}`}); }
    return derivee({id:'depense-par-beneficiaire', titre:'Dépense annuelle par bénéficiaire', unite:'€', forme:'horizontal', mesures:an.map(a => ({k:'a'+a, nom:a})), points:pts.sort((a,b) => xs.indexOf(a.x)-xs.indexOf(b.x)), definition:"Dépense de l'année divisée par le nombre de bénéficiaires, calcul de l'Observatoire. Ce résultat n'est pas le montant reçu par une personne : la durée de l'aide et le niveau de vie local varient."});
  }
  // étapes entre le projet et le texte définitif, calculées à partir du comparatif du chantier
  function etapesCascade(k, choix){
    const der=k.etapes.length-1, L=k.lignes.filter(l => choix==='mission' ? !l.total : court(l)===choix), pas=[];
    let cumul=0;
    for(let i=1;i<=der;i++){
      for(const l of L){ const d=((l.cp[i]||0)-(l.cp[i-1]||0))/1e6; if(Math.abs(d)<1e-9) continue; pas.push({nom:court(l), etape:k.etapes[i].nom, d, de:cumul, a:cumul+d}); cumul+=d; }
      pas.push({nom:`Écart : ${k.etapes[i].nom[0].toLowerCase()+k.etapes[i].nom.slice(1)}`, etape:k.etapes[i].nom, d:cumul, de:0, a:cumul, total:true});
    }
    return pas.map(p => Object.assign(p, {d:arrondi(p.d,2), de:arrondi(p.de,2), a:arrondi(p.a,2)}));
  }
  function cascade(z){
    const k=chantierBudget().comparatif, choix=['mission', ...k.lignes.filter(l => !l.total && l.cp[0]!=null).map(court)];
    z.innerHTML=`<h3>Du projet au texte définitif</h3><p class="vi-sub">Variation des crédits de paiement par rapport au projet initial, à chaque étape de l'examen. Unité : M€.</p>
      <div class="po-choix" role="group" aria-label="Choisir un périmètre">${choix.map((c,i) => `<button type="button" data-k="${esc(c)}" aria-pressed="${!i}" class="${i?'':'on'}">${i ? esc(c) : 'Mission entière'}</button>`).join('')}</div>
      <div class="po-defg" tabindex="0" role="region" aria-label="Cascade des modifications : graphique"><div class="po-canvas" role="img" aria-label="Cascade des modifications. Les valeurs figurent dans le tableau qui suit."></div></div>
      <details class="po-tab"><summary>Afficher le tableau et les sources</summary><div class="po-table"></div><button type="button" class="lnk po-csv">Exporter en CSV</button></details>
      <p class="hint">Bleu : hausse. Rouge : baisse. Gris : écart cumulé avec le projet. Le comparatif ne détaille pas les mouvements internes à une étape. ${sources(k.etapes.map(e => e.source))}</p>`;
    let c='mission'; const q=x => z.querySelector(x);
    const maj = () => { const l=etapesCascade(k,c);
      q('.po-table').innerHTML=defile('Cascade des modifications', `<table class="ch-table"><caption>Cascade des modifications, en M€</caption><thead><tr><th scope="col">Mouvement</th><th scope="col">Étape</th><th scope="col">Variation</th><th scope="col">Écart cumulé</th></tr></thead><tbody>${l.map(p => `<tr${p.total?' class="ch-total"':''}><th scope="row">${esc(p.nom)}</th><td data-t="Étape">${esc(p.etape)}</td><td data-t="Variation">${p.total ? '–' : signe(p.d,'M€')}</td><td data-t="Écart cumulé">${signe(p.a,'M€')}</td></tr>`).join('')}</tbody></table>`);
      const el=q('.po-canvas'); if(!window.echarts){ el.innerHTML='<p class="ch-vide">Le graphique ne peut pas être affiché. Les valeurs figurent dans le tableau.</p>'; return; }
      el.style.height=l.length*(innerWidth<640?42:34)+50+'px'; const g=GRAPHES.get(el)||echarts.init(el); GRAPHES.set(el,g); g.resize(); g.setOption(optionCascade(l), true); };
    z.addEventListener('click', e => { const b=e.target.closest('[data-k]'); if(!b) return; c=b.dataset.k; z.querySelectorAll('[data-k]').forEach(x => { x.classList.toggle('on',x===b); x.setAttribute('aria-pressed',x===b); }); maj(); });
    q('.po-csv').addEventListener('click', () => exporter('cascade-budget-2027', [['Périmètre','Mouvement','Étape','Variation en M€','Écart cumulé en M€'], ...etapesCascade(k,c).map(p => [c==='mission'?'Mission entière':c, p.nom, p.etape, p.total?'':String(p.d).replace('.',','), String(p.a).replace('.',',')])]));
    maj();
  }
  function optionCascade(l){
    const encre='#46566a', police='Inter, sans-serif', etroit=innerWidth<640, min=Math.min(0,...l.map(p => p.a)), max=Math.max(0,...l.map(p => p.a)), marge=(max-min)*(etroit?.04:.16)||1, pas=[.5,1,2,5,10,20,50].find(x => (max-min)/x<=(etroit?4:8))||100;
    return { animation:doux()!=='auto', textStyle:{fontFamily:police}, grid:{left:8, right:12, top:6, bottom:6, containLabel:true},
      tooltip:{trigger:'item', confine:true, backgroundColor:'#fff', borderColor:'#d6dee8', borderWidth:1, textStyle:{color:'#1d2b3e', fontSize:12}, extraCssText:'box-shadow:0 6px 20px rgba(40,62,92,.16);border-radius:10px;', formatter:x => { const p=l[x.dataIndex]; return `<b>${esc(p.nom)}</b><br>${esc(p.etape)}<br>${p.total ? '' : `Variation : <b>${signe(p.d,'M€')}</b><br>`}Écart cumulé : <b>${signe(p.a,'M€')}</b>`; }},
      xAxis:{type:'value', min:arrondi(Math.floor((min-(min<0?marge:0))/pas)*pas,1), max:arrondi(Math.ceil((max+marge)/pas)*pas,1), interval:pas, axisLine:{show:false}, axisTick:{show:false}, splitLine:{lineStyle:{color:'#e6ebf2'}}, axisLabel:{color:encre, fontSize:11, formatter:v => compact(v,'M€')}},
      yAxis:{type:'category', inverse:true, data:l.map(p => etroit ? `${p.nom.replace(/ pour les Français.*/,'').replace(/^Écart : /,'Écart, ')}\n${signe(p.d,'M€')}` : p.nom), axisLine:{lineStyle:{color:'#c3ccd8'}}, axisTick:{show:false}, axisLabel:{color:encre, fontSize:11, interval:0}},
      series:[{type:'custom', encode:{x:[0,1], y:2}, data:l.map((p,i) => [p.de,p.a,i]), renderItem:(params,api) => { const p=l[params.dataIndex], a=api.coord([p.de,params.dataIndex]), b=api.coord([p.a,params.dataIndex]), x=Math.min(a[0],b[0]), w=Math.max(2,Math.abs(a[0]-b[0])), h=16, bas=p.a<p.de;
        return {type:'group', children:[{type:'rect', shape:{x, y:a[1]-h/2, width:w, height:h, r:3}, style:{fill:p.total ? '#6b7a8d' : p.d>0 ? '#2a78d6' : '#e34948'}},
          !etroit && {type:'text', style:{text:signe(p.d,'M€'), x:bas ? x-6 : x+w+6, y:a[1], textAlign:bas?'right':'left', textVerticalAlign:'middle', fill:'#1d2b3e', font:`${p.total?600:400} 11.5px ${police}`}}].filter(Boolean)}; }}] };
  }
  function voletAnalyses(z){
    const A=BUD.analyses, conv=convertibles();
    const blocs=[['cascade','Du projet au texte définitif'],['elections','Programme 151 hors élections'],['execution',"Taux d'exécution"],['constants','Euros constants'],['beneficiaires','Dépense par bénéficiaire']];
    z.innerHTML=`<div class="glass rtools"><label for="paAller">Aller à l'analyse</label><select id="paAller">${blocs.map(([k,t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></div><p class="hint">Ces résultats sont calculés à l'affichage à partir des séries sourcées du site. Une donnée absente n'est pas estimée.</p>
      <div class="po-corps">
      <div class="glass po-sec" id="pa-cascade"></div>
      <div class="glass po-sec po-graphe" id="pa-elections"></div>
      <div class="glass po-sec" id="pa-execution"><div class="po-graphe" id="paEx1"></div><div class="po-graphe" id="paEx2"></div></div>
      <div class="glass po-sec" id="pa-constants"><h3>Montants corrigés de l'inflation</h3><p>${esc(BUD.inflation.definition)} ${sources(srcs(BUD.inflation, ...BUD.inflation.points))}</p><p class="vi-sub">${BUD.inflation.points.map(p => `${p.annee} : ${avecUnite(p.taux,'%')} (${esc(p.etat)})`).join(' ; ')}.</p>
        <select id="paC" aria-label="Série à convertir">${conv.map(s => `<option value="${s.id}">${esc(s.titre)}</option>`).join('')}</select><div class="po-graphe" id="paCz"></div></div>
      <div class="glass po-sec" id="pa-beneficiaires"><div class="po-graphe" id="paB"></div><h4>Moyennes publiées par l'administration</h4><ul class="ch-faits">${A.publies.map(p => `<li>${esc(p.nom)} : <b>${esc(p.valeur)}</b>. ${esc(p.texte)} ${sources(p.source)}</li>`).join('')}</ul><h4>Données non disponibles</h4><ul class="ch-faits">${A.absences.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`;
    cascade($('pa-cascade')); afficher($('pa-elections'), serieHorsElections()); afficher($('paEx1'), serieExecution()); afficher($('paEx2'), serieExecutionSociale()); afficher($('paB'), serieParBeneficiaire());
    if(conv.some(s => s.id==='aefe-subvention')) $('paC').value='aefe-subvention';
    const maj = () => afficher($('paCz'), serieConstante(serie($('paC').value))); $('paC').addEventListener('change', maj); maj();
    $('paAller').addEventListener('change', e => $('pa-'+e.target.value).scrollIntoView({behavior:doux(), block:'start'}));
  }

  // ---------- Volet « Financements par pays » ----------
  let FOND=null;      // fond de carte ECharts, chargé à la première demande
  const fondDeCarte = () => FOND || (FOND = window.echarts && echarts.getMap('world') ? Promise.resolve() : new Promise((ok,non) => { const s=document.createElement('script'); s.src='https://cdn.jsdelivr.net/npm/echarts@4.9.0/map/js/world.js'; s.onload=ok; s.onerror=() => { FOND=null; non(); }; document.head.appendChild(s); }));
  function voletPays(z){
    const l=S.filter(s => s.pays), K=BUD.carte;
    z.innerHTML=`<div class="glass rtools"><select id="pyS" aria-label="Financement">${l.map(s => `<option value="${s.id}">${esc(s.titre)}</option>`).join('')}</select></div>
      <div class="glass po-sec"><h3 id="pyT"></h3><div class="po-carte-m" id="pyC" role="img"></div><p class="hint" id="pyH"></p></div>
      <div class="glass po-sec po-graphe" id="pyZ"></div><div id="pyF" class="po-acces"></div>
      <div class="glass po-sec"><h3>Données par pays non disponibles</h3><ul class="ch-faits">${K.sans_carte.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    if(l.some(s => s.id==='stafe-pays')) $('pyS').value='stafe-pays';
    const maj = () => { const s=serie($('pyS').value), el=$('pyC'), hors=s.points.filter(p => !K.pays[p.x]);
      $('pyT').textContent=s.titre; el.setAttribute('aria-label', `Carte : ${s.titre}. Les valeurs figurent dans le tableau qui suit.`);
      $('pyH').textContent=`${s.points.length<=10 ? 'Seuls les pays publiés sont colorés. ' : ''}Un pays en gris clair n'a pas de montant dans ce document.${hors.length ? ` Hors du fond de carte : ${hors.map(p => `${p.x} (${avecUnite(p.v,s.unite)})`).join(', ')}.` : ''}`;
      afficher($('pyZ'), s); $('pyF').innerHTML=F.filter(f => seriesDe(f).includes(s.id)||(s.fiches||[]).includes(f.id)).map(f => `<button type="button" class="lnk" data-fiche="${f.id}">Ouvrir la fiche : ${esc(f.titre)}</button>`).join('');
      fondDeCarte().then(() => { if(!document.contains(el) || $('pyS').value!==s.id) return; const g=GRAPHES.get(el)||echarts.init(el); GRAPHES.set(el,g); g.setOption(optionCarte(s,K), true); })
        .catch(() => { el.innerHTML='<p class="ch-vide">La carte ne peut pas être affichée. Les valeurs figurent dans le tableau.</p>'; }); };
    $('pyS').addEventListener('change', maj); maj();
  }
  function optionCarte(s, K){
    const nom=Object.fromEntries(Object.entries(K.pays).map(([f,e]) => [e,f])), max=Math.max(...s.points.map(p => p.v)), petit=innerWidth<640, data=s.points.filter(p => K.pays[p.x]).map(p => ({name:K.pays[p.x], value:p.v}));
    return { animation:doux()!=='auto', textStyle:{fontFamily:'Inter, sans-serif'},
      tooltip:{trigger:'item', confine:true, backgroundColor:'#fff', borderColor:'#d6dee8', borderWidth:1, textStyle:{color:'#1d2b3e', fontSize:12}, extraCssText:'box-shadow:0 6px 20px rgba(40,62,92,.16);border-radius:10px;', formatter:p => nom[p.name] && p.value===p.value ? `<b>${esc(nom[p.name])}</b><br>${avecUnite(p.value,s.unite)}` : ''},
      visualMap:{type:'continuous', min:0, max, left:petit?'center':10, bottom:6, orient:petit?'horizontal':'vertical', itemHeight:petit?110:90, itemWidth:12, calculable:false, text:[avecUnite(max,s.unite),'0'], textStyle:{color:'#46566a', fontSize:11}, inRange:{color:['#cfe1f7','#7fb0e8','#2a78d6','#12427d']}},
      series:[{type:'map', map:'world', roam:!petit, scaleLimit:{min:1,max:10}, center:[18,18], zoom:petit?1.2:1.15, label:{show:false}, itemStyle:{areaColor:'#eceff3', borderColor:'#fff', borderWidth:.6}, emphasis:{label:{show:false}, itemStyle:{areaColor:'#eda100'}}, data}] };
  }

  // ---------- Export CSV (point-virgule et BOM pour Excel) ----------
  const liens = s => [].concat(s||[]).map(id => (ref(id)||{}).url).filter(Boolean).join(' ');
  const cellule = v => { let s=String(v==null?'':v).replace(/\s+/g,' ').trim(); if(/^[=+@]/.test(s) || /^-(?!\d+(,\d+)?$)/.test(s)) s="'"+s; return '"'+s.replace(/"/g,'""')+'"'; };
  function exporter(nom, lignes){
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\ufeff'+lignes.map(l => l.map(cellule).join(';')).join('\r\n')+'\r\n'], {type:'text/csv;charset=utf-8'}));
    a.download=`politiques-publiques-${nom}-${new Date().toISOString().slice(0,10)}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  let VOLETV = null;      // volet des budgets demandé depuis un autre écran
  let VOULUE = null;      // fiche demandée depuis un autre écran : ouverte à la fin de l'affichage
  window.POLITIQUES = {
    // route : politiques, pol-budget ou pol-positions ; maj est appelé quand le bandeau doit être actualisé
    render(el, route, maj){
      MAJ=maj; VUE=route;
      return preparer(el).then(() => { if(VUE!==route) return;
        if(VOULUE && route==='politiques'){ const id=VOULUE; VOULUE=null; ouvrir(id,false); return; }
        // l'adresse fait foi : fiche (?politique=) ou volet des budgets (?volet=)
        VOULUE=null; FICHE = route==='politiques' ? demandee() : null;
        if(route==='pol-budget'){ const v=VOLETV||new URLSearchParams(location.search).get('volet'); VOLET=VOLETS.some(x => x[0]===v) ? v : 'synthese'; VOLETV=null; }
        adresse(FICHE,false); dessiner(); })
        .catch(() => { el.innerHTML='<section class="first"><div class="glass notes">Les fiches ne sont pas disponibles. Rechargez la page.</div></section>'; });
    },
    indicateurs(){ return F.length ? [[String(F.length),'dispositifs documentés'],[String(toutes().length),'positions sourcées'],[String(S.length),'séries chiffrées'],[String(new Set(F.flatMap(idsDe)).size),'sources citées']] : []; },
    titre: () => '',
    // fiche affichée, pour le fil d'Ariane et le titre de page
    fiche(){ const f=FICHE && VUE==='politiques' ? fiche(FICHE) : null; return f ? {titre:f.titre, theme:f.thematique} : null; }
  };
})();
