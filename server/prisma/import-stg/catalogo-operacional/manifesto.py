"""Prepara a carga operacional privada a partir da prévia aprovada e de um snapshot STG."""
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path

FONTE_PRIVADA = "IDEAGRI_DADOS777"
CATEGORIA_PROVISORIA = "A classificar"
CATEGORIA_PROVISORIA_ID = "6df05586-5599-4e54-846f-8c54a9830140"
ACOES_REQUEREM_ESCRITA = {"ADOTAR", "ASSOCIAR", "PRESERVAR", "CADASTRAR"}
CONJUNTOS_REFERENCIA = {"Referência atual", "Referência e uso"}
UNIDADES = {"UN", "KG", "G", "T", "L", "ML", "SC", "DOSE", "CX", "M", "HA"}
UNIDADES_ORIGEM = {
    "Unidade": "UN", "Quilograma": "KG", "Grama": "G", "Litro": "L",
    "Mililitro": "ML", "Metro": "M",
}
LEGADO_ADOTAR = "Adotar como produto e manter referência"
LEGADO_ASSOCIAR = "Vincular produto existente e manter referência"
LEGADO_PRESERVAR = "Preservar produto e vínculo STG"

SQL = Path(__file__).resolve().parent
RAIZ_GIT = SQL.parents[3]


def exigir(condicao, mensagem):
    if not condicao:
        raise ValueError(mensagem)


def ler_csv(arquivo):
    with arquivo.open(encoding="utf-8-sig", newline="") as entrada:
        return list(csv.DictReader(entrada, delimiter=";"))


def por_chave(linhas, chave):
    indice = {}
    for linha in linhas:
        valor = chave(linha)
        exigir(valor not in indice, f"Chave repetida: {valor}")
        indice[valor] = linha
    return indice


def sha256(arquivo):
    return hashlib.sha256(arquivo.read_bytes()).hexdigest()


def nome_catalogo(item):
    nome = item["nome"].strip()
    apresentacao = (item["apresentacao"] or "").strip()
    return f"{nome} ({apresentacao})" if apresentacao else nome


def categoria_sugerida(ref, categorias):
    flags = [uso for uso in ("usoSanitario", "usoNutricional", "usoGenetico") if ref[uso]]
    candidatas = [c for c in categorias if flags and c["ativo"] and all(c[flag] for flag in flags)]
    return candidatas[0] if len(candidatas) == 1 else None


def preservar(pre, snapshot):
    por_codigo = por_chave(snapshot["vinculos"], lambda v: v["chaveOrigem"])
    produtos = por_chave(snapshot["produtos"], lambda produto: produto["id"])
    destino = {}
    for chave, linha in pre.items():
        if linha["Decisão proposta"] not in (LEGADO_ASSOCIAR, LEGADO_PRESERVAR):
            continue
        codigo = linha["Código IDEAGRI"]
        exigir(codigo in por_codigo, f"Sem produto histórico por código: {chave}")
        vinculo = por_codigo[codigo]
        produto = produtos[vinculo["destinoId"]]
        exigir(produto["ativo"] and produto["nome"] == linha["Nome do produto do sítio STG"]
               and produto["unidade"] == linha["Unidade do produto do sítio STG"],
               f"Produto histórico mudou desde a comparação: {chave}")
        destino[chave] = {**produto, "vinculo": vinculo,
                          "prova": "VinculoImportacaoPecuaria por CDPRODUTO"}
    exigir(len(destino) == 37 and {p["id"] for p in destino.values()} == set(produtos),
           "A preservação deve cobrir exatamente os 37 IDs confirmados")
    return destino


