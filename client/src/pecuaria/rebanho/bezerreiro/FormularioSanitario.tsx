import { lazy } from 'react';
import { PainelCadastroSobDemanda } from '@/financeiro/PainelCadastroSobDemanda';
import type { TipoFatoSanitario } from '../sanidade/FormFatoSanitario';

const FormAplicacaoServico = lazy(() => import('../sanidade/FormAplicacaoServico').then(m => ({ default: m.FormAplicacaoServico })));
const FormFatoSanitario = lazy(() => import('../sanidade/FormFatoSanitario').then(m => ({ default: m.FormFatoSanitario })));

export type AcaoSanitaria = { tipo: TipoFatoSanitario | 'aplicacao'; animalId: string };

export function FormularioSanitario({ tipo, animalId, sitio, cadastroInicial, onFechar, onSalvo }: AcaoSanitaria & {
  sitio: number; cadastroInicial?: string; onFechar: () => void; onSalvo: () => void;
}) {
  return <PainelCadastroSobDemanda titulo="Ação sanitária" onFechar={onFechar}>
    {tipo === 'aplicacao'
      ? <FormAplicacaoServico propriedadeFixa animalId={animalId} propriedadeId={sitio} onFechar={onFechar} onSalvo={onSalvo} />
      : <FormFatoSanitario tipo={tipo} animalInicial={animalId} fixo cadastroInicial={cadastroInicial} propriedadeId={sitio} onFechar={onFechar} onSalvo={onSalvo} />}
  </PainelCadastroSobDemanda>;
}
