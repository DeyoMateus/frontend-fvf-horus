import { api } from "./client";
import type { Empresa } from "./types";
import { baixarArquivo } from "../utils/baixarArquivo";

// Espelha EmpresasController: rotas /empresas.
// Um grupo pode ter mais de um CNPJ (Empresa) sob o mesmo login , esta
// lista é sempre a do GRUPO de quem está autenticado (o backend deriva
// isso do token JWT, nunca de um parâmetro que o cliente poderia mandar).
export function listEmpresas() {
  return api.get<Empresa[]>("/empresas").then((r) => r.data);
}

export interface CreateEmpresaInput {
  razaoSocial: string;
  cnpj: string;
}

// Adiciona mais um CNPJ ao MESMO grupo (não cria grupo novo).
export function createEmpresa(input: CreateEmpresaInput) {
  return api.post<Empresa>("/empresas", input).then((r) => r.data);
}

export interface DadosGrupo {
  razaoSocial: string;
  cnpj: string | null;
}

// Empresa mae do grupo (nome + CNPJ da matriz), usada no cabecalho do painel.
export function obterDadosGrupo() {
  return api.get<DadosGrupo>("/empresas/grupo").then((r) => r.data);
}

export function atualizarEmpresa(
  id: string,
  input: Partial<CreateEmpresaInput>,
) {
  return api.patch<Empresa>(`/empresas/${id}`, input).then((r) => r.data);
}

export function excluirEmpresa(id: string) {
  return api.delete(`/empresas/${id}`).then((r) => r.data);
}

// Vincula (ou desvincula, passando null) a CCT/ACT deste CNPJ.
export function vincularRegraSindical(
  empresaId: string,
  regraSindicalId: string | null,
  // Dia (AAAA-MM-DD) em que a regra passa a valer; vazio = hoje. Data passada = retroativa.
  opcoes?: { vigenciaInicio?: string; confirmarRetroatividade?: boolean },
) {
  return api
    .patch<Empresa>(`/empresas/${empresaId}/regra-sindical`, {
      regraSindicalId,
      ...(opcoes?.vigenciaInicio ? { vigenciaInicio: opcoes.vigenciaInicio } : {}),
      ...(opcoes?.confirmarRetroatividade ? { confirmarRetroatividade: true } : {}),
    })
    .then((r) => r.data);
}

export interface VinculoRegraHistorico {
  id: string;
  regraSindicalId: string | null;
  nome: string | null;
  vigenciaInicio: string;
  motivo: string | null;
  registradoEm: string;
}

// Historico de regras do CNPJ (mais recente primeiro).
export function historicoRegraSindical(empresaId: string) {
  return api
    .get<VinculoRegraHistorico[]>(`/empresas/${empresaId}/regra-sindical/historico`)
    .then((r) => r.data);
}

/**
 * AFD oficial (Portaria MTP 671/2021) do período , arquivo texto de
 * largura fixa (ISO-8859-1), pra entregar a um fiscal do trabalho.
 * Precisa saber qual CNPJ (a Portaria exige um arquivo por empresa).
 */
export async function baixarAfd(
  empresaId: string,
  inicio: string,
  fim: string,
): Promise<boolean> {
  const resposta = await api.get("/empresas/afd", {
    params: { empresaId, inicio, fim },
    responseType: "blob",
  });
  // O backend já decide o nome oficial do arquivo (AFD<INPI><CNPJ>REP_P.txt),
  // mas o header Content-Disposition não é lido aqui por simplicidade ,
  // um nome genérico com o período já é suficiente pro usuário entregar.
  const nome = `afd-${empresaId}-${inicio.slice(0, 10)}-a-${fim.slice(0, 10)}`;
  baixarArquivo(new Blob([resposta.data], { type: "text/plain" }), `${nome}.txt`);
  // Rodada 842: trecho com quebra da corrente já investigada: baixa a nota de tratamento junto.
  const notaB64 = resposta.headers?.["x-afd-nota"] as string | undefined;
  if (notaB64) {
    baixarArquivo(new Blob([base64ParaBytes(notaB64)], { type: "text/plain;charset=utf-8" }), `${nome}-NOTA-DE-TRATAMENTO.txt`);
    return true;
  }
  return false;
}

function base64ParaBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * AFD oficial acompanhado da assinatura CAdES destacada (.p7s) da FVF.
 * Baixa os dois arquivos juntos. Devolve o aviso quando o certificado for de teste.
 */
export async function baixarAfdAssinado(
  empresaId: string,
  inicio: string,
  fim: string,
): Promise<{ aviso: string | null; comNota: boolean }> {
  const { data } = await api.get<{
    nomeArquivo: string;
    conteudoBase64: string;
    nomeAssinatura: string;
    assinaturaBase64: string;
    aviso: string | null;
    nota: { nomeArquivo: string; conteudoBase64: string; assinaturaBase64: string } | null;
  }>("/empresas/afd-assinado", { params: { empresaId, inicio, fim } });
  const paraBlob = (b64: string, tipo: string) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: tipo });
  };
  baixarArquivo(paraBlob(data.conteudoBase64, "text/plain;charset=iso-8859-1"), data.nomeArquivo);
  baixarArquivo(paraBlob(data.assinaturaBase64, "application/pkcs7-signature"), data.nomeAssinatura);
  if (data.nota) {
    baixarArquivo(paraBlob(data.nota.conteudoBase64, "text/plain;charset=utf-8"), data.nota.nomeArquivo);
    baixarArquivo(paraBlob(data.nota.assinaturaBase64, "application/pkcs7-signature"), `${data.nota.nomeArquivo}.p7s`);
  }
  return { aviso: data.aviso, comNota: !!data.nota };
}
