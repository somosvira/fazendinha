import { CalendarDays, Moon, Sun, Sunset } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TabelaFinanceira } from '@/financeiro/financeiro-ui';
import { formatarDataBR } from '../lib/rotulos';
import { formatarLitros } from './modelo';
import { situacaoOrdenha } from './visuais-leite';
import type { RegistroOrdenhaConsulta } from './parcelas-types';

const NATUREZAS = [['COMERCIAL', 'Comercial'], ['NAO_COMERCIAL', 'Não comercial'], ['COLOSTRO', 'Colostro']] as const;
const iconeOrdenha = (r: RegistroOrdenhaConsulta) => r.ordem === 1 ? Sun : r.ordem === 2 ? Sunset : Moon;

export function TabelaOrdenhasPorDia({ itens, abrir, podeLancar, exibirDatas }: { itens: RegistroOrdenhaConsulta[]; abrir: (registro: RegistroOrdenhaConsulta) => void; podeLancar: boolean; exibirDatas?: boolean }) {
  const ordenados = [...itens].sort((a, b) => b.dataOperacional.localeCompare(a.dataOperacional) || a.ordem - b.ordem);
  const variosDias = exibirDatas ?? new Set(ordenados.map(r => r.dataOperacional)).size > 1;
  const acao = (r: RegistroOrdenhaConsulta) => r.situacao === 'CONFIRMADA' || !podeLancar ? 'Consultar' : 'Editar registro';
  return <TabelaFinanceira rotulo="Ordenhas registradas" itens={ordenados} chaveDe={r => r.id} onAbrir={abrir} iconeDe={iconeOrdenha}
    grupos={variosDias ? {
      de: r => r.dataOperacional,
      rotulo: data => `Ordenhas de ${formatarDataBR(data)}`,
      titulo: data => <time dateTime={data} className="inline-flex items-center gap-2"><CalendarDays size={17} aria-hidden />{formatarDataBR(data)}</time>,
      resumo: (_, registros) => { const litros = registros.reduce((s, r) => s + (r.litros ?? 0), 0); return `${registros.length} ${registros.length === 1 ? 'ordenha' : 'ordenhas'} · ${formatarLitros(litros)}`; },
    } : undefined}
    colunas={[
      { chave: 'ordenha', titulo: 'Ordenha', principal: true, larguraMinima: 160, celula: r => <strong>{r.nome}</strong> },
      ...NATUREZAS.map(([natureza, titulo]) => ({ chave: natureza, titulo, alinhamento: 'direita' as const, larguraMinima: 110, celula: (r: RegistroOrdenhaConsulta) => { const litros = r.porNatureza.find(p => p.natureza === natureza)?.litros; return litros == null ? null : formatarLitros(litros); } })),
      { chave: 'total', titulo: 'Total', alinhamento: 'direita', larguraMinima: 110, celula: r => <strong>{r.litros == null ? 'Não aferido' : formatarLitros(r.litros)}</strong> },
      { chave: 'situacao', titulo: 'Situação', noTitulo: true, larguraMinima: 140, celula: r => <Badge variant="outline">{situacaoOrdenha(r)}</Badge> },
      { chave: 'acao', titulo: 'Ação', acoes: true, larguraMinima: 150, celula: r => <Button data-ordenha-registro={r.id} size="sm" variant="outline" aria-label={`${acao(r)} ${r.nome} de ${formatarDataBR(r.dataOperacional)}`} onClick={e => { e.stopPropagation(); abrir(r); }}>{acao(r)}</Button> },
    ]} />;
}
