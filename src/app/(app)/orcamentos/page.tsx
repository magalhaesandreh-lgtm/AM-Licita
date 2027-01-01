'use client';

import * as React from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { PlusCircle, MoreHorizontal } from 'lucide-react';
import { format as formatDate, parseISO } from 'date-fns';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FormDialog } from '@/components/ui/form-dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CurrencyInput } from '@/components/ui/currency-input';
import { DataTable, type ColumnDef } from '@/components/data-table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { useDebounce } from '@/hooks/use-debounce';
import type { Produto, Categoria, Fornecedor, Cotacao } from '@/lib/models';
import { produtoRepository } from '@/lib/repositories/produto-repository';
import { categoriaRepository } from '@/lib/repositories/categoria-repository';
import { fornecedorRepository } from '@/lib/repositories/fornecedor-repository';
import { cotacaoRepository } from '@/lib/repositories/cotacao-repository';
import { formatCurrency } from '@/lib/utils';
import { avaliar, custoPosto, custoUnitario, FRETE_PADRAO_PCT, lucroUnitario, minimoVenda, precoVencido, ROTULO_SITUACAO, type Situacao } from '@/lib/compensa';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useUser } from '@/firebase';

// Campo numérico que pode ficar vazio (aceita vírgula)
const numeroOpcional = z.preprocess(
  v => (v === '' || v === null || v === undefined ? undefined : Number(String(v).replace(',', '.'))),
  z.number({ invalid_type_error: 'Número inválido.' }).min(0, 'Número inválido.').optional()
);

/** O Firestore recusa campos undefined. */
const semVazios = <T extends object>(dados: T): T =>
  Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== undefined)) as T;

/** Conta arredondada em centavos; abaixo de R$ 0,10 mantém as casas (ex.: saco plástico a R$ 0,0357). */
const emCentavos = (v: number) => formatCurrency(Math.abs(v) < 0.1 ? v : Math.round(v * 100) / 100);

const hojeISO = () => formatDate(new Date(), 'yyyy-MM-dd');

// Produto Form
const produtoFormSchema = z.object({
  descricao: z.string().min(1, 'A descrição é obrigatória.'),
  categoriaId: z.string().min(1, 'A categoria é obrigatória.'),
  unidade: z.string().min(1, 'A unidade é obrigatória.'),
  precoBase: z.number().min(0.01, 'O preço base é obrigatório.'),
  marca: z.string().optional(),
  modelo: z.string().optional(),
  linkProduto: z.string().url('URL inválida.').optional().or(z.literal('')),
  fornecedorId: z.string().optional(),
  observacoes: z.string().optional(),
  unidadeVenda: z.string().optional(),
  qtdEmbalagem: numeroOpcional,
  custoExtraPct: numeroOpcional,
  dataPreco: z.string().optional(),
  precoVendaRef: z.number().optional(),
  vendaRefOrigem: z.string().optional(),
});
type ProdutoFormValues = z.infer<typeof produtoFormSchema>;
const PRODUTO_FORM_ID = 'produto-form';
const PRODUTO_VAZIO = {
  descricao: '', categoriaId: '', unidade: '', precoBase: undefined, marca: '', modelo: '', linkProduto: '',
  fornecedorId: '', observacoes: '', unidadeVenda: '', qtdEmbalagem: '', custoExtraPct: '', dataPreco: '',
  precoVendaRef: undefined, vendaRefOrigem: '',
} as unknown as ProdutoFormValues;

const COR_SITUACAO: Record<Situacao, string> = {
  COMPENSA: 'border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100',
  APERTADO: 'border-transparent bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-100',
  NAO_COMPENSA: 'border-transparent bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100',
  SEM_VENDA: 'text-muted-foreground',
};

function SeloSituacao({ situacao }: { situacao: Situacao }) {
  return <Badge variant="outline" className={`whitespace-nowrap ${COR_SITUACAO[situacao]}`}>{ROTULO_SITUACAO[situacao]}</Badge>;
}

// Cotação Form
const cotacaoFormSchema = z.object({
  produtoId: z.string().min(1, 'O produto é obrigatório.'),
  dataCotacao: z.date({ required_error: 'A data é obrigatória.' }),
  precoCotado: z.number().min(0.01, 'O preço é obrigatório.'),
  fornecedorId: z.string().optional(),
  freteCotado: z.number().optional(),
  observacoes: z.string().optional(),
});
type CotacaoFormValues = z.infer<typeof cotacaoFormSchema>;
const COTACAO_FORM_ID = 'cotacao-form';


