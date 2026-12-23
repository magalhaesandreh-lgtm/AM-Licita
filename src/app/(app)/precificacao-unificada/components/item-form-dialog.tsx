'use client';

import * as React from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { CurrencyInput } from '@/components/ui/currency-input';
import { DecimalInput } from '@/components/ui/decimal-input';
import { PercentInput } from '@/components/ui/percent-input';
import { FormDialog } from '@/components/ui/form-dialog';
import { useToast } from '@/hooks/use-toast';
import { impostoRepository } from '@/lib/repositories/imposto-repository';
import type { ItemPrecificacao, Produto, Categoria, Fornecedor } from '@/lib/models';
import type { CertameComCalculo } from '@/lib/pricing-calculator';
import { antecipacaoPelaOrigem, ORIGEM_IMPORTADO, UFS } from '@/lib/composicao-preco';

const SEM_ORIGEM = '__sem_origem__';

/** Percentual que pode ficar em branco (null = usar o automático); 0 digitado vale como 0. */
function PercentualOpcional({ value, onChange, placeholder }: { value: number | null; onChange: (v: number | null) => void; placeholder?: string }) {
    const [texto, setTexto] = React.useState(value === null ? '' : String(value).replace('.', ','));
    React.useEffect(() => {
        const atual = texto.trim() === '' ? null : Number(texto.replace('%', '').replace(',', '.').trim());
        if (atual !== value) setTexto(value === null ? '' : String(value).replace('.', ','));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);
    return (
        <Input inputMode="decimal" value={texto} placeholder={placeholder} onChange={e => {
            const t = e.target.value;
            setTexto(t);
            const limpo = t.replace('%', '').replace(',', '.').trim();
            if (limpo === '') onChange(null);
            else if (Number.isFinite(Number(limpo))) onChange(Number(limpo));
        }} />
    );
}
/** Campos opcionais do item no formato do formulário (null = vazio). */
const camposCompra = (i: ItemPrecificacao) => ({ ufOrigem: i.ufOrigem ?? null, antecipacaoPctManual: i.antecipacaoPctManual ?? null, reservaAtaPct: i.reservaAtaPct ?? null, montagemUnit: i.montagemUnit ?? null });

const itemFormSchema = z.object({
    itemNumero: z.number().min(1),
    loteNumero: z.number().optional().nullable(),
    descricao: z.string().min(1),
    categoriaId: z.string().min(1),
    status: z.enum(['PENDENTE', 'GANHO', 'PERDIDO', 'NAO_PARTICIPOU']),
    unidade: z.string().min(1),
    qtd: z.number().min(0.0001),
    custoUnitBase: z.number().min(0),
    margemManualPct: z.number().min(0).optional().nullable(),
    tipoItem: z.enum(['PRODUTO', 'SERVICO']),
    anexoSimples: z.enum(["I", "II", "III", "IV", "V"]),
    aliquotaPct: z.number().min(0),
    precoReferencia: z.number().optional().nullable(),
    precoFinalVendidoReal: z.number().optional().nullable(),
    ufOrigem: z.string().optional().nullable(),
    antecipacaoPctManual: z.number().min(0).max(100).optional().nullable(),
    reservaAtaPct: z.number().min(0).max(100).optional().nullable(),
    montagemUnit: z.number().min(0).optional().nullable(),
});
type ItemFormValues = z.infer<typeof itemFormSchema>;

interface ItemFormDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    certame: CertameComCalculo;
    item: ItemPrecificacao | null;
    context: { produtos: Produto[]; categorias: Categoria[]; fornecedores: Fornecedor[]; clientes: any[] };
    onSuccess: (updatedItems: ItemPrecificacao[]) => Promise<void>;
    /** Alíquota do cliente (certame de cliente da assessoria); sem ela vale a das Configurações. */
    aliquotaPadrao?: { produto: number; servico: number };
}

