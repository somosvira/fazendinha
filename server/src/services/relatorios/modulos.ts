import type { ModoFinanceiro } from "@prisma/client";
import type { UsuarioContexto } from "../auth/sessao.js";
import { consultasAdministracao } from "./modulos-administracao.js";
import { acessoModulos, type ConsultaModulo } from "./modulos-comum.js";
import { consultasEstoque } from "./modulos-estoque.js";
import { consultasFinanceiro } from "./modulos-financeiro.js";
import { consultasPessoas } from "./modulos-pessoas.js";
import { ErroRelatorio, type Fonte, type Provedor } from "./tipos.js";

function metadados({ consultar, modelo, ...fonte }: ConsultaModulo): Fonte {
  return {
    ...fonte,
    campos: fonte.campos.map((c) => ({
      ...c,
      grupo: c.grupo ?? fonte.nome,
      ajuda: c.ajuda ?? `${c.nome} em ${fonte.nome}. Uma linha por ${fonte.linha}. ${fonte.aviso ?? ""}`.trim(),
    })),
  };
}

/** O modo vem do sítio ativo, nunca do corpo da consulta. Sem modo, as
 * fontes bancárias ficam indisponíveis. A rota controla geração e exportação. */
export function provedorModulos(usuario: UsuarioContexto, modo?: ModoFinanceiro): Provedor {
  const acesso = acessoModulos(usuario, modo);
  const consultas: ConsultaModulo[] = [
    ...(acesso.pecuaria || acesso.financeiro ? consultasEstoque(acesso) : []),
    ...(acesso.relatorio && acesso.valores ? consultasFinanceiro(acesso) : []),
    ...(acesso.relatorio && acesso.financeiro ? consultasPessoas(acesso) : []),
    ...(acesso.administracao ? consultasAdministracao(acesso) : []),
  ];
  const usuarioId = usuario.id;
  return {
    fontes: consultas.map(metadados),
    modelos: consultas.flatMap((f) =>
      f.modelo
        ? [
            {
              nome: f.nome,
              eixo: f.eixo,
              fonte: f.id,
              campos: f.padrao,
              aviso: f.aviso,
              ...f.modelo,
            },
          ]
        : [],
    ),
    async consultar(id, c, campos) {
      const fonte = consultas.find((f) => f.id === id);
      const atual = acessoModulos(c.usuario, modo);
      if (
        !fonte ||
        c.usuario.id !== usuarioId ||
        (Object.keys(acesso) as (keyof typeof acesso)[]).some((k) => acesso[k] && !atual[k])
      ) {
        throw new ErroRelatorio("Sem acesso a esta fonte.", 403);
      }
      if (!Number.isSafeInteger(c.propriedadeId) || c.propriedadeId < 1)
        throw new ErroRelatorio("Selecione um sítio ativo.");
      if (c.loteId || (c.animalId && !fonte.chaveAnimal)) {
        throw new ErroRelatorio("A fonte " + fonte.nome + " não aceita este recorte de animal ou lote.");
      }
      const permitidos = new Set(fonte.campos.map((campo) => campo.id));
      if (fonte.chaveAnimal) permitidos.add(fonte.chaveAnimal);
      if (campos.some((campo) => !permitidos.has(campo)))
        throw new ErroRelatorio("Campo indisponível para esta consulta.", 403);
      const resultado = await fonte.consultar(c);
      // Nenhum DTO integral de domínio chega ao editor, ao histórico ou à exportação.
      const colunas = new Set([
        ...campos,
        ...(fonte.chaveAnimal ? [fonte.chaveAnimal] : []),
        ...(fonte.dataEvento ? [fonte.dataEvento] : []),
      ]);
      return {
        ...resultado,
        linhas: resultado.linhas
          .slice(0, c.limite + 1)
          .map((linha) => Object.fromEntries([...colunas].map((chave) => [chave, linha[chave] ?? null]))),
      };
    },
  };
}
