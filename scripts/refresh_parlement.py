#!/usr/bin/env python3
"""Agenda, textes, amendements et rapports du Parlement concernant les Français établis hors de France, tous auteurs confondus.

Sources (données ouvertes officielles, bibliothèque standard Python uniquement) :
- Sénat : base DOSLEG (dossiers, séances, rapports) et base Ameli (amendements, délais limites de dépôt) ;
- Assemblée nationale : agenda des réunions, dossiers législatifs et amendements de la XVIIe législature.
Écrit quatre fichiers, réécrits à chaque passage :
- data/legislatif/agenda.json           textes inscrits à l'ordre du jour, dates et délais de dépôt des amendements ;
- data/legislatif/textes-fde.json       textes dont le titre ou les amendements visent les Français de l'étranger ;
- data/legislatif/amendements-fde.json  ces amendements, avec leur dispositif, pour la recherche de précédents ;
- data/legislatif/rapports.json         rapports parlementaires et missions d'information.
Réglages : data/legislatif/reglages-parlement.json. Délais relevés par l'éditeur : data/legislatif/delais.json.
Chaque chambre est isolée : si sa collecte échoue, ses données précédentes restent publiées et l'échec est noté dans « sources ».
    python3 scripts/refresh_parlement.py [--cache dossier] [--chambre an|senat]
"""
import argparse, collections, csv, datetime as dt, hashlib, io, json, re, sys, tempfile, unicodedata, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import refresh_amendements as R
from refresh_amendements import NUL, SANS_SORT, copy_rows, fetch, nil, statut_an, statut_sn, text

AN = 'https://data.assemblee-nationale.fr/static/openData/repository/17/'
R.SOURCES.update({'an-agenda.zip': AN + 'vp/reunions/Agenda.json.zip', 'dosleg.zip': 'https://data.senat.fr/data/dosleg/dosleg.zip',
                  'deputes.csv': AN + 'amo/deputes_actifs_csv_opendata/liste_deputes_libre_office.csv'})
SORTIES = {'agenda': 'agenda', 'textes': 'textes-fde', 'amendements': 'amendements-fde', 'rapports': 'rapports'}
NOTES = {'agenda': 'Délais relevés à la main : delais.json.', 'textes': 'Réglages : reglages-parlement.json.', 'amendements': 'Réglages : reglages-parlement.json.', 'rapports': 'Réglages : reglages-parlement.json.'}
NOMS = {'an': 'Assemblée nationale', 'senat': 'Sénat'}
CH = {'an': 'AN', 'senat': 'SN'}
MAX_DISPOSITIF = 1200
MIN = {'loi': 5000, 'rap': 10000, 'amendements_sn': 100000, 'reunions': 500}   # en dessous, la source est jugée tronquée (abaissé par les tests)
DEBUT_LEGISLATURE = '2024-07-08'


def lire(nom, defaut=None):
    f = ROOT / nom
    if not f.exists() and defaut is not None: return defaut
    return json.loads(f.read_text(encoding='utf-8'))