// Main Component
export default function OrcamentosPage() {
  const [categorias, setCategorias] = React.useState<Categoria[]>([]);
  const [fornecedores, setFornecedores] = React.useState<Fornecedor[]>([]);
  const [produtos, setProdutos] = React.useState<Produto[]>([]);
  const { user, isUserLoading } = useUser();

  const loadDependencies = React.useCallback(async () => {
    const [cats, sups, prods] = await Promise.all([
        categoriaRepository.list(),
        fornecedorRepository.list(),
        produtoRepository.list()
    ]);
    setCategorias(cats.filter(c => c.ativo));
    setFornecedores(sups);
    setProdutos(prods);
  }, []);

  React.useEffect(() => {
    if (isUserLoading || !user) return;
    loadDependencies();
  }, [loadDependencies, user, isUserLoading]);

  const onDataChanged = () => {
    loadDependencies();
  }

  return (
    <Tabs defaultValue="catalogo" className="space-y-4">
      <TabsList>
        <TabsTrigger value="catalogo">Catálogo de Produtos</TabsTrigger>
        <TabsTrigger value="historico">Histórico de Cotações</TabsTrigger>
      </TabsList>
      <TabsContent value="catalogo">
        <CatalogoProdutosTab 
            categorias={categorias} 
            fornecedores={fornecedores} 
            onDataChanged={onDataChanged}
            produtos={produtos}
        />
      </TabsContent>
      <TabsContent value="historico">
        <HistoricoCotacoesTab 
            produtos={produtos}
            fornecedores={fornecedores}
            onDataChanged={onDataChanged}
        />
      </TabsContent>
    </Tabs>
  );
}

interface TabProps {
    onDataChanged: () => void;
    fornecedores: Fornecedor[];
    produtos: Produto[];
}

interface CatalogoTabProps extends TabProps {
    categorias: Categoria[];
}

