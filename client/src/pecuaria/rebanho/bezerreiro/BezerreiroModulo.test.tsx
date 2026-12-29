// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BezerreiroModulo } from './BezerreiroModulo';
import { AcompanhamentoBezerreiro } from './AcompanhamentoBezerreiro';
import { consultarBezerreiro } from './api';
import { setPropriedadeAtiva } from '../../../propriedadeScope';
import { listarPropriedades } from '../../../api/propriedades';
import type { AcompanhamentoAnimal, Configuracao, Participacao } from './types';
vi.mock('../../../api/propriedades',()=>({listarPropriedades:vi.fn(async()=>[])}));
vi.mock('./api',async()=>({...await vi.importActual<typeof import('./api')>('./api'),consultarBezerreiro:vi.fn()}));
const config:Configuracao={vigente:null,coleiras:[],fases:[],perfis:[]};
beforeEach(()=>{vi.clearAllMocks();setPropriedadeAtiva(1);history.replaceState(null,'','/pecuaria/bezerreiro?coleira=coleira-a&fase=fase-v1&historico=true');});
afterEach(cleanup);
describe('Bezerreiro: consultas e acessos',()=>{
  it('abre histórico diretamente e aplica coleira/fase no servidor sem oferecer escrita ao leitor',async()=>{
    vi.mocked(consultarBezerreiro).mockImplementation(async(path)=>path==='/configuracoes'?config:{itens:[],total:0,pagina:1,porPagina:20});
    render(<BezerreiroModulo podeLancar={false}/>);
    await screen.findByText('Nenhum animal corresponde aos filtros. Ajuste ou limpe os critérios.');
    expect(screen.getByRole('button',{name:'Remover filtro: Histórico de saídas'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Regularizar participação'})).toBeNull();
    expect(vi.mocked(consultarBezerreiro).mock.calls.some(([path,sitio])=>path.includes('historico=true')&&path.includes('coleiraId=coleira-a')&&path.includes('faseVersaoId=fase-v1')&&sitio===1)).toBe(true);
  });
  it('mantém falha de consulta distinta de ausência e permite tentar novamente',async()=>{
    let falhar=true;vi.mocked(consultarBezerreiro).mockImplementation(async(path)=>{if(path==='/configuracoes')return config;if(falhar)throw new Error('Conexão indisponível');return {itens:[],total:0,pagina:1};});
    render(<BezerreiroModulo podeLancar={false}/>);await screen.findByText('Conexão indisponível');
    expect(screen.queryByText('Nenhum animal corresponde aos filtros. Ajuste ou limpe os critérios.')).toBeNull();
    falhar=false;fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));await screen.findByText('Nenhum animal corresponde aos filtros. Ajuste ou limpe os critérios.');
  });
  it('troca de rotina mantém as cinco abas e o caminho canônico',async()=>{
    vi.mocked(consultarBezerreiro).mockImplementation(async(path)=>path==='/configuracoes'?config:{itens:[],total:0,pagina:1});
    render(<BezerreiroModulo podeLancar={false}/>);await screen.findByRole('button',{name:'Remover filtro: Histórico de saídas'});
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    fireEvent.click(screen.getByRole('tab',{name:'Sanidade'}));
    await waitFor(()=>expect(location.search).toBe('?aba=sanidade'));
    expect(location.pathname).toBe('/pecuaria/bezerreiro');
  });
  it('conserva acompanhamento depois da saída sem oferecer mudança de fase ou nova saída',async()=>{
    const participacao:Participacao={id:'participacao',animalId:'animal',animal:{id:'animal',brinco:'601',nome:'Lua'},perfilId:'perfil',perfil:{id:'perfil',loteId:'lote',ativo:true,lote:{id:'lote',nome:'Bezerreiro'}},desde:'2026-09-01',ate:'2026-10-20',motivoSaida:'Saída após desmame',versao:2,fases:[]};
    const dados:AcompanhamentoAnimal={animal:participacao.animal,participacoes:[participacao],acompanhamento:null,colostro:[],exames:[],temHistorico:true};
    vi.mocked(consultarBezerreiro).mockResolvedValue(config);
    render(<AcompanhamentoBezerreiro animalId="animal" sitio={1} podeLancar dadosIniciais={dados}/>);
    expect(screen.getByText('Histórico do bezerreiro')).toBeTruthy();
    expect(screen.getByText(/Saída após desmame/)).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Alterar fase'})).toBeNull();
    expect(screen.queryByRole('button',{name:'Movimentar animal'})).toBeNull();
  });
});
describe('Bezerreiro em Consolidado',()=>{
  const participacao=(sitio:{id:number;nome:string})=>({id:`p${sitio.id}`,animalId:`a${sitio.id}`,animal:{id:`a${sitio.id}`,brinco:`B-${sitio.id}`,nome:`Bezerra ${sitio.id}`,dataNascimento:'2026-10-01'},perfilId:'perfil',perfil:{id:'perfil',loteId:'l',ativo:true,lote:{id:'l',nome:'Bezerreiro'},propriedade:sitio},desde:'2026-10-01',ate:null,motivoSaida:null,versao:1,fases:[]}) as unknown as Participacao;
  it('com vários sítios lista bezerros de todos com a coluna Sítio e sem registrar; Acompanhar troca para o sítio do bezerro',async()=>{
    setPropriedadeAtiva(null);history.replaceState(null,'','/pecuaria/bezerreiro?aba=animais');
    vi.mocked(listarPropriedades).mockResolvedValue([{id:1,nome:'Sede',ativo:true},{id:2,nome:'Arrendado',ativo:true}] as never);
    vi.mocked(consultarBezerreiro).mockImplementation(async()=>({itens:[participacao({id:2,nome:'Arrendado'})],total:1,pagina:1,porPagina:20}));
    const selecionar=vi.fn();
    render(<BezerreiroModulo podeLancar onSelecionarSitio={selecionar}/>);
    expect(await screen.findByText('Arrendado')).toBeTruthy();
    expect(screen.getByRole('columnheader',{name:'Sítio'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Regularizar participação'})).toBeNull();
    expect(vi.mocked(consultarBezerreiro).mock.calls.every(([path,sitio])=>path!=='/configuracoes'&&sitio===null)).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'Acompanhar'}));
    expect(selecionar).toHaveBeenCalledWith(2);
  });
  it('Sanidade em Consolidado mostra a coluna Sítio e abrir o bezerro troca para o sítio dele',async()=>{
    setPropriedadeAtiva(null);history.replaceState(null,'','/pecuaria/bezerreiro?aba=sanidade');
    vi.mocked(listarPropriedades).mockResolvedValue([{id:1,nome:'Sede',ativo:true},{id:2,nome:'Arrendado',ativo:true}] as never);
    vi.mocked(consultarBezerreiro).mockImplementation(async()=>({itens:[{id:'f1',animalId:'a2',brinco:'B-2',nome:'Bezerra 2',tipo:'EXAME',data:'2026-10-05',status:'VALIDO',descricao:'PTS',propriedadeId:2,sitio:'Arrendado'}],total:1,pagina:1,porPagina:20}));
    const selecionar=vi.fn();
    render(<BezerreiroModulo podeLancar onSelecionarSitio={selecionar}/>);
    expect(await screen.findByText('Arrendado')).toBeTruthy();
    expect(screen.getByRole('columnheader',{name:'Sítio'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'B-2 · Bezerra 2'}));
    expect(selecionar).toHaveBeenCalledWith(2);
  });
  it('Alimentação em Consolidado lista os fornecimentos de todos os sítios, sem registrar, e abre no sítio da linha',async()=>{
    setPropriedadeAtiva(null);history.replaceState(null,'','/pecuaria/bezerreiro?aba=alimentacao&data=2026-10-05');
    vi.mocked(listarPropriedades).mockResolvedValue([{id:1,nome:'Sede',ativo:true},{id:2,nome:'Arrendado',ativo:true}] as never);
    vi.mocked(consultarBezerreiro).mockImplementation(async()=>({itens:[{id:'o1',data:'2026-10-05',ocorridoEm:null,status:'CONFIRMADO',versao:1,perfilId:'p',ofertaProgramadaId:null,responsavel:'',observacao:null,grupos:[{quantidadeLitros:'4',custoProducao:null}],propriedadeId:2,sitio:'Arrendado'}],total:1,pagina:1,porPagina:20}));
    const pedido=vi.fn();window.addEventListener('terrano:pedir-sitio',pedido as EventListener);
    render(<BezerreiroModulo podeLancar/>);
    expect(await screen.findByText('Arrendado')).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Registrar fornecimento'})).toBeNull();
    expect(screen.queryByRole('heading',{name:'Escolha um sítio'})).toBeNull();
    expect(vi.mocked(consultarBezerreiro).mock.calls.every(([path,sitio])=>path.startsWith('/ofertas')&&sitio===null)).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'Abrir no sítio'}));
    window.removeEventListener('terrano:pedir-sitio',pedido as EventListener);
    expect((pedido.mock.calls[0][0] as CustomEvent<number>).detail).toBe(2);
  });
  it('com um único sítio entrega o sítio ao shell em vez de consolidar',async()=>{
    setPropriedadeAtiva(null);history.replaceState(null,'','/pecuaria/bezerreiro?aba=animais');
    vi.mocked(listarPropriedades).mockResolvedValue([{id:1,nome:'Sede',ativo:true}] as never);
    const selecionar=vi.fn();
    render(<BezerreiroModulo podeLancar onSelecionarSitio={selecionar}/>);
    await waitFor(()=>expect(selecionar).toHaveBeenCalledWith(1));
  });
});