def norm(s):
    """Même normalisation que les collecteurs JavaScript : minuscules, sans accents, apostrophe droite."""
    s = re.sub('[’ʼ`]', "'", str(s or '').lower())
    return ' '.join(''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn').split())


class Selection:
    """Reconnaît les titres et les passages visant les Français de l'étranger et classe par thème (réglages partagés avec le reste du site)."""
    def __init__(self):
        r, q, c = lire('data/legislatif/reglages-parlement.json'), lire('data/questions/reglages.json'), lire('data/institutionnel/config.json')
        self.reglages, self.depuis = r, r['depuis']
        self.corps = [re.compile(m) for m in q['motifs_forts']]
        self.titres = re.compile('|'.join(q['motifs_forts'] + r['motifs_titres']))
        self.rapports = re.compile('|'.join(q['motifs_forts'] + r['motifs_titres'] + r['motifs_rapports']))
        self.exclus = re.compile('|'.join(r['exclusions']))
        self.themes_ = {t: re.compile('|'.join(m)) for t, m in c['themes'].items()}

    def titre(self, t): return bool(self.titres.search(self.exclus.sub(' ', norm(t))))
    def rapport(self, t): return bool(self.rapports.search(self.exclus.sub(' ', norm(t))))
    def themes(self, t):
        t = norm(t); return [n for n, m in self.themes_.items() if m.search(t)] or ['Autres']

    def passage(self, t):
        """Premier passage reconnu, rendu avec les mots qui l'entourent ; chaîne vide si rien n'est reconnu."""
        n = norm(t); trouves = [m for m in (r.search(n) for r in self.corps) if m]
        if not trouves: return ''
        m = min(trouves, key=lambda m: m.start()); mots = t.split(); rang = n[:m.start()].count(' ')
        a, z = max(0, rang - 12), min(len(mots), rang + len(m[0].split()) + 12)
        return ('… ' if a else '') + ' '.join(mots[a:z]) + (' …' if z < len(mots) else '')


def empreinte(dispositif):
    """Deux amendements au dispositif identique (ponctuation et accents mis à part) ont la même empreinte."""
    t = re.sub(r'[^a-z0-9]+', ' ', norm(dispositif)).strip()
    return hashlib.sha1(t.encode()).hexdigest()[:12] if t else ''


def fiche_amendement(sel, dispositif, expose, **champs):
    """Fiche d'un amendement visant les Français de l'étranger, ou None."""
    if champs['id'] in sel.reglages['ecartes']: return None
    dis, obj = text(dispositif), text(expose)
    ou, passage = 'dispositif', sel.passage(dis)
    if not passage: ou, passage = 'expose', sel.passage(obj)
    if not passage and champs['id'] not in sel.reglages['ajoutes']: return None
    return dict(champs, objet=text(expose, 300), dispositif=text(dispositif, MAX_DISPOSITIF), ou=ou, passage=passage,
                themes=sel.themes(passage + ' ' + obj[:600]), h=empreinte(dis))


def recenser(sel, textes, amendements):
    """Textes retenus par leur titre ou par les amendements qui y visent les Français de l'étranger ; l'auteur n'entre pas en compte."""
    par = collections.defaultdict(list)
    for a in amendements: par[a['dossier']].append(a)
    out = []
    for t in textes:
        am, titre = par.get(t['id'], []), sel.titre(t['titre'])
        if t['id'] in sel.reglages['ecartes'] or not (titre or am or t['id'] in sel.reglages['ajoutes']): continue
        auteurs = collections.Counter(a['auteur'] for a in am)
        out.append(dict(t, par_titre=titre or t['id'] in sel.reglages['ajoutes'], amendements=len(am), adoptes=sum(a['statut'] == 'Adopté' for a in am),
                        auteurs_amendements=[n for n, _ in auteurs.most_common(5)], themes=sel.themes(t['titre'] + ' ' + ' '.join(a['passage'] for a in am[:40]) if am else t['titre'])))
    return out


# ---------------------------------------------------------------- Sénat
def dosleg(path):
    """Tables utiles de la base DOSLEG (UTF-8, champs complétés par des espaces)."""
    utiles = {'loi', 'lecture', 'lecass', 'date_seance', 'typloi', 'etaloi', 'typlec', 'org', 'rap', 'denrap', 'ecr', 'auteur', 'texte', 'loithe', 'the', 'raporg', 'lecassrap'}
    T, cur, cols = collections.defaultdict(list), None, []
    with zipfile.ZipFile(path) as z, io.TextIOWrapper(z.open(next(n for n in z.namelist() if n.endswith('.sql'))), encoding='utf-8', errors='replace') as f:
        for l in f:
            if l.startswith('COPY '):
                m = re.match(r'COPY (\w+) \((.*)\) FROM', l); cur = m[1] if m and m[1] in utiles else None
                if cur: cols = [c.strip(' "') for c in m[2].split(',')]
            elif cur:
                if l.startswith('\\.'): cur = None
                else: T[cur].append(dict(zip(cols, ('' if v == NUL else ' '.join(text(v).split()) if '<' in v or '\\' in v else v.strip() for v in l.rstrip('\n').split('\t')))))
    if len(T['loi']) < MIN['loi'] or len(T['rap']) < MIN['rap']: raise RuntimeError(f"base DOSLEG incomplète ({len(T['loi'])} dossiers, {len(T['rap'])} rapports)")
    return T


LECTURE_AMELI = {'1': '1', '2': '2', '3': '5', '4': '3', '5': '4', '7': '6'}   # lecture DOSLEG -> lecture Ameli


def delai_ameli(textes, signet, lecture, premiere):
    """Délai de dépôt en séance publié par la base Ameli pour la lecture à venir. Une date antérieure au dépôt du texte est une erreur de saisie : elle est signalée, jamais corrigée."""
    t = [x for x in textes if x['doslegsignet'] == signet and x['txttyp'] == 'S' and x['lecid'] == LECTURE_AMELI.get(lecture)]
    if not t: return None, ''
    t = max(t, key=lambda x: x['datdep'])
    d = t['pubdellim']
    if d == NUL: return None, t['libdelim'] if t['libdelim'] != NUL else ''
    if not t['datdep'][:10] <= d[:10] <= premiere:
        return None, f"La base du Sénat indique le {d[8:10]}/{d[5:7]}/{d[:4]}, date incompatible avec le calendrier du texte."
    return dict(type='seance', limite=d[:16].replace(' ', 'T'), origine='ameli'), ''


def agenda_senat(T, ameli, edito, fde, jour):
    loi, lec, la = {r['loicod']: r for r in T['loi']}, {r['lecidt']: r for r in T['lecture']}, {r['lecassidt']: r for r in T['lecass']}
    typ, tlec, org = {r['typloicod']: r['typloiden'] for r in T['typloi']}, {r['typleccod']: r['typleclib'] for r in T['typlec']}, {r['orgcod']: r for r in T['org']}
    par = collections.defaultdict(list)
    for d in T['date_seance']:
        if d['date_s'][:10] >= jour and d['lecidt'] in la: par[d['lecidt']].append(d)
    out = []
    for k, ds in par.items():
        a = la[k]; l = lec[a['lecidt']]; x = loi[l['loicod']]
        dates = sorted({d['date_s'][:10]: dict(date=d['date_s'][:10], eventuel=d['statut'] == 'EVENT', lieu='Séance publique') for d in ds}.values(), key=lambda d: d['date'])
        nature = typ.get(x['typloicod'], ''); cmp_ = l['typleccod'] == '4'
        # les conclusions d'une commission mixte paritaire ne s'amendent qu'avec l'accord du Gouvernement (article 45 de la Constitution) : aucun délai n'est cherché
        delai, note = (None, '') if cmp_ else delai_ameli(ameli, x['signet'], l['typleccod'], dates[0]['date'])
        e = (edito.get(x['signet']) or {})
        delais = [dict(type=c, limite=e[c], origine='odj', releve_le=e['releve_le']) for c in ('commission', 'seance') if e.get(c) and e.get('lecture', l['typleccod']) == l['typleccod']]
        if delai: delais = [d for d in delais if d['type'] != 'seance'] + [delai]      # la donnée ouverte, plus récente, prime sur le relevé manuel
        if any(d['type'] == 'seance' for d in delais): note = ''
        cle = 'SN-' + x['signet']
        out.append(dict(id=cle + '-' + k, ch='SN', dossier=cle, titre=(nature + ' ' + x['loitit']).strip()[:1].upper() + (nature + ' ' + x['loitit']).strip()[1:], nature=nature,
                        lecture=tlec.get(l['typleccod'], ''), cmp=cmp_, commission='' if cmp_ else org.get(a['orgcod'], {}).get('orglibcou', ''), dates=dates, delais=delais, note=note,
                        fde=fde(cle, x['loitit']), url=f"https://www.senat.fr/dossier-legislatif/{x['signet']}.html"))
    return out


def rapports_senat(T, sel, jour):
    den, aut = {r['coddenrap']: r['libdenrap'] for r in T['denrap']}, {r['autcod']: r for r in T['auteur']}
    org = {r['orgcod']: r for r in T['org']}
    sign, com, ses = collections.defaultdict(list), collections.defaultdict(list), {}
    for e in sorted(T['ecr'], key=lambda e: int(e['ecrnumtri'] or 0)):
        a = aut.get(e['autcod'])
        if e['rapcod'] and a: sign[e['rapcod']].append((a['prenom'] + ' ' + a['nomuse']).strip())
    for o in T['raporg']: com[o['rapcod']].append(org.get(o['orgcod'], {}).get('orgnom', ''))
    out = []
    for r in T['rap']:
        titre = r['raptil'] or r['raptitcou']; date = r['date_depot'][:10]
        if not (sel.depuis_rapports <= date <= jour) or r['typurl'] != 'I' or not r['rapurl'] or not (titre and sel.rapport(titre + ' ' + r['rapsoustit'])): continue
        genre = den.get(r['coddenrap'], 'Rapport'); url = 'https://www.senat.fr/rap/' + r['rapurl']; budget = bool(re.match(r'.*-\d', r['rapurl'].split('/')[0][3:]))
        ident = 'senat:/rap/' + r['rapurl']
        if ident in sel.reglages['ecartes']: continue
        an = int(date[:4]) + (1 if date[5:7] >= '09' else 0)
        genre = {'Avis': 'Avis budgétaire' if 'action exterieure' in norm(titre) else 'Avis', 'Rapport général': 'Rapport spécial (budget)'}.get(genre, genre)
        if genre in ('Avis budgétaire', 'Rapport spécial (budget)') and budget: titre = f'Budget {an} : {titre}'
        elif genre == 'Rapport' and norm(titre).startswith("action exterieure de l'etat"): genre, titre = 'Rapport spécial (budget)', f'Exécution du budget {int(date[:4]) - 1} : {titre}'
        out.append(dict(id=ident, ch='SN', institution='Sénat', type=genre, titre=titre[:1].upper() + titre[1:], date=date, annee=date[:4], numero=r['rapnum'],
                        auteurs=list(dict.fromkeys(sign[r['rapcod']]))[:6], commission=next((c for c in com[r['rapcod']] if c), ''), themes=sel.themes(titre), source=url, origine='Base DOSLEG du Sénat'))
    return out


def senat(get, sel, edito, jour):
    T = dosleg(get('dosleg.zip'))
    petites = collections.defaultdict(list)
    ameli = get('ameli.zip')
    for t, r in copy_rows(ameli, {'amdsen', 'sor', 'irr', 'txt_ameli', 'ses', 'sub', 'nat', 'grppol_ameli', 'com_ameli', 'sen_ameli', 'cab', 'gvt'}): petites[t].append(r)
    idx = lambda t, k='id': {r[k]: r for r in petites[t]}
    premier = {r['amdid']: r for r in petites['amdsen'] if r['rng'] == '0'}
    sor = {k: r['lib'].strip() for k, r in idx('sor').items()}
    irr = {k: (r['lilmin'] if r['lilmin'] != NUL else r['lib']).strip() for k, r in idx('irr').items()}
    nat, ses, sub, txt = idx('nat'), idx('ses'), idx('sub'), idx('txt_ameli')
    grp, com, sen = idx('grppol_ameli', 'entid'), idx('com_ameli', 'entid'), idx('sen_ameli', 'entid')
    gouv = {**idx('cab', 'entid'), **idx('gvt', 'entid')}
    nsig = collections.Counter(r['amdid'] for r in petites['amdsen'])
    vite = re.compile(r'tranger|ors de (F|f)rance|(C|c)onsul|(A|a)(E|e)(F|f)(E|e)|xpatri|issement|ertificat|olonta|ission la')   # pré-filtre sur le texte brut, avant le nettoyage du HTML
    amds, total, version = {}, 0, {}
    for _, d in copy_rows(ameli, {'amd'}):
        total += 1
        # un amendement rectifié occupe une ligne par version, sous le même numéro : seule la dernière porte les signataires et le sort
        cle, rev = (d['txtid'], d['num'].strip()), int(d['rev']) if d.get('rev', NUL) != NUL else 0
        if rev < version.get(cle, 0): continue
        version[cle] = rev; amds.pop(cle, None)
        if d['datdep'][:10] < sel.depuis: continue
        dis, obj = (d['dis'] if d['dis'] != NUL else ''), (d['obj'] if d['obj'] != NUL else '')
        if not (vite.search(dis) or vite.search(obj)): continue
        tx, p = txt.get(d['txtid'], {}), premier.get(d['id'])
        num, session = d['num'].strip(), ses.get(tx.get('sesdepid'), {}).get('lil', '').strip()
        commission = num.startswith('COM-'); signet = tx.get('doslegsignet', NUL)
        statut, detail = statut_sn(d, sor, irr)
        if p: auteur, groupe = f"{p['prenomuse'].strip()} {R.nom_propre(p['nomuse'].strip())}", grp.get(p['grpid'], {}).get('libcou', '').strip()
        else:                                                        # sans liste de signataires, « nomentid » désigne l'auteur : sénateur, groupe, commission ou Gouvernement
            e, groupe = d['nomentid'], ''
            if e in sen: auteur = f"{sen[e]['prenomuse'].strip()} {R.nom_propre(sen[e]['nomuse'].strip())}"
            elif e in grp: auteur = grp[e]['libcou'].strip()
            elif e in com: auteur = com[e]['lil'].strip()
            elif e in gouv: auteur = 'Gouvernement'
            else: auteur = ''
            auteur = auteur[:1].upper() + auteur[1:]
        titre = (nat.get(tx.get('natid'), {}).get('lib', '').strip() + ' ' + text(tx.get('inl'))).strip() or 'Texte n° ' + tx.get('num', '?')
        a = fiche_amendement(sel, dis, obj, id='SN-' + d['id'], ch='SN', num=num, auteur=auteur, groupe=groupe if groupe != NUL else '', date=d['datdep'][:10],
                             texte=titre[:1].upper() + titre[1:], dossier='SN-' + signet if signet != NUL else '', article=re.sub(r'(?<=\w)\(', ' (', sub.get(d['subid'], {}).get('lib', '').strip().replace(NUL, '')),
                             lieu='Commission' if commission else 'Séance publique', statut=statut, detail=detail, cosignataires=max(nsig[d['id']] - 1, 0),
                             url=f"https://www.senat.fr/amendements/{'commissions/' if commission else ''}{session}/{tx.get('num', '')}/Amdt_{num}.html" if session and tx.get('num') else '')
        if a: amds[cle] = a
    amds = list(amds.values())
    if total < MIN['amendements_sn']: raise RuntimeError(f'base Ameli incomplète ({total} amendements)')
    typ, etat = {r['typloicod']: r['typloiden'] for r in T['typloi']}, {r['etaloicod']: r['etaloilib'] for r in T['etaloi']}
    lecture, depot, auteurs, aut = {r['lecidt']: r['loicod'] for r in T['lecture']}, {}, collections.defaultdict(list), {r['autcod']: r for r in T['auteur']}
    la = {r['lecassidt']: lecture.get(r['lecidt']) for r in T['lecass']}
    ecr = collections.defaultdict(list)
    for e in T['ecr']:
        if e['texcod']: ecr[e['texcod']].append(e)
    for t in T['texte']:                                             # premier texte du dossier : date de dépôt et signataires
        k, j = la.get(t['lecassidt']), t['txtoritxtdat'][:10]
        if k and j and (k not in depot or j < depot[k][0]): depot[k] = (j, t['texcod'])
    textes, amendes = [], {a['dossier'] for a in amds}
    for l in T['loi']:
        j, tex = depot.get(l['loicod'], ('', ''))
        if not l['signet'] or not j or (j < sel.depuis and 'SN-' + l['signet'] not in amendes): continue   # texte ancien gardé s'il a été amendé pendant la période
        nature = typ.get(l['typloicod'], ''); noms = [(aut[e['autcod']]['prenom'] + ' ' + aut[e['autcod']]['nomuse']).strip() for e in sorted(ecr[tex], key=lambda e: int(e['ecrnumtri'] or 0)) if e['autcod'] in aut]
        titre = (nature + ' ' + l['loitit']).strip()
        textes.append(dict(id='SN-' + l['signet'], ch='SN', nature=nature, titre=titre[:1].upper() + titre[1:], auteur='Gouvernement' if nature.startswith('projet') else (noms or [''])[0], cosignataires=max(len(noms) - 1, 0),
                           depot=j, etat=etat.get(l['etaloicod'], ''), url=f"https://www.senat.fr/dossier-legislatif/{l['signet']}.html"))
    retenus = recenser(sel, textes, amds); connus = {t['id']: t for t in retenus}
    fde = lambda cle, titre: raison(sel, connus.get(cle), titre)
    return dict(agenda=agenda_senat(T, petites['txt_ameli'], edito, fde, jour), textes=retenus, amendements=amds, rapports=rapports_senat(T, sel, jour))


def raison(sel, t, titre):
    """Pourquoi un texte de l'agenda est signalé comme concernant les Français de l'étranger ; chaîne vide sinon."""
    if sel.titre(titre): return "Le titre vise les Français de l'étranger."
    n = t['amendements'] if t else 0
    return f"{n} amendement{'s' if n > 1 else ''} visant les Français de l'étranger déjà déposé{'s' if n > 1 else ''} sur ce texte." if n else ''


# ---------------------------------------------------------------- Assemblée nationale
liste = lambda v: v if isinstance(v, list) else [] if v is None or v == '' or isinstance(v, dict) and '@xsi:nil' in v else [v]   # un élément unique n'est pas une liste dans les fichiers de l'Assemblée


def json_zip(path, filtre):
    with zipfile.ZipFile(path) as z:
        for n in z.namelist():
            if n.endswith('.json') and filtre(n): yield n, z.read(n)


def agenda_an(path, dossiers, sel, fde, jour):
    par, total = {}, 0
    for _, brut in json_zip(path, lambda n: True):
        total += 1; r = json.loads(brut)['reunion']; debut = r.get('timeStampDebut') or ''
        if not isinstance(debut, str) or debut[:10] < jour or (r.get('cycleDeVie') or {}).get('etat') in ('Annulé', 'Supprimé'): continue
        seance = r.get('@xsi:type') == 'seance_type'
        if not seance and r.get('@xsi:type') != 'reunionCommission_type': continue
        for p in liste(((r.get('ODJ') or {}).get('pointsODJ') or {}).get('pointODJ')):
            etat = (p.get('cycleDeVie') or {}).get('etat'); objet = text(p.get('objet') if isinstance(p.get('objet'), str) else '')
            if etat in ('Annulé', 'Supprimé'): continue
            refs = [x for x in liste((p.get('dossiersLegislatifsRefs') or {}).get('dossierRef')) if isinstance(x, str) and x in dossiers]
            for ref in refs or ([None] if sel.rapport(objet) else []):
                d = dossiers.get(ref, {}); cle = ref or p.get('uid') or r['uid']; titre = d.get('titre') or objet
                x = par.setdefault(cle, dict(id='AN-' + cle, ch='AN', dossier=ref or '', titre=titre, nature=d.get('nature', '') if ref else 'Réunion', lecture='', cmp=False, commission='', dates=[], delais=d.get('delais', []), note='',
                                             fde=fde(ref, titre + ' ' + objet), url=d.get('url') or 'https://www.assemblee-nationale.fr/dyn/agendas'))
                heure = debut[11:16]
                j = dict(date=debut[:10], eventuel=etat == 'Eventuel', lieu='Séance publique' if seance else 'Commission', **({'heure': heure} if heure and heure != '00:00' else {}))
                if objet and objet != titre: j['objet'] = objet[:220]
                if j not in x['dates']: x['dates'].append(j)
    if total < MIN['reunions']: raise RuntimeError(f"agenda de l'Assemblée incomplet ({total} réunions)")
    for x in par.values(): x['dates'].sort(key=lambda d: (d['date'], d.get('heure', '')))
    return list(par.values())


def depots(d):
    """Dates des actes d'un dossier, à tous les niveaux."""
    if isinstance(d, dict):
        if isinstance(d.get('dateActe'), str): yield d['dateActe'][:10]
        for v in d.values(): yield from depots(v)
    elif isinstance(d, list):
        for v in d: yield from depots(v)


def assemblee(get, sel, jour):
    agenda_zip, dos_zip, amd_zip = get('an-agenda.zip'), get('an-dossiers.zip'), get('an-amendements.zip')
    with open(get('deputes.csv'), encoding='utf-8-sig') as f:
        dep = {'PA' + r['identifiant']: (r['Prénom'] + ' ' + r['Nom'], r.get('Groupe politique (abrégé)') or '') for r in csv.DictReader(f)}
    dossiers, docs = {}, []
    for n, brut in json_zip(dos_zip, lambda n: '/dossierParlementaire/' in n or '/document/' in n):
        if '/document/' in n: docs.append(json.loads(brut)['document']); continue
        d = json.loads(brut)['dossierParlementaire']; proc = (d.get('procedureParlementaire') or {}).get('libelle') or ''; chemin = d['titreDossier'].get('titreChemin')
        init = d.get('initiateur') or {}; refs = [a.get('acteurRef') for a in liste((init.get('acteurs') or {}).get('acteur'))]; dates = sorted(depots(d.get('actesLegislatifs')))
        dossiers[d['uid']] = dict(titre=d['titreDossier']['titre'], nature=proc, url='https://www.assemblee-nationale.fr/dyn/17/dossiers/' + chemin if isinstance(chemin, str) else '', refs=refs, depot=dates[0] if dates else '', dernier=max([x for x in dates if x <= jour], default=''))
    if len(dossiers) < R.MIN['dossiers']: raise RuntimeError(f"dossiers de l'Assemblée incomplets ({len(dossiers)})")
    for doc in docs:                                                # délais publiés avec les documents, quand le champ est renseigné
        s = ((doc.get('depotAmendements') or {}).get('amendementsSeance') or {}).get('dateLimiteDepot'); ref = doc.get('dossierRef')
        if isinstance(s, str) and s[:10] >= jour and ref in dossiers: dossiers[ref]['delais'] = [dict(type='seance', limite=s[:16], origine='an')]
    vite = re.compile(rb'tranger|ors de (F|f)rance|(C|c)onsul|(A|a)(E|e)(F|f)(E|e)|xpatri|issement|ertificat|olonta|ission la')
    amds, total = [], 0
    for n, brut in json_zip(amd_zip, lambda n: True):
        total += 1
        if not vite.search(brut): continue
        a = json.loads(brut)['amendement']; cv, s = a['cycleDeVie'], a['signataires']
        depot = '' if nil(cv.get('dateDepot')) else cv['dateDepot'][:10]
        if depot < DEBUT_LEGISLATURE: continue
        corps = (a.get('corps') or {}).get('contenuAuteur') or {}; auteur = s.get('auteur') or {}; ref = auteur.get('acteurRef')
        if auteur.get('typeAuteur') == 'Gouvernement': nom = ('Gouvernement', '')
        else: nom = dep.get(ref) if isinstance(ref, str) else None
        if not nom: nom = (re.split(r',| et ', text(s.get('libelle') if isinstance(s.get('libelle'), str) else ''))[0].strip() or 'Auteur non identifié', '')
        refs = liste((s.get('cosignataires') or {}).get('acteurRef')); dossier = n.split('/')[1]; div = (a.get('pointeurFragmentTexte') or {}).get('division') or {}
        statut, detail = statut_an(cv); chaine = lambda v: v if isinstance(v, str) else ''
        f = fiche_amendement(sel, chaine(corps.get('dispositif')), chaine(corps.get('exposeSommaire')), id=a['uid'], ch='AN', num=a['identification']['numeroLong'], auteur=nom[0], groupe=nom[1], date=depot,
                             texte=dossiers.get(dossier, {}).get('titre') or 'Texte ' + a['texteLegislatifRef'], dossier=dossier, article=chaine(div.get('titre')),
                             lieu='Séance publique' if a['identification'].get('prefixeOrganeExamen') == 'AN' else 'Commission', statut=statut, detail=detail, cosignataires=len(refs),
                             url='https://www.assemblee-nationale.fr/dyn/17/amendements/' + a['uid'])
        if f: amds.append(f)
    if total < R.MIN['amendements_an']: raise RuntimeError(f"archive des amendements de l'Assemblée incomplète ({total})")
    TEXTE = re.compile('projet|proposition|resolution|traite|finance')
    textes = [dict(id=k, ch='AN', nature=d['nature'], titre=d['titre'], auteur='Gouvernement' if norm(d['nature']).startswith('projet') else (dep.get(d['refs'][0], ('',))[0] if d['refs'] else ''), cosignataires=0,
                   depot=d['depot'], etat=f"Dernier acte enregistré le {d['dernier'][8:10]}/{d['dernier'][5:7]}/{d['dernier'][:4]}" if d['dernier'] else '', url=d['url'])
              for k, d in dossiers.items() if d['depot'] >= DEBUT_LEGISLATURE and TEXTE.search(norm(d['nature']))]
    retenus = recenser(sel, textes, amds); connus = {t['id']: t for t in retenus}
    rapports, couverts = [], set()
    for doc in docs:
        code = ((doc.get('classification') or {}).get('type') or {}).get('code'); titre = (doc.get('titres') or {}).get('titrePrincipal') or ''; d = dossiers.get(doc.get('dossierRef'), {})
        ch = (doc.get('cycleDeVie') or {}).get('chrono') or {}; date = next((ch[k][:10] for k in ('dateDepot', 'datePublication', 'dateCreation') if isinstance(ch.get(k), str)), '')
        if code not in ('RAPP', 'RINF', 'AVIS') or not str(doc.get('uid', ''))[4:6] == 'AN' or not (DEBUT_LEGISLATURE <= date <= jour) or not (sel.rapport(titre) or sel.rapport(d.get('titre', ''))): continue
        couverts.add(doc.get('dossierRef')); ident = 'an:' + doc['uid']
        if ident in sel.reglages['ecartes'] or not d.get('url'): continue
        noms = [dep[x][0] for x in (((a.get('acteur') or {}).get('acteurRef')) for a in liste((doc.get('auteurs') or {}).get('auteur'))) if x in dep]
        rapports.append(dict(id=ident, ch='AN', institution='Assemblée nationale', type={'RAPP': 'Rapport', 'RINF': "Rapport d'information", 'AVIS': 'Avis'}[code], titre=text(titre)[:1].upper() + text(titre)[1:], date=date, annee=date[:4],
                             numero=str((doc.get('notice') or {}).get('numNotice') or ''), auteurs=noms[:6], commission='', themes=sel.themes(titre), source=d['url'], origine="Dossiers législatifs de l'Assemblée nationale"))
    for k, d in dossiers.items():                                     # missions ouvertes, sans rapport déposé
        if re.search("mission d'information|commission d'enquete", norm(d['nature'])) and k not in couverts and d['depot'] >= DEBUT_LEGISLATURE and d['url'] and sel.rapport(d['titre']):
            rapports.append(dict(id='an:' + k, ch='AN', institution='Assemblée nationale', type='Mission en cours', titre=d['titre'], date=d['depot'], annee=d['depot'][:4], numero='', auteurs=[], commission='', themes=sel.themes(d['titre']), source=d['url'], origine="Dossiers législatifs de l'Assemblée nationale"))
    fde = lambda cle, titre: raison(sel, connus.get(cle), titre)
    return dict(agenda=agenda_an(agenda_zip, dossiers, sel, fde, jour), textes=retenus, amendements=amds, rapports=rapports)


# ---------------------------------------------------------------- Écriture
TRI = {'agenda': (lambda x: (x['dates'][0]['date'], x['titre']), False), 'textes': (lambda x: (x['depot'], x['id']), True), 'amendements': (lambda x: (x['date'], x['id']), True), 'rapports': (lambda x: (x['date'], x['id']), True)}


def fusionner(precedent, cle, ch, neufs, jour, erreur=''):
    """Données d'une chambre après un passage : nouvelles si la collecte a réussi, précédentes sinon."""
    sources = dict(precedent.get('sources', {})); anciens = [x for x in precedent.get(cle, []) if x['ch'] == CH[ch]]
    if erreur:
        sources[ch] = dict(sources.get(ch, {}), statut='erreur', erreur=erreur, en_panne_depuis=sources.get(ch, {}).get('en_panne_depuis', jour)); neufs = anciens
    else: sources[ch] = dict(statut='ok', derniere_verification=jour, total=len(neufs))
    return dict(precedent, sources=sources, **{cle: [x for x in precedent.get(cle, []) if x['ch'] != CH[ch]] + neufs})


def ecrire(cle, contenu, dossier):
    f = dossier / (SORTIES[cle] + '.json'); ordre, inverse = TRI[cle]; lignes = sorted(contenu.get(cle, []), key=ordre, reverse=inverse)
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    tete = dump({'note': 'Produit par scripts/refresh_parlement.py (workflow « Actualiser le suivi législatif FDE »). Ne pas modifier à la main. ' + NOTES[cle], 'depuis': contenu['depuis'], 'sources': contenu['sources']})[:-1]
    tmp = f.with_suffix('.tmp'); tmp.write_text(tete + f',"{cle}":[\n' + ',\n'.join(map(dump, lignes)) + '\n]}\n', encoding='utf-8'); tmp.replace(f)


def main(argv=None, jour=None, dossier=None):
    p = argparse.ArgumentParser(); p.add_argument('--cache', type=Path, help='dossier partagé avec refresh_amendements.py : une archive absente y est téléchargée'); p.add_argument('--chambre', choices=list(NOMS))
    args = p.parse_args(argv); jour = jour or dt.date.today().isoformat(); dossier = dossier or ROOT / 'data/legislatif'
    sel = Selection(); sel.depuis_rapports = '2012-10-01'
    edito = lire('data/legislatif/delais.json', {'textes': {}}); edito = {k: dict(v, releve_le=v.get('releve_le', edito.get('releve_le', ''))) for k, v in edito['textes'].items()}
    contenus = {k: json.loads((dossier / (n + '.json')).read_text(encoding='utf-8')) if (dossier / (n + '.json')).exists() else {} for k, n in SORTIES.items()}
    with tempfile.TemporaryDirectory() as tmp:
        get = lambda nom: fetch(nom, args.cache, tmp)
        for ch, collecte in (('senat', lambda: senat(get, sel, edito, jour)), ('an', lambda: assemblee(get, sel, jour))):
            if args.chambre and args.chambre != ch: continue
            erreur, r = '', {k: [] for k in SORTIES}
            try: r = collecte()
            except Exception as e: erreur = str(e) or type(e).__name__; print(f'{NOMS[ch]} : échec ({erreur}) ; données précédentes conservées')
            # chute anormale d'un fichier : aucun fichier de la chambre n'est remplacé, pour que textes et amendements restent cohérents
            for k in ('textes', 'amendements', 'rapports'):
                avant = sum(x['ch'] == CH[ch] for x in contenus[k].get(k, []))
                if not erreur and avant > 30 and len(r[k]) < avant * .7: erreur = f'{k} : {len(r[k])} éléments contre {avant} au passage précédent, données non remplacées'; print(f'{NOMS[ch]} : {erreur}')
            for k in SORTIES: contenus[k] = fusionner(contenus[k], k, ch, r[k], jour, erreur)
            if not erreur: print(f'{NOMS[ch]} : ' + ', '.join(f'{len(v)} {k}' for k, v in r.items()))
    for k in SORTIES: ecrire(k, dict(contenus[k], depuis=DEBUT_LEGISLATURE if k == 'agenda' else sel.depuis), dossier)


if __name__ == '__main__':
    main()
