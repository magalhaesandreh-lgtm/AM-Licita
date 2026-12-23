import autoTable from 'jspdf-autotable';
import type { CertameUnificado, ItemPrecificacao } from '@/lib/models';
import type { CalculatedItemMetrics } from '@/lib/pricing-calculator';
import type { ComposicaoItem } from '@/lib/composicao-item';
import { criarPdfTimbrado, MARGEM_TIMBRADO, numerarPaginas } from './timbrado';
import { COR_AZUL, destaque, tituloRelatorio } from './relatorio-base';

/**
 * "Decisão do cliente": uma página, em paisagem (regra do André: PDF gerado sai na horizontal), com a
 * composição do preço do item e as opções (manter o preço atual ou subir para o mínimo).
 */

const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = (v: number | null | undefined) => (v === null || v === undefined ? '-' : brlFmt.format(v));
const pct = (v: number | null | undefined, casas = 1) => (v === null || v === undefined ? '-' : `${v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`);

export function generateDecisaoClientePdf(
    certame: Pick<CertameUnificado, 'modalidade' | 'numeroAno' | 'orgao' | 'empresaDestinoNome'>,
    item: ItemPrecificacao & { metrics: CalculatedItemMetrics },
    c: ComposicaoItem,
    precoAtual?: number | null,
) {
    const doc = criarPdfTimbrado({ orientation: 'landscape' });
    const largura = doc.internal.pageSize.getWidth();
    const und = (item.unidade || 'un').toLowerCase();
    let y = tituloRelatorio(doc, `Composição do preço - item ${item.itemNumero}`, `${certame.modalidade} ${certame.numeroAno} - ${certame.orgao}`, [
        `${item.descricao.length > 220 ? `${item.descricao.slice(0, 217)}...` : item.descricao}`,
        `Quantidade: ${item.qtd.toLocaleString('pt-BR')} ${und}${certame.empresaDestinoNome ? `  |  Empresa: ${certame.empresaDestinoNome}` : ''}${c.teto ? `  |  Teto do edital: ${brl(c.teto)}` : ''}`,
    ]);

    const inicio = y;
    const colEsq = 118;
    autoTable(doc, {
        startY: inicio,
        margin: { ...MARGEM_TIMBRADO, right: largura - MARGEM_TIMBRADO.left - colEsq },
        head: [['O que entrou no preço (por unidade)', 'R$']],
        body: c.linhas.map(l => [l.rotulo, brl(l.valor)]),
        theme: 'grid',
        headStyles: { fillColor: COR_AZUL, fontSize: 8.5 },
        styles: { fontSize: 8.3, cellPadding: 1.5 },
        columnStyles: { 1: { halign: 'right', cellWidth: 26 } },
        didParseCell: (d: any) => { if (d.section === 'body' && c.linhas[d.row.index]?.total) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [236, 241, 250]; } },
    });
    const fimEsq = (doc as any).lastAutoTable.finalY as number;

    const xDir = MARGEM_TIMBRADO.left + colEsq + 6;
    autoTable(doc, {
        startY: inicio,
        margin: { ...MARGEM_TIMBRADO, left: xDir },
        head: [['Opção', 'Preço unit.', 'Lucro unit.', 'Lucro total', 'Margem', 'Abaixo do teto']],
        body: c.cenarios.map(s => [s.rotulo, brl(s.preco), brl(s.lucroUnit), brl(s.lucroTotal), pct(s.margemPct), s.abaixoTetoPct === null ? '-' : pct(s.abaixoTetoPct)]),
        theme: 'grid',
        headStyles: { fillColor: COR_AZUL, fontSize: 8, halign: 'center' },
        styles: { fontSize: 7.8, cellPadding: 1.4, halign: 'right' },
        columnStyles: { 0: { halign: 'left', cellWidth: 50 } },
        didParseCell: (d: any) => {
            if (d.section !== 'body') return;
            const s = c.cenarios[d.row.index];
            if (s?.destaque) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [236, 241, 250]; }
            if (d.column.index === 2 && s?.lucroUnit !== null && (s?.lucroUnit ?? 0) < 0) d.cell.styles.textColor = [153, 27, 27];
        },
    });
    const fimDir = (doc as any).lastAutoTable.finalY as number;
    y = Math.max(fimEsq, fimDir) + 5;

    const minimo = c.cenarios.find(s => s.rotulo.startsWith('Preço mínimo'));
    const atual = precoAtual && precoAtual > 0 ? c.cenarios.find(s => s.rotulo === 'Manter o preço atual') : null;
    let texto: string;
    if (atual && c.minimo && atual.preco! < c.minimo - 0.005) {
        texto = `Manter ${brl(atual.preco)} (lucro de ${brl(atual.lucroTotal)} no total, ${pct(atual.margemPct)}) ou subir para ${brl(c.minimo)} (lucro de ${brl(minimo?.lucroTotal)} no total, ${pct(c.margemAlvoPct, 0)}).`;
    } else if (atual && c.minimo) {
        texto = `O preço atual de ${brl(atual.preco)} já cobre o lucro de ${pct(c.margemAlvoPct, 0)} (mínimo de ${brl(c.minimo)}). Lucro total de ${brl(atual.lucroTotal)}.`;
    } else {
        texto = c.minimo ? `Preço mínimo para lucro de ${pct(c.margemAlvoPct, 0)}: ${brl(c.minimo)} por ${und} (lucro total de ${brl(minimo?.lucroTotal)}).` : 'Sem custo informado: não há preço mínimo calculado.';
    }
    if (c.teto && c.minimo) texto += ` O mínimo fica ${pct(((c.teto - c.minimo) / c.teto) * 100)} abaixo do teto do edital (${brl(c.teto)}).`;
    destaque(doc, y, 'Decisão do cliente', texto, { fundo: [232, 238, 250], texto: COR_AZUL });

    numerarPaginas(doc);
    doc.save(`composicao_item_${item.itemNumero}_${certame.numeroAno.replace(/[^a-zA-Z0-9]/g, '')}.pdf`);
}
