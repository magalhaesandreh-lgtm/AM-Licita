import type { ItemPrecificacao } from './models';

/**
 * Custos de compra que entram no preço além do produto, do frete e dos rateios:
 *  - antecipação parcial do ICMS-PI: quem compra de fora do Piauí para revender paga a diferença entre a
 *    alíquota interna do PI (22,5%) e a interestadual da origem (7% Sul/Sudeste sem ES; 12% demais; 4% importado);
 *  - reserva de ata: percentual sobre o produto para segurar o preço durante a vigência da ata;
 *  - montagem/instalação por unidade.
 * Fórmula do mínimo (Rafael, 23/12/2026):
 *   mínimo = (produto × (1 + antecipação + reserva) + frete + montagem + rateios) ÷ (1 − imposto − margem)
 */

export const ALIQUOTA_INTERNA_PI = 22.5;

export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'] as const;
/** Origem de produto importado (alíquota interestadual de 4%, Resolução do Senado 13/2012). */
export const ORIGEM_IMPORTADO = 'IMPORTADO';

/** Sul e Sudeste, exceto o Espírito Santo, mandam para o Nordeste com 7%. */
const UFS_7 = ['MG', 'PR', 'RJ', 'RS', 'SC', 'SP'];

export function aliquotaInterestadual(origem?: string | null): number | null {
    if (!origem) return null;
    if (origem === ORIGEM_IMPORTADO) return 4;
    if (origem === 'PI') return null;
    return UFS_7.includes(origem) ? 7 : 12;
}

/** Percentual de antecipação pela origem (0 quando a compra é no Piauí ou a origem não foi informada). */
export function antecipacaoPelaOrigem(origem?: string | null): number {
    const inter = aliquotaInterestadual(origem);
    return inter === null ? 0 : Math.round((ALIQUOTA_INTERNA_PI - inter) * 100) / 100;
}

export function rotuloOrigem(origem?: string | null): string {
    if (!origem) return 'origem não informada';
    if (origem === ORIGEM_IMPORTADO) return 'produto importado';
    return origem === 'PI' ? 'compra no Piauí' : `fornecedor em ${origem}`;
}

/** Percentual de antecipação que vale para o item: o manual, se informado, ou o calculado pela origem. */
export function antecipacaoDoItem(item: Pick<ItemPrecificacao, 'ufOrigem' | 'antecipacaoPctManual'>): number {
    if (item.antecipacaoPctManual !== undefined && item.antecipacaoPctManual !== null) return item.antecipacaoPctManual;
    return antecipacaoPelaOrigem(item.ufOrigem);
}

export interface CustosCompra {
    antecipacaoPct: number;
    antecipacaoUnit: number;
    reservaPct: number;
    reservaUnit: number;
    montagemUnit: number;
    total: number;
}

/** Antecipação, reserva e montagem por unidade, calculadas sobre o custo do produto. */
export function custosDeCompra(item: Pick<ItemPrecificacao, 'ufOrigem' | 'antecipacaoPctManual' | 'reservaAtaPct' | 'montagemUnit'>, custoProduto: number): CustosCompra {
    const antecipacaoPct = antecipacaoDoItem(item);
    const reservaPct = item.reservaAtaPct || 0;
    const base = custoProduto > 0 ? custoProduto : 0;
    const antecipacaoUnit = base * antecipacaoPct / 100;
    const reservaUnit = base * reservaPct / 100;
    const montagemUnit = item.montagemUnit || 0;
    return { antecipacaoPct, antecipacaoUnit, reservaPct, reservaUnit, montagemUnit, total: antecipacaoUnit + reservaUnit + montagemUnit };
}

/** Preço para uma margem: custo total ÷ (1 − imposto − margem). null se imposto + margem >= 100%. */
export function precoParaMargem(custoTotal: number, aliquotaPct: number, margemPct: number): number | null {
    const divisor = 1 - aliquotaPct / 100 - margemPct / 100;
    return custoTotal > 0 && divisor > 0 ? custoTotal / divisor : null;
}

/** Margem (sobre o preço final) que sobra vendendo por `preco`. */
export function margemNoPreco(preco: number, custoTotal: number, aliquotaPct: number): { lucroUnit: number; margemPct: number } {
    const lucroUnit = preco * (1 - aliquotaPct / 100) - custoTotal;
    return { lucroUnit, margemPct: preco > 0 ? (lucroUnit / preco) * 100 : 0 };
}
