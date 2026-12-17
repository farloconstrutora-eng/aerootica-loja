"""Gera data/produtos.js com as 185 armações da Aero Ótica (FARLO-152).

Fontes:
  docs/armacoes-cliente.json  nº, foto, marca, linha, categoria e preço (do PDF da cliente; preços como vieram)
  armacoes-nomes.json         nome, alt e desc de cada peça (Nami, FARLO-151). Opcional: sem ele, ou sem a peça nele,
                              entra o nome provisório "Armação Aero nº 081" / "Vizzano nº 004".

Uso (na raiz do repositório):
  python .site-build/gerar-produtos.py
  python .site-build/gerar-produtos.py D:/farlo-sites/aerootica-material/armacoes-nomes.json

Grava em LF e UTF-8. Rodar de novo quando chegar o arquivo de nomes ou mudar a lista da cliente.
"""
import json
import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOMES_PADRAO = "D:/farlo-sites/aerootica-material/armacoes-nomes.json"


def provisorio(p):
    n, marca = p["n"], p["marca"]
    if p["linha"] == "grife":
        nome = f"{marca} nº {n}"
        desc = f"Armação da grife {marca}."
    elif p["categoria"] == "sol":
        nome = f"Óculos de sol {marca} nº {n}"
        desc = f"Óculos de sol {marca}, linha própria da Aero Ótica."
    else:
        nome = f"Armação {marca} nº {n}"
        desc = f"Armação {marca}, linha própria da Aero Ótica."
    return {"nome": nome, "alt": f"Foto da peça {nome}", "desc": desc}


def main():
    cli = json.load(open(os.path.join(RAIZ, "docs", "armacoes-cliente.json"), encoding="utf-8"))
    arq = sys.argv[1] if len(sys.argv) > 1 else NOMES_PADRAO
    nomes = {}
    if os.path.exists(arq):
        for x in json.load(open(arq, encoding="utf-8")):
            nomes[str(x["n"]).zfill(3)] = x
    usados = 0
    linhas = []
    for p in cli:
        t = provisorio(p)
        x = nomes.get(p["n"])
        if x and x.get("nome"):
            usados += 1
            t = {"nome": x["nome"].strip(), "alt": (x.get("alt") or x["nome"]).strip(), "desc": (x.get("desc") or "").strip()}
        o = {
            "id": "a" + p["n"], "nome": t["nome"], "marca": p["marca"], "categoria": p["categoria"], "linha": p["linha"],
            "preco": p["preco"], "desc": t["desc"], "fotos": [{"url": "../" + p["foto"], "alt": t["alt"]}],
        }
        linhas.append("  " + json.dumps(o, ensure_ascii=False, separators=(", ", ": ")))
    fonte = "textos da Nami (FARLO-151), provisórios até a cliente conferir" if usados else \
        "nomes provisórios pelo nº do PDF (ex.: \"Armação Aero nº 081\"), até chegarem os textos da Nami (FARLO-151)"
    cab = (
        "/* Aero Ótica — catálogo das 185 armações da cliente (um arquivo só, para a manutenção trocar).\n"
        " * GERADO por .site-build/gerar-produtos.py a partir de docs/armacoes-cliente.json: não edite à mão, rode o script.\n"
        " * Nº, marca, linha, categoria, preço e foto vêm do PDF da cliente (preços como vieram).\n"
        f" * PROVISÓRIO: nome, alt e descrição = {fonte}.\n"
        " * Fotos: assets/img/produtos/aNNN.webp, 1100×512 (paisagem). url relativa à pasta do modelo (modelo-800/).\n"
        " * Campos: id (aNNN), nome, marca, categoria (\"armacoes\" | \"sol\"), linha (\"propria\" | \"grife\"), preco (em reais), desc, fotos ([{ url, alt }]).\n"
        " * A loja e o painel do modelo-800 leem pelo AeroAPI (o modo demo semeia a partir daqui). */\n"
    )
    out = cab + "window.AERO_PRODUTOS = [\n" + ",\n".join(linhas) + "\n];\n\n" + \
        'window.AERO_CATEGORIAS = { armacoes: "Armações", sol: "Óculos de sol" };\n' + \
        'window.AERO_LINHAS = { propria: "Marca própria", grife: "Grife" };\n'
    with open(os.path.join(RAIZ, "data", "produtos.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write(out)
    print(f"{len(cli)} peças; {usados} com texto da Nami ({arq if usados else 'arquivo de nomes ausente'})")


if __name__ == "__main__":
    main()
