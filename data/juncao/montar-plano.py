# Monta data/juncao/plano.json e data/juncao/fotos/ a partir da entrega da FARLO-209 e dos nomes da FARLO-213 (FARLO-227).
# Uso: python data/juncao/montar-plano.py <pasta com catalogo-fotos.csv, resumo-por-produto.csv e fotos/ do zip> <pasta crop da Frieren>
# A pasta crop (PNG 1100x512 de cada JPG) só é usada para as fotos dos 11 pares que o CSV tinha descartado.
import csv, json, os, re, sys, shutil, unicodedata, collections
from PIL import Image

ENT, CROP = sys.argv[1], sys.argv[2]
AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.join(AQUI, '..', '..')
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()).strip('-')

# catálogo da semente: o valor "esperado" de cada registro
js = open(os.path.join(RAIZ, 'entrega', 'data', 'produtos.js'), encoding='utf-8').read()
CAT = {p['id']: p for p in (json.loads(l.strip().rstrip(',')) for l in js.splitlines() if l.strip().startswith('{"id"'))}
assert len(CAT) == 185, len(CAT)

# nº da JPG -> arquivo do zip (mesma regra do montar.py da FARLO-209: principal primeiro, depois a galeria pelo nº)
linhas = list(csv.DictReader(open(os.path.join(ENT, 'catalogo-fotos.csv'), encoding='utf-8-sig')))
uso = collections.defaultdict(list)
for r in linhas:
    r['n'] = int(r['arquivo'][4:8])
    if r['uso'] != 'descartada': uso[(r['produto_id'], r['cor'])].append(r)
ARQ = {}
for (p, c), rs in uso.items():
    rs.sort(key=lambda r: (r['uso'] != 'principal', r['n']))
    for k, r in enumerate(rs, 1): ARQ[f'{p}-{slug(c)}-{k}.webp'] = r['n']
ZIP = {f: os.path.join(d, f) for d, _, fs in os.walk(os.path.join(ENT, 'fotos')) for f in fs}
assert set(ZIP) == set(ARQ), 'zip e CSV não batem'
NUM = {n: f for f, n in ARQ.items()}

# Chrollo, FARLO-209 (27/12): fotos escolhidas dos 11 pares (frente, lado), no lugar do CSV
PARES = {'a033': ('a051', 2192, 2193), 'a036': ('a081', 2260, 2163), 'a099': ('a150', 2305, 2306), 'a104': ('a130', 2369, 2316),
         'a105': ('a108', 2324, 2325), 'a115': ('a169', 2339, 2340), 'a117': ('a158', 2343, 2433), 'a118': ('a180', 2345, 2346),
         'a120': ('a129', 2349, 2350), 'a127': ('a166', 2450, 2451), 'a132': ('a185', 2489, 2490)}
TIRAR = {2133,  # segunda foto da a021: o vermelho sai quase preto
         2258}  # frente da a080 azul degradê: adesivo na lente, não dá para tirar (FARLO-229)
RETOQUES = os.path.join(AQUI, 'retoques')  # <nº da JPG>.webp usado no lugar da foto do zip; 2259 = a080 sem o adesivo (Frieren, FARLO-229)

# FARLO-213: nomes sem cor da Nami, com as 5 correções do Chrollo
NOMES = {'a004': 'Vizzano gatinho metal', 'a006': 'Vizzano borboleta metal', 'a007': 'Morena Rosa gatinho 007',
         'a008': 'Morena Rosa gatinho 008', 'a014': 'Vizzano oval metal fino', 'a028': 'Armação gatinho de acetato',
         'a035': 'Armação arredondada com pontas em outra cor', 'a038': 'Armação borboleta metal',
         'a042': 'Armação quadrada de cantos arredondados', 'a043': 'Armação hexagonal ponte de metal',
         'a047': 'Armação aviador poligonal', 'a056': 'Armação gatinho translúcida', 'a060': 'Armação gatinho angular',
         'a080': 'Armação hexagonal aro grosso', 'a086': 'Morena Rosa sem aro haste dourada',
         'a101': 'Armação retangular ponte dupla', 'a104': 'Armação retangular ponte metal', 'a105': 'Armação quadrada aro grosso',
         'a112': 'Armação redonda aro grosso', 'a119': 'Armação retangular larga', 'a122': 'Armação arredondada com pontos metálicos',
         'a127': 'Armação retangular metal', 'a134': 'Armação retangular preta com ponta colorida', 'a138': 'Armação redonda',
         'a142': 'Armação redonda fina', 'a147': 'Armação redonda metal', 'a148': 'Armação redonda pequena',
         'a159': 'Armação retangular de cantos suaves'}

