import type { Produto } from './models';

/**
 * Base de preços: o preço de compra, convertido para a unidade em que o órgão compra, contra o preço de venda.
 *  - custo posto = preço da embalagem ÷ unidades na embalagem × (1 + frete e outros custos);
 *  - mínimo para compensar = custo posto × 1,21 (piso da AM em 2027, Simples pelo DAS, já com 10% de lucro líquido);
 *  - empate = abaixo disso a venda dá prejuízo. O piso 1,21 embute imposto + 10% de lucro: 1 − 1/1,21 = 17,36%,
 *    logo o imposto é 7,36% e o empate é custo ÷ (1 − 0,0736).
 */
export const PISO_VENDA = 1.21;
export const LUCRO_DO_PISO = 0.1;
export const IMPOSTO_DO_PISO = 1 - 1 / PISO_VENDA - LUCRO_DO_PISO;
export const FRETE_PADRAO_PCT = 5;
/** Preço com mais de 90 dias precisa ser reconfirmado com o fornecedor antes de virar custo. */
export const DIAS_VALIDADE_PRECO = 90;

export type Situacao = 'COMPENSA' | 'APERTADO' | 'NAO_COMPENSA' | 'SEM_VENDA';

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  COMPENSA: 'Compensa',
  APERTADO: 'Apertado',
  NAO_COMPENSA: 'Não compensa',
  SEM_VENDA: 'Sem venda para comparar',
};

type DadosPreco = Pick<Produto, 'precoBase' | 'qtdEmbalagem' | 'custoExtraPct'>;

export function custoUnitario(p: DadosPreco): number {
  const qtd = p.qtdEmbalagem && p.qtdEmbalagem > 0 ? p.qtdEmbalagem : 1;
  return p.precoBase / qtd;
}

export function custoPosto(p: DadosPreco): number {
  return custoUnitario(p) * (1 + (p.custoExtraPct ?? FRETE_PADRAO_PCT) / 100);
}

export function minimoVenda(p: DadosPreco): number {
  return custoPosto(p) * PISO_VENDA;
}

/** Lucro por unidade depois do imposto, vendendo a `venda`. */
export function lucroUnitario(p: DadosPreco, venda: number): number {
  return venda * (1 - IMPOSTO_DO_PISO) - custoPosto(p);
}

export function avaliar(p: DadosPreco, venda?: number | null): Situacao {
  if (!venda || venda <= 0) return 'SEM_VENDA';
  if (lucroUnitario(p, venda) < 0) return 'NAO_COMPENSA';
  return venda >= minimoVenda(p) ? 'COMPENSA' : 'APERTADO';
}

export function precoVencido(dataPreco?: string, hoje: Date = new Date()): boolean {
  if (!dataPreco) return false;
  const dias = (hoje.getTime() - new Date(`${dataPreco}T12:00:00`).getTime()) / 86400000;
  return dias > DIAS_VALIDADE_PRECO;
}
