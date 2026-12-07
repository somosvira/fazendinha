"""Materializa manifesto, prévia, SQL de escrita e recibos em pasta privada."""
import argparse
import hashlib
import json
import os
from pathlib import Path

from manifesto import ACOES_REQUEREM_ESCRITA, RAIZ_GIT, SQL, construir, exigir


def json_canonico(valor):
    return json.dumps(valor, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def json_sql(valor):
    texto = json_canonico(valor)
    exigir("$entrada_catalogo$" not in texto and "$carga_catalogo_operacional$" not in texto,
           "Delimitador SQL presente em valor da fonte")
    return f"$entrada_catalogo${texto}$entrada_catalogo$::jsonb"


def sql_lote(modelo, dados):
    return modelo.replace("__LOTE__", json_sql(dados), 1)


def lotear(linhas, tamanho):
    for inicio in range(0, len(linhas), tamanho):
        yield linhas[inicio:inicio + tamanho]


def materializar(manifesto, saida, tamanho=60):
    for linha in manifesto["linhas"]:
        linha["hashLinha"] = hashlib.sha256(json_canonico(linha).encode()).hexdigest()
    saida.mkdir(mode=0o700)
    (saida / "manifesto.json").write_text(json.dumps(manifesto, ensure_ascii=False, indent=2) + "\n")
    comum = {chave: manifesto[chave] for chave in ["autor", "usuarioId", "alvo", "fontesSha256"]}
    comum |= {"esperadasDados000": 10120, "esperadasDados777": 7}
    modelo_aplicar = (SQL / "aplicar.sql").read_text()
    modelo_verificar = (SQL / "verificar.sql").read_text()
    linhas = manifesto["linhas"]
    linhas_escrita = [l for l in linhas if l["acao"] in ACOES_REQUEREM_ESCRITA]
    for n, lote in enumerate(lotear(linhas_escrita, tamanho), 1):
        pacote = {**comum, "numero": n, "linhas": lote}
        (saida / f"aplicar-{n:03}.sql").write_text(sql_lote(modelo_aplicar, pacote))
    # Os arquivos menores retornam o recibo por chave pelo conector. O arquivo integral
    # serve para resumir em uma sessão psql ou exportar por COPY.
    for n, lote in enumerate(lotear(linhas, tamanho), 1):
        (saida / f"verificar-{n:03}.sql").write_text(sql_lote(modelo_verificar, {**comum, "linhas": lote}))
    verificacao = sql_lote(modelo_verificar, {**comum, "linhas": linhas}).strip().removesuffix(";")
    (saida / "verificar-todos.sql").write_text(verificacao + ";\n")
    (saida / "resumo.sql").write_text(f"""SELECT acao, situacao, usado, count(*) quantidade
FROM ({verificacao}) resultado GROUP BY 1,2,3 ORDER BY 1,2,3;
""")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entrada", type=Path, required=True)
    parser.add_argument("--saida", type=Path, required=True)
    parser.add_argument("--autor", required=True, help="autoria técnica do lote, registrada no recibo")
    parser.add_argument("--usuario-id", type=int, help="usuário ativo explicitamente autenticado para a execução")
    parser.add_argument("--tamanho-lote", type=int, default=60, choices=range(1, 301), metavar="[1-300]")
    args = parser.parse_args()
    entrada, saida = args.entrada.resolve(), args.saida.resolve()
    exigir(RAIZ_GIT not in (entrada, *entrada.parents) and RAIZ_GIT not in (saida, *saida.parents),
           "Os dados e o SQL gerado devem ficar fora do Git")
    exigir(not saida.exists(), "A pasta de saída deve ser nova")
    os.umask(0o077)
    manifesto = construir(entrada, args.autor, args.usuario_id)
    materializar(manifesto, saida, args.tamanho_lote)
    print(json_canonico(manifesto["contagem"]))


if __name__ == "__main__":
    main()
