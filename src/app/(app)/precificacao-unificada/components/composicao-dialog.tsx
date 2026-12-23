'use client';

import * as React from 'react';
import { Copy, FileDown } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatCurrency = (v: number) => brlFmt.format(v || 0);
import type { CertameUnificado, ItemPrecificacao } from '@/lib/models';
import type { CalculatedItemMetrics, FullPricingContext } from '@/lib/pricing-calculator';
import { composicaoDoItem, textoDecisaoCliente } from '@/lib/composicao-item';
import { generateDecisaoClientePdf } from '@/lib/pdf/decisao-cliente';

type ItemCalc = ItemPrecificacao & { metrics: CalculatedItemMetrics };

interface ComposicaoDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    item: ItemCalc | null;
    certame?: Pick<CertameUnificado, 'modalidade' | 'numeroAno' | 'orgao' | 'empresaDestinoNome' | 'orcamentoSigiloso'>;
    pricingContext?: FullPricingContext | null;
}

const pctFmt = (v: number | null, casas = 1) => (v === null ? '-' : `${v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`);

export function ComposicaoDialog({ open, onOpenChange, item: incomingItem, certame, pricingContext }: ComposicaoDialogProps) {
    const { toast } = useToast();
    const lastValidItem = React.useRef<ItemCalc | null>(incomingItem);
    if (incomingItem) lastValidItem.current = incomingItem;
    const item = incomingItem || lastValidItem.current;
    const [precoAtual, setPrecoAtual] = React.useState<number | undefined>(undefined);

    React.useEffect(() => {
        if (open && incomingItem) setPrecoAtual(incomingItem.precoFinalVendidoReal && incomingItem.precoFinalVendidoReal > 0 ? incomingItem.precoFinalVendidoReal : undefined);
    }, [open, incomingItem]);

    const dados = React.useMemo(() => {
        if (!item) return null;
        const categoria = pricingContext?.categorias.find(c => c.id === item.categoriaId);
        const margemAlvo = item.margemManualPct ?? categoria?.margemPadraoPercent ?? item.metrics.margemAplicadaPercent;
        const teto = !certame?.orcamentoSigiloso && item.precoReferencia && item.precoReferencia > 0 ? item.precoReferencia : null;
        const c = composicaoDoItem(item, margemAlvo, teto, precoAtual);
        return { c, texto: textoDecisaoCliente(item, c, precoAtual) };
    }, [item, pricingContext, certame?.orcamentoSigiloso, precoAtual]);

    if (!item || !dados) return <Dialog open={open} onOpenChange={onOpenChange}></Dialog>;

    const m = item.metrics;
    const { c, texto } = dados;
    const copiar = async () => {
        try { await navigator.clipboard.writeText(texto); toast({ title: 'Texto copiado', description: 'Cole no WhatsApp ou e-mail do cliente.' }); }
        catch { toast({ title: 'Não foi possível copiar', description: 'Selecione o texto e copie manualmente.', variant: 'destructive' }); }
    };
    const baixarPdf = () => {
        generateDecisaoClientePdf({ modalidade: certame?.modalidade || '', numeroAno: certame?.numeroAno || '', orgao: certame?.orgao || '', empresaDestinoNome: certame?.empresaDestinoNome }, item, c, precoAtual);
        toast({ title: 'PDF gerado!' });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto" onCloseAutoFocus={e => { e.preventDefault(); document.body.style.pointerEvents = ''; }}>
                <DialogHeader>
                    <DialogTitle>Composição do Item {item.itemNumero}</DialogTitle>
                    <DialogDescription className="line-clamp-3">{item.descricao}</DialogDescription>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                    {m.estimado && (
                        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                            {m.estimativaIndisponivel
                                ? 'Estimativa indisponível: a alíquota somada à margem chega a 100% ou mais. Ajuste a margem do item.'
                                : 'Item de cálculo retroativo: o custo e o lucro abaixo são ESTIMADOS a partir do preço vencedor, com a margem da categoria (ou manual), impostos e rateios atuais. Informe o custo real do item para ver o lucro real.'}
                        </div>
                    )}
                    {!item.ufOrigem && item.antecipacaoPctManual === undefined && !m.estimado && (
                        <div className="rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
                            A UF do fornecedor não foi informada: a antecipação do ICMS-PI não entrou no custo. Edite o item e escolha a origem (Sul/Sudeste 15,5%, demais 10,5%, Piauí 0%).
                        </div>
                    )}

                    <div>
                        <h3 className="mb-1 text-sm font-semibold">O que entrou no preço (por {(item.unidade || 'unidade').toLowerCase()})</h3>
                        <Table>
                            <TableBody>
                                {c.linhas.map((l, i) => (
                                    <TableRow key={i} className={cn(l.total && 'bg-muted/50 font-bold')}>
                                        <TableCell className="py-1.5">{l.rotulo}</TableCell>
                                        <TableCell className="py-1.5 text-right tabular-nums">{formatCurrency(l.valor)}</TableCell>
                                    </TableRow>
                                ))}
                                {c.teto && (
                                    <TableRow><TableCell className="py-1.5">Teto do edital{c.minimo ? ` (mínimo ${pctFmt(((c.teto - c.minimo) / c.teto) * 100)} abaixo)` : ''}</TableCell><TableCell className="py-1.5 text-right tabular-nums">{formatCurrency(c.teto)}</TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-[1fr_220px] sm:items-end">
                        <div>
                            <h3 className="text-sm font-semibold">Opções para o cliente</h3>
                            <p className="text-xs text-muted-foreground">Informe o preço atual (proposta ou último lance) para comparar com o mínimo.</p>
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="preco-atual">Preço atual (R$/un.)</Label>
                            <CurrencyInput id="preco-atual" value={precoAtual} onChange={v => setPrecoAtual(v > 0 ? v : undefined)} />
                        </div>
                    </div>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Opção</TableHead>
                                <TableHead className="text-right">Preço unit.</TableHead>
                                <TableHead className="text-right">Lucro unit.</TableHead>
                                <TableHead className="text-right">Lucro total</TableHead>
                                <TableHead className="text-right">Margem</TableHead>
                                <TableHead className="text-right">Abaixo do teto</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {c.cenarios.map((s, i) => (
                                <TableRow key={i} className={cn(s.destaque && 'bg-muted/50 font-semibold')}>
                                    <TableCell className="py-1.5">{s.rotulo}</TableCell>
                                    <TableCell className="py-1.5 text-right tabular-nums">{s.preco ? formatCurrency(s.preco) : '-'}</TableCell>
                                    <TableCell className={cn('py-1.5 text-right tabular-nums', (s.lucroUnit ?? 0) < 0 && 'text-destructive')}>{s.lucroUnit !== null ? formatCurrency(s.lucroUnit) : '-'}</TableCell>
                                    <TableCell className={cn('py-1.5 text-right tabular-nums', (s.lucroTotal ?? 0) < 0 && 'text-destructive')}>{s.lucroTotal !== null ? formatCurrency(s.lucroTotal) : '-'}</TableCell>
                                    <TableCell className="py-1.5 text-right tabular-nums">{pctFmt(s.margemPct)}</TableCell>
                                    <TableCell className={cn('py-1.5 text-right tabular-nums', (s.abaixoTetoPct ?? 0) < 0 && 'text-destructive')}>{pctFmt(s.abaixoTetoPct)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>

                    <div className="space-y-1">
                        <Label htmlFor="texto-cliente">Texto para o cliente</Label>
                        <Textarea id="texto-cliente" readOnly value={texto} className="h-48 font-mono text-xs" />
                    </div>
                </div>
                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Voltar</Button>
                    <Button variant="outline" onClick={copiar}><Copy className="mr-2 h-4 w-4" />Copiar texto</Button>
                    <Button onClick={baixarPdf}><FileDown className="mr-2 h-4 w-4" />PDF para o cliente</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