def montar_linha(chave, linha, ref, existente, evidencias, catalogos, decisoes, notas, categorias, centros, comerciais):
    codigo = linha["Código IDEAGRI"]
    fonte = linha["Fonte da chave"]
    acao = "PENDENTE"
    destino = {}
    motivo = linha["Motivo da decisão"]
    notas_codigo = notas.get(codigo, []) if linha["Uso documentado"] == "Sim" else []
    meta = {
        "fonte": fonte, "codigo": codigo, "nomeOrigem": linha["Nome no IDEAGRI"],
        "proposta": linha["Decisão proposta"], "evidencia": evidencias.get(codigo),
        "notas": notas_codigo, "classe": linha["Classe IDEAGRI"] or None,
        "unidadeOrigem": linha["Unidade original IDEAGRI"] or None,
        "unidadeAplicacao": linha["Unidade de aplicação IDEAGRI"] or None,
        "fatorOrigem": linha["Fator da unidade principal IDEAGRI"] or None,
        "proveniencia": linha["Proveniência"] or None,
    }
    if ref:
        categoria = categoria_sugerida(ref, catalogos)
        exigir(categoria and categoria["grupoAtivo"], f"Categoria única válida ausente: {chave}")
        destino = {
            "referenciaId": ref["id"], "impressaoReferencia": ref["impressao"],
            "versaoCatalogo": ref["versaoCatalogo"], "categoriaId": categoria["id"],
            "categoriaNome": categoria["nome"], "categoriaGrupoId": categoria["grupoId"],
            "nome": nome_catalogo(ref), "unidade": ref["unidadeSugerida"],
            **{uso: ref[uso] for uso in ("usoGenetico", "usoSanitario", "usoNutricional")},
        }
        exigir(not ref["usoGenetico"] and (destino["nome"] == linha["Nome operacional proposto"] or bool(existente)),
               f"Referência diverge da prévia congelada: {chave}")
        exigir(existente or destino["unidade"] == linha["Unidade proposta para estoque"],
               f"Unidade da referência diverge da prévia: {chave}")
        acao = "ASSOCIAR" if existente else "ADOTAR"
    elif existente:
        acao = "PRESERVAR"
    elif linha["Fila genética"] and codigo not in comerciais:
        meta["filaGenetica"] = linha["Fila genética"]
        acao = "HISTORICO" if meta["filaGenetica"] == "SENTINELA" else "GENETICA"
        if acao == "HISTORICO":
            motivo = "Marcador da origem mantido como referência histórica. Sem cadastro comercial ou genético."
    elif escolha := decisoes["privados"].get(codigo):
        motivo = escolha["motivo"]
        if escolha.get("unidade"):
            unidade = escolha["unidade"]
            exigir(unidade in UNIDADES and bool(motivo), f"Decisão privada incompleta: {chave}")
            unidade_origem = UNIDADES_ORIGEM.get(linha["Unidade original IDEAGRI"])
            exigir(unidade == unidade_origem or bool(escolha.get("provaUnidade")),
                   f"Unidade diverge da fonte sem prova: {chave}")
            if codigo in comerciais:
                exigir(unidade == "UN" and bool(notas_codigo), f"Cadastro comercial exige nota documental em UN: {chave}")
            categoria = categorias[escolha["categoria"]]
            provisoria = categoria["nome"] == CATEGORIA_PROVISORIA
            exigir(categoria["ativo"] and (categoria["grupoAtivo"] or provisoria), f"Categoria ou grupo inativo: {chave}")
            centro = centros[escolha["centro"]] if escolha.get("centro") else None
            exigir(not centro or centro["ativo"], f"Centro inativo: {chave}")
            exigir(not escolha.get("servico") or (notas_codigo and all(not n["estoque"] for n in notas_codigo)),
                   f"Serviço exige nota confirmada sem estoque: {chave}")
            acao = "CADASTRAR"
            destino = {
                "nome": linha["Nome no IDEAGRI"].strip(), "unidade": unidade,
                "categoriaId": categoria["id"], "categoriaNome": categoria["nome"],
                "categoriaGrupoId": categoria["grupoId"], "categoriaProvisoria": provisoria,
                "centroId": centro["id"] if centro else None,
                "centroNome": centro["nome"] if centro else None, "servico": bool(escolha.get("servico")),
                "usoGenetico": False, "usoSanitario": False, "usoNutricional": False,
                "codigoReferencia": chave,
            }
            if escolha.get("provaUnidade"):
                meta["provaUnidade"] = escolha["provaUnidade"]
    if existente:
        if ref:
            exigir(existente["produtoCatalogoId"] in (None, ref["id"]), f"Vínculo existente conflita: {chave}")
        destino |= {
            "produtoId": existente["id"], "impressaoProduto": existente["impressao"],
            "vinculoAnterior": existente["produtoCatalogoId"], "nome": existente["nome"],
            "vinculoOrigemId": existente["vinculo"]["id"],
            "vinculoOrigemHash": existente["vinculo"]["hashOrigem"],
            "unidade": existente["unidade"], "categoriaIdAnterior": existente["categoriaId"],
        }
        meta["provaProduto"] = existente["prova"]
        meta["codigoDADOS777"] = existente["vinculo"]["chaveOrigem"]
    return {
        "chave": chave, "acao": acao, "motivo": motivo, "meta": meta, "destino": destino,
        "usado": linha["Uso documentado"] == "Sim" and codigo in evidencias,
    }


