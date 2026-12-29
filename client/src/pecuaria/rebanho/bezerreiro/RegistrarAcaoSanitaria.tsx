import { Stethoscope } from 'lucide-react';
import { useState } from 'react';
import { BuscaLista } from '@/components/BuscaLista';
import { Button } from '@/components/ui/button';
import { CampoFormulario, PainelCadastro } from '@/financeiro/PainelCadastro';
import { SelectCampo } from '@/financeiro/SelectCampo';
import { useBuscaEstavel } from '@/financeiro/useBuscaEstavel';
import { ANIMAIS_POR_PAGINA, ListaSelecaoAnimal, PaginacaoSelecaoAnimal } from '../components/ListaSelecaoAnimal';
import { FormAplicacaoServico } from '../sanidade/FormAplicacaoServico';
import { FormFatoSanitario, type TipoFatoSanitario } from '../sanidade/FormFatoSanitario';
import { consultaBezerreiro } from './api';
import type { Pagina, Participacao } from './types';
import { EstadoConsulta, useConsultaBezerreiro } from './ui';

type Acao = { tipo: TipoFatoSanitario | 'aplicacao'; animalId: string };

export function RegistrarAcaoSanitaria({ sitio, revisao, aoSalvar }: {
  sitio: number; revisao: number; aoSalvar: () => void;
}) {
  const [etapa, setEtapa] = useState<'fechado' | 'selecao' | Acao>('fechado');
  const fechar = () => setEtapa('fechado');
  function salvo() {
    fechar();
    aoSalvar();
  }
  return <>
    <Button onClick={() => setEtapa('selecao')}>Registrar ação sanitária</Button>
    {etapa === 'selecao' && <SelecaoAcao sitio={sitio} revisao={revisao} aoFechar={fechar} aoContinuar={setEtapa} />}
    {typeof etapa === 'object' && (etapa.tipo === 'aplicacao'
      ? <FormAplicacaoServico propriedadeFixa animalId={etapa.animalId} propriedadeId={sitio} onFechar={fechar} onSalvo={salvo} />
      : <FormFatoSanitario tipo={etapa.tipo} animalInicial={etapa.animalId} fixo propriedadeId={sitio} onFechar={fechar} onSalvo={salvo} />)}
  </>;
}

function SelecaoAcao({ sitio, revisao, aoFechar, aoContinuar }: {
  sitio: number; revisao: number; aoFechar: () => void; aoContinuar: (acao: Acao) => void;
}) {
  const [tipo, setTipo] = useState<Acao['tipo']>('exame');
  const [animalId, setAnimalId] = useState('');
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);
  const termo = useBuscaEstavel(busca);
  // O período do histórico de ações não altera quem está no bezerreiro hoje.
  const path = termo == null ? null : `/participantes${consultaBezerreiro({ pagina, porPagina: ANIMAIS_POR_PAGINA, busca: termo })}`;
  const consulta = useConsultaBezerreiro<Pagina<Participacao>>(path, sitio, revisao);
  const dados = consulta.dados;
  const valido = termo != null && dados?.pagina === pagina && dados.itens.some(p => p.animalId === animalId);
  function mudarPagina(proxima: number) {
    setAnimalId('');
    setPagina(proxima);
  }

  return <PainelCadastro aberto icon={Stethoscope} titulo="Registrar ação sanitária" onFechar={aoFechar}
    detectarAlteracoes={false} largura="ampla" rodape={
      <Button disabled={!valido} onClick={() => aoContinuar({ tipo, animalId })}>Continuar</Button>
    }>
    <div className="grid min-w-0 gap-3">
      <CampoFormulario id="acao-bezerreiro" rotulo="Ação">
        {props => <SelectCampo {...props} value={tipo} onValueChange={v => setTipo(v as Acao['tipo'])}
          aria-describedby={tipo === 'protocolo' ? 'acao-bezerreiro-descricao' : undefined}>
          <option value="exame">Exame</option>
          <option value="ocorrencia">Ocorrência sanitária</option>
          <option value="protocolo">Protocolo sanitário</option>
          <option value="aplicacao">Aplicação / vacinação</option>
        </SelectCampo>}
      </CampoFormulario>
      {tipo === 'protocolo' && <p id="acao-bezerreiro-descricao" className="text-sm text-ink-3">
        Acompanhe as tarefas em Sanidade → Agenda. O histórico mostra exames, ocorrências e aplicações.
      </p>}
      <BuscaLista rotulo="Buscar bezerro por brinco ou nome" placeholder="Buscar bezerro por brinco ou nome"
        valor={busca} maxLength={100} onChange={v => { setBusca(v); mudarPagina(1); }} />
      <EstadoConsulta {...consulta} carregando={termo == null || !dados}>
        {dados && <>
          <ListaSelecaoAnimal rotulo="Bezerros do sítio" colunas={['Brinco', 'Nome', 'Lote']}
            itens={dados.itens.map(p => ({
              id: p.animalId, nome: p.animal.brinco, detalhe: p.animal.nome ?? 'Sem nome', origem: p.perfil.lote.nome,
            }))} selecionado={animalId} onSelecionar={setAnimalId} />
          <PaginacaoSelecaoAnimal pagina={pagina} total={dados.total} onMudar={mudarPagina} substantivo="bezerros" />
        </>}
      </EstadoConsulta>
    </div>
  </PainelCadastro>;
}
