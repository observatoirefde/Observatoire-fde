#!/usr/bin/env python3
"""Tests de scripts/refresh_parlement.py (agenda, textes, amendements et rapports, tous auteurs) sur des archives miniatures.
Lancés avant chaque collecte par le workflow « Actualiser le suivi législatif FDE ».
    python3 tests/parlement_test.py
"""
import json, sys, tempfile, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import refresh_parlement as P

NIL, JOUR = {'@xsi:nil': 'true'}, '2027-01-10'
P.MIN.update(loi=1, rap=1, amendements_sn=1, reunions=1)
P.R.MIN.update(dossiers=1, amendements_an=1)


def table(nom, lignes):
    cols = list(dict.fromkeys(k for l in lignes for k in l))
    return [f"COPY {nom} ({', '.join(cols)}) FROM stdin;"] + ['\t'.join(str(l.get(c, '\\N')) for c in cols) for l in lignes] + ['\\.']


def sql(chemin, tables, encodage):
    with zipfile.ZipFile(chemin, 'w') as z: z.writestr('base.sql', '\n'.join(x for n, l in tables.items() for x in table(n, l)).encode(encodage))


def archives_senat(d):
    sql(d / 'dosleg.zip', {
        'typloi': [dict(typloicod='1', typloiden='projet de loi'), dict(typloicod='2', typloiden='proposition de loi')], 'etaloi': [dict(etaloicod='1', etaloilib='en cours de discussion')],
        'typlec': [dict(typleccod='1', typleclib='Première lecture'), dict(typleccod='4', typleclib='Commission mixte paritaire')], 'denrap': [dict(coddenrap='I', libdenrap="Rapport d'information")],
        'org': [dict(orgcod='L', orgnom='commission des lois', orglibcou='Lois')], 'auteur': [dict(autcod='A1', prenom='Anne', nomuse='EXEMPLE')],
        'loi': [dict(loicod='1', signet='ppl26-001', typloicod='2', etaloicod='1', loitit="relative au vote des Français de l'étranger"), dict(loicod='2', signet='pjl26-002', typloicod='1', etaloicod='1', loitit='relatif au logement'),
                dict(loicod='3', signet='ppl26-003', typloicod='2', etaloicod='1', loitit='relative aux juges consulaires'), dict(loicod='4', signet='ppl10-004', typloicod='2', etaloicod='1', loitit='ancienne')],
        'lecture': [dict(lecidt=f'L{i}', loicod=str(i), typleccod='4' if i == 3 else '1') for i in range(1, 5)], 'lecass': [dict(lecassidt=f'K{i}', lecidt=f'L{i}', orgcod='L') for i in range(1, 5)],
        'texte': [dict(texcod=f'T{i}', lecassidt=f'K{i}', txtoritxtdat='2010-05-01' if i == 4 else f'2026-10-0{i}') for i in range(1, 5)], 'ecr': [dict(texcod='T1', autcod='A1', ecrnumtri='1', rapcod=''), dict(texcod='', rapcod='R1', autcod='A1', ecrnumtri='1')],
        'date_seance': [dict(lecidt='K1', date_s='2027-01-20 00:00:00', statut=''), dict(lecidt='K1', date_s='2027-01-21 00:00:00', statut='EVENT'), dict(lecidt='K2', date_s='2027-01-22 00:00:00', statut=''), dict(lecidt='K3', date_s='2027-01-23 00:00:00', statut=''), dict(lecidt='K2', date_s='2027-01-02 00:00:00', statut='')],
        'rap': [dict(rapcod='R1', raptil="L'enseignement français à l'étranger", rapsoustit='', date_depot='2026-07-01', typurl='I', rapurl='r26-1/r26-1.html', coddenrap='I', rapnum='1'), dict(rapcod='R2', raptil='La pêche côtière', rapsoustit='', date_depot='2026-07-01', typurl='I', rapurl='r26-2/r26-2.html', coddenrap='I', rapnum='2')],
        'raporg': [dict(rapcod='R1', orgcod='L')]}, 'utf-8')
    amd = dict(subid='7', sorid='\\N', irrid='\\N', txtid='50', nomentid='\\N', datdep='2026-11-02 10:00:00', dis='<p>Supprimer cet article.</p>', obj='<p>Pour les Fran&#231;ais de l&#8217;&#233;tranger.</p>')
    sql(d / 'ameli.zip', {
        'sor': [dict(id='A', lib='Adopté')], 'irr': [dict(id='1', lib='art 40', lilmin='article 40')], 'nat': [dict(id='1', lib='Projet de loi')], 'ses': [dict(id='68', lil='2026-2027')], 'sub': [dict(id='7', lib='Article 2(nouveau)')],
        'txt_ameli': [dict(id='50', natid='1', sesdepid='68', num='2', inl='relatif au logement', doslegsignet='pjl26-002', txttyp='S', lecid='1', datdep='2026-12-20 00:00:00', pubdellim='2027-01-18 12:00:00', libdelim='\\N'),
                      dict(id='51', natid='1', sesdepid='68', num='1', inl='relative au vote', doslegsignet='ppl26-001', txttyp='S', lecid='1', datdep='2026-12-20 00:00:00', pubdellim='2026-01-18 12:00:00', libdelim='\\N')],
        'grppol_ameli': [dict(entid='900', libcou='groupe Test')], 'com_ameli': [dict(entid='20', lib='SOCI', lil='commission des affaires sociales')], 'cab': [dict(entid='5', lil=' Gouvernement')], 'gvt': [dict(entid='6', nom='X')],
        'sen_ameli': [dict(entid='700', mat='1', nomuse='DUPONT-MARTIN', prenomuse='Luc')],
        'amd': [dict(amd, id='1', num='1', sorid='A'), dict(amd, id='2', num='2', nomentid='700'), dict(amd, id='3', num='COM-3', nomentid='900'), dict(amd, id='4', num='4', nomentid='20'), dict(amd, id='5', num='5', nomentid='5'), dict(amd, id='6', num='6', nomentid='4242'),
                dict(amd, id='7', num='7', obj='<p>Pour les tribunaux.</p>'), dict(amd, id='8', num='8', datdep='2015-01-01 10:00:00'),
                dict(amd, id='10', num='2', rev='1', sorid='A', nomentid='700'), dict(amd, id='11', num='9', rev='0'), dict(amd, id='12', num='9', rev='1', obj='<p>Pour les communes.</p>')],
        'amdsen': [dict(amdid='1', senid='700', rng='0', nomuse='EXEMPLE', prenomuse='Anne', grpid='900'), dict(amdid='1', senid='701', rng='1', nomuse='AUTRE', prenomuse='Paul', grpid='900')]}, 'cp1252')