export function ItemFormDialog({ open, onOpenChange, certame, item, context, onSuccess, aliquotaPadrao }: ItemFormDialogProps) {
    const [isSaving, setIsSaving] = React.useState(false);
    const { toast } = useToast();
    const [impostoSettings, setImpostoSettings] = React.useState<any>(null);

    React.useEffect(() => { impostoRepository.getSettings().then(setImpostoSettings); }, []);

    const form = useForm<ItemFormValues>({
        resolver: zodResolver(itemFormSchema),
        defaultValues: item
            ? { ...item, ...camposCompra(item), precoFinalVendidoReal: item.precoFinalVendidoReal ?? null, loteNumero: item.loteNumero ?? null }
            : { itemNumero: (certame.itens.length > 0 ? Math.max(...certame.itens.map(i => i.itemNumero)) : 0) + 1, loteNumero: null, descricao: '', categoriaId: '', status: certame.isRetroativo ? 'GANHO' : 'PENDENTE', unidade: '', qtd: 1, custoUnitBase: 0, tipoItem: 'PRODUTO', anexoSimples: 'I', aliquotaPct: aliquotaPadrao?.produto ?? impostoSettings?.aliquotaProduto ?? 4.5 }
    });

    React.useEffect(() => {
        if (open) {
            form.reset(item
                ? { ...item, ...camposCompra(item), precoFinalVendidoReal: item.precoFinalVendidoReal ?? null, loteNumero: item.loteNumero ?? null }
                : { itemNumero: (certame.itens.length > 0 ? Math.max(...certame.itens.map(i => i.itemNumero)) : 0) + 1, loteNumero: null, descricao: '', categoriaId: '', status: certame.isRetroativo ? 'GANHO' : 'PENDENTE', unidade: '', qtd: 1, custoUnitBase: 0, tipoItem: 'PRODUTO', anexoSimples: 'I', aliquotaPct: aliquotaPadrao?.produto ?? impostoSettings?.aliquotaProduto ?? 4.5 });
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, item, certame.itens, form]);

    const wt = form.watch('tipoItem');
    const ws = form.watch('status');
    const wPreco = form.watch('precoFinalVendidoReal');
    const wCusto = form.watch('custoUnitBase');
    const wOrigem = form.watch('ufOrigem');
    const vaiEstimar = ws === 'GANHO' && !!wPreco && wPreco > 0 && !(wCusto > 0);

    React.useEffect(() => {
        if (!impostoSettings) return;
        if (wt === 'PRODUTO') {
            form.setValue('anexoSimples', impostoSettings.anexoProduto);
            form.setValue('aliquotaPct', aliquotaPadrao ? aliquotaPadrao.produto : impostoSettings.aliquotaProduto);
        } else {
            form.setValue('anexoSimples', impostoSettings.anexoServico);
            form.setValue('aliquotaPct', aliquotaPadrao ? aliquotaPadrao.servico : impostoSettings.aliquotaServico);
        }
    }, [wt, form, impostoSettings, aliquotaPadrao?.produto, aliquotaPadrao?.servico]);

    const onSubmit = async (v: ItemFormValues) => {
        setIsSaving(true);
        try {
            let its: ItemPrecificacao[];
            const ganho = (v.precoFinalVendidoReal ?? 0) > 0;
            const safeV = { ...v, status: ganho && v.status === 'PENDENTE' ? 'GANHO' as const : v.status, precoFinalVendidoReal: ganho ? v.precoFinalVendidoReal : null, loteNumero: v.loteNumero ?? undefined, margemManualPct: v.margemManualPct ?? undefined, precoReferencia: v.precoReferencia ?? undefined, ufOrigem: v.ufOrigem || undefined, antecipacaoPctManual: v.antecipacaoPctManual ?? undefined, reservaAtaPct: v.reservaAtaPct || undefined, montagemUnit: v.montagemUnit || undefined };
            if (item) its = certame.itens.map(i => i.id === item.id ? { ...i, ...safeV } as ItemPrecificacao : i);
            else its = [...certame.itens, { ...safeV, id: crypto.randomUUID(), freteUnitario: 0, custoFixoRateadoUnit: 0 } as ItemPrecificacao];
            await onSuccess(its);
            toast({ title: item ? 'Item atualizado!' : 'Item adicionado!' });
            onOpenChange(false);
        } catch {
            toast({ title: 'Erro ao salvar', variant: 'destructive' });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <FormDialog open={open} onOpenChange={onOpenChange} title={item ? "Editar Item" : "Novo Item"} formId="item-form" isSaving={isSaving}>
            <Form {...form}>
                <form id="item-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    {(ws === 'GANHO' || (wPreco ?? 0) > 0 || certame.isRetroativo || !!item) && (
                        <Card className="bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800">
                            <CardHeader><CardTitle className="text-lg">Valor ganho na licitação</CardTitle></CardHeader>
                            <CardContent>
                                <FormField control={form.control} name="precoFinalVendidoReal" render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Valor unitário ganho (R$){ws === 'GANHO' ? '*' : ''}</FormLabel>
                                        <FormControl><CurrencyInput value={field.value ?? undefined} onChange={v => field.onChange(v === 0 ? null : v)} /></FormControl>
                                        <p className="text-xs text-muted-foreground">Preenchido, o item fica como GANHO e o lucro é recalculado a partir deste valor, com os custos cadastrados. Deixe em branco enquanto não houver resultado.</p>
                                        <FormMessage />
                                    </FormItem>
                                )} />
                                {vaiEstimar && (
                                    <p className="mt-2 text-sm text-amber-900">
                                        Sem custo informado: o sistema vai estimar o custo, os impostos e o lucro a partir deste preço (margem da categoria ou margem manual, impostos e rateios atuais). Os valores aparecem como ESTIMADO. Quando souber o custo real, informe-o abaixo.
                                    </p>
                                )}
                            </CardContent>
                        </Card>
                    )}
                    <div className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="itemNumero" render={({ field }) => (
                            <FormItem><FormLabel>Nº Item*</FormLabel><FormControl><Input type="number" {...field} onChange={e => field.onChange(Number(e.target.value))} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="loteNumero" render={({ field }) => (
                            <FormItem><FormLabel>Nº Lote</FormLabel><FormControl><Input type="number" {...field} onChange={e => field.onChange(e.target.value ? Number(e.target.value) : null)} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
                        )} />
                    </div>
                    <FormField control={form.control} name="descricao" render={({ field }) => (
                        <FormItem><FormLabel>Descrição*</FormLabel><FormControl><Textarea {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <div className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="categoriaId" render={({ field }) => (
                            <FormItem>
                                <FormLabel>Categoria*</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl><SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger></FormControl>
                                    <SelectContent>{context.categorias.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )} />
                        <FormField control={form.control} name="unidade" render={({ field }) => (
                            <FormItem><FormLabel>Unidade*</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                        )} />
                    </div>
                    <FormField control={form.control} name="status" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Status*</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                <SelectContent>
                                    <SelectItem value="PENDENTE">Participando (sem resultado)</SelectItem>
                                    <SelectItem value="GANHO">Ganho</SelectItem>
                                    <SelectItem value="PERDIDO">Perdido</SelectItem>
                                    <SelectItem value="NAO_PARTICIPOU">Não participou</SelectItem>
                                </SelectContent>
                            </Select>
                            <FormMessage />
                        </FormItem>
                    )} />
                    <div className="grid grid-cols-3 gap-4">
                        <FormField control={form.control} name="tipoItem" render={({ field }) => (
                            <FormItem>
                                <FormLabel>Tipo*</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                    <SelectContent>
                                        <SelectItem value="PRODUTO">Produto</SelectItem>
                                        <SelectItem value="SERVICO">Serviço</SelectItem>
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )} />
                        <FormField control={form.control} name="anexoSimples" render={({ field }) => (
                            <FormItem>
                                <FormLabel>Anexo*</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                    <SelectContent>{["I", "II", "III", "IV", "V"].map(a => <SelectItem key={a} value={a}>{`Anexo ${a}`}</SelectItem>)}</SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )} />
                        <FormField control={form.control} name="aliquotaPct" render={({ field }) => (
                            <FormItem><FormLabel>Alíquota (%)*</FormLabel><FormControl><PercentInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>
                        )} />
                    </div>
                    <Separator />
                    <FormField control={form.control} name="qtd" render={({ field }) => (
                        <FormItem><FormLabel>Quantidade*</FormLabel><FormControl><DecimalInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="custoUnitBase" render={({ field }) => (
                        <FormItem><FormLabel>Custo Unitário Base{ws === 'GANHO' && wPreco && wPreco > 0 ? ' (opcional: deixe zerado para estimar pelo preço vencedor)' : '*'}</FormLabel><FormControl><CurrencyInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="margemManualPct" render={({ field }) => (
                        <FormItem><FormLabel>Margem Manual (%)</FormLabel><FormControl><PercentInput value={field.value} onChange={v => field.onChange(v === 0 ? null : v)} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="precoReferencia" render={({ field }) => (
                        <FormItem><FormLabel>Preço Ref.</FormLabel><FormControl><CurrencyInput value={field.value ?? undefined} onChange={v => field.onChange(v === 0 ? null : v)} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <Separator />
                    <div>
                        <h4 className="text-sm font-semibold">Custos da compra</h4>
                        <p className="text-xs text-muted-foreground">Entram no custo total e no preço mínimo. Compra de fora do Piauí paga antecipação parcial do ICMS-PI (22,5% menos a interestadual da origem).</p>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="ufOrigem" render={({ field }) => (
                            <FormItem>
                                <FormLabel>UF do fornecedor</FormLabel>
                                <Select onValueChange={v => field.onChange(v === SEM_ORIGEM ? null : v)} value={field.value || SEM_ORIGEM}>
                                    <FormControl><SelectTrigger aria-label="UF do fornecedor"><SelectValue /></SelectTrigger></FormControl>
                                    <SelectContent>
                                        <SelectItem value={SEM_ORIGEM}>Não informada</SelectItem>
                                        <SelectItem value="PI">PI (sem antecipação)</SelectItem>
                                        {UFS.filter(u => u !== 'PI').map(u => <SelectItem key={u} value={u}>{`${u} (${antecipacaoPelaOrigem(u).toLocaleString('pt-BR')}%)`}</SelectItem>)}
                                        <SelectItem value={ORIGEM_IMPORTADO}>{`Importado (${antecipacaoPelaOrigem(ORIGEM_IMPORTADO).toLocaleString('pt-BR')}%)`}</SelectItem>
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )} />
                        <FormField control={form.control} name="antecipacaoPctManual" render={({ field }) => (
                            <FormItem>
                                <FormLabel>Antecipação ICMS (%)</FormLabel>
                                <FormControl><PercentualOpcional value={field.value ?? null} onChange={field.onChange} placeholder={`Automático: ${antecipacaoPelaOrigem(wOrigem).toLocaleString('pt-BR')}%`} /></FormControl>
                                <p className="text-xs text-muted-foreground">Em branco = pela UF ({antecipacaoPelaOrigem(wOrigem).toLocaleString('pt-BR')}%).</p>
                                <FormMessage />
                            </FormItem>
                        )} />
                        <FormField control={form.control} name="reservaAtaPct" render={({ field }) => (
                            <FormItem><FormLabel>Reserva de ata (%)</FormLabel><FormControl><PercentInput value={field.value ?? undefined} onChange={v => field.onChange(v === 0 ? null : v)} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="montagemUnit" render={({ field }) => (
                            <FormItem><FormLabel>Montagem por unidade (R$)</FormLabel><FormControl><CurrencyInput value={field.value ?? undefined} onChange={v => field.onChange(v === 0 ? null : v)} /></FormControl><FormMessage /></FormItem>
                        )} />
                    </div>
                </form>
            </Form>
        </FormDialog>
    );
}
