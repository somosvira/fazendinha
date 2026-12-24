// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen,fireEvent,waitFor} from '@testing-library/react';
import {RelatoriosPecuaria} from '../rebanho/reproducao/RelatoriosPecuaria';
import type {ReactNode} from 'react';
import {consultarFonte} from './fontes';
import {periodoPadrao} from '../rebanho/reproducao/periodo-consulta';
vi.mock('../rebanho/reproducao/ConsultaPorSitio',()=>({ConsultaPorSitio:({children,cabecalho}:{children:(id:number)=>ReactNode;cabecalho?:(controle:ReactNode)=>ReactNode})=><>{cabecalho?.(null)}{children(2)}</>}));
vi.mock('../rebanho/reproducao/RelatorioPartos',()=>({RelatorioPartos:()=> <p>Consulta de partos</p>}));
vi.mock('../rebanho/reproducao/IndicadoresReprodutivos',()=>({IndicadoresReprodutivos:()=> <p>Consulta de indicadores</p>}));
vi.mock('../rebanho/leite/RelatoriosLeite',()=>({RelatoriosLeite:()=>null}));
vi.mock('./fontes',()=>({consultarFonte:vi.fn(async()=>({linhas:[],total:0,pagina:1,porPagina:12,paginado:true}))}));
vi.mock('./PainelFiltrosRelatorio',()=>({PainelFiltrosRelatorio:()=>null}));
vi.mock('./ContextoRelatorio',()=>({ContextoRelatorio:()=>null}));
afterEach(()=>{cleanup();vi.clearAllMocks();window.history.replaceState(null,'','/')});
it('deep-link e histórico mantêm a aba indicada na URL sem retornar a partos',()=>{
 window.history.replaceState(null,'','/pecuaria/relatorios?tipo=indicadores&sitio=2');
 render(<RelatoriosPecuaria podeLancar={false}/>);
 expect(screen.getByText('Consulta de indicadores')).toBeTruthy();
 expect(screen.getByRole('tab',{name:'Indicadores reprodutivos'}).getAttribute('aria-selected')).toBe('true');
 expect(screen.getByRole('tablist').getAttribute('data-variant')).toBe('line');
 window.history.pushState(null,'','/pecuaria/relatorios?tipo=partos&sitio=2');fireEvent(window,new PopStateEvent('popstate'));
 expect(screen.getByText('Consulta de partos')).toBeTruthy();
});
it('personaliza o relatório com o período padrão efetivo, campos visíveis e critério de revisão da busca', async()=>{
  window.history.replaceState(null,'','/pecuaria/relatorios?tipo=acompanhamento&relatorio=perdas&sitio=2');
  render(<RelatoriosPecuaria podeLancar={false}/>);
  fireEvent.change(await screen.findByRole("textbox",{name:"Buscar nesta página"}),{target:{value:"Camila"}});
  fireEvent.click(screen.getByRole('button',{name:'Personalizar'}));
  expect(window.location.pathname).toBe('/relatorios/novo');
  const params = new URLSearchParams(window.location.search);
  const periodo=periodoPadrao("indicadores");
  expect(params.get('inicio')).toBe(periodo.inicio);
  expect(params.get('fim')).toBe(periodo.fim);
  expect(params.get('fonte')).toBe('perdas');
  expect(params.get('propriedadeId')).toBe('2');
  expect(params.getAll('campo')).toContain('animal');
  expect(params.get('revisar')).toBe('1');
  expect(window.location.search).not.toContain("Camila");
});

it('catálogo conserva fonte, período e animal sem restaurar um sítio antigo ou campos estranhos',async()=>{
  window.history.replaceState(null,'','/pecuaria/relatorios?tipo=catalogo&relatorio=custos&sitio=1&inicio=2026-01-01&fim=2026-10-27&animalId=animal-a&campo=velho');
  render(<RelatoriosPecuaria podeLancar={false}/>);
  await waitFor(()=>expect(consultarFonte).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button',{name:'Personalizar campos'}));
  fireEvent.click(await screen.findByRole('checkbox',{name:/Identidade do componente/}));
  fireEvent.click(screen.getByRole('checkbox',{name:/Data do fato/}));
  fireEvent.click(screen.getByRole('button',{name:'Concluir seleção'}));
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button',{name:'Personalizar'}));
  expect(window.location.pathname).toBe('/relatorios/novo');
  const params = new URLSearchParams(window.location.search);
  expect(params.getAll('campo')).toEqual(['descricao','natureza','finalidade','estado','valor','visibilidade','id']);
  expect(params.getAll('campo')).not.toContain('velho');
  params.delete('campo');
  expect(Object.fromEntries(params)).toEqual({
    fonte:'custos',propriedadeId:'2',inicio:'2026-01-01',fim:'2026-10-27',animalId:'animal-a',
  });
});
