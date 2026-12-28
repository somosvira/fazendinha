import {acionarMenuRelatorio} from "../../relatorios/consulta-relatorio.fixture";
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor,act, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RelatorioPartos, type PartoRelatorio, type SnapshotRelatorioPartos } from "./RelatorioPartos";
import { PartosVisual } from "../../relatorios/PartosVisual";
import { reqV4 } from "./api";
vi.mock("./api", () => ({ reqV4: vi.fn() }));
const snapshot:SnapshotRelatorioPartos={versao:1,emitidoEm:'2026-10-14T12:00:00Z',propriedadeId:7,periodo:{inicio:'2026-09-01',fim:'2026-09-30'},totalPartos:0,partos:[]};
beforeEach(()=>{vi.clearAllMocks();vi.mocked(reqV4).mockImplementation(async(path,body)=>path.includes('/partos?')?snapshot:body?{id:'emissao',criadoEm:'2026-10-14',snapshot}:[])});afterEach(cleanup);
async function abrirFiltros(){fireEvent.click(screen.getByRole('button',{name:/^Período e filtros/}));await screen.findByLabelText('Início (inclusive)')}
it('leitor abre consulta atual por GET com sítio explícito e sem emitir',async()=>{render(<RelatorioPartos propriedadeId={7} podeLancar={false}/>);await screen.findAllByText('Nenhum parto válido neste período.');expect(reqV4).toHaveBeenCalledWith(expect.stringMatching(/partos\?propriedadeId=7&inicio=/),undefined,'GET',7);expect(screen.queryByRole('button',{name:'Preservar emissão'})).toBeNull();expect(vi.mocked(reqV4).mock.calls.every(([,b])=>!b)).toBe(true)});
it('salvar emissão é separado da consulta e conserva chave após falha',async()=>{let falhou=false;vi.mocked(reqV4).mockImplementation(async(path,body)=>{if(path.includes('/partos?'))return snapshot;if(!body)return [];if(!falhou){falhou=true;throw Error('Resposta perdida')}return{id:'emissao',criadoEm:'2026-10-14',snapshot}});render(<RelatorioPartos propriedadeId={7} podeLancar/>);await acionarMenuRelatorio('Preservar emissão');await screen.findByRole('alert');await acionarMenuRelatorio('Preservar emissão');await screen.findByText('Emissão preservada');const escritas=vi.mocked(reqV4).mock.calls.filter(([,b])=>b);expect(escritas).toHaveLength(2);expect(escritas[0]).toEqual(escritas[1]);expect(escritas[0]).toEqual(['/reproducao/relatorios/emissoes',expect.objectContaining({propriedadeId:7,tipo:'PARTOS',filtros:snapshot.periodo}),'POST',7])});
it('resposta atrasada de outro sítio não aparece após trocar escopo',async()=>{let resolver!:(v:SnapshotRelatorioPartos)=>void;vi.mocked(reqV4).mockImplementation(async path=>path.includes('/partos?')?new Promise<SnapshotRelatorioPartos>(r=>{resolver=r}):[]);const{rerender}=render(<RelatorioPartos propriedadeId={7} podeLancar={false}/>);await waitFor(()=>expect(resolver).toBeTypeOf('function'));const anterior=resolver;rerender(<RelatorioPartos propriedadeId={8} podeLancar={false}/>);await act(async()=>anterior(snapshot));expect(screen.queryByText('Nenhum parto válido neste período.')).toBeNull()});
it('reabre snapshot sem recalcular e carrega o período salvo nos filtros',async()=>{const salvo={...snapshot,periodo:{inicio:'2025-01-01',fim:'2025-12-31'}};vi.mocked(reqV4).mockImplementation(async path=>path.includes('/partos?')?snapshot:path.includes('/emissoes/antiga')?{id:'antiga',snapshot:salvo}:[{id:'antiga',criadoEm:'2026-01-02T12:00:00Z'}]);render(<RelatorioPartos propriedadeId={7} podeLancar={false}/>);await screen.findAllByText('Nenhum parto válido neste período.');const antes=vi.mocked(reqV4).mock.calls.length;await acionarMenuRelatorio('Emissões anteriores');fireEvent.click(await screen.findByRole('button',{name:/Emitido em 02\/01\/2026/}));await screen.findByText('Emissão preservada');expect(vi.mocked(reqV4).mock.calls.slice(antes)).toEqual([['/reproducao/relatorios/emissoes/antiga?propriedadeId=7',undefined,'GET',7]]);await abrirFiltros();expect(screen.getByLabelText('Início (inclusive)')).toHaveProperty('value','01/01/2025');expect(screen.getByLabelText('Fim (inclusive)')).toHaveProperty('value','31/12/2025')});
it('datas editadas mantêm o resultado até aplicar explicitamente',async()=>{render(<RelatorioPartos propriedadeId={7} podeLancar={false}/>);await screen.findAllByText('Nenhum parto válido neste período.');await abrirFiltros();const antes=vi.mocked(reqV4).mock.calls.length;fireEvent.change(screen.getByLabelText('Início (inclusive)'),{target:{value:'2026-08-01'}});expect(reqV4).toHaveBeenCalledTimes(antes)});
it('retry de emissão preservada repete o ID sem consultar fatos vivos',async()=>{let falhou=false;vi.mocked(reqV4).mockImplementation(async path=>{if(path.includes('/partos?'))return snapshot;if(path.includes('/emissoes/antiga')){if(!falhou){falhou=true;throw Error('Falha na abertura')}return{id:'antiga',snapshot}}return[{id:'antiga',criadoEm:'2026-01-02T12:00:00Z'}]});render(<RelatorioPartos propriedadeId={7} podeLancar={false}/>);await screen.findAllByText('Nenhum parto válido neste período.');await acionarMenuRelatorio('Emissões anteriores');fireEvent.click(await screen.findByRole('button',{name:/Emitido em 02\/01\/2026/}));await screen.findByRole('alert');const antes=vi.mocked(reqV4).mock.calls.length;fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));await screen.findByText('Emissão preservada');expect(vi.mocked(reqV4).mock.calls.slice(antes)).toEqual([['/reproducao/relatorios/emissoes/antiga?propriedadeId=7',undefined,'GET',7]])});

