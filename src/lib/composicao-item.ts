import type { ItemPrecificacao } from './models';
import type { CalculatedItemMetrics } from './pricing-calculator';
import { margemNoPreco, precoParaMargem, rotuloOrigem } from './composicao-preco';

/**
 * Composição do preço de um item, linha a linha, para a tela "Composição" e o PDF de decisão do cliente.
 * Mostra tudo o que entrou no mínimo: produto, ICMS antecipado, reserva, frete, montagem, rateios, imposto e margem.
 */

type ItemCalc = ItemPrecificacao & { metrics: CalculatedItemMetrics };

const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = (v: number) => brlFmt.format(v || 0);
const pct = (v: number, casas = 1) => `${(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;

export interface LinhaComposicao {
    rotulo: string;
    valor: number;
    /** Linha de soma (custo total, preço). */
    total?: boolean;
}

export interface CenarioPreco {
    rotulo: string;
    preco: number | null;
    lucroUnit: number | null;
    lucroTotal: number | null;
    margemPct: number | null;
    /** Quanto o preço fica abaixo do teto (%), negativo se acima. */
    abaixoTetoPct: number | null;
    destaque?: boolean;
}

export interface ComposicaoItem {
    linhas: LinhaComposicao[];
    custoTotal: number;
    aliquotaPct: number;
    margemAlvoPct: number;
    /** Preço mínimo para a margem desejada. */
    minimo: number | null;
    teto: number | null;
    cenarios: CenarioPreco[];
}

export function composicaoDoItem(item: ItemCalc, margemAlvoPct: number, teto: number | null, precoAtual?: number | null): ComposicaoItem {
    const m = item.metrics;
    const linhas: LinhaComposicao[] = [{ rotulo: `Custo do produto${item.marca ? ` (${item.marca}${item.modelo ? ` ${item.modelo}` : ''})` : ''}${m.estimado ? ' - estimado' : ''}`, valor: m.custoProdutoUnit }];
    if (m.antecipacaoUnit > 0) linhas.push({ rotulo: `(+) Antecipação do ICMS-PI ${pct(m.antecipacaoPct)} (${rotuloOrigem(item.ufOrigem)})`, valor: m.antecipacaoUnit });
    else if (item.ufOrigem === 'PI') linhas.push({ rotulo: '(+) Antecipação do ICMS-PI: não há (compra no Piauí)', valor: 0 });
    if (m.reservaUnit > 0) linhas.push({ rotulo: `(+) Reserva de ata ${pct(m.reservaPct)}`, valor: m.reservaUnit });
    linhas.push({ rotulo: '(+) Frete', valor: m.freteUnit });
    if (m.montagemUnit > 0) linhas.push({ rotulo: '(+) Montagem / instalação', valor: m.montagemUnit });
    if (m.rateadosUnit > 0.0049) linhas.push({ rotulo: '(+) Despesas fixas e custos do certame (rateio)', valor: m.rateadosUnit });
    linhas.push({ rotulo: '(=) Custo total por unidade', valor: m.custoTotalUnit, total: true });

    const aliquotaPct = item.aliquotaPct || 0;
    const custoTotal = m.custoTotalUnit;
    const minimo = precoParaMargem(custoTotal, aliquotaPct, margemAlvoPct);
    if (minimo !== null) {
        linhas.push({ rotulo: `(+) Imposto do regime ${pct(aliquotaPct, 2)} sobre o preço`, valor: minimo * aliquotaPct / 100 });
        linhas.push({ rotulo: `(+) Lucro ${pct(margemAlvoPct, 0)} sobre o preço`, valor: minimo * margemAlvoPct / 100 });
        linhas.push({ rotulo: `(=) Preço mínimo = custo total ÷ (1 - ${pct(aliquotaPct, 2)} - ${pct(margemAlvoPct, 0)})`, valor: minimo, total: true });
    }

    const cenario = (rotulo: string, preco: number | null, destaque?: boolean): CenarioPreco => {
        if (preco === null || !(preco > 0) || !(custoTotal > 0)) return { rotulo, preco, lucroUnit: null, lucroTotal: null, margemPct: null, abaixoTetoPct: null, destaque };
        const r = margemNoPreco(preco, custoTotal, aliquotaPct);
        return { rotulo, preco, lucroUnit: r.lucroUnit, lucroTotal: r.lucroUnit * (item.qtd || 0), margemPct: r.margemPct, abaixoTetoPct: teto ? ((teto - preco) / teto) * 100 : null, destaque };
    };

    const cenarios: CenarioPreco[] = [];
    if (precoAtual && precoAtual > 0) cenarios.push(cenario('Manter o preço atual', precoAtual, true));
    if (minimo !== null) cenarios.push(cenario(`Preço mínimo (lucro de ${pct(margemAlvoPct, 0)})`, minimo, true));
    for (const mg of [10, 15, 20, 25, 30]) {
        if (Math.abs(mg - margemAlvoPct) < 0.01) continue;
        cenarios.push(cenario(`Lucro de ${mg}%`, precoParaMargem(custoTotal, aliquotaPct, mg)));
    }
    if (m.antecipacaoUnit > 0) {
        const semIcms = custoTotal - m.antecipacaoUnit;
        const p = precoParaMargem(semIcms, aliquotaPct, margemAlvoPct);
        cenarios.push({ ...cenario(`Comprando no Piauí (sem antecipação), lucro de ${pct(margemAlvoPct, 0)}`, p), lucroUnit: p ? p * (1 - aliquotaPct / 100) - semIcms : null, lucroTotal: p ? (p * (1 - aliquotaPct / 100) - semIcms) * (item.qtd || 0) : null, margemPct: p ? margemAlvoPct : null });
    }
    if (teto) cenarios.push(cenario('Vender pelo teto do edital', teto));
    return { linhas, custoTotal, aliquotaPct, margemAlvoPct, minimo, teto, cenarios };
}

/** Texto curto, em 1ª pessoa, para mandar ao cliente decidir entre manter ou subir o preço. */
export function textoDecisaoCliente(item: ItemCalc, c: ComposicaoItem, precoAtual?: number | null): string {
    const und = (item.unidade || 'unidade').toLowerCase();
    const l: string[] = [];
    l.push(`Item ${item.itemNumero} - ${item.descricao.split(/\s[–-]\s/)[0].trim()} (${item.qtd.toLocaleString('pt-BR')} ${und})`);
    l.push('');
    l.push('Como chegamos ao preço, por unidade:');
    c.linhas.forEach(x => l.push(`${x.rotulo}: ${brl(x.valor)}`));
    if (c.teto) l.push(`Teto do edital: ${brl(c.teto)}${c.minimo ? ` (o mínimo fica ${pct(((c.teto - c.minimo) / c.teto) * 100)} abaixo do teto)` : ''}`);
    l.push('');
    const atual = precoAtual && precoAtual > 0 ? c.cenarios.find(s => s.rotulo === 'Manter o preço atual') : null;
    if (atual && atual.lucroUnit !== null && c.minimo) {
        const abaixo = atual.preco! < c.minimo - 0.005;
        l.push(`Hoje o preço está em ${brl(atual.preco!)}: lucro de ${brl(atual.lucroUnit)} por ${und} (${pct(atual.margemPct!)}), ${brl(atual.lucroTotal!)} no total.`);
        const minimo = c.cenarios.find(s => s.rotulo.startsWith('Preço mínimo'));
        if (abaixo && minimo) l.push(`Para ficar com ${pct(c.margemAlvoPct, 0)} de lucro, o preço precisa subir para ${brl(c.minimo)}: lucro de ${brl(minimo.lucroUnit!)} por ${und}, ${brl(minimo.lucroTotal!)} no total.`);
        else l.push(`Esse preço já cobre o lucro de ${pct(c.margemAlvoPct, 0)} (mínimo de ${brl(c.minimo)}).`);
        l.push('');
        l.push(abaixo ? `Decisão: mantemos ${brl(atual.preco!)} ou subimos para ${brl(c.minimo)}?` : `Decisão: mantemos ${brl(atual.preco!)}?`);
    } else if (c.minimo) {
        const minimo = c.cenarios.find(s => s.rotulo.startsWith('Preço mínimo'));
        l.push(`Preço mínimo com ${pct(c.margemAlvoPct, 0)} de lucro: ${brl(c.minimo)}${minimo?.lucroTotal != null ? ` (lucro de ${brl(minimo.lucroTotal)} no total)` : ''}.`);
    }
    const outros = c.cenarios.filter(s => s.rotulo.startsWith('Lucro de') || s.rotulo.startsWith('Comprando no Piauí'));
    if (outros.length) {
        l.push('');
        l.push('Outras opções:');
        outros.forEach(s => { if (s.preco) l.push(`- ${s.rotulo}: ${brl(s.preco)}${s.lucroTotal !== null ? ` (lucro total ${brl(s.lucroTotal)})` : ''}`); });
    }
    return l.join('\n');
}
