import { Syringe, Tag, Wallet, Stethoscope } from "lucide-react";
import { IndicadorFinanceiro } from "@/financeiro/DashboardResumo";
import "@/financeiro/dashboard-grid.css";
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { BuscaLista } from '@/components/BuscaLista';
import { BarraConsulta } from '@/financeiro/BarraConsulta';
import { PeriodoFinanceiroControl } from '@/financeiro/PeriodoFinanceiroControl';
import { SelectCampo } from '@/financeiro/SelectCampo';
import { TabelaFinanceira, Empty} from '@/financeiro/financeiro-ui';
import { navegarPara } from '../../../router';
import { formatarDataBR } from '../lib/rotulos';
import { FormFatoSanitario, type TipoFatoSanitario } from '../sanidade/FormFatoSanitario';
import { FormAplicacaoAnimal } from '../sanidade/FormAplicacaoAnimal';
import { ListaBezerreiro } from './ListaBezerreiro';
import { consultaBezerreiro } from './api';
import { dinheiro, litros } from './modelo';
import { EstadoConsulta, ModalBezerreiro, PaginacaoBezerreiro, useConsultaBezerreiro } from './ui';
import type { CustoBezerreiro, FatoSanidade, Pagina, Participacao } from './types';
import { ICONES_TABELA } from "../../../components/iconesTabela";
/** Em Consolidado, abrir um bezerro passa a sidebar para o sítio dele, como na aba Animais. */
function abrirBezerro(animalId:string,propriedadeId:number|undefined,aoSelecionarSitio?:(id:number)=>void){if(aoSelecionarSitio&&propriedadeId!=null)aoSelecionarSitio(propriedadeId);navegarPara(`/pecuaria/bezerreiro/animais/${animalId}`);}
export function CustosBezerreiro({sitio,params,mudar,revisao,aoSelecionarSitio}: {aoSelecionarSitio?:(id:number)=>void;sitio:number|null;params:URLSearchParams;mudar:(v:Record<string,string>)=>void;revisao:number}) {
  const consulta=useConsultaBezerreiro<CustoBezerreiro>(`/custos${consultaBezerreiro({de:params.get('de'),ate:params.get('ate'),animalId:params.get('animalId'),perfilId:params.get('perfil')})}`,sitio,revisao,sitio==null);
  const dados = consulta.dados;
  const oculto = dados?.cobertura === 'OCULTO';
  const valor = (custo: Parameters<typeof dinheiro>[0]) => oculto ? 'Oculto' : dinheiro(custo);
  const coberturaRegistro = (pendencias: number) => pendencias
    ? `${pendencias} ${pendencias === 1 ? 'pendência' : 'pendências'}`
    : '';

  function valorAtribuido(custo: string | null, pendencias = 0, temRegistro = true) {
    if (!oculto && !temRegistro && !pendencias) return 'Sem registro';
    if (oculto || !pendencias) return valor(custo);
    return custo == null || Number(custo) === 0 ? 'A apurar' : `${dinheiro(custo)} · parcial`;
  }
  const temAlimentacao = dados?.porAnimal.some(a => a.temAlimentacao !== false) ?? false;
  const temSanidade = dados?.porAnimal.some(a => a.temSanidade !== false) ?? false;
  const totalPendencias = dados ? dados.alimentacao.pendencias + dados.sanidade.pendencias : 0;
  return <div className="bez-painel-operacional">
    <header className="bez-painel-cabecalho">
      <div className="bez-painel-titulo">
        <h2>Custos do bezerreiro</h2>
        {dados && <span className="bez-selo bez-custos-cobertura" data-cobertura={dados.cobertura}>
          {oculto ? 'Valores ocultos por permissão' : dados.cobertura === 'COMPLETA' ? 'Cobertura completa' : `Parcial${totalPendencias ? ` · ${coberturaRegistro(totalPendencias)}` : ''}`}
        </span>}
      </div>
      <PeriodoFinanceiroControl inicio={params.get('de') ?? ''} fim={params.get('ate') ?? ''}
        allowAll showIcon label="Período" onChange={({ inicio, fim }) => mudar({ de: inicio, ate: fim, pagina: '' })} />
    </header>
    <EstadoConsulta {...consulta} carregando={!dados}>
      {dados && <>
        <div className="dashboard-indicadores bez-cards">
          <IndicadorFinanceiro label="Total conhecido" valorFormatado={valorAtribuido(dados.totalConhecido, totalPendencias, temAlimentacao || temSanidade)} icon={Wallet} tom="saida" />
          <IndicadorFinanceiro label="Referência comercial do leite" valorFormatado={valor(Number(dados.alimentacao.quantidadeLitros) > 0 ? dados.alimentacao.referenciaR07 : null)} icon={Tag} tom="neutro" />
        </div>
        <section>
          <h3>Componentes de custo</h3>
          <ListaBezerreiro icone={ICONES_TABELA.valor} rotulo="Componentes de custo do bezerreiro" itens={[
            { id: 'alimentacao', nome: 'Alimentação registrada', base: litros(dados.alimentacao.quantidadeLitros),
              custo: dados.alimentacao.custoConhecido, pendencias: dados.alimentacao.pendencias },
            { id: 'sanidade', nome: 'Sanidade exclusiva dos bezerros', base: 'Fatos sanitários atribuídos',
              custo: dados.sanidade.custoConhecido, pendencias: dados.sanidade.pendencias },
          ]} chaveDe={c => c.id} colunas={[
            { chave: 'componente', titulo: 'Componente', principal: true, celula: c => c.nome },
            { chave: 'base', titulo: 'Base', celula: c => c.base },
            { chave: 'custo', titulo: 'Custo conhecido', alinhamento: 'direita', celula: c => valorAtribuido(c.custo, c.pendencias, c.id === 'alimentacao' ? temAlimentacao : temSanidade) },
          ]} />
        </section>
        <section className="bez-painel-secao">
          <h3>Alimentação por animal</h3>
          <ListaBezerreiro icone={ICONES_TABELA.animal} rotulo="Custos atribuídos por animal"
            itens={dados.porAnimal} chaveDe={a => `${a.propriedadeId ?? sitio}-${a.animalId}`} colunas={[
              { chave: 'animal', titulo: 'Animal', principal: true, celula: a =>
                <button className="bez-link" onClick={() => abrirBezerro(a.animalId, a.propriedadeId, sitio == null ? aoSelecionarSitio : undefined)}>
                  {`${a.brinco} · ${a.nome ?? 'Sem nome'}`}
                </button> },
              ...(sitio == null ? [{ chave: 'sitio', titulo: 'Sítio', celula: (a: CustoBezerreiro['porAnimal'][number]) => a.sitio ?? '—' }] : []),
              { chave: 'volume', titulo: 'Volume atribuído', celula: a => litros(a.litrosAtribuidos) },
              { chave: 'custo', titulo: 'Custo alimentar atribuído', alinhamento: 'direita', celula: a => valorAtribuido(a.custoAlimentarAtribuido, a.pendenciasAlimentacao, a.temAlimentacao) },
              { chave: 'sanidade', titulo: 'Sanidade', alinhamento: 'direita', celula: a => valorAtribuido(a.custoSanitario, a.pendenciasSanidade, a.temSanidade) },
            ]} />
          {dados.porAnimal.length === 0 && <Empty icone={Wallet}>Nenhum custo atribuído por animal neste período.</Empty>}
        </section>
      </>}
    </EstadoConsulta>
  </div>;
}
export function SanidadeBezerreiro({sitio,params,mudar,revisao,podeLancar:podeLancarPerfil,aoSalvar,aoSelecionarSitio}: {aoSelecionarSitio?:(id:number)=>void;sitio:number|null;params:URLSearchParams;mudar:(v:Record<string,string>)=>void;revisao:number;podeLancar:boolean;aoSalvar:()=>void}) {
  // Registrar exige um sítio: em Consolidado a sanidade é só consulta.
  const podeLancar=podeLancarPerfil&&sitio!=null;
  const pagina=Math.max(1,Number(params.get('pagina'))||1),consulta=useConsultaBezerreiro<Pagina<FatoSanidade>>(`/sanidade${consultaBezerreiro({de:params.get('de'),ate:params.get('ate'),pagina,animalId:params.get('animalId'),busca:params.get('busca')})}`,sitio,revisao,sitio==null);
  const [busca,setBusca]=useState(params.get('busca')??'');
  // Busca enquanto digita, como as demais listas; a espera evita uma consulta por tecla.
  useEffect(()=>{if(busca===(params.get('busca')??''))return;const t=setTimeout(()=>mudar({busca,pagina:''}),300);return()=>clearTimeout(t);},[busca]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selecionar,setSelecionar]=useState(false),[animalId,setAnimalId]=useState(''),[tipo,setTipo]=useState<TipoFatoSanitario|'aplicacao'>('exame'),[form,setForm]=useState(false);
  const participantes=useConsultaBezerreiro<Pagina<Participacao>>(selecionar?'/participantes?porPagina=100':null,sitio,revisao);
  function salvo(){setForm(false);aoSalvar();}
  const rotulo = 'Sanidade dos bezerros';
  const chaveDe = (f: FatoSanidade) => `${f.tipo}-${f.id}`;
  const animal = (f: FatoSanidade) => <button className="bez-link" onClick={() => abrirBezerro(f.animalId, f.propriedadeId, sitio == null ? aoSelecionarSitio : undefined)}>
    {f.brinco} · {f.nome ?? 'Sem nome'}
  </button>;
  const situacao = (f: FatoSanidade) => f.status === 'VALIDO' ? 'Registrado' : f.status;
  const detalhes = (f: FatoSanidade) => <Button variant="outline" onClick={() => navegarPara(`/pecuaria/rebanho/animais/${f.animalId}${f.propriedadeId != null ? `?sitio=${f.propriedadeId}` : ''}#sanidade`)}>
    Ver detalhes
  </Button>;

  return <>
    <BarraConsulta acao={podeLancar ? <Button onClick={() => setSelecionar(true)}>Registrar ação sanitária</Button> : undefined}>
      <BuscaLista rotulo="Buscar animal ou ação sanitária" placeholder="Buscar animal ou ação sanitária" valor={busca} onChange={setBusca} />
      <PeriodoFinanceiroControl inicio={params.get('de') ?? ''} fim={params.get('ate') ?? ''}
        allowAll showIcon label="Período" onChange={({ inicio, fim }) => mudar({ de: inicio, ate: fim, pagina: '' })} />
    </BarraConsulta>
    <EstadoConsulta {...consulta} carregando={!consulta.dados}>
      {consulta.dados && <>
        {<TabelaFinanceira icone={ICONES_TABELA.aplicacao} rotulo={rotulo}
          itens={consulta.dados.itens} chaveDe={chaveDe} colunas={[
            {chave:'animal',titulo:'Animal',principal:true,celula:animal},
            ...(sitio==null?[{chave:'sitio',titulo:'Sítio',celula:(f:FatoSanidade)=>f.sitio??'—'}]:[]),
            {chave:'acao',titulo:'Ação sanitária',celula:f=>f.descricao},
            {chave:'data',titulo:'Data',celula:f=>formatarDataBR(f.data)},
            {chave:'status',titulo:'Situação',celula:situacao},
            {chave:'detalhe',titulo:'Ação',acoes:true,celula:detalhes},
          ]} />}
        {!consulta.dados.total && <Empty icone={Syringe}>Nenhuma ação sanitária registrada durante as participações deste recorte.</Empty>}
        <PaginacaoBezerreiro pagina={pagina} total={consulta.dados.total} mudar={p => mudar({pagina:String(p)})} />
      </>}
    </EstadoConsulta>
    {selecionar&&<ModalBezerreiro icon={Stethoscope} titulo="Registrar ação sanitária" form="selecionar-acao" textoSalvar="Continuar" aoFechar={()=>setSelecionar(false)}><form id="selecionar-acao" onSubmit={e=>{e.preventDefault();setSelecionar(false);setForm(true);}}><div className="bez-campos"><label>Bezerro<SelectCampo required value={animalId} onValueChange={setAnimalId}><option value="">Selecione o animal</option>{participantes.dados?.itens.map(p=><option key={p.id} value={p.animalId}>{p.animal.brinco} · {p.animal.nome??'Sem nome'}</option>)}</SelectCampo></label><label>Ação<SelectCampo value={tipo} onValueChange={v=>setTipo(v as typeof tipo)}><option value="exame">Exame</option><option value="ocorrencia">Ocorrência sanitária</option><option value="protocolo">Protocolo sanitário</option><option value="aplicacao">Aplicação / vacinação</option></SelectCampo></label></div>{participantes.erro&&<p role="alert" className="bez-erro">{participantes.erro}</p>}</form></ModalBezerreiro>}
    {form&&(tipo==='aplicacao'?<FormAplicacaoAnimal animalInicial={animalId} onFechar={()=>setForm(false)} onSalvo={salvo}/>:<FormFatoSanitario tipo={tipo} animalInicial={animalId} fixo propriedadeId={sitio ?? undefined} onFechar={()=>setForm(false)} onSalvo={salvo}/>)}
  </>;
}