def archives_an(d):
    def reunion(uid, debut, etat, point, genre='seance_type'): return {'reunion': {'@xsi:type': genre, 'uid': uid, 'timeStampDebut': debut, 'cycleDeVie': {'etat': etat}, 'ODJ': {'pointsODJ': {'pointODJ': point}}}}
    point = lambda ref, etat='Confirmé', objet='Discussion': {'uid': 'P' + str(ref), 'objet': objet, 'cycleDeVie': {'etat': etat}, 'dossiersLegislatifsRefs': {'dossierRef': ref} if ref else NIL}
    with zipfile.ZipFile(d / 'an-agenda.zip', 'w') as z:
        for i, r in enumerate([reunion('R1', '2027-01-19T15:00:00.000+01:00', 'Confirmé', [point('DLR5L17N1'), point('DLR5L17N2', 'Annulé')]), reunion('R2', '2027-01-20T09:30:00.000+01:00', 'Eventuel', point('DLR5L17N1', 'Eventuel')),
                               reunion('R3', '2027-01-21T15:00:00.000+01:00', 'Annulé', point('DLR5L17N2')), reunion('R4', '2026-12-01T15:00:00.000+01:00', 'Confirmé', point('DLR5L17N2')),
                               reunion('R5', '2027-01-22T10:00:00.000+01:00', 'Confirmé', point(None, objet="Audition sur l'enseignement français à l'étranger"), 'reunionCommission_type')]): z.writestr(f'json/reunion/R{i}.json', json.dumps(r))
    dossier = lambda uid, titre, proc: {'dossierParlementaire': {'uid': uid, 'titreDossier': {'titre': titre, 'titreChemin': uid.lower()}, 'procedureParlementaire': {'libelle': proc}, 'initiateur': {'acteurs': {'acteur': {'acteurRef': 'PA1'}}}, 'actesLegislatifs': {'acteLegislatif': {'dateActe': '2025-02-03T00:00:00+01:00'}}}}
    doc = lambda uid, code, titre, ref: {'document': {'uid': uid, 'titres': {'titrePrincipal': titre}, 'dossierRef': ref, 'classification': {'type': {'code': code}}, 'cycleDeVie': {'chrono': {'dateDepot': '2025-06-01T00:00:00+02:00'}}, 'notice': {'numNotice': '1500'}, 'auteurs': {'auteur': {'acteur': {'acteurRef': 'PA1'}}}, 'depotAmendements': NIL}}
    with zipfile.ZipFile(d / 'an-dossiers.zip', 'w') as z:
        for x in [dossier('DLR5L17N1', 'Simplification du droit', 'Projet de loi ordinaire'), dossier('DLR5L17N2', "Caisse des Français de l'étranger", 'Proposition de loi ordinaire'), dossier('DLR5L17N3', "Réseau d'enseignement français à l'étranger", "Mission d'information")]: z.writestr(f"json/dossierParlementaire/{x['dossierParlementaire']['uid']}.json", json.dumps(x))
        z.writestr('json/document/a.json', json.dumps(doc('RINFANR5L17B1500', 'RINF', "Rapport d'information sur les conventions fiscales", 'DLR5L17N1')))
        z.writestr('json/document/b.json', json.dumps(doc('PIONANR5L17B1501', 'PION', "Proposition sur les Français de l'étranger", 'DLR5L17N2')))
    amd = lambda uid, auteur, expose, dispositif='<p>Supprimer cet article.</p>': {'amendement': {'uid': uid, 'identification': {'numeroLong': uid[-1], 'prefixeOrganeExamen': 'AN'}, 'texteLegislatifRef': 'T', 'signataires': {'auteur': auteur, 'cosignataires': {'acteurRef': ['PA2', 'PA3']}, 'libelle': 'M. Hors Liste, M. Autre'},
        'pointeurFragmentTexte': {'division': {'titre': 'Article 2'}}, 'corps': {'contenuAuteur': {'dispositif': dispositif, 'exposeSommaire': expose}}, 'cycleDeVie': {'dateDepot': '2025-03-01', 'sort': 'Adopté', 'dateSort': '2025-03-02', 'etatDesTraitements': {'etat': {'libelle': 'Discuté'}, 'sousEtat': {'libelle': 'Adopté'}}}}}
    with zipfile.ZipFile(d / 'an-amendements.zip', 'w') as z:
        for i, x in enumerate([amd('AM1', {'acteurRef': 'PA1'}, "<p>Les Français établis hors de France sont exclus.</p>"), amd('AM2', {'acteurRef': 'PA999'}, '<p>Le réseau de l’AEFE.</p>'), amd('AM3', {'typeAuteur': 'Gouvernement', 'acteurRef': NIL}, '<p>Les Français de l’étranger.</p>'), amd('AM4', {'acteurRef': 'PA1'}, '<p>Les communes.</p>')]):
            z.writestr(f'json/DLR5L17N1/T/{i}.json', json.dumps(x))
    (d / 'deputes.csv').write_text('﻿identifiant,Prénom,Nom,Groupe politique (abrégé)\n1,Léa,Essai,TST\n', encoding='utf-8')