// Catálogo de Produtos Tab
function CatalogoProdutosTab({ categorias, fornecedores, onDataChanged }: CatalogoTabProps) {
  const [produtos, setProdutos] = React.useState<Produto[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isAlertOpen, setIsAlertOpen] = React.useState(false);
  const [itemToDelete, setItemToDelete] = React.useState<Produto | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [fornecedorFiltro, setFornecedorFiltro] = React.useState('TODOS');
  const [situacaoFiltro, setSituacaoFiltro] = React.useState('TODAS');
  const [simulando, setSimulando] = React.useState<Produto | null>(null);
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  const { toast } = useToast();
  const { user, isUserLoading } = useUser();

  const form = useForm<ProdutoFormValues>({
    resolver: zodResolver(produtoFormSchema),
    defaultValues: PRODUTO_VAZIO,
  });

  const loadProdutos = React.useCallback(async (query: string) => {
    setIsLoading(true);
    try {
      const data = await produtoRepository.search(query);
      setProdutos(data);
    } catch (error) {
      toast({ title: 'Erro ao carregar produtos', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);
  
  React.useEffect(() => {
    if (isUserLoading || !user) return;
    loadProdutos(debouncedSearchQuery);
  }, [loadProdutos, debouncedSearchQuery, user, isUserLoading]);

  const onSubmit = async (values: ProdutoFormValues) => {
    setIsSaving(true);
    try {
      const anterior = editingId ? produtos.find(p => p.id === editingId) : undefined;
      const precoMudou = !anterior || anterior.precoBase !== values.precoBase;
      // Preço novo sem data nova: vale a data de hoje.
      const dataPreco = precoMudou && (!values.dataPreco || values.dataPreco === anterior?.dataPreco) ? hojeISO() : values.dataPreco;
      const dados = semVazios({ ...values, dataPreco });
      let produtoId = editingId;
      if (editingId) {
        // null limpa o campo apagado na tela
        await produtoRepository.update(editingId, {
          ...dados,
          qtdEmbalagem: values.qtdEmbalagem ?? null,
          custoExtraPct: values.custoExtraPct ?? null,
          precoVendaRef: values.precoVendaRef ?? null,
        } as unknown as Partial<Produto>);
      } else {
        produtoId = (await produtoRepository.create(dados)).id;
      }
      // Todo preço novo fica no histórico; o anterior não se perde.
      if (precoMudou && produtoId) {
        await cotacaoRepository.create(semVazios({
          produtoId,
          dataCotacao: dataPreco || hojeISO(),
          precoCotado: values.precoBase,
          fornecedorId: values.fornecedorId && values.fornecedorId !== 'null' ? values.fornecedorId : undefined,
          observacoes: anterior ? `Preço anterior: ${formatCurrency(anterior.precoBase)}` : undefined,
        }));
      }
      toast({ title: 'Sucesso!', description: editingId ? 'Produto atualizado.' : 'Produto criado.' });
      setIsFormOpen(false);
      setEditingId(null);
      form.reset(PRODUTO_VAZIO);
      onDataChanged();
      await loadProdutos(debouncedSearchQuery);
    } catch (error) {
      toast({ title: 'Erro ao salvar', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (produto: Produto) => {
    setEditingId(produto.id);
    // campos gravados como null (apagados na tela) voltam a ser vazios
    const preenchidos = Object.fromEntries(Object.entries(produto).filter(([, v]) => v !== null));
    form.reset({ ...PRODUTO_VAZIO, ...preenchidos } as unknown as ProdutoFormValues);
    setIsFormOpen(true);
  };
  
  const handleDelete = (produto: Produto) => {
    setItemToDelete(produto);
    setIsAlertOpen(true);
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    try {
      await produtoRepository.delete(itemToDelete.id);
      toast({ title: 'Sucesso!', description: `Produto "${itemToDelete.descricao}" excluído.`, variant: 'destructive' });
      onDataChanged();
      await loadProdutos(debouncedSearchQuery);
    } catch (error) {
      toast({ title: 'Erro ao excluir', variant: 'destructive' });
    } finally {
      setIsAlertOpen(false);
      setItemToDelete(null);
    }
  };

  const handleNew = () => {
    setEditingId(null);
    form.reset(PRODUTO_VAZIO);
    setIsFormOpen(true);
  };

  const togglePreferido = async (produto: Produto) => {
    try {
        await produtoRepository.update(produto.id, { preferido: !produto.preferido });
        toast({ title: 'Sucesso!', description: 'Preferência de produto atualizada.' });
        onDataChanged();
        await loadProdutos(debouncedSearchQuery);
    } catch {
        toast({ title: 'Erro ao atualizar preferência.', variant: 'destructive'});
    }
  }

  const columns: ColumnDef<Produto>[] = React.useMemo(() => [
    { accessorKey: 'descricao', header: 'Produto', cell: (row) => (
        <div className="min-w-[12rem]">
            <div className="font-medium">{row.descricao}</div>
            <div className="text-xs text-muted-foreground">
                {[row.marca, categorias.find(c => c.id === row.categoriaId)?.nome, fornecedores.find(f => f.id === row.fornecedorId)?.nomeFantasia].filter(Boolean).join(' · ')}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
                <SeloSituacao situacao={avaliar(row, row.precoVendaRef)} />
                <span className="text-xs text-muted-foreground md:hidden">a partir de {emCentavos(minimoVenda(row))}</span>
            </div>
        </div>
    )},
    { accessorKey: 'precoBase', header: 'Preço de compra', align: 'right', cell: (row) => (
        <div className="whitespace-nowrap">
            <div>{formatCurrency(row.precoBase)}</div>
            <div className="text-xs text-muted-foreground">{row.unidade}</div>
            {row.dataPreco && (
                <div className={`text-xs ${precoVencido(row.dataPreco) ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground'}`}>
                    {formatDate(parseISO(row.dataPreco), 'dd/MM/yyyy')}{precoVencido(row.dataPreco) ? ' · reconfirmar' : ''}
                </div>
            )}
        </div>
    )},
    { id: 'custo', header: 'Custo por unidade', align: 'right', cell: (row) => (
        <div className="whitespace-nowrap">
            <div>{emCentavos(custoPosto(row))}</div>
            <div className="text-xs text-muted-foreground">{row.unidadeVenda || row.unidade}</div>
        </div>
    )},
    { id: 'minimo', header: 'Vender a partir de', align: 'right', cell: (row) => <span className="whitespace-nowrap font-medium">{emCentavos(minimoVenda(row))}</span> },
    { accessorKey: 'precoVendaRef', header: 'Última venda', align: 'right', cell: (row) => row.precoVendaRef ? (
        <div className="ml-auto max-w-[9rem]">
            <div className="whitespace-nowrap">{formatCurrency(row.precoVendaRef)}</div>
            <div className="text-xs text-muted-foreground">{row.vendaRefOrigem}</div>
        </div>
    ) : '-' },
    { accessorKey: 'actions', header: 'Ações', align: 'right', cell: (row) => (
        <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setSimulando(row)}>Testar um preço de venda</DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleEdit(row)}>Editar</DropdownMenuItem>
                <DropdownMenuItem onClick={() => togglePreferido(row)}>{row.preferido ? 'Desmarcar como preferido' : 'Marcar como preferido'}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleDelete(row)}>Excluir</DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )},
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [categorias, fornecedores]);

  const visiveis = produtos.filter(p =>
    (fornecedorFiltro === 'TODOS' || p.fornecedorId === fornecedorFiltro) &&
    (situacaoFiltro === 'TODAS' || avaliar(p, p.precoVendaRef) === situacaoFiltro)
  ).sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'));
  const fornecedoresComPreco = fornecedores.filter(f => produtos.some(p => p.fornecedorId === f.id) || f.id === fornecedorFiltro);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
                <CardTitle>Catálogo de Produtos</CardTitle>
                <CardDescription>Preços validados, o custo por unidade já com frete e a partir de quanto a venda compensa (custo x 1,21, com 10% de lucro líquido).</CardDescription>
            </div>
            <Button onClick={handleNew}><PlusCircle className="mr-2 h-4 w-4" /> Novo Produto</Button>
        </div>
      </CardHeader>
      <CardContent>
        <Input placeholder="Buscar por descrição ou marca..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="mb-4" />
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select value={fornecedorFiltro} onValueChange={setFornecedorFiltro}>
                <SelectTrigger aria-label="Filtrar por fornecedor"><SelectValue /></SelectTrigger>
                <SelectContent>
                    <SelectItem value="TODOS">Todos os fornecedores</SelectItem>
                    {fornecedoresComPreco.map(f => <SelectItem key={f.id} value={f.id}>{f.nomeFantasia}</SelectItem>)}
                </SelectContent>
            </Select>
            <Select value={situacaoFiltro} onValueChange={setSituacaoFiltro}>
                <SelectTrigger aria-label="Filtrar por situação"><SelectValue /></SelectTrigger>
                <SelectContent>
                    <SelectItem value="TODAS">Todas as situações</SelectItem>
                    {(Object.keys(ROTULO_SITUACAO) as Situacao[]).map(k => <SelectItem key={k} value={k}>{ROTULO_SITUACAO[k]}</SelectItem>)}
                </SelectContent>
            </Select>
        </div>
        <DataTable columns={columns} data={visiveis} isLoading={isLoading} emptyStateMessage="Nenhum produto encontrado." />
        <FormDialog open={isFormOpen} onOpenChange={(isOpen) => {
            if (!isOpen) {
                setEditingId(null);
                form.reset(PRODUTO_VAZIO);
            }
            setIsFormOpen(isOpen);
        }} title={editingId ? 'Editar Produto' : 'Novo Produto'} description="Preencha os detalhes do produto para o seu catálogo." formId={PRODUTO_FORM_ID} isSaving={isSaving}>
            <Form {...form}>
            <form id={PRODUTO_FORM_ID} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField control={form.control} name="descricao" render={({ field }) => (<FormItem><FormLabel>Descrição*</FormLabel><FormControl><Textarea {...field} /></FormControl><FormMessage /></FormItem>)} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="categoriaId" render={({ field }) => (
                        <FormItem><FormLabel>Categoria*</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || ''}>
                            <FormControl><SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger></FormControl>
                            <SelectContent>{categorias.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
                        </Select><FormMessage />
                        </FormItem>
                    )} />
                    <FormField control={form.control} name="unidade" render={({ field }) => (<FormItem><FormLabel>Embalagem do preço*</FormLabel><FormControl><Input placeholder="Caixa c/ 25 pacotes" {...field} /></FormControl><FormMessage /></FormItem>)} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="marca" render={({ field }) => (<FormItem><FormLabel>Marca</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="modelo" render={({ field }) => (<FormItem><FormLabel>Modelo</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="precoBase" render={({ field }) => (<FormItem><FormLabel>Preço da embalagem*</FormLabel><FormControl><CurrencyInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="dataPreco" render={({ field }) => (<FormItem><FormLabel>Data do preço</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="qtdEmbalagem" render={({ field }) => (<FormItem><FormLabel>Unidades na embalagem</FormLabel><FormControl><Input inputMode="decimal" placeholder="1" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="unidadeVenda" render={({ field }) => (<FormItem><FormLabel>Unidade em que o órgão compra</FormLabel><FormControl><Input placeholder="Pacote c/ 100" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="custoExtraPct" render={({ field }) => (<FormItem><FormLabel>Frete e outros custos (%)</FormLabel><FormControl><Input inputMode="decimal" placeholder={String(FRETE_PADRAO_PCT)} {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="precoVendaRef" render={({ field }) => (<FormItem><FormLabel>Último preço vendido (por unidade)</FormLabel><FormControl><CurrencyInput value={field.value} onChange={v => field.onChange(v || undefined)} /></FormControl><FormMessage /></FormItem>)} />
                </div>
                <FormField control={form.control} name="vendaRefOrigem" render={({ field }) => (<FormItem><FormLabel>Onde foi vendido</FormLabel><FormControl><Input placeholder="TCE, Contrato 34" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="fornecedorId" render={({ field }) => (
                    <FormItem><FormLabel>Fornecedor Padrão</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || ''}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger></FormControl>
                        <SelectContent>
                             <SelectItem value="null">Nenhum</SelectItem>
                            {fornecedores.map(f => <SelectItem key={f.id} value={f.id}>{f.nomeFantasia}</SelectItem>)}
                        </SelectContent>
                    </Select><FormMessage />
                    </FormItem>
                )} />
                <FormField control={form.control} name="linkProduto" render={({ field }) => (<FormItem><FormLabel>Link do Produto</FormLabel><FormControl><Input placeholder="https://" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="observacoes" render={({ field }) => (<FormItem><FormLabel>Observações</FormLabel><FormControl><Textarea {...field} /></FormControl><FormMessage /></FormItem>)} />
            </form>
            </Form>
        </FormDialog>
        <SimuladorVenda produto={simulando} onClose={() => setSimulando(null)} />
        <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
            <AlertDialogContent>
                <AlertDialogHeader><AlertDialogTitle>Você tem certeza?</AlertDialogTitle><AlertDialogDescription>Esta ação não pode ser desfeita. Isso excluirá o produto "{itemToDelete?.descricao}".</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={confirmDelete}>Continuar</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}

// Teste de um preço de venda (o do edital, do concorrente ou do contrato) contra o custo do produto
function SimuladorVenda({ produto, onClose }: { produto: Produto | null; onClose: () => void }) {
  const [venda, setVenda] = React.useState<number | undefined>(undefined);
  React.useEffect(() => { setVenda(produto?.precoVendaRef || undefined); }, [produto]);

  const lucro = produto && venda ? lucroUnitario(produto, venda) : null;
  return (
    <Dialog open={!!produto} onOpenChange={aberto => { if (!aberto) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Vale a pena por esse preço?</DialogTitle>
          <DialogDescription>{produto?.descricao}</DialogDescription>
        </DialogHeader>
        {produto && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="venda-teste">Preço de venda por {produto.unidadeVenda || produto.unidade}</Label>
              <CurrencyInput id="venda-teste" value={venda} onChange={v => setVenda(v || undefined)} />
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Preço do fornecedor por unidade</dt><dd className="text-right">{formatCurrency(custoUnitario(produto))}</dd>
              <dt className="text-muted-foreground">Com frete e outros custos ({(produto.custoExtraPct ?? FRETE_PADRAO_PCT).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)</dt><dd className="text-right">{formatCurrency(custoPosto(produto))}</dd>
              <dt className="text-muted-foreground">Vender a partir de</dt><dd className="text-right font-medium">{formatCurrency(minimoVenda(produto))}</dd>
              {lucro !== null && venda && (<>
                <dt className="text-muted-foreground">Lucro por unidade, depois do imposto</dt>
                <dd className={`text-right font-medium ${lucro < 0 ? 'text-red-700 dark:text-red-300' : ''}`}>{formatCurrency(lucro)} ({(lucro / venda * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)</dd>
              </>)}
            </dl>
            <SeloSituacao situacao={avaliar(produto, venda)} />
            {produto.observacoes && <p className="whitespace-pre-line text-sm text-muted-foreground">{produto.observacoes}</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Histórico de Cotações Tab
function HistoricoCotacoesTab({ produtos, fornecedores, onDataChanged }: TabProps) {
    const [cotacoes, setCotacoes] = React.useState<Cotacao[]>([]);
    const [isLoading, setIsLoading] = React.useState(true);
    const [isFormOpen, setIsFormOpen] = React.useState(false);
    const [isSaving, setIsSaving] = React.useState(false);
    const [isAlertOpen, setIsAlertOpen] = React.useState(false);
    const [itemToDelete, setItemToDelete] = React.useState<Cotacao | null>(null);
    const [editingId, setEditingId] = React.useState<string | null>(null);
    const { user, isUserLoading } = useUser();
    
    const { toast } = useToast();

    const form = useForm<CotacaoFormValues>({
        resolver: zodResolver(cotacaoFormSchema),
        defaultValues: {
            produtoId: '',
            dataCotacao: undefined,
            precoCotado: undefined,
            fornecedorId: '',
            freteCotado: undefined,
            observacoes: '',
        },
    });

    const loadCotacoes = React.useCallback(async () => {
        setIsLoading(true);
        try {
            const data = await cotacaoRepository.list();
            setCotacoes(data.sort((a, b) => new Date(b.dataCotacao).getTime() - new Date(a.dataCotacao).getTime()));
        } catch (error) {
            toast({ title: 'Erro ao carregar cotações', variant: 'destructive' });
        } finally {
            setIsLoading(false);
        }
    }, [toast]);
    
    React.useEffect(() => {
        if (isUserLoading || !user) return;
        loadCotacoes();
    }, [loadCotacoes, user, isUserLoading]);

    const onSubmit = async (values: CotacaoFormValues) => {
        setIsSaving(true);
        const dataToSave = semVazios({
            ...values,
            dataCotacao: formatDate(values.dataCotacao, 'yyyy-MM-dd'),
        });

        try {
            if (editingId) {
                await cotacaoRepository.update(editingId, dataToSave);
                toast({ title: 'Sucesso!', description: 'Cotação atualizada.' });
            } else {
                await cotacaoRepository.create(dataToSave);
                toast({ title: 'Sucesso!', description: 'Cotação adicionada.' });
            }
            setIsFormOpen(false);
            setEditingId(null);
            form.reset();
            onDataChanged();
            await loadCotacoes();
        } catch (error) {
            toast({ title: 'Erro ao salvar', variant: 'destructive' });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleEdit = (cotacao: Cotacao) => {
        setEditingId(cotacao.id);
        form.reset({
            ...cotacao,
            dataCotacao: parseISO(cotacao.dataCotacao),
        });
        setIsFormOpen(true);
    };

    const handleDelete = (cotacao: Cotacao) => {
        setItemToDelete(cotacao);
        setIsAlertOpen(true);
    };

    const confirmDelete = async () => {
        if (!itemToDelete) return;
        try {
            await cotacaoRepository.delete(itemToDelete.id);
            toast({ title: 'Sucesso!', description: 'Cotação excluída.', variant: 'destructive' });
            await loadCotacoes();
        } catch (error) {
            toast({ title: 'Erro ao excluir', variant: 'destructive' });
        } finally {
            setIsAlertOpen(false);
            setItemToDelete(null);
        }
    };
    
    const handleNew = () => {
        setEditingId(null);
        form.reset({ dataCotacao: new Date() });
        setIsFormOpen(true);
    };

    const columns: ColumnDef<Cotacao>[] = React.useMemo(() => [
        { accessorKey: 'dataCotacao', header: 'Data', cell: (row) => formatDate(parseISO(row.dataCotacao), 'dd/MM/yyyy') },
        { accessorKey: 'produtoId', header: 'Produto', cell: (row) => produtos.find(p => p.id === row.produtoId)?.descricao || 'N/A' },
        { accessorKey: 'fornecedorId', header: 'Fornecedor', cell: (row) => fornecedores.find(f => f.id === row.fornecedorId)?.nomeFantasia || 'N/A' },
        { accessorKey: 'precoCotado', header: 'Preço Cotado', align: 'right', cell: (row) => formatCurrency(row.precoCotado) },
        { accessorKey: 'freteCotado', header: 'Frete', align: 'right', cell: (row) => row.freteCotado ? formatCurrency(row.freteCotado) : '-' },
        { accessorKey: 'actions', header: 'Ações', align: 'right', cell: (row) => (
            <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => handleEdit(row)}>Editar</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleDelete(row)}>Excluir</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        )},
    // eslint-disable-next-line react-hooks/exhaustive-deps
    ], [produtos, fornecedores]);

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <CardTitle>Histórico de Cotações</CardTitle>
                        <CardDescription>Registre os preços cotados para cada produto.</CardDescription>
                    </div>
                    <Button onClick={handleNew}><PlusCircle className="mr-2 h-4 w-4" /> Nova Cotação</Button>
                </div>
            </CardHeader>
            <CardContent>
                <DataTable columns={columns} data={cotacoes} isLoading={isLoading} emptyStateMessage="Nenhuma cotação encontrada." />

                <FormDialog open={isFormOpen} onOpenChange={(isOpen) => {
                    if (!isOpen) {
                        setEditingId(null);
                        form.reset();
                    }
                    setIsFormOpen(isOpen);
                }} title={editingId ? 'Editar Cotação' : 'Nova Cotação'} formId={COTACAO_FORM_ID} isSaving={isSaving}>
                    <Form {...form}>
                        <form id={COTACAO_FORM_ID} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                            <FormField control={form.control} name="produtoId" render={({ field }) => (
                                <FormItem><FormLabel>Produto*</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value || ''}>
                                    <FormControl><SelectTrigger><SelectValue placeholder="Selecione o produto..." /></SelectTrigger></FormControl>
                                    <SelectContent>{produtos.map(p => <SelectItem key={p.id} value={p.id}>{p.descricao}</SelectItem>)}</SelectContent>
                                </Select><FormMessage />
                                </FormItem>
                            )} />
                            <FormField
                                control={form.control}
                                name="dataCotacao"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Data da Cotação*</FormLabel>
                                        <FormControl>
                                            <Input
                                                type="date"
                                                value={field.value ? formatDate(field.value, 'yyyy-MM-dd') : ''}
                                                onChange={(e) => field.onChange(e.target.value ? parseISO(e.target.value) : undefined)}
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField control={form.control} name="precoCotado" render={({ field }) => (<FormItem><FormLabel>Preço Cotado*</FormLabel><FormControl><CurrencyInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name="freteCotado" render={({ field }) => (<FormItem><FormLabel>Frete</FormLabel><FormControl><CurrencyInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>)} />
                            </div>
                            <FormField control={form.control} name="fornecedorId" render={({ field }) => (
                                <FormItem><FormLabel>Fornecedor</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value || ''}>
                                    <FormControl><SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger></FormControl>
                                    <SelectContent>
                                        <SelectItem value="null">Nenhum</SelectItem>
                                        {fornecedores.map(f => <SelectItem key={f.id} value={f.id}>{f.nomeFantasia}</SelectItem>)}
                                    </SelectContent>
                                </Select><FormMessage />
                                </FormItem>
                            )} />
                            <FormField control={form.control} name="observacoes" render={({ field }) => (<FormItem><FormLabel>Observações</FormLabel><FormControl><Textarea {...field} /></FormControl><FormMessage /></FormItem>)} />
                        </form>
                    </Form>
                </FormDialog>
                <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
                    <AlertDialogContent>
                        <AlertDialogHeader><AlertDialogTitle>Você tem certeza?</AlertDialogTitle><AlertDialogDescription>Esta ação não pode ser desfeita. Isso excluirá a cotação.</AlertDialogDescription></AlertDialogHeader>
                        <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={confirmDelete}>Continuar</AlertDialogAction></AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </CardContent>
        </Card>
    );
}
