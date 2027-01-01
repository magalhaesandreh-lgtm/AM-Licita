
'use client';

export interface BaseEntity {
  id: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface Profile extends BaseEntity {
    uid: string;
    nome: string;
    displayName?: string;
    cargo?: string;
    email: string;
    telefone?: string;
    companyName?: string;
    location?: string;
    role: 'admin' | 'user';
    ativo: boolean;
    photoURL?: string;
}

export interface CertameUnificado extends BaseEntity {
  empresaDestinoId?: string;
  empresaDestinoNome?: string;
  orgao: string;
  modalidade: string;
  numeroAno: string;
  processo?: string;
  uasgUg?: string;
  plataforma?: string;
  dataSessaoISO: string;
  horaSessao: string;
  sessaoAt?: string;
  inicioVigencia?: string;
  fimVigencia?: string;
  objetoResumo?: string;
  observacoes?: string;
  status: 'EM_ANDAMENTO' | 'GANHO' | 'PERDIDO' | 'CANCELADO';
  congelado: boolean;
  isRetroativo: boolean;
  orcamentoSigiloso: boolean;
  itens: ItemPrecificacao[];
  empenhos: Empenho[];
  ajustesLotes?: Record<number, {
    valorFinal: number;
    aplicadoEm: string;
    aplicadoPor: string;
    modo: string;
  }>;
}

export interface ItemPrecificacao {
    id: string;
    itemNumero: number;
    loteNumero?: number;
    descricao: string;
    unidade: string;
    qtd: number;
    categoriaId: string;
    fornecedorId?: string;
    marca?: string;
    modelo?: string;
    linkProduto?: string;
    custoUnitBase: number;
    freteUnitario: number;
    custoFixoRateadoUnit: number;
    margemManualPct?: number;
    tipoItem: 'PRODUTO' | 'SERVICO';
    anexoSimples: 'I' | 'II' | 'III' | 'IV' | 'V';
    aliquotaPct: number;
    precoReferencia?: number;
    /**
     * UF do fornecedor (ou 'IMPORTADO'). Fora do PI gera a antecipação parcial do ICMS-PI:
     * 22,5% menos a interestadual (15,5% Sul/Sudeste sem ES, 10,5% demais, 18,5% importado). Ver composicao-preco.ts.
     */
    ufOrigem?: string;
    /** Antecipação do ICMS informada à mão (%), no lugar da calculada pela origem. */
    antecipacaoPctManual?: number;
    /** Reserva de ata (%) sobre o custo do produto, para segurar o preço na vigência. */
    reservaAtaPct?: number;
    /** Montagem ou instalação por unidade (R$). */
    montagemUnit?: number;
    precoFinalVendidoReal?: number;
    precoAnteriorAjusteLote?: number;
    /**
     * PENDENTE: participa, sem resultado; GANHO: venceu (preço em precoFinalVendidoReal); PERDIDO: disputou e perdeu;
     * NAO_PARTICIPOU: item do edital que a empresa não disputou. PERDIDO e NAO_PARTICIPOU ficam fora dos totais.
     */
    status: 'PENDENTE' | 'GANHO' | 'PERDIDO' | 'NAO_PARTICIPOU';
    // Legacy fields mapped for safety
    lucroReal?: number;
    margemRealPct?: number;
    metrics?: any;
}

export interface Empenho extends BaseEntity {
    numeroEmpenho: string;
    orgao: string;
    dataSolicitacaoISO: string;
    prazoEntregaDias: number;
    tipoEmpenho: 'SRP' | 'CONTRATO_UNICO' | 'ENTREGA_TOTAL' | 'OUTRO';
    statusEntrega: 'NAO_INICIADO' | 'PARCIAL' | 'CONCLUIDO' | 'ATRASADO';
    statusFinanceiro: 'PENDENTE' | 'FATURADO' | 'PARCIAL' | 'PAGO';
    itens: EmpenhoItem[];
    nfs: NotaFiscal[];
    /** Compras reais feitas para atender os itens deste empenho (histórico de custo, fornecedor, marca). */
    comprasReais?: CompraReal[];
}

export type ComoComprou = 'PRESENCIAL' | 'SITE_MARKETPLACE' | 'WHATSAPP_TELEFONE' | 'DISTRIBUIDOR' | 'FABRICANTE' | 'OUTRO';

export interface CompraReal {
    id: string;
    empenhoItemId: string;
    dataCompraISO: string;
    qtd: number;
    /** Custo unitário pago ao fornecedor (sem frete e rateios, que o sistema aplica). */
    custoUnit: number;
    fornecedor: string;
    marca?: string;
    comoComprou?: ComoComprou;
    /** Nº da nota/pedido de compra */
    documento?: string;
    observacoes?: string;
    registradoEm: string;
}

export interface EmpenhoItem {
    id: string;
    precificacaoItemId: string;
    descricaoSnapshot: string;
    unidadeSnapshot: string;
    precoVendaUnitSnapshot: number;
    custoUnitSnapshot: number;
    lucroUnitSnapshot: number;
    /**
     * Custo unitário total REAL (custo médio das compras + frete e rateios), gravado quando há compras
     * lançadas no módulo de custo real. Quando existe, substitui custoUnitSnapshot nos lucros e relatórios.
     */
    custoRealUnit?: number;
    /** Quantidade com compra real lançada (gravada junto com custoRealUnit). O que foi faturado além disso usa o custo previsto da ATA. */
    qtdCompradaReal?: number;
    qtdEmpenhada: number;
    qtdEntregue: number;
    qtdSaldo: number;
}

export interface NotaFiscal extends BaseEntity {
    numeroNF: string;
    dataNFISO: string;
    dataEntregaISO: string;
    pago: boolean;
    dataPagamentoISO?: string;
    itens: NotaFiscalItem[];
}

export interface NotaFiscalItem {
    id: string;
    empenhoItemId: string;
    qtdNestaNF: number;
    dataEntregaISO?: string;
}

export interface Fornecedor extends BaseEntity {
    nomeFantasia: string;
    razaoSocial?: string;
    cnpj?: string;
    telefone?: string;
    email?: string;
    cidade?: string;
    uf?: string;
    observacoes?: string;
}

export interface Produto extends BaseEntity {
    descricao: string;
    categoriaId: string;
    unidade: string;
    precoBase: number;
    marca?: string;
    modelo?: string;
    linkProduto?: string;
    fornecedorId?: string;
    observacoes?: string;
    preferido?: boolean;
    /** Quantas unidades de venda vêm na embalagem do preço (ex.: caixa com 25 pacotes = 25). Vazio = 1. */
    qtdEmbalagem?: number;
    /** Nome da unidade em que o órgão compra (ex.: "pacote c/ 100"). */
    unidadeVenda?: string;
    /** Frete e outros custos de chegada, em % sobre o preço. Vazio = 5% (regra de André, 09/12/2026). */
    custoExtraPct?: number;
    /** Data do preço vigente (AAAA-MM-DD). */
    dataPreco?: string;
    /** Último preço vendido por unidade de venda, para comparar com o custo. */
    precoVendaRef?: number;
    /** De onde veio o preço vendido (ex.: "TCE, Contrato 34"). */
    vendaRefOrigem?: string;
}

export interface Categoria extends BaseEntity {
    nome: string;
    margemPadraoPercent: number;
    ativo: boolean;
}

export interface CustoFixo extends BaseEntity {
    descricao: string;
    valorMensal: number;
    ativo: boolean;
}

export interface CustoVariavel extends BaseEntity {
    descricao: string;
    tipoRateio: 'PERCENT_CERTAME' | 'VALOR_CERTAME';
    valor: number;
    ativo: boolean;
}

export interface Cotacao extends BaseEntity {
    produtoId: string;
    dataCotacao: string;
    precoCotado: number;
    fornecedorId?: string;
    freteCotado?: number;
    observacoes?: string;
}

export interface CobrancaAssessoria extends BaseEntity {
  clienteId: string;
  competenciaMes: number;
  competenciaAno: number;
  valor: number;
  status: 'PENDENTE' | 'PAGO' | 'ATRASADO';
  tipo: 'MENSALIDADE' | 'EXITO';
  dataPagamento?: string;
  empenhoId?: string;
  percentualAplicado?: number;
  valorBase?: number;
  regraAplicada?: string;
}

export interface AgendaEvent extends BaseEntity {
  type: "CERTAME_SESSION";
  certameId: string;
  clienteId?: string;
  title: string;
  startAt: any;
  endAt?: any;
  status: "ACTIVE" | "CANCELLED";
  source: "SYSTEM" | "USER";
}

export interface NotificationRule extends BaseEntity {
  userId: string;
  timezone: string;
  dailyDigestEnabled: boolean;
  dailyDigestTime: string;
  reminderEnabled: boolean;
  reminderMinutesBefore: number;
  channels: { inApp: boolean, email: boolean };
}

export interface Notification extends BaseEntity {
  userId: string;
  eventId: string;
  type: "DAILY_DIGEST" | "EVENT_REMINDER";
  channel: "IN_APP" | "EMAIL";
  title: string;
  body: string;
  scheduledFor: any;
  sentAt?: any;
  readAt?: any;
  status: "SCHEDULED" | "SENT" | "FAILED" | "CANCELLED";
  idempotencyKey: string;
}

export interface KanbanColumn extends BaseEntity {
  titulo: string;
  order: number;
  clienteId: string;
  isSystem: boolean;
}

export interface KanbanCard extends BaseEntity {
  clienteId: string;
  columnId: string;
  titulo: string;
  descricao?: string;
  prioridade: 'BAIXA' | 'MEDIA' | 'ALTA' | 'URGENTE';
  tipo: 'PROSPECCAO' | 'DOCUMENTACAO' | 'PRECIFICACAO' | 'DISPUTA' | 'RECURSO' | 'EXECUCAO' | 'FINANCEIRO' | 'SUPORTE';
  prazo?: string;
  order: number;
  movedAt: string;
  checklist?: { id: string; texto: string; concluido: boolean }[];
  vinculos?: {
    certameId?: string;
    empenhoId?: string;
  };
}

export interface ClienteAssessoria extends BaseEntity {
  nomeFantasia: string;
  razaoSocial?: string;
  cnpj?: string;
  cidadeUf?: string;
  contatoNome?: string;
  telefone?: string;
  email?: string;
  observacoes?: string;
  statusAtivo: boolean;
  vinculo?: VinculoAssessoria;
}

export interface VinculoAssessoria {
  tipoVinculo: 'MENSAL' | 'EXITO' | 'HIBRIDO' | 'POR_PROCESSO';
  mensalidade?: number;
  diaVencimento?: number;
  inicio?: string;
  fim?: string;
  observacoes?: string;
}

export interface MetasConfig {
  salarioDesejado: number;
  lucroAlvoEmpresa: number;
  lucroMedioPercentManual: number;
}

export interface ConfiguracoesGerais {
  appName: string;
  themeDefault: string;
  fretePadraoPercent: number;
  faturamentoMensalPrevisto: number;
  metasControlamFaturamento: boolean;
  anexoProduto: 'I' | 'II' | 'III' | 'IV' | 'V';
  aliquotaProduto: number;
  anexoServico: 'I' | 'II' | 'III' | 'IV' | 'V';
  aliquotaServico: number;
  overheadPercentManual?: number | null;
}

// ── Módulo Certidões ──────────────────────────────────────────────────────────

export type TipoCertidao =
  | 'CND_FEDERAL'
  | 'CND_ESTADUAL'
  | 'CND_MUNICIPAL'
  | 'CRF_FGTS'
  | 'CNDT'
  | 'CERTIDAO_FALENCIA'
  | 'TCU_CGU_CONSOLIDADA'
  | 'CND_TCE'
  | 'OUTROS';

export type StatusCertidao = 'VALIDA' | 'A_VENCER' | 'VENCIDA';

export interface Certidao extends BaseEntity {
  empresaId: string;
  empresaNome: string;
  empresaCnpj?: string;
  tipoEmpresa: 'PROPRIA' | 'ASSESSORADA';
  tipoCertidao: TipoCertidao;
  nome: string;
  dataEmissaoISO?: string;
  dataVencimentoISO: string;
  observacoes?: string;
}

export const TIPO_CERTIDAO_LABELS: Record<TipoCertidao, string> = {
  CND_FEDERAL:          'CND Federal (Receita + PGFN)',
  CND_ESTADUAL:         'CND Estadual',
  CND_MUNICIPAL:        'CND Municipal',
  CRF_FGTS:            'CRF FGTS',
  CNDT:                'CNDT Trabalhista',
  CERTIDAO_FALENCIA:   'Certidão de Falência',
  TCU_CGU_CONSOLIDADA: 'TCU/CGU/CEIS/CNEP Consolidada',
  CND_TCE:             'CND TCE',
  OUTROS:              'Outros',
};

// ===============================================================
// Painel de Pendências (equipe de agentes Claude + André)
// ===============================================================
export type StatusPendencia = 'ABERTA' | 'RESOLVIDA';
export type PrioridadePendencia = 'ALTA' | 'MEDIA' | 'BAIXA';

export interface Pendencia extends BaseEntity {
  funcionario: string;          // Ex.: 'Paula', 'Lucas', 'Fábio', 'Otávio', 'Diana', 'André'
  contexto: string;             // Ex.: 'Cozinha Solidária – set/2026'
  titulo: string;               // O que precisa ser entregue/decidido
  descricao?: string;           // Detalhe do que falta
  referencia?: string;          // Caminho do arquivo de status, link, nº de processo
  prazo?: string | null;        // ISO (yyyy-mm-dd)
  prioridade: PrioridadePendencia;
  status: StatusPendencia;
  origem: 'AGENTE' | 'MANUAL';
  chave?: string;               // Identificador estável para o agente atualizar sem duplicar
  resolucao?: string;           // Como foi resolvida
  resolvidaEm?: string | null;  // ISO
}


// ===============================================================
// Precificação da assessoria (serviços prestados aos clientes)
// ===============================================================
export interface PrecificacaoAssessoria extends BaseEntity {
  /** Vazio quando for proposta avulsa para um cliente ainda não cadastrado. */
  clienteId?: string | null;
  clienteNome: string;
  clienteCnpj?: string;
  titulo: string;
  tipoCobranca: 'MENSAL' | 'POR_PROCESSO';
  /** Meses do contrato (mensal) ou 1 (por processo). */
  periodos: number;
  linhas: { id: string; descricao: string; tipo: 'HORAS' | 'VALOR'; quantidade: number; valorUnitario: number }[];
  overheadPercent: number;
  variavelPercent: number;
  impostoPercent: number;
  margemPercent: number;
  /** Valor do empenho estimado, para comparar com o modelo de êxito. */
  valorEmpenhoEstimado?: number;
  modeloExito?: 'NENHUM' | 'EXITO' | 'HIBRIDO';
  escopo?: string;
  validadeDias?: number;
  observacoes?: string;
  /** Preço do período calculado no momento em que foi salvo. */
  precoRecomendado: number;
  /** Preço efetivamente proposto (pode diferir do recomendado). */
  precoProposto: number;
  status: 'RASCUNHO' | 'ENVIADA' | 'APROVADA' | 'RECUSADA';
}


// ===============================================================
// Custos do cliente da assessoria (licitações dos clientes)
// Mesma lógica dos custos da AM Contratos (Configurações), mas com os custos
// que o CLIENTE tem: DAS, telefonia, portal, combustível etc. Os certames do
// cliente (empresaDestinoId) passam a ser precificados com estes custos.
// ===============================================================
export interface CustoFixoCliente {
  id: string;
  descricao: string;
  /** Valor mensal (ex.: DAS, telefonia, contador, internet). */
  valorMensal: number;
  ativo: boolean;
}

export interface CustoVariavelCliente {
  id: string;
  descricao: string;
  /** PERCENT_CERTAME: % sobre o custo dos itens; VALOR_CERTAME: R$ por certame (ex.: portal, combustível). */
  tipoRateio: 'PERCENT_CERTAME' | 'VALOR_CERTAME';
  valor: number;
  ativo: boolean;
  /** Vazio: vale para todos os certames do cliente. Preenchido: só para aquele certame. */
  certameId?: string | null;
}

export interface CustosClienteAssessoria extends BaseEntity {
  /** O id do documento é o próprio clienteId. */
  clienteId: string;
  clienteNome: string;
  /** Faturamento mensal previsto do cliente: base do rateio dos custos fixos (custos fixos ÷ faturamento). */
  faturamentoMensalPrevisto: number;
  /** Se preenchido (> 0), substitui o cálculo automático do percentual de custos fixos. */
  overheadPercentManual?: number | null;
  /** Frete padrão sobre o custo dos itens (%). */
  fretePadraoPercent: number;
  /** Alíquota sobre a venda usada nos itens novos (MEI: 0, porque o DAS é fixo e entra nos custos fixos). */
  aliquotaProdutoPct: number;
  aliquotaServicoPct: number;
  custosFixos: CustoFixoCliente[];
  custosVariaveis: CustoVariavelCliente[];
  observacoes?: string;
}

/** Item que entra nos totais do certame (participa da disputa ou foi ganho). */
export function itemAtivo(item: Pick<ItemPrecificacao, 'status'>): boolean {
    return item.status !== 'PERDIDO' && item.status !== 'NAO_PARTICIPOU';
}

export const STATUS_ITEM_LABEL: Record<ItemPrecificacao['status'], string> = {
    PENDENTE: 'Participando',
    GANHO: 'Ganho',
    PERDIDO: 'Perdido',
    NAO_PARTICIPOU: 'Não participou',
};
