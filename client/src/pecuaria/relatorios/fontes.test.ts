import{beforeEach,expect,it,vi}from'vitest';
import{consultarFonte}from'./fontes';
import{reqV4,obterReproducao}from'../rebanho/reproducao/api';
import{consultarIndicadores}from'../rebanho/reproducao/indicadores-api';
vi.mock('../../api/propriedades',()=>({listarPropriedades:vi.fn(async()=>[{id:1,nome:'Sede',apelido:null,ordem:1,ativo:true},{id:2,nome:'Retiro',apelido:null,ordem:2,ativo:true}])}));
vi.mock('../rebanho/reproducao/indicadores-api',()=>({consultarIndicadores:vi.fn()}));
vi.mock('../rebanho/reproducao/api',()=>({reqV4:vi.fn(),obterReproducao:vi.fn()}));
beforeEach(()=>vi.clearAllMocks());
it('fontes complementares recusam resposta de outro sítio antes de adaptar dados',async()=>{vi.mocked(consultarIndicadores).mockResolvedValue({filtros:{propriedadeId:99}} as Awaited<ReturnType<typeof consultarIndicadores>>);await expect(consultarFonte('iep',1,'2026-01-01','2026-10-27')).rejects.toThrow('sítio')});
it('envia filtros tipados, população e página para a consulta completa no servidor',async()=>{vi.mocked(reqV4).mockResolvedValue({propriedadeId:1,linhas:[],total:0,pagina:2,porPagina:12,paginado:true,consultadoEm:''});const filtros=[{campo:'tentativas',operador:'maiorIgual' as const,valor:2}];await consultarFonte('concepcoes',1,'2026-01-01','2026-10-27',2,{filtros,tiposTentativa:['IA'],papeis:['RECEPTORA']});const chamada=vi.mocked(reqV4).mock.calls[0];const params=new URLSearchParams(chamada[0].split('?')[1]);expect(JSON.parse(params.get('filtros')!)).toEqual(filtros);expect(params.get('tiposTentativa')).toBe('IA');expect(params.get('papeis')).toBe('RECEPTORA');expect(params.get('pagina')).toBe('2');expect(chamada[3]).toBe(1)});

it('em Todos os sítios calcula cada sítio e junta as linhas com o sítio',async()=>{vi.mocked(obterReproducao).mockImplementation(async(_a,p)=>({animais:[],tentativas:[{id:`t${p}`,animalId:'a',data:'2026-10-05T00:00:00Z',tipo:'IA',status:'VALIDO',origem:'MANUAL'}]}) as never);const r=await consultarFonte('tentativas',null,'2026-10-01','2026-10-31');expect(obterReproducao).toHaveBeenCalledWith(undefined,1);expect(obterReproducao).toHaveBeenCalledWith(undefined,2);expect(r.escopoConsolidado).toBe(true);expect(r.linhas.map(l=>[l.id,l.sitioConsulta])).toEqual([['1:t1','Sede'],['2:t2','Retiro']])});

it('recusa respostas paginadas de outro sítio',async()=>{
 vi.mocked(reqV4).mockResolvedValue({propriedadeId:2,linhas:[]});
 await expect(consultarFonte('animais',1,'2026-10-01','2026-10-27')).rejects.toThrow('sítio');
});
