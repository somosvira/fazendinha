import { ICONES_TABELA } from '@/components/iconesTabela';
import { ListaBezerreiro, type ListaBezerreiroProps } from './ListaBezerreiro';

export function ListaColostro<T>(props: ListaBezerreiroProps<T>) {
  return <ListaBezerreiro icone={ICONES_TABELA.leite} {...props} />;
}