it('autoriza impressão e CSV sem exigir permissão para lançar',async()=>{
  render(<RelatorioPartos propriedadeId={7} podeLancar={false} podeExportar/>);
  await screen.findAllByText('Nenhum parto válido neste período.');
  expect(screen.getByRole('button',{name:'Imprimir ficha'})).toHaveProperty('disabled', false);
  fireEvent.keyDown(screen.getByRole('button',{name:'Exportar e gerenciar relatório'}),{key:'ArrowDown'});
  expect(await screen.findByRole('menuitem',{name:'Exportar CSV'})).toBeTruthy();
  expect(screen.queryByRole('menuitem',{name:'Preservar emissão'})).toBeNull();
});

it("ordena a consulta visual inteira sem reordenar o snapshot emitido", () => {
  const p: PartoRelatorio = { id: "p", versao: 1, matriz: { id: "a", brinco: "001", nome: null }, data: "2026-09-01", ocorridoEm: null, horarioEstimado: false, desfecho: "NASCIMENTO", tipo: "NORMAL", induzido: null, dificuldade: null, assistenciaDescricao: null, retencaoPlacenta: null, responsavel: null, observacao: null, lancador: null, criadoEm: "2026-09-01", ocorrenciasRetencaoPlacenta: [], pesosMatriz: [], escoresMatriz: [], crias: [] };
  const partos = Array.from({ length: 9 }, (_, i) => ({ ...p, id: `p${i}`, data: `2026-09-0${i + 1}`, matriz: { ...p.matriz, brinco: `Vaca ${i + 1}` } }));
  const ids = partos.map(p => p.id);
  render(<PartosVisual snapshot={{ ...snapshot, totalPartos: partos.length, partos }} />);
  const tabela = within(screen.getByRole("table", { name: "Partos do período" }));
  expect(tabela.queryByText("Vaca 1")).toBeNull();
  fireEvent.click(tabela.getByRole("columnheader", { name: "Matriz" }));
  expect(tabela.getAllByRole("row")[1].textContent).toContain("Vaca 1");
  expect(tabela.getByRole("columnheader", { name: "Matriz" }).getAttribute("aria-sort")).toBe("ascending");
  expect(partos.map(p => p.id)).toEqual(ids);
});
