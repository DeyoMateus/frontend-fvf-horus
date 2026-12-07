import { api } from "./client";

export type TipoEsperaConfirmada = "CARGA" | "DESCARGA" | "FISCALIZACAO_BARREIRA" | "DOCUMENTACAO";
export type RespostaRequisito = "SIM" | "NAO" | "NAO_CONFIRMADO";

export const ROTULO_TIPO_ESPERA: Record<TipoEsperaConfirmada, string> = {
  CARGA: "Carregamento",
  DESCARGA: "Descarregamento",
  FISCALIZACAO_BARREIRA: "Fiscalização em barreira fiscal ou alfandegária",
  DOCUMENTACAO: "Aguardando documentação",
};

export const ROTULO_RESPOSTA: Record<RespostaRequisito, string> = {
  SIM: "Sim",
  NAO: "Não",
  NAO_CONFIRMADO: "Não foi possível confirmar",
};

export interface ConfirmacaoEspera11 {
  id: string;
  motoristaId: string;
  inicioEspera: string;
  fimEspera: string;
  tipoEspera: TipoEsperaConfirmada;
  permanenciaObrigatoria: RespostaRequisito;
  condicoesAdequadas: RespostaRequisito;
  /** Rodada 819: só na espera por documentação. */
  noEmbarcadorOuDestinatario?: RespostaRequisito | null;
  evidencia: string | null;
  substituiId: string | null;
  createdAt: string;
  confirmadoPorNome?: string | null;
  corrigidoPorOutroRegistro?: boolean;
  identificacao: string;
  resumo: {
    duracaoMin: number;
    duracaoSuperiorADuasHoras: boolean;
    requisitosRegistradosComoAtendidos: boolean;
    efeitoNaApuracao: "NENHUM";
  };
}

/** Rodada 818: ponto que marca o início ou o fim da espera (real do motorista ou ajuste do RH). */
export interface PontoDaEspera {
  origem: "REGISTRO" | "AJUSTE";
  id: string;
  tipoEvento: string;
  timestampEvento: string;
}

/** Rodada 818: espera acima de 2 h registrada pelo motorista (ou lançada pelo RH). */
export interface EsperaRegistrada {
  inicio: PontoDaEspera;
  fim: PontoDaEspera;
  duracaoMin: number;
  tipoSugerido: TipoEsperaConfirmada;
  ajustesDoRh: {
    tratamentoId: string;
    motivo: string;
    evidencias: { id: string; nomeArquivo: string; contentType: string; tamanhoBytes: number }[];
  }[];
  confirmacao: ConfirmacaoEspera11 | null;
}

export interface CreateConfirmacaoEspera11Input {
  inicio: { origem: "REGISTRO" | "AJUSTE"; id: string };
  fim: { origem: "REGISTRO" | "AJUSTE"; id: string };
  tipoEspera?: TipoEsperaConfirmada;
  permanenciaObrigatoria: RespostaRequisito;
  condicoesAdequadas: RespostaRequisito;
  noEmbarcadorOuDestinatario?: RespostaRequisito;
  evidencia?: string;
  substituiId?: string;
}

// Espelha Espera235c11Controller: registro informativo do art. 235-C §11, sem efeito na apuração.
export function listarEspera235c11(motoristaId: string) {
  return api
    .get<ConfirmacaoEspera11[]>(`/motoristas/${motoristaId}/espera-235c11`)
    .then((r) => r.data);
}

export function registrarEspera235c11(motoristaId: string, dados: CreateConfirmacaoEspera11Input) {
  return api
    .post<ConfirmacaoEspera11>(`/motoristas/${motoristaId}/espera-235c11`, dados)
    .then((r) => r.data);
}

/** Rodada 818: esperas acima de 2 h que o motorista registrou, com a confirmação do §11 de cada uma. */
export function listarEsperasRegistradas(motoristaId: string, dias = 90) {
  return api
    .get<EsperaRegistrada[]>(`/motoristas/${motoristaId}/espera-235c11/esperas`, { params: { dias } })
    .then((r) => r.data);
}
