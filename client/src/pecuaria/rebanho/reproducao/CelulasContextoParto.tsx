import { usePropriedades } from "../../../api/propriedades";
import { DatePicker } from "../../../components/DatePicker";
import { Escolha, Texto } from "../manejo/CamposPlanilha";
import { referenciaParto } from "./IdentificarParto";
import { candidatas, criaPreenchida, dataBR, novaCria, SEM_DECLARACAO, temRegistro, type DecisaoSecagem, type Rascunho } from "./rascunhoPartoManejo";
import type { Extras } from "./TabelaPartos";

function SitioSecagem({ valor, alterar }: { valor: number; alterar: (id: number) => void }) {
  const { data: sitios } = usePropriedades();
  return <Escolha rotulo="Sítio na data da secagem" valor={String(valor)} mudar={v => alterar(Number(v))} semVazio>
    {sitios.map(sitio => <option key={sitio.id} value={String(sitio.id)}>{sitio.apelido || sitio.nome}</option>)}
  </Escolha>;
}

export function CelulasContextoParto({ r, extras, data, propriedadeId, mudar }: {
  r: Rascunho; extras: Extras; data: string; propriedadeId: number; mudar: (alteracao: Partial<Rascunho>) => void;
}) {
  const declaracoes = candidatas(r, data);
  const conciliando = r.crias.some(c => c.animalExistenteId);
  const anterior = r.dataContexto === data ? r.contexto?.lactacaoAnterior : undefined;
  const aborto = r.dados.desfecho === "ABORTO";
  const real = r.secagem === "SECAGEM_REAL";
  const mesmaData = real && r.secagemData === data;
  const precisaSecagem = !aborto || r.lactacao === true;
  function mudarDeclaracao(id: string) {
    const declaracao = declaracoes.find(p => p.id === id);
    if (aborto && declaracao?.crias.length) return;
    // Conciliação não substitui crias avulsas já preenchidas nem move o peso para outra cria.
    const pesosDeclarados = { ...r.pesosDeclarados };
    for (const c of r.crias) if (c.animalExistenteId) pesosDeclarados[c.animalExistenteId] = c.pesoTexto ?? "";
    const livres = r.crias.filter(c => !c.animalExistenteId && (!c.pendente || criaPreenchida(c)));
    const vinculadas = declaracao?.crias.map(c => ({
      ...novaCria(), pendente: false, sexo: c.cria.sexo, brinco: c.cria.brinco, nome: c.cria.nome ?? undefined,
      animalExistenteId: c.animalId, pesoTexto: pesosDeclarados[c.animalId],
    }));
    // As vinculadas ocupam vagas livres. A conciliação nunca diminui o total escolhido.
    let crias = r.crias;
    if (!aborto && (conciliando || vinculadas?.length)) {
      crias = [...(vinculadas ?? []), ...livres];
      while (crias.length < r.crias.length) crias.push(novaCria());
    }
    mudar({ declaracao: id || undefined, pesosDeclarados, crias, dados: { ...r.dados, desfechoEscolhido: aborto || !crias[0].pendente } });
  }
  return <>
    {extras.declaracao && (declaracoes.length || conciliando ? <td data-vinculo>
      <Escolha rotulo="Declaração do mesmo parto" valor={r.declaracao ?? ""} mudar={mudarDeclaracao}
        vazio="Conferir declaração" obrigatorio={temRegistro(r)} invalido={temRegistro(r) && !r.declaracao}>
        <option value={SEM_DECLARACAO}>Sem conciliação</option>
        {declaracoes.map(p => <option key={p.id} value={p.id} disabled={aborto && !!p.crias.length}>
          {referenciaParto(p.referencia)} · {p.crias.map(c => c.cria.brinco).join(", ") || "Cria não cadastrada"}
        </option>)}
      </Escolha>
    </td> : <td className="pm-inativa">—</td>)}
    {extras.secagem && (anterior ? <>
      <td data-campo="secagem"><Escolha rotulo="Secagem anterior" valor={r.secagem ?? ""} titulo={"Lactação desde " + dataBR(anterior.inicio)}
        obrigatorio={temRegistro(r) && precisaSecagem} invalido={temRegistro(r) && precisaSecagem && !r.secagem}
        vazio={precisaSecagem ? "Definir secagem *" : "Manter aberta"}
        mudar={v => mudar({ secagem: (v || undefined) as DecisaoSecagem | undefined })}>
        <option value="SECAGEM_REAL">Secagem com data</option>
        {!aborto && <option value="SEM_PERIODO_SECO">Sem período seco</option>}
        {!aborto && <option value="DATA_DESCONHECIDA">Data desconhecida</option>}
      </Escolha></td>
      {real ? <>
        <td data-campo="secagemData"><DatePicker abrirNoCampo aria-label="Data real da secagem" value={r.secagemData} min={anterior.inicio.slice(0, 10)} max={data}
          aria-invalid={!r.secagemData || r.secagemData > data}
          onChange={secagemData => mudar({ secagemData, secagemSitio: undefined })}/></td>
        <td data-campo="secagemHora"><Texto hora rotulo="Hora da secagem" obrigatorio={mesmaData} invalido={mesmaData && (!r.secagemHora || !!r.dados.hora && r.secagemHora >= r.dados.hora)} valor={r.secagemHora} mudar={secagemHora => mudar({ secagemHora })}/></td>
        <td data-campo="secagemSitio"><SitioSecagem valor={r.secagemSitio ?? propriedadeId} alterar={secagemSitio => mudar({ secagemSitio })}/></td>
      </> : <td className="pm-inativa" colSpan={3}>—</td>}
      {real || r.secagem === "SEM_PERIODO_SECO" ?
        <td data-campo="secagemMotivo"><Texto rotulo="Motivo da secagem" obrigatorio invalido={r.secagemMotivo.trim().length < 5}
          vazio="Motivo *" valor={r.secagemMotivo} mudar={secagemMotivo => mudar({ secagemMotivo })}/></td> : <td className="pm-inativa">—</td>}
    </> : <td className="pm-inativa" colSpan={5}>—</td>)}
  </>;
}
