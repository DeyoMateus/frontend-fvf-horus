import { superAdminApi } from "./superAdminClient";
import type {
  CreateEmpresaMaeInput,
  CreateUsuarioGrupoInput,
  GrupoDetalhe,
  GrupoResumo,
  UpdateEmpresaInput,
  UpdateGrupoInput,
  UpdateUsuarioSuperAdminInput,
} from "./types";

// Espelha SuperAdminController: POST /super-admin/grupos (provisiona
// empresa mãe + primeiro CNPJ + primeiro ADMIN), GET /super-admin/grupos
// (visão geral pro dashboard) e GET /super-admin/grupos/:id (detalhe).
export async function criarEmpresaMae(input: CreateEmpresaMaeInput) {
  const { data } = await superAdminApi.post("/super-admin/grupos", input);
  return data;
}

export async function listarGrupos(): Promise<GrupoResumo[]> {
  const { data } = await superAdminApi.get<GrupoResumo[]>(
    "/super-admin/grupos",
  );
  return data;
}

export async function obterGrupo(grupoId: string): Promise<GrupoDetalhe> {
  const { data } = await superAdminApi.get<GrupoDetalhe>(
    `/super-admin/grupos/${grupoId}`,
  );
  return data;
}

// Edição de cadastros já criados , PATCH /super-admin/grupos/:id,
// /super-admin/empresas/:id, /super-admin/empresas/:id/status e /super-admin/usuarios/:id.
export async function atualizarGrupo(grupoId: string, input: UpdateGrupoInput) {
  const { data } = await superAdminApi.patch(
    `/super-admin/grupos/${grupoId}`,
    input,
  );
  return data;
}

export async function atualizarEmpresaSuperAdmin(
  empresaId: string,
  input: UpdateEmpresaInput,
) {
  const { data } = await superAdminApi.patch(
    `/super-admin/empresas/${empresaId}`,
    input,
  );
  return data;
}

/** Inativa/reativa a empresa mãe (painel bloqueado; motoristas seguem batendo ponto). */
export async function atualizarStatusGrupoSuperAdmin(
  grupoId: string,
  ativo: boolean,
  motivo?: string,
) {
  const { data } = await superAdminApi.patch(
    `/super-admin/grupos/${grupoId}/status`,
    { ativo, motivo },
  );
  return data;
}

export async function atualizarStatusEmpresaSuperAdmin(
  empresaId: string,
  ativo: boolean,
) {
  const { data } = await superAdminApi.patch(
    `/super-admin/empresas/${empresaId}/status`,
    { ativo },
  );
  return data;
}

/** Quem recebe alerta por WhatsApp (padrão: só a equipe de GR). */
export async function atualizarDestinatariosWhatsapp(
  usuarioId: string,
  input: { recebeWhatsappAlertas?: boolean; recebeWhatsappEquipeGr?: boolean },
) {
  const { data } = await superAdminApi.patch(
    `/super-admin/usuarios/${usuarioId}/whatsapp-alertas`,
    input,
  );
  return data;
}

export async function atualizarUsuarioSuperAdmin(
  usuarioId: string,
  input: UpdateUsuarioSuperAdminInput,
) {
  const { data } = await superAdminApi.patch(
    `/super-admin/usuarios/${usuarioId}`,
    input,
  );
  return data;
}

// Criar/ativar-desativar funcionário de um grupo já
// existente (movido pro super admin , ver comentário de CreateUsuarioGrupoDto).
export async function criarUsuarioGrupo(
  grupoId: string,
  input: CreateUsuarioGrupoInput,
) {
  const { data } = await superAdminApi.post(
    `/super-admin/grupos/${grupoId}/usuarios`,
    input,
  );
  return data;
}

export async function atualizarStatusUsuarioGrupo(
  grupoId: string,
  usuarioId: string,
  ativo: boolean,
) {
  const { data } = await superAdminApi.patch(
    `/super-admin/grupos/${grupoId}/usuarios/${usuarioId}/status`,
    { ativo },
  );
  return data;
}

/** Exclusão lógica (o histórico do usuário continua gravado). */
export async function excluirUsuarioGrupo(grupoId: string, usuarioId: string) {
  const { data } = await superAdminApi.delete(
    `/super-admin/grupos/${grupoId}/usuarios/${usuarioId}`,
  );
  return data;
}

export async function atualizarChaveLiberacaoSuperAdmin(
  empresaId: string,
  input: { chave: string; ligada: boolean; motivo: string },
) {
  const { data } = await superAdminApi.patch(
    `/super-admin/empresas/${empresaId}/chaves`,
    input,
  );
  return data as { alterada: boolean; chaves: import("./types").ChaveLiberacaoEstado[] };
}

// CPF do proprio super admin (vai no AFD como responsavel).
export async function obterMeuPerfilSuperAdmin() {
  const { data } = await superAdminApi.get<{ id: string; nome: string; email: string; cpf: string | null; cpfPendente: boolean }>(
    "/super-admin/me",
  );
  return data;
}

export async function informarMeuCpfSuperAdmin(cpf: string): Promise<void> {
  await superAdminApi.patch("/super-admin/me/cpf", { cpf });
}


// Rodada 840: tela "Saúde do sistema" (GET /super-admin/saude-do-sistema).
export interface VerificacaoSaude {
  chave: string;
  ok: boolean;
  detalhe: string;
  aviso?: boolean;
}

export interface NsrDaEmpresaSaude {
  empresaId: string;
  razaoSocial: string;
  cnpj?: string;
  pendentesAntigos: number;
  eventosPendentesAntigos: number;
  semLacuna: boolean;
  contadorConfere: boolean;
  foraDaCorrenteAntigos: number;
  problemaNaCorrente: string | null;
  /** Rodada 842: quebras conhecidas da corrente, com a investigação registrada (se houver). */
  quebras?: Array<{
    nsr: number;
    motivo: string;
    tratamento: { conclusao: string; superAdminEmail: string; registradoEm: string } | null;
  }>;
}

export interface SaudeDoSistema {
  saudavel: boolean;
  verificadoEm: string;
  verificacoes: VerificacaoSaude[];
  nsrPorEmpresa: NsrDaEmpresaSaude[];
}

/** Rodada 842: registra a investigação de uma quebra na corrente do AFD da empresa. */
export async function registrarTratamentoDeQuebra(empresaId: string, nsr: number, conclusao: string) {
  const { data } = await superAdminApi.post(
    `/super-admin/saude-do-sistema/empresas/${empresaId}/quebras-da-corrente/${nsr}/tratamento`,
    { conclusao },
  );
  return data;
}

export async function obterSaudeDoSistema(): Promise<SaudeDoSistema> {
  const { data } = await superAdminApi.get<SaudeDoSistema>("/super-admin/saude-do-sistema");
  return data;
}
