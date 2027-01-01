// Rubrique « Ressources » → page « Recherche documentaire » (route #pol-recherche, paramètres ?recherche=politique et ?q=mots).
// Chargé à la demande par app.js. Réunit les données déjà publiées par le site ; politiques et motifs : data/politiques/recherche.json.
(function(){
  'use strict';
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const dateFr = s => { const m=/^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s||''); return !m ? '—' : m[3] ? `${m[3]}/${m[2]}/${m[1]}` : `${m[2]}/${m[1]}`; };
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,"'").replace(/\u00a0/g,' ');
  const $ = id => document.getElementById(id), s = n => n>1 ? 's' : '';
  const PAS = 30, CH = {an:'Assemblée nationale', senat:'Sénat', AN:'Assemblée nationale', SN:'Sénat'};
  const QTYPES = {QE:'Question écrite', QOSD:'Question orale', QG:'Question au Gouvernement'}, QETATS = {en_attente:'En attente de réponse', repondue:'Réponse publiée', retiree:'Retirée', caduque:'Caduque'};
  const DECRET = {pris:'Décret publié', attente:'Décret attendu', eventuel:'Décret éventuel', sans_objet:'Sans objet'};
  // chaque source : fichier, intitulé, puis conversion en résultats {date, titre, url, type, lieu, etat, auteur, texte}
  const SOURCES = [
    {k:'textes', l:'Textes de loi', f:'legislatif/textes-fde.json', lire:j => j.textes.map(t => ({date:t.depot, titre:t.titre, url:t.url, type:'Texte de loi', lieu:CH[t.ch], etat:maj(t.etat.replace(' (ppr)','')), auteur:t.auteur, texte:''}))},
    {k:'amendements', l:'Amendements', f:'legislatif/amendements-fde.json', lire:j => j.amendements.map(a => ({date:a.date, titre:`Amendement ${a.num}, ${a.article||'article non précisé'}`, sous:a.texte, url:a.url, type:'Amendement', lieu:CH[a.ch], etat:a.statut, auteur:a.auteur+(a.groupe ? ` (${a.groupe})` : ''), texte:a.objet, plein:a.dispositif}))},
    {k:'questions', l:'Questions', f:'questions/questions.json', lire:j => j.questions.filter(q => q.niveau!=='elu').map(q => ({date:q.depot, titre:q.titre, url:q.url, type:QTYPES[q.type]||'Question', lieu:CH[q.chambre], etat:QETATS[q.etat]||'', auteur:q.auteur, texte:q.extrait}))},
    {k:'jo', l:'Journal officiel', f:'institutionnel/jo.json', lire:j => j.textes.map(t => ({date:t.date_publication, titre:t.titre, url:t.source, type:maj(t.nature.toLowerCase().replace(/_/g,' ')), lieu:'Journal officiel', etat:'', auteur:t.ministere, texte:''}))},
    {k:'documents', l:'Rapports et documents', f:'institutionnel/bibliotheque.json', f2:'legislatif/rapports.json', lire:(j, r) => { const vus=new Set(), L=[...((r&&r.rapports)||[]), ...j.documents].filter(d => !vus.has(d.id) && vus.add(d.id)); return L.map(d => ({date:d.date, titre:d.titre, url:d.source, type:d.type, lieu:d.institution, etat:'', auteur:(d.auteurs||[]).join(', '), texte:d.resume||''})); }},
    {k:'chantiers', l:'Chantiers', f:'institutionnel/chantiers.json', lire:j => j.chantiers.map(c => ({date:c.derniere_evolution.date, titre:c.titre, url:`?chantier=${encodeURIComponent(c.id)}#chantiers`, interne:true, type:'Chantier institutionnel', lieu:c.thematique, etat:c.statut, auteur:'', texte:c.resume}))},
    {k:'application', l:'Application des lois', f:'institutionnel/decrets.json', lire:j => [...j.lois.flatMap(l => l.mesures.map(m => ({date:l.date, titre:`${m.article} : ${m.objet}`, sous:l.titre, url:m.url||l.url, type:"Mesure d'application", lieu:'Légifrance', etat:DECRET[m.etat], auteur:'', texte:m.mention}))), ...j.textes.map(t => ({date:t.date, titre:t.titre, url:t.url, type:"Texte d'application", lieu:'Journal officiel', etat:'Publié', auteur:'', texte:t.objet}))]}
  ];
  const maj = t => t ? t.charAt(0).toUpperCase()+t.slice(1) : '';
  let P=null, DON=[], ROOT=null, onData=null, POL='', SRC='', VUS=PAS, MANQUE=[], PRET=false;

  function squelette(el){
    el.insertAdjacentHTML('beforeend', `
    <section class="first vi">
      <div class="sec-head"><div><h3>Choisir une politique ou saisir des mots</h3>
        <p class="hint">Choisissez une politique pour réunir les textes de loi, amendements, questions, rapports, textes du Journal officiel et mesures d'application qui la mentionnent. La recherche libre s'ajoute à ce choix.</p></div></div>
      <div class="rp-politiques" id="rpPol" role="group" aria-label="Politique publique"></div>
      <div class="glass rtools">
        <label class="rsearch"><span class="sr">Recherche libre</span><input id="rpQ" type="search" placeholder="Préciser : frais de scolarité, certificat de vie, nom d'un auteur…" autocomplete="off"></label>
        <select id="rpLieu" aria-label="Institution"><option value="">Toutes les institutions</option><option>Assemblée nationale</option><option>Sénat</option><option>Journal officiel</option></select>
        <select id="rpAn" aria-label="Année"><option value="">Toutes les années</option></select>
        <button type="button" class="lnk" id="rpRaz">Réinitialiser</button>
        <button type="button" class="lnk" id="rpCsv">Exporter en CSV</button>
      </div>
      <div class="rp-sources seg" id="rpSrc" role="group" aria-label="Nature des résultats"></div>
      <div class="vi-resume" id="rpRes" aria-live="polite">Chargement des données…</div>
      <div class="vi-list" id="rpList"></div>
      <div class="more-row"><button type="button" class="lnk" id="rpMore" hidden></button></div>
      <div class="glass notes vi-notes"><ul>
        <li>Le classement repose sur les mots employés dans le titre, l'objet ou le passage retenu de chaque document. Un même document peut relever de plusieurs politiques ; un texte formulé autrement peut manquer.</li>
        <li>La recherche porte sur les documents déjà sélectionnés par le site parce qu'ils visent les Français de l'étranger. Elle ne couvre pas l'ensemble des travaux parlementaires. Les textes et amendements remontent à octobre 2017, les questions à juillet 2024, le Journal officiel à septembre 2026.</li>
        <li>L'état affiché est celui de la dernière collecte. Le document officiel, accessible par son titre, fait foi.</li>
      </ul></div>
    </section>`);
    const maj0 = () => { VUS=PAS; rendre(); };
    $('rpPol').addEventListener('click', e => { const b=e.target.closest('button'); if(!b) return; POL = POL===b.dataset.p ? '' : b.dataset.p; adresse(); maj0(); const f=$('rpPol').querySelector(`[data-p="${b.dataset.p}"]`); if(f) f.focus({preventScroll:true}); });
    $('rpSrc').addEventListener('click', e => { const b=e.target.closest('button'); if(!b) return; SRC=b.dataset.s; maj0(); const f=$('rpSrc').querySelector(`[data-s="${SRC}"]`); if(f) f.focus({preventScroll:true}); });
    ['rpLieu','rpAn'].forEach(id => $(id).addEventListener('change', maj0));
    let t=0; $('rpQ').addEventListener('input', () => { clearTimeout(t); t=setTimeout(() => { adresse(); maj0(); }, 150); });
    $('rpMore').addEventListener('click', () => { VUS+=PAS; rendre(); });
    $('rpRaz').addEventListener('click', () => { POL=SRC=''; $('rpQ').value=$('rpLieu').value=$('rpAn').value=''; adresse(); maj0(); });
    $('rpCsv').addEventListener('click', exporter);
  }
  function adresse(){ try{ const u=new URL(location.href); if(POL) u.searchParams.set('recherche',POL); else u.searchParams.delete('recherche'); const q=$('rpQ').value.trim(); if(q) u.searchParams.set('q',q); else u.searchParams.delete('q'); history.replaceState(history.state,'',u); }catch(e){} }

  // à la lecture, chaque résultat reçoit la liste des politiques dont un motif figure dans son texte
  function classer(r, politiques){ const t=norm([r.titre, r.sous, r.texte, r.plein].join(' ')); r.pol=politiques.filter(p => p.re.test(t)).map(p => p.id); r.t=t+' '+norm([r.auteur, r.type, r.lieu, r.etat].join(' ')); delete r.plein; return r; }
  const preparer = politiques => politiques.map(p => ({...p, re:new RegExp(p.motifs.join('|'))}));

  function charger(){
    const lire = f => fetch('./data/'+f, {cache:'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null);
    return Promise.all([lire('politiques/recherche.json'), ...SOURCES.map(x => Promise.all([lire(x.f), x.f2 ? lire(x.f2) : null]))]).then(([pol, ...L]) => {
      if(!pol) throw new Error('politiques'); P=preparer(pol.politiques); MANQUE=[]; DON=[];
      L.forEach(([j, j2], i) => { if(!j){ MANQUE.push(SOURCES[i].l); return; } SOURCES[i].lire(j, j2).forEach(r => DON.push(classer({...r, k:SOURCES[i].k}, P))); });
      DON.sort((a,b) => String(b.date||'').localeCompare(String(a.date||''))); PRET=true;
    });
  }

  // tout sauf le critère cité : les compteurs indiquent ce que donnerait chaque bouton
  function filtrer(sauf){
    const mots=norm($('rpQ').value.trim()).split(/\s+/).filter(Boolean), lieu=$('rpLieu').value, an=$('rpAn').value;
    return DON.filter(r => (sauf==='pol' || !POL || r.pol.includes(POL)) && (sauf==='src' || !SRC || r.k===SRC) && (!lieu || r.lieu===lieu) && (!an || String(r.date||'').startsWith(an)) && mots.every(m => r.t.includes(m)));
  }

  function rendre(){
    if(!PRET) return;
    const nb=new Map(), ns=new Map(); filtrer('pol').forEach(r => r.pol.forEach(p => nb.set(p,(nb.get(p)||0)+1))); const S=filtrer('src'); S.forEach(r => ns.set(r.k,(ns.get(r.k)||0)+1));
    $('rpPol').innerHTML = P.map(p => `<button type="button" class="${p.id===POL?'on':''}" data-p="${esc(p.id)}" aria-pressed="${p.id===POL}">${esc(p.nom)} <span>${nb.get(p.id)||0}</span></button>`).join('');
    $('rpSrc').innerHTML = [['','Tout',S.length], ...SOURCES.map(x => [x.k, x.l, ns.get(x.k)||0])].map(([k,l,n]) => `<button type="button" data-s="${k}" class="${k===SRC?'on':''}" aria-pressed="${k===SRC}">${l} (${n})</button>`).join('');
    const L=filtrer(), p=P.find(x => x.id===POL);
    $('rpRes').innerHTML = `<b>${L.length}</b> résultat${s(L.length)}${p ? ` pour « ${esc(p.nom)} »` : ''}.${p ? p.fiches.map(f => ` <a href="?politique=${esc(f)}#politiques">Lire la fiche du dispositif${p.fiches.length>1 ? ` (${esc(NOMS[f]||f)})` : ''}</a>`).join('') : ''}${MANQUE.length ? ` <span class="vi-err">Données non chargées : ${esc(MANQUE.join(', '))}.</span>` : ''}`;
    $('rpList').innerHTML = !L.length ? '<div class="vi-empty">Aucun document ne correspond à ces critères.</div>' : L.slice(0,VUS).map(r => `<article class="glass vi-item">
        <div class="vi-meta"><span class="vi-date">${dateFr(r.date)}</span><span class="vi-pill">${esc(r.lieu)}</span><span class="vi-pill vi-pill-l">${esc(r.type)}</span>${r.etat ? `<span class="vi-pill vi-pill-l">${esc(r.etat)}</span>` : ''}</div>
        <h4>${r.url ? `<a href="${esc(r.url)}"${r.interne ? '' : ' target="_blank" rel="noopener"'}>${esc(r.titre)}</a>` : esc(r.titre)}</h4>
        ${r.sous || r.auteur ? `<div class="vi-sub">${[r.auteur, r.sous].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
        ${r.texte ? `<p class="vi-resume-doc">${esc(r.texte)}</p>` : ''}
      </article>`).join('');
    const b=$('rpMore'), n=L.length-VUS; b.hidden=n<=0; b.textContent=`Afficher plus (${n} restant${s(n)})`;
  }
  const NOMS = {'aides-sociales-consulaires':'aides sociales', oles:"organismes d'entraide"};

  const cellule = v => { let t=String(v==null?'':v); if(/^[=+\-@\t\r]/.test(t)) t="'"+t; return '"'+t.replace(/"/g,'""')+'"'; };
  function exporter(){
    if(!PRET) return;
    const nom=new Map(P.map(p => [p.id, p.nom])), L=[['Date','Nature','Institution','Titre','Texte de rattachement','Auteur','État','Politiques publiques','Objet','Adresse'], ...filtrer().map(r => [r.date, r.type, r.lieu, r.titre, r.sous, r.auteur, r.etat, r.pol.map(p => nom.get(p)).join(', '), r.texte, new URL(r.url||'', location.href).href])];
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\ufeff'+L.map(l => l.map(cellule).join(';')).join('\r\n')], {type:'text/csv;charset=utf-8'}));
    a.download=`recherche-${POL||'politiques-publiques'}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  window.RECHERCHE_PO = {
    kpis: () => PRET ? [[String(P.length),'politiques publiques'],[DON.length.toLocaleString('fr-FR'),'documents interrogés'],[String(SOURCES.length-MANQUE.length),'familles de sources']] : [],
    preparer, classer, norm,
    // recherche du bandeau : tous les documents sauf les amendements, trop volumineux, et les fiches des politiques publiques
    async pourBandeau(){
      const lire = f => fetch('./data/'+f).then(r => r.ok ? r.json() : null).catch(() => null);
      const L = await Promise.all(SOURCES.filter(x => x.k!=='amendements').map(x => Promise.all([lire(x.f), x.f2 ? lire(x.f2) : null]).then(([j,j2]) => j ? x.lire(j,j2) : [])));
      const P0 = await lire('politiques/politiques.json'), F = (await Promise.all(((P0&&P0.fiches)||[]).map(f => lire(`politiques/fiches/${f}.json`)))).filter(Boolean);
      return [...F.map(f => ({titre:f.titre+(f.sigle ? ` (${f.sigle})` : ''), url:`./?politique=${f.id}#politiques`, interne:true, type:'Politique publique', lieu:(P0.thematiques.find(t => t.id===f.thematique)||{}).nom, date:'', texte:f.resume})),
        ...L.flat().sort((a,b) => String(b.date||'').localeCompare(String(a.date||'')))].filter(r => r.url).map(r => ({titre:r.titre, url:r.interne ? './'+r.url.replace(/^\.\//,'') : r.url, interne:!!r.interne, type:r.type, lieu:r.lieu, quand:r.date ? dateFr(r.date) : '', cle:[r.titre, r.sous, r.texte, r.auteur, r.type].filter(Boolean).join(' ')}));
    },
    render(el, cb){
      if(cb) onData=cb;
      const u=new URLSearchParams(location.search), d=u.get('recherche'), mots=u.get('q');
      if(ROOT!==el){ ROOT=el; squelette(el); }
      // l'adresse fait foi quand elle porte une demande ; sinon les derniers choix sont gardés
      const demande = () => { if(d || mots!=null){ POL=P.some(p => p.id===d) ? d : ''; $('rpQ').value=mots||''; SRC=''; VUS=PAS; } };
      if(PRET){ demande(); adresse(); rendre(); return; }
      charger().then(() => {
        demande();
        const ans=[...new Set(DON.map(r => String(r.date||'').slice(0,4)).filter(Boolean))].sort().reverse(); $('rpAn').insertAdjacentHTML('beforeend', ans.map(a => `<option>${a}</option>`).join(''));
        rendre(); const b=$('rpPol').querySelector('.on'); if(b) $('rpPol').scrollLeft=b.offsetLeft-$('rpPol').offsetLeft-12;      // téléphone : la politique demandée par l'adresse est amenée à l'écran
        if(onData) onData();
      }).catch(() => { $('rpRes').innerHTML='<span class="vi-err">La recherche n\'a pas pu être chargée. Rechargez la page.</span>'; });
    }
  };
})();