def construir(entrada, autor, usuario_id=None):
    arquivos = [
        "previa-operacional.csv", "produtos-com-evidencia-de-uso.csv", "previa-genetica.csv",
        "snapshot-operacional-stg.json", "decisoes-operacionais.json", "notas-operacionais.json",
    ]
    fontes = {nome: sha256(entrada / nome) for nome in arquivos}
    pre = por_chave(ler_csv(entrada / arquivos[0]), lambda linha: linha["Chave de origem"])
    usos = por_chave(ler_csv(entrada / arquivos[1]), lambda linha: linha["Código IDEAGRI"])
    genetica = por_chave(ler_csv(entrada / arquivos[2]), lambda linha: linha["CDPRODUTO IDEAGRI"])
    snapshot = json.loads((entrada / arquivos[3]).read_text())
    decisoes = json.loads((entrada / arquivos[4]).read_text())
    dados_notas = json.loads((entrada / arquivos[5]).read_text())
    fontes["DADOS777.FDB"] = dados_notas["arquivoSha256"]
    notas = dados_notas["porCodigo"]
    for codigo, uso in usos.items():
        tipos = Counter(nota["tipo"] for nota in notas.get(codigo, []))
        exigir(tipos["E"] == int(uso["nota_entrada"]) and tipos["S"] == int(uso["nota_saida"]),
               f"Notas de entrada ou saída divergem da evidência de uso: {codigo}")
    catalogo = por_chave(snapshot["catalogo"], lambda c: f'{c["fonte"]}/{c["codigoOrigem"]}')
    existentes = preservar(pre, snapshot)
    categorias = por_chave(snapshot["categorias"], lambda c: c["nome"])
    categorias.setdefault(CATEGORIA_PROVISORIA, {
        "id": CATEGORIA_PROVISORIA_ID, "nome": CATEGORIA_PROVISORIA, "ativo": True,
        "grupoId": None, "grupoAtivo": False,
        "usoSanitario": False, "usoNutricional": False, "usoGenetico": False,
    })
    provisoria = categorias[CATEGORIA_PROVISORIA]
    exigir(provisoria["ativo"] and not provisoria["grupoId"] and
           not any(provisoria[uso] for uso in ("usoSanitario", "usoNutricional", "usoGenetico")),
           "Categoria provisória tem grupo ou uso no destino")
    centros = por_chave(snapshot["centros"], lambda c: c["nome"])
    universo_refs = {chave for chave, linha in pre.items() if linha["Escopo da linha"] in CONJUNTOS_REFERENCIA}
    exigir(len(universo_refs) == 2583 and universo_refs == set(catalogo), "As 2.583 referências congeladas divergem do snapshot")
    exigir(len(usos) == 253 and sum(u["Origem"] == "Próprio 777" for u in usos.values()) == 252, "Universo de uso divergente")
    exigir(len(genetica) == 83 and {x["Código IDEAGRI"] for x in pre.values() if x["Fila genética"]} == set(genetica),
           "As 83 chaves genéticas divergem")
    exigir(all(c in pre and pre[c]["Fonte da chave"] == FONTE_PRIVADA for c in
                (f"{FONTE_PRIVADA}/{codigo}" for codigo in decisoes["privados"])),
           "Decisão privada fora do escopo")
    comerciais = {linha["Código IDEAGRI"] for linha in pre.values()
                  if linha["Fila genética"] and linha["Decisão proposta"].startswith("Criar ou conciliar produto comercial em UN.")}
    exigir(len(comerciais) == 2 and comerciais <= set(decisoes["privados"]),
           "As duas decisões de cadastro comercial divergem")
    exigir(not set(decisoes["privados"]).intersection(set(genetica) - comerciais),
           "Decisão operacional tenta assumir uma chave da genética")
    exigir(0 < len(autor.strip()) <= 120, "Informe autoria técnica explícita de até 120 caracteres")
    exigir(usuario_id is None or any(u["id"] == usuario_id and u["status"] == "ATIVO" for u in snapshot["usuarios"]),
           "Usuário explicitamente indicado não está ativo no destino")
    linhas = [montar_linha(chave, linha, catalogo.get(chave), existentes.get(chave), usos,
                          snapshot["categorias"], decisoes, notas, categorias, centros, comerciais)
              for chave, linha in pre.items()]
    exigir(len(linhas) == 2845 and sum(l["usado"] for l in linhas) == 253, "Contagem da fila consolidada divergente")
    contagem = Counter(l["acao"] for l in linhas)
    exigir(contagem["ADOTAR"] == 2579 and contagem["ASSOCIAR"] == 4 and contagem["PRESERVAR"] == 33,
           "Adoções, associações ou preservações divergentes")
    exigir(contagem["GENETICA"] == 80 and contagem["HISTORICO"] == 1,
           "Chaves reservadas à genética e sentinela divergem")
    ids_nome = {p["nome"]: p["id"] for p in snapshot["produtos"]}
    for linha in linhas:
        if linha["acao"] not in {"ADOTAR", "CADASTRAR"}:
            continue
        nome = linha["destino"]["nome"]
        exigir(nome not in ids_nome, f'Conflito de nome sem prova de identidade: {linha["chave"]} ({nome})')
        ids_nome[nome] = linha["chave"]
    return {
        "versao": 1, "fontesSha256": fontes, "alvo": snapshot["alvo"], "autor": autor.strip(), "usuarioId": usuario_id,
        "assinaturasAnteriores": snapshot["assinaturas"], "contagem": contagem,
        "linhas": linhas,
    }