def lire(d, n): return json.loads((d / (n + '.json')).read_text(encoding='utf-8'))


with tempfile.TemporaryDirectory() as tmp:
    cache, sortie = Path(tmp) / 'cache', Path(tmp) / 'sortie'; cache.mkdir(); sortie.mkdir()
    archives_senat(cache); archives_an(cache); P.main(['--cache', str(cache)], JOUR, sortie)
    ag, tx, am, ra = (lire(sortie, n) for n in ('agenda', 'textes-fde', 'amendements-fde', 'rapports'))
    assert all(s['statut'] == 'ok' for f in (ag, tx, am, ra) for s in f['sources'].values()), ag['sources']
    A = {x['dossier'] or x['titre']: x for x in ag['agenda']}
    # agenda du Sénat : séances à venir, séance éventuelle, délai incohérent signalé et non publié, CMP sans délai
    vote = A['SN-ppl26-001']; assert [(d['date'], d['eventuel']) for d in vote['dates']] == [('2027-01-20', False), ('2027-01-21', True)]
    assert vote['delais'] == [] and '18/01/2026' in vote['note'] and vote['fde'].startswith('Le titre vise'), vote
    logement = A['SN-pjl26-002']; assert [d['date'] for d in logement['dates']] == ['2027-01-22'] and logement['delais'] == [dict(type='seance', limite='2027-01-18T12:00', origine='ameli')] and '6 amendements' in logement['fde'], logement
    assert A['SN-ppl26-003']['cmp'] and not A['SN-ppl26-003']['delais'] and not A['SN-ppl26-003']['fde']      # « juges consulaires » : hors sujet
    # agenda de l'Assemblée : réunion ou point annulé écarté, audition retenue par son objet
    simp = A['DLR5L17N1']; assert [(d['date'], d['heure'], d['eventuel']) for d in simp['dates']] == [('2027-01-19', '15:00', False), ('2027-01-20', '09:30', True)] and not simp['delais'] and simp['fde']
    assert 'DLR5L17N2' not in A and any('Audition' in k for k in A) and len(ag['agenda']) == 5
    # amendements : auteur exact dans tous les cas, jamais « Gouvernement » par défaut
    N = {x['id']: x for x in am['amendements']}
    assert {k: N[k]['auteur'] for k in N} == {'SN-1': 'Anne Exemple', 'SN-10': 'Luc Dupont-Martin', 'SN-3': 'Groupe Test', 'SN-4': 'Commission des affaires sociales', 'SN-5': 'Gouvernement', 'SN-6': '', 'AM1': 'Léa Essai', 'AM2': 'M. Hors Liste', 'AM3': 'Gouvernement'}, {k: N[k]['auteur'] for k in N}
    # amendement rectifié : seule la dernière version compte (n° 2), même si elle ne vise plus le sujet (n° 9)
    assert N['SN-10']['statut'] == 'Adopté' and 'SN-2' not in N and 'SN-11' not in N
    assert N['SN-1']['statut'] == 'Adopté' and N['SN-1']['cosignataires'] == 1 and N['SN-1']['ou'] == 'expose' and N['SN-1']['article'] == 'Article 2 (nouveau)' and N['SN-3']['lieu'] == 'Commission'
    assert N['SN-1']['url'] == 'https://www.senat.fr/amendements/2026-2027/2/Amdt_1.html' and N['SN-1']['h'] == N['AM1']['h'] and N['AM1']['groupe'] == 'TST'
    # textes : retenus par le titre ou par les amendements, quel que soit l'auteur
    X = {x['id']: x for x in tx['textes']}; assert set(X) == {'SN-ppl26-001', 'SN-pjl26-002', 'DLR5L17N1', 'DLR5L17N2'}, set(X)
    assert X['SN-ppl26-001']['auteur'] == 'Anne EXEMPLE' and X['SN-pjl26-002']['auteur'] == 'Gouvernement' and not X['SN-pjl26-002']['par_titre'] and X['SN-pjl26-002']['adoptes'] == 2 and X['DLR5L17N1']['amendements'] == 3
    # rapports : rapport du Sénat, rapport d'information de l'Assemblée, mission encore ouverte
    assert {x['id']: x['type'] for x in ra['rapports']} == {'senat:/rap/r26-1/r26-1.html': "Rapport d'information", 'an:RINFANR5L17B1500': "Rapport d'information", 'an:DLR5L17N3': 'Mission en cours'}, ra['rapports']
    # panne d'une chambre : ses données restent, l'autre est actualisée
    (cache / 'an-dossiers.zip').write_bytes(b'<html>Maintenance</html>'); P.main(['--cache', str(cache)], '2027-01-11', sortie); ap = lire(sortie, 'amendements-fde')
    assert ap['sources']['an']['statut'] == 'erreur' and ap['sources']['an']['derniere_verification'] == JOUR and ap['sources']['senat']['derniere_verification'] == '2027-01-11' and len(ap['amendements']) == len(am['amendements'])

# fichiers publiés : structure et cohérence
D = ROOT / 'data/legislatif'
if (D / 'agenda.json').exists():
    a, t, r, g = lire(D, 'amendements-fde')['amendements'], lire(D, 'textes-fde')['textes'], lire(D, 'rapports')['rapports'], lire(D, 'agenda')['agenda']
    for nom, l in (('amendements', a), ('textes', t), ('rapports', r), ('agenda', g)): assert len({x['id'] for x in l}) == len(l), 'doublon : ' + nom
    assert all(x['passage'] or x['id'] in P.lire('data/legislatif/reglages-parlement.json')['ajoutes'] for x in a) and all(x['url'].startswith('https://') for x in t)
    par = {}
    for x in a: par[x['dossier']] = par.get(x['dossier'], 0) + 1
    assert all(x['amendements'] == par.get(x['id'], 0) for x in t), 'nombre d\'amendements incohérent'
print('Tests des travaux du Parlement : tous réussis.')
