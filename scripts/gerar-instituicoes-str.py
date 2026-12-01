#!/usr/bin/env python3
"""Gera os catálogos de cliente e servidor a partir da cópia versionada do BCB."""
import csv
import json
from pathlib import Path

raiz = Path(__file__).resolve().parent.parent
fonte = raiz / "server/src/services/financeiro/dados/participantes-str.csv"
with fonte.open(encoding="utf-8-sig", newline="") as arquivo:
    linhas = list(csv.DictReader(arquivo))
instituicoes = [{"ispb": l["ISPB"], "nome": l["Nome_Extenso"], "nomeReduzido": l["Nome_Reduzido"], "codigo": None if l["Número_Código"] == "n/a" else l["Número_Código"]} for l in linhas]
assert all(len(i["ispb"]) == 8 and i["ispb"].isdigit() for i in instituicoes)
assert len({i["ispb"] for i in instituicoes}) == len(instituicoes)
conteudo = json.dumps(instituicoes, ensure_ascii=False, indent=2) + "\n"
for destino in ("server/src/services/financeiro/dados/instituicoes.json", "client/src/financeiro/dados/instituicoes.json"):
    (raiz / destino).write_text(conteudo, encoding="utf-8")
