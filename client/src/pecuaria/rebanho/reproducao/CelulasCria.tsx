import { ajustarCrias, LIMITE_CRIAS, minimoCrias } from "./criasPartoManejo";
import { trocarDesfecho, pesoInvalido } from "./edicaoPlanilhaParto";
import { Escolha, Texto, SimNao } from "../manejo/CamposPlanilha";
import type { Lote } from "../types";
import { manterLactacaoNaData, exigeLote, loteCria, temRegistro, type CriaLinha, type Destinos, type Rascunho } from "./rascunhoPartoManejo";

function valorDesfecho(c: CriaLinha) {
  if (c.pendente) return "";
  if (c.sexo === "F") return c.viva ? "F_VIVA" : "F_NATIMORTA";
  return c.viva ? "M_VIVO" : "M_NATIMORTO";
}

export function QuantidadeCrias({ r, mudar }: { r: Rascunho; mudar: (crias: CriaLinha[]) => void }) {
  const aborto = r.dados.desfecho === "ABORTO";
  const minimo = minimoCrias(r.crias);
  return <td data-campo="quantidadeCrias">
    <Escolha rotulo="Quantidade de crias" valor={aborto ? "" : String(r.crias.length)} vazio="—"
      desabilitado={aborto} semVazio={!aborto}
      titulo={aborto ? "Aborto sem crias" : minimo > 1 ? "Confira a declaração para alterar as crias conciliadas" : undefined}
      mudar={v => {
        const quantidade = Number(v);
        if (!aborto && quantidade >= minimo && quantidade <= LIMITE_CRIAS) mudar(ajustarCrias(r.crias, quantidade));
      }}>
      {Array.from({ length: LIMITE_CRIAS }, (_, i) => <option key={i} value={i + 1} disabled={i + 1 < minimo}>{i + 1}</option>)}
      {r.crias.length > LIMITE_CRIAS && <option disabled value={r.crias.length}>{r.crias.length}</option>}
    </Escolha>
  </td>;
}

export function CelulasCria({ r, indice, mudar, lotes, destinos }: {
  r: Rascunho; indice: number; mudar: (alteracao: Partial<Rascunho>) => void; lotes: Lote[]; destinos: Destinos;
}) {
  const c = r.crias[indice];
  const aborto = r.dados.desfecho === "ABORTO";
  const vinculado = !!c.animalExistenteId;
  const desfecho = aborto ? "ABORTO" : valorDesfecho(c);
  const lote = loteCria(c, destinos);
  const exigeDestino = exigeLote(c, destinos);
  const iniciada = temRegistro(r);
  function atualizar(alteracao: Partial<CriaLinha>) {
    mudar({ crias: r.crias.map((cria, i) => i === indice ? { ...cria, ...alteracao } : cria) });
  }
  return <>
    <td data-campo={vinculado ? undefined : "desfecho"}>
      {vinculado ? <span className="pm-fixo">{c.sexo === "F" ? "Fêmea viva" : "Macho vivo"}</span> :
        <Escolha rotulo="Desfecho do parto" valor={desfecho} mudar={v => mudar(trocarDesfecho(r, indice, v))} obrigatorio={iniciada}
          invalido={iniciada && !desfecho} vazio="Selecionar">
          <option value="F_VIVA">Fêmea viva</option>
          <option value="M_VIVO">Macho vivo</option>
          <option value="F_NATIMORTA">Fêmea natimorta</option>
          <option value="M_NATIMORTO">Macho natimorto</option>
          {r.crias.length === 1 && <option value="ABORTO">Aborto</option>}
        </Escolha>}
    </td>
    {aborto ? <>
      <td data-campo="explicacao" colSpan={3}>
        <Texto rotulo="Explicação do aborto" vazio="Explicação do aborto *" valor={r.dados.observacao} limite={1000} multilinha
          obrigatorio invalido={r.dados.observacao.trim().length < 5}
          mudar={observacao => mudar({ dados: { ...r.dados, observacao } })}/>
      </td>
      {manterLactacaoNaData(r) ? <td colSpan={2}><span className="pm-fixo">Lactação mantida</span></td> :
      <td data-campo="lactacao" colSpan={2}>
        <SimNao rotulo="Iniciar lactação após aborto" vazio="Iniciar lactação? *" obrigatorio invalido={r.lactacao == null}
          valor={r.lactacao == null ? "" : r.lactacao ? "SIM" : "NAO"}
          mudar={v => mudar({ lactacao: v === "" ? undefined : v === "SIM", secagem: undefined })}/>
      </td>}
    </> : <>
      <td data-campo="brinco"><Texto rotulo="Brinco" valor={c.brinco ?? ""} leitura={vinculado} limite={39}
        invalido={!!r.erro?.toLowerCase().includes("brinco")} vazio={c.viva && !c.pendente ? "Provisório" : ""}
        mudar={brinco => atualizar({ brinco })}/></td>
      <td data-campo="nome"><Texto rotulo="Nome da cria" valor={c.nome ?? ""} leitura={vinculado} limite={120}
        mudar={nome => atualizar({ nome })}/></td>
      <td data-campo="pesoTexto"><Texto rotulo="Peso ao nascer (kg)" valor={c.pesoTexto ?? ""} decimal
        invalido={pesoInvalido(c.pesoTexto)} mudar={pesoTexto => atualizar({ pesoTexto })}/></td>
      {c.viva && !vinculado ? <>
        <td data-campo="aptidao"><Escolha rotulo="Finalidade" valor={c.aptidao} mudar={v => atualizar({ aptidao: (v || "LEITE") as CriaLinha["aptidao"] })} obrigatorio semVazio>
          <option value="LEITE">Leite</option><option value="CORTE">Corte</option><option value="REPRODUCAO">Reprodução</option>
        </Escolha></td>
        <td data-campo="loteId"><Escolha rotulo="Lote da cria" valor={lote ?? (exigeDestino ? "" : "sem-lote")}
          titulo={lotes.find(l => l.id === lote)?.nome} vazio={destinos.consultando ? "Consultando…" : "Escolher lote"} semVazio={!exigeDestino}
          obrigatorio={iniciada && exigeDestino} invalido={iniciada && exigeDestino}
          mudar={v => atualizar({ destinoManual: !!v, loteId: v && v !== "sem-lote" ? v : undefined })}>
          <option value="sem-lote">Sem lote</option>
          {lotes.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
        </Escolha></td>
      </> : <><td className="pm-inativa">—</td><td className="pm-inativa">—</td></>}
    </>}
  </>;
}
