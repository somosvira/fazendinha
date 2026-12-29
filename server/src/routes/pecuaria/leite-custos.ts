import { Hono, type Context } from "hono";
import {
  exigeArea,
  exigePermissao,
  getUsuario,
} from "../../middleware/permissao.js";
import { podeVerValoresFinanceiros } from "../../services/pecuaria/custos/permissoes.js";
import { consultarCustosLeite, consultarCustosLeiteConsolidado } from "../../services/pecuaria/leite/custos.js";
import { consultaCustosLeiteSchema } from "../../services/pecuaria/leite/custos.schemas.js";
import { resolverEscopoLeitura } from "../../services/propriedade.js";
import { falhaV4 } from "./reproducao.js";

async function consultar(c: Context) {
  const validacao = consultaCustosLeiteSchema.safeParse(c.req.query());
  if (!validacao.success)
    return c.json(
      { error: validacao.error.issues[0].message, code: "VALIDACAO" },
      422,
    );
  try {
    const propriedadeId = await resolverEscopoLeitura(c);
    const { formato, ...filtro } = validacao.data;
    const verValores = podeVerValoresFinanceiros(getUsuario(c));
    // A aba Produção só mostra os totais. Consultas detalhadas e exportações
    // continuam recebendo a memória de cálculo completa.
    const resumo = formato === "resumo" && !c.req.path.endsWith("/exportacao");
    if (resumo && !verValores) return c.json({ consolidado: { situacao: "OCULTO" } });
    const consulta = resumo ? validacao.data : filtro;
    const resultado = propriedadeId === null
      ? await consultarCustosLeiteConsolidado(consulta, verValores)
      : await consultarCustosLeite(propriedadeId, consulta, verValores);
    if (!resumo) return c.json(resultado);

    const { situacao, custoPorLitro, motivos, custos } = resultado.consolidado;
    return c.json({
      consolidado: { situacao, custoPorLitro, motivos, custos: { totalConhecido: custos.totalConhecido } },
      porClassificacao: resultado.porClassificacao.map(({ finalidade, custos }) => ({
        finalidade, custos: { totalConhecido: custos.totalConhecido },
      })),
      ...("porSitio" in resultado ? { escopoConsolidado: true, porSitio: resultado.porSitio } : {}),
    });
  } catch (erro) {
    return falhaV4(c, erro);
  }
}
export const leiteCustosRouter = new Hono()
  .use("*", exigeArea("pecuaria"))
  .get("/", consultar)
  .get("/exportacao", exigePermissao("exportar"), consultar);
