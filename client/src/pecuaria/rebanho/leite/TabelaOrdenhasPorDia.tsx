import { CalendarDays, House, Moon, Sun, Sunset } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TabelaFinanceira, type GruposTabela } from '@/financeiro/financeiro-ui';
import { formatarDataBR } from '../lib/rotulos';
import { formatarLitros } from './modelo';
import { situacaoOrdenha } from './visuais-leite';
import type { RegistroOrdenhaConsulta } from './parcelas-types';

const NATUREZAS = [['COMERCIAL', 'Comercial'], ['NAO_COMERCIAL', 'Não comercial'], ['COLOSTRO', 'Colostro']] as const;
const iconeOrdenha = (r: RegistroOrdenhaConsulta) => r.ordem === 1 ? Sun : r.ordem === 2 ? Sunset : Moon;
const resumoOrdenhas = (registros: RegistroOrdenhaConsulta[]) => { const litros = registros.reduce((s, r) => s + (r.litros ?? 0), 0); return `${registros.length} ${registros.length === 1 ? 'ordenha' : 'ordenhas'} · ${formatarLitros(litros)}`; };

export function TabelaOrdenhasPorDia({ itens, abrir, podeLancar, exibirDatas, consolidado = false }: { itens: RegistroOrdenhaConsulta[]; abrir: (registro: RegistroOrdenhaConsulta) => void; podeLancar: boolean; exibirDatas?: boolean; consolidado?: boolean }) {
  const ordenados = [...itens].sort((a, b) => b.dataOperacional.localeCompare(a.dataOperacional) || (a.sitio ?? '').localeCompare(b.sitio ?? '', 'pt-BR') || a.ordem - b.ordem);
  // Um dia só: o campo de data do topo já diz qual é; a tabela não repete a data.
  const variosDias = exibirDatas ?? new Set(ordenados.map(r => r.dataOperacional)).size > 1;
  const acao = (r: RegistroOrdenhaConsulta) => r.situacao === 'CONFIRMADA' || !podeLancar || consolidado ? 'Consultar' : 'Editar registro';
  const nomeSitio = (r: RegistroOrdenhaConsulta) => r.sitio ?? 'Sítio não identificado';
  // Faixas usam a mesma caixa de ícone das ordenhas: ícones e nomes ficam na mesma coluna.
  const tituloSitio = (sitio: string) => <span className="tabela-item-com-icone ordenhas-faixa ordenhas-faixa-sitio"><span className="tabela-item-icone" aria-hidden><House size={17} aria-hidden /></span>{sitio}</span>;
  const sitios = (registros: RegistroOrdenhaConsulta[]) => [...new Set(registros.map(nomeSitio))];
  const grupos: GruposTabela<RegistroOrdenhaConsulta> | undefined = variosDias ? {
    de: r => r.dataOperacional,
    rotulo: data => `Ordenhas de ${formatarDataBR(data)}`,
    // Em Todos os sítios, dia com um único sítio vira uma faixa só: data · sítio.
    titulo: (data, registros) => { const unico = consolidado && sitios(registros).length === 1 ? sitios(registros)[0] : null;
      return <span className="tabela-item-com-icone ordenhas-faixa ordenhas-faixa-dia"><span className="tabela-item-icone" aria-hidden><CalendarDays size={17} aria-hidden /></span><time dateTime={data}>{formatarDataBR(data)}</time>{unico && <span className="ordenhas-faixa-sitio-unico"><House size={15} aria-hidden />{unico}</span>}</span>; },
    resumo: (_, registros) => resumoOrdenhas(registros),
    subgrupo: consolidado ? { de: nomeSitio, titulo: tituloSitio, resumo: (_, registros) => resumoOrdenhas(registros) } : undefined,
  } : consolidado ? {
    // Um dia em Todos os sítios: só as faixas dos sítios.
    de: nomeSitio, rotulo: sitio => `Ordenhas de ${sitio}`, titulo: tituloSitio, resumo: (_, registros) => resumoOrdenhas(registros),
  } : undefined;
  return <TabelaFinanceira rotulo="Ordenhas registradas" itens={ordenados} chaveDe={r => r.id} onAbrir={abrir} iconeDe={iconeOrdenha}
    grupos={grupos}
    colunas={[
      { chave: 'ordenha', titulo: 'Ordenha', principal: true, larguraMinima: 160, celula: r => <strong>{r.nome}</strong> },
      ...NATUREZAS.map(([natureza, titulo]) => ({ chave: natureza, titulo, alinhamento: 'direita' as const, larguraMinima: 110, celula: (r: RegistroOrdenhaConsulta) => { const litros = r.porNatureza.find(p => p.natureza === natureza)?.litros; return litros == null ? null : formatarLitros(litros); } })),
      { chave: 'total', titulo: 'Total', alinhamento: 'direita', larguraMinima: 110, celula: r => <strong>{r.litros == null ? 'Não aferido' : formatarLitros(r.litros)}</strong> },
      { chave: 'situacao', titulo: 'Situação', noTitulo: true, larguraMinima: 140, celula: r => <Badge variant="outline">{situacaoOrdenha(r)}</Badge> },
      { chave: 'acao', titulo: 'Ação', acoes: true, larguraMinima: 150, celula: r => <Button data-ordenha-registro={r.id} size="sm" variant="outline" aria-label={`${acao(r)} ${r.nome}${consolidado && r.sitio ? ` (${r.sitio})` : ''} de ${formatarDataBR(r.dataOperacional)}`} onClick={e => { e.stopPropagation(); abrir(r); }}>{acao(r)}</Button> },
    ]} />;
}