it('mostra o custo pendente sem confundir o subtotal conhecido com custo zero', async () => {
  const { CustosBezerreiro } = await import('./ConsultasBezerreiro');
  vi.mocked(consultarBezerreiro).mockResolvedValue({
    alimentacao: { quantidadeLitros: '59.000', custoConhecido: '0.00', referenciaR07: null, pendencias: 20 },
    sanidade: { custoConhecido: '12.00', pendencias: 1 }, totalConhecido: '12.00', custoCompleto: null, cobertura: 'PARCIAL',
    porAnimal: [{ animalId: 'f', brinco: 'F01', nome: null, litrosAtribuidos: '59.000',
      custoAlimentarAtribuido: '0.00', custoSanitario: '12.00', pendenciasAlimentacao: 20, pendenciasSanidade: 1 }],
  });
  render(<CustosBezerreiro sitio={1} params={new URLSearchParams()} mudar={vi.fn()} revisao={0} />);
  await screen.findByText(/21 pendências/);
  expect(screen.getByText('Total conhecido')).toBeTruthy();
  expect(screen.getAllByText('A apurar').length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByText(/12,00 · parcial/).length).toBeGreaterThanOrEqual(2);
  expect(screen.queryByText(/R\$\s*0,00/)).toBeNull();
});

it('separa custo comprovado de zero e ausência de registro no bezerreiro', async () => {
  const { CustosBezerreiro } = await import('./ConsultasBezerreiro');
  vi.mocked(consultarBezerreiro).mockResolvedValue({
    alimentacao: { quantidadeLitros: '3.000', custoConhecido: '0.00', referenciaR07: null, pendencias: 0 },
    sanidade: { custoConhecido: '0.00', pendencias: 0 }, totalConhecido: '0.00', custoCompleto: null, cobertura: 'PARCIAL',
    porAnimal: [{ animalId: 'f', brinco: 'F01', nome: null, litrosAtribuidos: '3.000',
      custoAlimentarAtribuido: '0.00', custoSanitario: '0.00', temAlimentacao: true, temSanidade: false }],
  });
  render(<CustosBezerreiro sitio={1} params={new URLSearchParams()} mudar={vi.fn()} revisao={0} />);
  await screen.findByText('Total conhecido');
  expect(screen.getAllByText('Sem registro').length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByText(/R\$\s*0,00/).length).toBeGreaterThanOrEqual(2);
});