SAI = os.path.join(AQUI, 'fotos')
shutil.rmtree(SAI, ignore_errors=True); os.makedirs(SAI)
modelos, fora = collections.OrderedDict(), []
for r in csv.DictReader(open(os.path.join(ENT, 'resumo-por-produto.csv'), encoding='utf-8-sig')):
    pid, ids = r['produto_id'], r['id_atual_no_catalogo'].split()
    if not ids:
        fora.append({'modelo': pid, 'cor': r['cor'], 'fotos': int(r['fotos_usadas']),
                     'motivo': 'modelo fora do catálogo: falta nome, preço e estoque' if pid.startswith('novo') else 'cor nova: falta preço e estoque'})
        continue
    nums = [ARQ[f] for f in r['arquivos'].split()]
    if pid in PARES and len(ids) == 2: nums = list(PARES[pid][1:])
    nums = [n for n in nums if n not in TIRAR]
    fotos = []
    for k, n in enumerate(nums, 1):
        nome = f'{pid}-{slug(r["cor"])}-{k}.webp'
        ret = os.path.join(RETOQUES, f'{n}.webp')
        if os.path.exists(ret): shutil.copyfile(ret, os.path.join(SAI, nome))
        elif n in NUM: shutil.copyfile(ZIP[NUM[n]], os.path.join(SAI, nome))
        else: Image.open(os.path.join(CROP, f'{n}.png')).save(os.path.join(SAI, nome), 'WEBP', quality=82, method=6)
        fotos.append({'arquivo': nome, 'jpg': f'_27A{n}'})
    m = modelos.setdefault(pid, {'id': pid, 'cores': []})
    m['cores'].append({'nome': r['cor'][0].upper() + r['cor'][1:], 'registro': ids[0], 'repetidos': ids[1:], 'fotos': fotos})

def esperado(i):
    p = CAT[i]
    return {'nome': p['nome'], 'preco': round(p['preco'] * 100), 'categoria': p['categoria'], 'linha': p['linha'],
            'marca': p.get('marca') or None, 'descricao': p.get('desc') or '', 'fotos': [f['url'] for f in p.get('fotos') or []]}

saida = []
for m in modelos.values():
    regs = [c['registro'] for c in m['cores']] + [x for c in m['cores'] for x in c['repetidos']]
    assert m['id'] == m['cores'][0]['registro'], m['id']
    varias = len(m['cores']) > 1
    saida.append({'id': m['id'], 'nomeNovo': NOMES[m['id']] if varias else None,
                  'registros': {i: esperado(i) for i in regs}, 'cores': m['cores']})
assert sorted(i for m in saida for i in m['registros']) == sorted(CAT), 'algum registro do catálogo ficou de fora'
plano = {'fonte': 'FARLO-209 (catalogo-fotos.csv, resumo-por-produto.csv, fotos-tratadas.zip, pares de 27/12) e FARLO-213', 'modelos': saida, 'fora': fora}
json.dump(plano, open(os.path.join(AQUI, 'plano.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(saida), 'modelos,', sum(len(m['cores']) > 1 for m in saida), 'com cores,', len(os.listdir(SAI)), 'fotos,', len(fora), 'fora')
