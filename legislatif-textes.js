// « Activité législative » : onglets « Textes, tous auteurs » et « Amendements similaires » (chargé par suivi-legislatif-fde.html).
// Données : data/legislatif/textes-fde.json et amendements-fde.json (scripts/refresh_parlement.py), lues à l'ouverture de l'un des onglets.
// Utilise $, esc, norm, date, cherche, aColor, CH et setView, définis par la page.
(function(){
  'use strict';
  const PAS=40, VUES=['textes','simil'];
  let TX=null, AM=null, PRET=null, tVus=PAS, sVus=PAS, DOSSIER='', REF=null, VEC=null;
  const nb=n=>n.toLocaleString('fr-FR'), pl=n=>n>1?'s':'';
  const maj=t=>t?t.charAt(0).toUpperCase()+t.slice(1):'';
  const etat=t=>maj(String(t.etat||'État non publié').replace(' (ppr)',''));
  // l'Assemblée ne publie pas d'état : la date du dernier acte est affichée, le filtre réunit ces textes
  const etatF=t=>/^Dernier acte/.test(t.etat)?'État non publié':etat(t);
  const eColor=e=>/^promulgué/i.test(e)?'green':/^(rejeté|caduc|retiré)/i.test(e)?'red':'blue';
  const nom=n=>String(n||'').replace(/\p{Lu}[\p{Lu}'’-]+/gu,m=>m.toLowerCase().replace(/(^|[-'’])(\p{L})/gu,(x,a,b)=>a+b.toUpperCase()));
  const options=(id,l)=>{for(const x of l)$(id).append(new Option(x,x))};
  const lire=f=>fetch('data/legislatif/'+f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()});

  // ---------- Comparaison : mots pondérés par leur rareté (TF-IDF), cosinus entre vecteurs ----------
  const VIDES=new Set("les des une aux est sont par pour dans sur que qui dont avec sans ces ses son leur leurs cette cet ainsi article articles alinea alineas amendement present presente code loi mots mot inserer insere rediger redige apres avant meme nbsp été ete etre etait elle ils elles nous vous pas plus tout tous toute toutes premier premiere phrase alinea additionnel remplacer supprimer completer compter".split(' '));
  const mots=t=>norm(t).replace(/[’']/g,' ').split(/[^a-z0-9]+/).filter(m=>m.length>2&&!VIDES.has(m)).map(m=>m.length>4?m.replace(/(?:aux|s|x)$/,''):m);
  function compte(t){const c=new Map();for(const m of mots(t))c.set(m,(c.get(m)||0)+1);return c}
  function vecteur(c,idf){const v=new Map();let n=0;for(const [m,k] of c){const p=(1+Math.log(k))*(idf.get(m)||idf.defaut);v.set(m,p);n+=p*p}n=Math.sqrt(n)||1;for(const [m,p] of v)v.set(m,p/n);return v}
  const cos=(a,b)=>{if(a.size>b.size)[a,b]=[b,a];let s=0;for(const [m,p] of a)s+=p*(b.get(m)||0);return s};
  function indexer(L){
    const df=new Map(),C=L.map(a=>[compte(a.dispositif),compte(a.objet)]),idf=new Map();
    for(const [d,o] of C)for(const m of new Set([...d.keys(),...o.keys()]))df.set(m,(df.get(m)||0)+1);
    for(const [m,n] of df)idf.set(m,Math.log(1+L.length/n));idf.defaut=Math.log(1+L.length);
    return {idf,v:C.map(([d,o])=>[vecteur(d,idf),vecteur(o,idf)])};
  }
  // un amendement de suppression ou de crédits a un dispositif peu parlant : l'exposé compte pour deux cinquièmes
  const score=(x,y)=>x[0].size&&x[1].size?0.6*cos(x[0],y[0])+0.4*cos(x[1],y[1]):Math.max(cos(x[0].size?x[0]:x[1],y[0]),cos(x[0].size?x[0]:x[1],y[1]));
  // même rédaction : empreinte du dispositif complet ; une formule brève (« Supprimer cet article ») n'est rapprochée que pour le même article du même texte
  const memeRedaction=(a,b)=>!!a.h&&a.h===b.h&&(a.dispositif.length>=80||(a.texte===b.texte&&a.article===b.article));
  function proches(ref,L,index,min=0.2){
    const i=L.indexOf(ref),v=i>=0?index.v[i]:(t=>[t,new Map()])(vecteur(compte(ref.dispositif),index.idf)),R=[];
    L.forEach((a,k)=>{if(a===ref)return;const meme=memeRedaction(ref,a),s=meme?1:Math.min(score(v,index.v[k]),0.99);if(s>=min)R.push({a,s,meme})});
    return R.sort((x,y)=>y.s-x.s||y.a.date.localeCompare(x.a.date));
  }
  // différences mot à mot (plus longue sous-suite commune) : les mots propres au second texte sont marqués
  function differences(a,b){
    const A=a.split(/\s+/),B=b.split(/\s+/),n=A.length,m=B.length,T=Array.from({length:n+1},()=>new Uint16Array(m+1));
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)T[i][j]=norm(A[i])===norm(B[j])?T[i+1][j+1]+1:Math.max(T[i+1][j],T[i][j+1]);
    const out=[];let i=0,j=0;while(j<m){const egal=i<n&&norm(A[i])===norm(B[j]);if(egal){out.push([0,B[j]]);i++;j++}else if(i<n&&T[i+1][j]>=T[i][j+1])i++;else{out.push([1,B[j]]);j++}}
    return out;
  }
  const marquer=(a,b)=>{let h='',on=0;for(const [d,m] of differences(a,b)){if(d!==on){h+=d?'<mark>':'</mark>';on=d}h+=(h&&!h.endsWith('>')?' ':d?'':' ')+esc(m)}return h+(on?'</mark>':'')};

  // ---------- Écrans ----------
  function sections(){
    $('amdView').insertAdjacentHTML('afterend',`
<section id="texView" hidden>
<div class="demo" id="tInfo">Chargement des textes…</div>
<div class="toolbar glass"><input id="tQuery" placeholder="Rechercher un titre, un auteur, un sujet…" aria-label="Rechercher un texte"><select id="tPourquoi" aria-label="Raison du recensement"><option value="">Titre ou amendements</option><option value="titre">Le titre vise les Français de l'étranger</option><option value="amd">Des amendements les visent</option></select><select id="tNature" aria-label="Nature du texte"><option value="">Projets et propositions</option></select><select id="tChamber" aria-label="Chambre"><option value="">Toutes les chambres</option><option value="AN">Assemblée nationale</option><option value="SN">Sénat</option></select><select id="tEtat" aria-label="État du texte"><option value="">Tous les états</option></select><select id="tTheme" aria-label="Thème"><option value="">Tous les thèmes</option></select><button class="btn" id="tReset">Réinitialiser</button></div>
<div class="section-head"><span class="small" id="tCount" aria-live="polite"></span><select id="tSort" aria-label="Trier les textes" class="tri"><option value="recent">Dépôt le plus récent</option><option value="nb">Nombre d'amendements</option></select></div>
<div class="amd-list glass" id="tList"></div>
<button class="btn more" id="tMore" hidden></button>
</section>
<section id="simView" hidden>
<div class="demo" id="sInfo">Chargement des amendements…</div>
<form class="toolbar glass sim-form" id="sForm"><label for="sProjet">Comparer un projet d'amendement aux précédents</label><textarea id="sProjet" rows="4" placeholder="Collez ici le dispositif ou décrivez la mesure. Le texte reste dans votre navigateur."></textarea><button class="btn" type="submit">Chercher les amendements proches</button></form>
<div id="sRef"></div>
<div class="toolbar glass"><input id="sQuery" placeholder="Rechercher un objet, une formulation, un auteur, un numéro…" aria-label="Rechercher un amendement"><select id="sChamber" aria-label="Chambre"><option value="">Toutes les chambres</option><option value="AN">Assemblée nationale</option><option value="SN">Sénat</option></select><select id="sStatut" aria-label="Sort de l'amendement"><option value="">Tous les sorts</option></select><select id="sTheme" aria-label="Thème"><option value="">Tous les thèmes</option></select><select id="sAn" aria-label="Année"><option value="">Toutes les années</option></select><button class="btn" id="sReset" type="button">Réinitialiser</button></div>
<div class="section-head"><span class="small" id="sCount" aria-live="polite"></span></div>
<div class="amd-list glass" id="sList"></div>
<button class="btn more" id="sMore" hidden></button>
<div class="small sim-note">La proximité compare les mots du dispositif (trois cinquièmes) et de l'exposé (deux cinquièmes), pondérés par leur rareté. Elle signale des rédactions à lire, pas une équivalence juridique. « Même rédaction » signifie que les deux dispositifs sont identiques. Les dispositifs de plus de 1 200 caractères sont affichés tronqués ; le texte complet se lit sur le site de l'assemblée.</div>
</section>`);
    const t=()=>{tVus=PAS;rTextes()},s=()=>{sVus=PAS;rSimil()};
    for(const id of ['tQuery','tPourquoi','tNature','tChamber','tEtat','tTheme','tSort'])$(id).addEventListener(id==='tQuery'?'input':'change',t);
    for(const id of ['sQuery','sChamber','sStatut','sTheme','sAn'])$(id).addEventListener(id==='sQuery'?'input':'change',s);
    $('tReset').onclick=()=>{for(const id of ['tQuery','tPourquoi','tNature','tChamber','tEtat','tTheme'])$(id).value='';t()};
    $('sReset').onclick=()=>{for(const id of ['sQuery','sChamber','sStatut','sTheme','sAn','sProjet'])$(id).value='';REF=null;DOSSIER='';s()};
    $('tMore').onclick=()=>{tVus+=PAS;rTextes()};$('sMore').onclick=()=>{sVus+=PAS;rSimil()};
    $('tList').onclick=e=>{const b=e.target.closest('[data-dossier]');if(b){DOSSIER=b.dataset.dossier;REF=null;for(const id of ['sQuery','sChamber','sStatut','sTheme','sAn'])$(id).value='';sVus=PAS;setView('simil');haut()}};
    $('sForm').onsubmit=e=>{e.preventDefault();const x=$('sProjet').value.trim();if(!x||!AM)return;REF={dispositif:x,objet:'',h:''};DOSSIER='';s();$('sRef').scrollIntoView({block:'start'})};
    $('simView').addEventListener('click',e=>{const c=e.target.closest('[data-proche]'),f=e.target.closest('[data-fermer]');if(c){REF=AM.find(a=>a.id===c.dataset.proche)||null;DOSSIER='';for(const id of ['sQuery','sChamber','sStatut','sTheme','sAn'])$(id).value='';s();$('sRef').scrollIntoView({block:'start'})}else if(f){REF=null;DOSSIER='';s()}});
  }
  const haut=()=>$('views').scrollIntoView({block:'start'});

  function charger(){
    return PRET=PRET||Promise.all([lire('textes-fde.json'),lire('amendements-fde.json')]).then(([t,a])=>{
      TX=t.textes;AM=a.amendements;const S=t.sources||{},noms={senat:'Sénat',an:'Assemblée nationale'};
      const lus=Object.keys(noms).filter(c=>S[c]?.derniere_verification).map(c=>`${noms[c]} au ${date(S[c].derniere_verification)}`),panne=Object.keys(noms).filter(c=>S[c]?.statut==='erreur').map(c=>noms[c]+(S[c].derniere_verification?'':' (aucune donnée lue à ce jour)'));
      const fin=`Données officielles : ${lus.join(', ')||'aucune'}.${panne.length?` Dernière collecte en échec : ${panne.join(', ')}.`:''}`;
      $('tInfo').textContent=`Projets et propositions déposés ou amendés depuis octobre 2017, dont le titre, ou au moins un amendement, vise les Français de l'étranger, quel que soit leur auteur. Pour l'Assemblée nationale, la XVIIe législature seulement. ${fin}`;
      $('sInfo').textContent=`${nb(AM.length)} amendements de tous les auteurs visant les Français de l'étranger depuis octobre 2017 (Assemblée nationale : XVIIe législature). Ouvrez un amendement pour retrouver les rédactions proches et leur sort. ${fin}`;
      $('texTabCount').textContent=`(${nb(TX.length)})`;
      const fr=(x,y)=>x.localeCompare(y,'fr'),u=(l,f)=>[...new Set(l.flatMap(f).filter(Boolean))].sort(fr);
      options('tNature',u(TX,x=>[maj(x.nature)]));options('tEtat',u(TX,x=>[etatF(x)]));options('tTheme',u(TX,x=>x.themes));options('sTheme',u(AM,x=>x.themes));options('sStatut',u(AM,x=>[x.statut]));options('sAn',u(AM,x=>[x.date.slice(0,4)]).reverse());
    }).catch(()=>{PRET=null;for(const id of ['tInfo','sInfo'])$(id).textContent="Les données n'ont pas pu être chargées. Rechargez la page."});
  }

  function fTextes(){const v=id=>$(id).value;return TX.filter(t=>(!v('tPourquoi')||(v('tPourquoi')==='titre'?t.par_titre:t.amendements))&&(!v('tNature')||maj(t.nature)===v('tNature'))&&(!v('tChamber')||t.ch===v('tChamber'))&&(!v('tEtat')||etatF(t)===v('tEtat'))&&(!v('tTheme')||t.themes.includes(v('tTheme')))&&cherche(v('tQuery').trim(),[t.titre,t.auteur,(t.auteurs_amendements||[]).join(' '),t.themes.join(' ')].join(' '))).sort((a,b)=>v('tSort')==='nb'?b.amendements-a.amendements:b.depot.localeCompare(a.depot))}
  function rTextes(){if(!TX)return;const L=fTextes();$('tCount').textContent=`${nb(L.length)} texte${pl(L.length)}`;
    $('tList').innerHTML=L.length?L.slice(0,tVus).map(t=>`<article class="amd"><div><span class="tag">${CH[t.ch]} · ${esc(maj(t.nature))}</span><h3>${esc(t.titre)}</h3><div class="meta">${esc(nom(t.auteur)||'Auteur non publié')}${t.cosignataires?` et ${t.cosignataires} cosignataire${pl(t.cosignataires)}`:''} · dépôt ${date(t.depot)}</div><p class="objet">${[t.par_titre?"Le titre vise les Français de l'étranger.":'',t.amendements?`${t.amendements} amendement${pl(t.amendements)} ${t.amendements>1?'les visent':t.par_titre?'les vise':"vise les Français de l'étranger"}, dont ${t.adoptes} adopté${pl(t.adoptes)}.`.replace('les visent',t.par_titre?'les visent':"visent les Français de l'étranger"):''].filter(Boolean).join(' ')}</p><div class="links"><a href="${esc(t.url)}" target="_blank" rel="noopener">Ouvrir le dossier officiel</a>${t.amendements?`<button type="button" class="linkbtn" data-dossier="${esc(t.id)}">Afficher ${t.amendements>1?`les ${t.amendements} amendements`:"l'amendement"}</button>`:''}</div></div><div class="right"><span class="pill ${eColor(etat(t))}">${esc(etat(t))}</span></div></article>`).join(''):'<div class="empty">Aucun texte ne correspond à ces filtres.</div>';
    const r=L.length-tVus;$('tMore').hidden=r<=0;$('tMore').textContent=`Afficher plus (${r} restant${pl(r)})`}

  const passe=()=>{const v=id=>$(id).value;return a=>(!v('sChamber')||a.ch===v('sChamber'))&&(!v('sStatut')||a.statut===v('sStatut'))&&(!v('sTheme')||a.themes.includes(v('sTheme')))&&(!v('sAn')||a.date.startsWith(v('sAn')))&&cherche(v('sQuery').trim(),[a.num,a.auteur,a.texte,a.article,a.objet,a.dispositif].join(' '))};
  function fSimil(){const ok=passe();if(REF){VEC=VEC||indexer(AM);return proches(REF,AM,VEC).filter(x=>ok(x.a))}return AM.filter(a=>(!DOSSIER||a.dossier===DOSSIER)&&ok(a)).map(a=>({a}))}
  const sort=a=>`<span class="pill ${aColor(a.statut)}">${esc(a.statut)}</span>${a.detail?`<div class="meta">${esc(a.detail)}</div>`:''}`;
  const entete=a=>`<span class="tag">${CH[a.ch]} · ${esc(a.lieu)} · n° ${esc(a.num)}</span><h3>${esc(a.texte)}</h3><div class="meta">${esc([a.article,a.auteur+(a.groupe?` (${a.groupe})`:''),a.cosignataires?`${a.cosignataires} cosignataire${pl(a.cosignataires)}`:''].filter(Boolean).join(' · '))} · ${date(a.date)}</div>`;
  const lien=a=>a.url?`<a href="${esc(a.url)}" target="_blank" rel="noopener">Ouvrir l'amendement officiel</a>`:'';
  function rSimil(){if(!AM)return;const L=fSimil(),d=DOSSIER&&TX.find(t=>t.id===DOSSIER);
    $('sRef').innerHTML=REF?`<div class="sim-ref glass"><div class="section-head"><strong>${REF.id?'Amendement comparé':"Votre projet d'amendement"}</strong><button type="button" class="linkbtn" data-fermer>Fermer la comparaison</button></div>${REF.id?entete(REF):''}<p class="dispositif">${esc(REF.dispositif)}</p>${REF.id?`<div class="links">${lien(REF)}</div>`:''}</div>`:d?`<div class="sim-ref glass"><div class="section-head"><strong>${esc(d.titre)}</strong><button type="button" class="linkbtn" data-fermer>Afficher tous les textes</button></div></div>`:'';
    const n=REF?{}:null;if(n)for(const x of L)n[x.a.statut]=(n[x.a.statut]||0)+1;
    $('sCount').textContent=REF?`${nb(L.length)} amendement${pl(L.length)} proche${pl(L.length)}${L.length?`, dont ${n['Adopté']||0} adopté${pl(n['Adopté']||0)}, ${n['Rejeté']||0} rejeté${pl(n['Rejeté']||0)} et ${n['Irrecevable']||0} irrecevable${pl(n['Irrecevable']||0)}`:''}`:`${nb(L.length)} amendement${pl(L.length)}`;
    $('sList').innerHTML=L.length?L.slice(0,sVus).map(({a,s,meme})=>`<article class="amd"><div>${entete(a)}${a.objet?`<p class="objet">${esc(a.objet)}</p>`:''}<details class="sim-dispo"${REF&&s>=0.6?' open':''}><summary>${REF?'Comparer les dispositifs':'Lire le dispositif'}</summary><p class="dispositif">${REF&&!meme?marquer(REF.dispositif,a.dispositif):esc(a.dispositif||'Dispositif non publié.')}</p></details><div class="links">${lien(a)}<button type="button" class="linkbtn" data-proche="${esc(a.id)}">Chercher les amendements proches</button></div></div><div class="right">${REF?`<div class="sim-score"><strong>${meme?'Même rédaction':Math.round(s*100)+' %'}</strong>${meme?'':'<small>de proximité</small>'}</div>`:''}${sort(a)}</div></article>`).join(''):`<div class="empty">${REF?"Aucun amendement suffisamment proche dans cette base.":'Aucun amendement ne correspond à ces filtres.'}</div>`;
    const r=L.length-sVus;$('sMore').hidden=r<=0;$('sMore').textContent=`Afficher plus (${r} restant${pl(r)})`}

  function exporter(vue){
    const L=vue==='textes'?[['Chambre','Nature','Titre','Auteur','Cosignataires','Dépôt','État',"Titre visant les Français de l'étranger",'Amendements les visant','Dont adoptés','Thèmes','Dossier officiel'],...fTextes().map(t=>[CH[t.ch],t.nature,t.titre,nom(t.auteur),t.cosignataires,t.depot,etat(t),t.par_titre?'oui':'non',t.amendements,t.adoptes,t.themes.join(', '),t.url])]
      :[['Proximité (%)','Chambre','Numéro','Auteur','Groupe','Texte','Article','Lieu','Date','Sort','Précision','Objet','Dispositif','Adresse officielle'],...fSimil().map(({a,s,meme})=>[REF?(meme?'même rédaction':Math.round(s*100)):'',CH[a.ch],a.num,a.auteur,a.groupe,a.texte,a.article,a.lieu,a.date,a.statut,a.detail,a.objet,a.dispositif,a.url])];
    const c=v=>{let t=String(v??'');if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"'},a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\ufeff'+L.map(r=>r.map(c).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download=vue==='textes'?'textes-fde-tous-auteurs.csv':'amendements-similaires-fde.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }

  window.TEXTES_FDE={VUES,indexer,proches,differences,marquer,exporter,
    afficher(v){const actif=VUES.includes(v);if(!$('texView')){if(!actif)return;sections()}$('texView').hidden=v!=='textes';$('simView').hidden=v!=='simil';if(actif)charger().then(()=>v==='textes'?rTextes():rSimil())}};
  if(typeof document!=='undefined'&&typeof setView==='function'){const v={textes:'textes',similaires:'simil'}[new URLSearchParams(location.search).get('vue')];if(v)setView(v)}
})();
