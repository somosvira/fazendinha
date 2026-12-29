import instituicoes from "../dados/instituicoes.json";

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
const catalogo = instituicoes.map(({ ispb, nome, codigo, nomeReduzido }) => ({
  ispb, nome, codigo, termos: normalizar(`${nome} ${nomeReduzido} ${codigo ?? ""} ${ispb}`),
}));

export function buscarInstituicoes(busca: string) {
  const termo = normalizar(busca.trim());
  if (!termo) return [];
  const correspondeAoCodigo = (i: typeof catalogo[number]) => i.codigo === termo || i.ispb === termo;
  return catalogo.filter(i => i.termos.includes(termo))
    .sort((a, b) => Number(correspondeAoCodigo(b)) - Number(correspondeAoCodigo(a)))
    .slice(0, 50);
}
