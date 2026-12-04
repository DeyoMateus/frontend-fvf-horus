import { MenuDownload } from "../components/MenuDownload";
import { Esqueleto } from "../components/Esqueleto";
import { DicaAoPassar } from "../components/DicaAoPassar";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  aprovarSolicitacao,
  conferirEncaixePendentes,
  type EncaixePedido,
  baixarEvidenciaSolicitacao,
  listarHistoricoSolicitacoes,
  listSolicitacoesPendentes,
  obterUrlEvidenciaSolicitacao,
  rejeitarSolicitacao,
} from "../api/solicitacoesAjuste";
import type { SolicitacaoAjustePonto, TipoEvento } from "../api/types";
import { ROTULOS } from "../components/LancarJornadaInteira";
import { EvidenciasAnexo } from "../components/EvidenciasAnexo";
import { useConfirm } from "../components/ConfirmProvider";
import { useToast } from "../components/ToastProvider";
import { useListaPaginada } from "../hooks/useListaPaginada";
import { ControlesListaPaginada } from "../components/ControlesListaPaginada";
import { ListaEmPopup } from "../components/ListaEmPopup";
import { Paginador } from "../components/Paginador";
import { PaginacaoPopup } from "../components/PaginacaoPopup";
import { baixarCsvTabela } from "../utils/exportarTabelaModal";
import { TextoLongo } from "../components/TextoLongo";
import { mensagemDoErro } from "../utils/mensagemDoErro";
import {
  EventosCorretosEditor,
  eventosCorretosParaApi,
  type EventoCorretoLinha,
} from "../components/EventosCorretosEditor";

/** Instante -> "AAAA-MM-DDTHH:mm" no horário deste computador (campo datetime-local). */
function paraCampoLocal(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const ROTULO_STATUS: Record<string, string> = {
  APROVADA: "Aprovada",
  REJEITADA: "Rejeitada",
};
const COR_STATUS: Record<string, string> = {
  APROVADA: "#15803d",
  REJEITADA: "#b91c1c",
};

/**
 * Caixa de entrada do RH: pedidos de ajuste que os motoristas mandaram
 * pelo app ("esqueci de bater, era mais ou menos este horário"). Aprovar
 * gera o TratamentoPonto oficial (entra na apuração/holerite); rejeitar
 * exige motivo, pro motorista entender por quê. Decidir uma nunca mexe
 * nas outras , sempre um pedido de cada vez.
 *
 * Lembrete importante (mostrado também no formulário): um horário
 * corrigido não comprova onde o motorista estava naquele momento , cabe
 * ao RH avaliar a justificativa e as evidências antes de aprovar.
 */
export function SolicitacoesAjustePage({
  modo = "ambos",
}: {
  modo?: "pendentes" | "historico" | "ambos";
} = {}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  // Pedido do usuário: o sininho deve levar o gestor direto pra caixa
  // de pendentes (pra aceitar ou rejeitar), não só pra página de
  // Indicadores no geral , o link manda `?secao=solicitacoes-pendentes`,
  // aqui só rola a tela até lá quando chegar.
  const secaoPendentesRef = useRef<HTMLDivElement | null>(null);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoAjustePonto[]>(
    [],
  );
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [processandoId, setProcessandoId] = useState<string | null>(null);
  const [motivoRejeicao, setMotivoRejeicao] = useState<Record<string, string>>(
    {},
  );
  // Rodada 789: horário que o RH vai aprovar (começa com o horário pedido; pode corrigir na tela).
  const [encaixe, setEncaixe] = useState<Record<string, EncaixePedido>>({});
  const [horarioEditado, setHorarioEditado] = useState<Record<string, string>>(
    {},
  );
  // Rodada 807: o que o colaborador fez depois da etapa que ficou aberta (qualquer etapa),
  // informado pelo RH ao aprovar. Substitui o fechamento automático no mesmo horário.
  const [intermediarios, setIntermediarios] = useState<
    Record<string, EventoCorretoLinha[]>
  >({});

  async function carregar() {
    setCarregando(true);
    try {
      setSolicitacoes(await listSolicitacoesPendentes());
      setErro(null);
      // Rodada 799: confere o encaixe em segundo plano (não atrasa a lista).
      conferirEncaixePendentes()
        .then(setEncaixe)
        .catch(() => setEncaixe({}));
    } catch {
      setErro("Não foi possível carregar as solicitações pendentes.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  useEffect(() => {
    if (carregando) return;
    if (searchParams.get("secao") !== "solicitacoes-pendentes") return;
    secaoPendentesRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [carregando, searchParams]);

  async function onAprovar(s: SolicitacaoAjustePonto) {
    const id = s.id;
    const pedido = paraCampoLocal(s.timestampEvento);
    const escolhido = horarioEditado[id] ?? pedido;
    const mudou = escolhido !== pedido;
    const motivo = (motivoRejeicao[id] ?? "").trim();
    if (!escolhido) {
      toast.erro("Informe o horário do ajuste.");
      return;
    }
    if (mudou && motivo.length < 10) {
      toast.erro(
        "Você corrigiu o horário pedido: explique o motivo no campo de motivo (pelo menos 10 caracteres).",
      );
      return;
    }
    const horarioTexto = new Date(escolhido).toLocaleString("pt-BR");
    const textoHorario = mudou
      ? `Horário corrigido: o motorista pediu ${new Date(s.timestampEvento).toLocaleString("pt-BR")} e será lançado ${horarioTexto}.`
      : `Horário: ${horarioTexto}, como o motorista pediu.`;
    const eventosInformados = eventosCorretosParaApi(intermediarios[id] ?? []);
    if ((intermediarios[id] ?? []).some((l) => !l.horario)) {
      toast.erro("Informe o horário de cada evento adicionado (ou tire a linha).");
      return;
    }
    const textoFechamento = eventosInformados.length
      ? ` Antes dele serão lançados ${eventosInformados.length} evento(s) informado(s) por você: ${eventosInformados
          .map((e) => `${ROTULOS[e.tipoEvento]} ${new Date(e.timestampEvento).toLocaleString("pt-BR")}`)
          .join("; ")}.`
      : s.tipoEvento === "FIM_JORNADA"
        ? " Se o colaborador ainda estava numa etapa aberta (direção, descanso, espera, parada...), essa etapa é encerrada no mesmo horário, junto com o fim da jornada. Se ele fez outras atividades depois, informe-as em \"O que aconteceu antes\"."
        : "";
    // Rodada 804: deixa explícito quando o ajuste desconsidera um ponto batido mais tarde.
    const corrigido = encaixe[id]?.corrigeRegistro
      ? encaixe[id]?.registroCorrigidoEm
      : null;
    const textoCorrecao = corrigido
      ? ` Este ajuste vai desconsiderar o ponto de "${s.tipoEvento}" batido em ${new Date(corrigido).toLocaleString("pt-BR")}; o registro original fica guardado e sai do cálculo.`
      : "";
    if (
      !(await confirm(
        `Aprovar este pedido? ${textoHorario} Será lançado um ajuste de ponto (o registro original não é alterado) e ele entra na apuração/holerite.${textoFechamento}${textoCorrecao}`,
        { textoConfirmar: "Aprovar" },
      ))
    ) {
      return;
    }
    setProcessandoId(id);
    try {
      await aprovarSolicitacao(
        id,
        motivo || undefined,
        mudou ? new Date(escolhido).toISOString() : undefined,
        eventosInformados,
      );
      setIntermediarios((m) => {
        const resto = { ...m };
        delete resto[id];
        return resto;
      });
      toast.sucesso("Pedido aprovado.");
      await carregar();
      await carregarHistorico();
    } catch (err) {
      toast.erro(mensagemDoErro(err, "Não foi possível aprovar o pedido."));
    } finally {
      setProcessandoId(null);
    }
  }

  async function onRejeitar(id: string, tipoEvento?: string) {
    const motivo = (motivoRejeicao[id] ?? "").trim();
    if (!motivo) {
      toast.erro(
        "Informe o motivo da rejeição, o motorista precisa entender por quê.",
      );
      return;
    }
    // Rodada 790: rejeitar o fim de jornada deixa a jornada aberta no sistema.
    if (
      tipoEvento === "FIM_JORNADA" &&
      !(await confirm(
        "Rejeitar este fim de jornada? A jornada do colaborador continua ABERTA no sistema (horas e alertas seguem contando). Se o horário pedido estiver errado, prefira corrigir o horário e aprovar, ou lance o fim correto em Tratamentos de ponto.",
        { textoConfirmar: "Rejeitar mesmo assim", perigo: true },
      ))
    ) {
      return;
    }
    setProcessandoId(id);
    try {
      await rejeitarSolicitacao(id, motivo);
      await carregar();
      await carregarHistorico();
    } catch (err) {
      toast.erro(mensagemDoErro(err, "Não foi possível rejeitar o pedido."));
    } finally {
      setProcessandoId(null);
    }
  }

  // Pedido do usuário: ordenar, filtrar por período e
  // paginar com popup dedicado em toda tabela de listagem do painel.
  // A aprovação só encaixa na ordem do HORÁRIO DO EVENTO
  // (cada aprovação depende da anterior já estar no histórico), então a
  // caixa de pendentes tem ordem fixa: por motorista e, dentro dele, do
  // evento mais antigo pro mais novo. O filtro de data continua sendo
  // pela data do pedido.
  const paginacao = useListaPaginada(solicitacoes, (s) => s.createdAt, {
    comparador: (a, b) => {
      const porNome = (a.motorista?.nome ?? "").localeCompare(
        b.motorista?.nome ?? "",
        "pt-BR",
      );
      if (porNome !== 0) return porNome;
      return (
        new Date(a.timestampEvento).getTime() -
        new Date(b.timestampEvento).getTime()
      );
    },
  });

  // Pedido do usuário: "só mostra as solicitações em aberto mas não
  // mostra as que já foram fechadas, deve trazer o histórico do que já
  // foi resolvido tbm" , histórico paginado no servidor (pode crescer
  // muito, diferente da caixa de pendentes que é sempre pequena).
  const [historico, setHistorico] = useState<SolicitacaoAjustePonto[]>([]);
  const [totalHistorico, setTotalHistorico] = useState(0);
  const [carregandoHistorico, setCarregandoHistorico] = useState(true);
  const [erroHistorico, setErroHistorico] = useState<string | null>(null);
  const [paginaHist, setPaginaHist] = useState(1);
  const [qtdPorPaginaHist, setQtdPorPaginaHist] = useState<
    10 | 20 | 50 | 100
  >(10);
  const [ordemHist, setOrdemHist] = useState<"asc" | "desc">("desc");
  const [popupPaginacaoHistAberto, setPopupPaginacaoHistAberto] =
    useState(false);

  async function carregarHistorico() {
    setCarregandoHistorico(true);
    try {
      const r = await listarHistoricoSolicitacoes(
        paginaHist,
        qtdPorPaginaHist,
        ordemHist,
      );
      setHistorico(r.dados);
      setTotalHistorico(r.total);
      setErroHistorico(null);
    } catch {
      setErroHistorico("Não foi possível carregar o histórico agora.");
    } finally {
      setCarregandoHistorico(false);
    }
  }

  useEffect(() => {
    void carregarHistorico();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paginaHist, qtdPorPaginaHist, ordemHist]);

  const totalPaginasHist = Math.max(
    1,
    Math.ceil(totalHistorico / qtdPorPaginaHist),
  );

  // Pedido do usuário: exportar o histórico de solicitações decididas
  // (não só a página exibida na tela, que é paginada no servidor). Como
  // o endpoint tem um máximo de 200 por página, busca em várias
  // chamadas até juntar tudo, sempre mais recentes primeiro,
  // independente do que estiver selecionado em "Ordem" na tela.
  const [exportandoHistorico, setExportandoHistorico] = useState(false);

  async function exportarHistoricoCompleto() {
    setExportandoHistorico(true);
    try {
      const TAMANHO_PAGINA_EXPORTACAO = 200;
      const todas: SolicitacaoAjustePonto[] = [];
      let pagina = 1;
      let total = Infinity;
      while (todas.length < total) {
        const r = await listarHistoricoSolicitacoes(
          pagina,
          TAMANHO_PAGINA_EXPORTACAO,
          "desc",
        );
        todas.push(...r.dados);
        total = r.total;
        if (r.dados.length === 0) break; // segurança, evita loop infinito
        pagina += 1;
      }
      baixarCsvTabela(
        "historico-solicitacoes-decididas.xlsx",
        [
          "Motorista",
          "Evento",
          "Horário pedido",
          "Justificativa",
          "Pedido em",
          "Decidido em",
          "Decisão",
          "Decidido por",
          "Motivo da decisão",
        ],
        todas.map((s) => [
          s.motorista?.nome ?? s.motoristaId,
          s.tipoEvento,
          new Date(s.timestampEvento).toLocaleString("pt-BR"),
          s.justificativa,
          new Date(s.createdAt).toLocaleString("pt-BR"),
          s.decididoEm ? new Date(s.decididoEm).toLocaleString("pt-BR") : "-",
          s.tratamentoPonto?.anuladoPor
            ? "Aprovada (ajuste desconsiderado depois)"
            : (ROTULO_STATUS[s.status] ?? s.status),
          s.decididoPorUsuario?.nome ?? "-",
          s.motivoDecisao ?? "-",
        ]),
        { titulo: "Histórico de solicitações de ajuste decididas" },
      );
    } catch {
      toast.erro("Não foi possível exportar o histórico agora.");
    } finally {
      setExportandoHistorico(false);
    }
  }

  return (
    <div>
      {modo !== "historico" && (
      <>
      <h2 ref={secaoPendentesRef}>
        Solicitações de ajuste de ponto
        <DicaAoPassar label="Sobre as solicitações de ajuste de ponto">
          Pedidos de correção enviados pelos próprios motoristas pelo app. Um
          horário corrigido não comprova onde o motorista estava naquele
          momento. Avalie a justificativa e as evidências antes de decidir.
        </DicaAoPassar>
      </h2>

      <div className="card">
        {carregando && <Esqueleto />}
        {erro && <p className="error-text">{erro}</p>}
        {!carregando && !erro && (
          <>
            {/* Pedido do usuário: deixar claro que esta caixa de entrada
                SEMPRE lista todas as solicitações em aberto (sem decisão
                do RH) , o filtro de período abaixo só restringe a
                VISUALIZAÇÃO (por data do pedido), nunca o que existe de
                fato pendente. Mostra os dois números pra não gerar dúvida
                se o filtro "sumiu" com pedidos de verdade. */}
            <p style={{ fontSize: 13, color: "#000000", marginTop: 0 }}>
              {solicitacoes.length} solicitaç{solicitacoes.length === 1 ? "ão" : "ões"} em aberto no total
              {(paginacao.dataInicio || paginacao.dataFim) &&
                ` (${paginacao.itensFiltrados.length} no período filtrado abaixo)`}
              .
            </p>
            <ControlesListaPaginada
              ordem={paginacao.ordem}
              onAlternarOrdem={paginacao.alternarOrdem}
              semOrdem
              qtdPorPagina={paginacao.qtdPorPagina}
              onMudarQtdPorPagina={paginacao.mudarQtdPorPagina}
              pagina={paginacao.pagina}
              totalPaginas={paginacao.totalPaginas}
              popupAberto={paginacao.popupAberto}
              onAbrirPopup={paginacao.abrirPopup}
              onFecharPopup={paginacao.fecharPopup}
              onSelecionarPagina={paginacao.irParaPagina}
              filtroData={{
                dataInicio: paginacao.dataInicio,
                onDataInicio: paginacao.setDataInicio,
                dataFim: paginacao.dataFim,
                onDataFim: paginacao.setDataFim,
                rotulo: "data do pedido",
              }}
 tituloPopup="Solicitações de ajuste"
>
            <table>
              <thead>
                <tr>
                  <th>Motorista</th>
                  <th>Evento</th>
                  <th>Horário pedido</th>
                  <th>Justificativa</th>
                  <th>Evidências</th>
                  <th>Pedido em</th>
                  <th>Decisão</th>
                </tr>
              </thead>
              <tbody>
                {paginacao.itensExibidos.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link to={`/motoristas/${s.motoristaId}`}>
                        {s.motorista?.nome ?? s.motoristaId}
                      </Link>
                    </td>
                    <td>{s.tipoEvento}</td>
                    <td>
                      {new Date(s.timestampEvento).toLocaleString("pt-BR")}
                    </td>
                    <td style={{ maxWidth: 240 }}>
                      <TextoLongo texto={s.justificativa} titulo="Justificativa do motorista" />
                    </td>
                    <td>
                      <EvidenciasAnexo
                        evidencias={s.evidencias ?? []}
                        obterUrl={(evidenciaId) =>
                          obterUrlEvidenciaSolicitacao(evidenciaId)
                        }
                        baixar={(evidenciaId, nomeArquivo) =>
                          baixarEvidenciaSolicitacao(evidenciaId, nomeArquivo)
                        }
                      />
                    </td>
                    <td>{new Date(s.createdAt).toLocaleString("pt-BR")}</td>
                    <td>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          minWidth: 220,
                        }}
                      >
                        {/* Rodada 799: encaixe conferido antes de aprovar. */}
                        {encaixe[s.id]?.ok === true && (
                          <span style={{ fontSize: 12, color: "#15803d" }}>
                            ✓ Encaixa na jornada
                            {encaixe[s.id].fechamentoAutomatico
                              ? " (o trecho aberto será encerrado junto)"
                              : ""}
                            {encaixe[s.id].corrigeRegistro
                              ? " (corrige o ponto batido mais tarde; o original fica guardado e sai do cálculo)"
                              : ""}
                          </span>
                        )}
                        {encaixe[s.id]?.ok === false && (
                          <span style={{ fontSize: 12, color: "#b91c1c" }}>
                            ⚠ Não encaixa no horário pedido: {encaixe[s.id].mensagem}{" "}
                            Corrija o horário abaixo ou rejeite.
                          </span>
                        )}
                        <label style={{ fontSize: 12 }}>
                          Horário a aprovar (pode corrigir)
                          <input
                            type="datetime-local"
                            value={horarioEditado[s.id] ?? paraCampoLocal(s.timestampEvento)}
                            onChange={(e) =>
                              setHorarioEditado((h) => ({
                                ...h,
                                [s.id]: e.target.value,
                              }))
                            }
                          />
                        </label>
                        {/* Rodada 807: etapa aberta + atividades depois dela (qualquer etapa). */}
                        {(encaixe[s.id]?.fechamentoAutomatico ||
                          encaixe[s.id]?.ok === false ||
                          (intermediarios[s.id] ?? []).length > 0) && (
                          <details open={(intermediarios[s.id] ?? []).length > 0}>
                            <summary style={{ fontSize: 12, cursor: "pointer" }}>
                              O que aconteceu antes (o colaborador fez outras atividades depois da etapa aberta?)
                            </summary>
                            <p style={{ fontSize: 12, margin: "4px 0" }}>
                              {encaixe[s.id]?.fechamentoAutomatico
                                ? `Sem nada aqui, "${ROTULOS[encaixe[s.id].fechamentoAutomatico as TipoEvento] ?? encaixe[s.id].fechamentoAutomatico}" é lançado no mesmo horário do pedido. `
                                : ""}
                              Informe em ordem o fim da etapa aberta e o que veio depois, até o horário do pedido.
                            </p>
                            <EventosCorretosEditor
                              linhas={intermediarios[s.id] ?? []}
                              onChange={(linhas) =>
                                setIntermediarios((m) => ({ ...m, [s.id]: linhas }))
                              }
                              funcao={s.motorista?.funcao}
                              horarioInicial={horarioEditado[s.id] ?? paraCampoLocal(s.timestampEvento)}
                            />
                          </details>
                        )}
                        <button
                          type="button"
                          disabled={processandoId === s.id}
                          onClick={() => onAprovar(s)}
                        >
                          {processandoId === s.id
                            ? "Processando..."
                            : "Aprovar"}
                        </button>
                        <textarea maxLength={400}
                          placeholder="Motivo (obrigatório se rejeitar ou corrigir o horário)"
                          rows={2}
                          value={motivoRejeicao[s.id] ?? ""}
                          onChange={(e) =>
                            setMotivoRejeicao((m) => ({
                              ...m,
                              [s.id]: e.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="secondary"
                          disabled={processandoId === s.id}
                          onClick={() => onRejeitar(s.id, s.tipoEvento)}
                        >
                          Rejeitar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {paginacao.itensExibidos.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ color: "#000000" }}>
                      {solicitacoes.length === 0 ? (
                        "Nenhuma solicitação pendente."
                      ) : (
                        <>
                          Nenhuma solicitação pendente no período filtrado , há{" "}
                          {solicitacoes.length} no total.{" "}
                          <button
                            type="button"
                            className="secondary"
                            style={{ fontSize: 12, padding: "2px 8px" }}
                            onClick={() => {
                              paginacao.setDataInicio("");
                              paginacao.setDataFim("");
                            }}
                          >
                            Limpar filtro
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
</ControlesListaPaginada>
          </>
        )}
      </div>

      </>
      )}

      {modo !== "pendentes" && (
      <>
      <h2>
        Histórico de solicitações decididas
        <DicaAoPassar label="Sobre o histórico de solicitações">
          Pedidos já aprovados ou rejeitados pelo RH, mais recentes primeiro.
        </DicaAoPassar>
      </h2>
      <div className="card">
        {carregandoHistorico && <Esqueleto />}
        {erroHistorico && <p className="error-text">{erroHistorico}</p>}
        {!carregandoHistorico && !erroHistorico && (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 8,
                flexWrap: "wrap",
              }}
            >
              <label style={{ fontSize: 13 }}>
                Ordem:{" "}
                <select
                  value={ordemHist}
                  onChange={(e) => {
                    setOrdemHist(e.target.value as "asc" | "desc");
                    setPaginaHist(1);
                  }}
                >
                  <option value="desc">Mais recentes primeiro</option>
                  <option value="asc">Mais antigos primeiro</option>
                </select>
              </label>
              <label style={{ fontSize: 13, whiteSpace: "nowrap" }}>
                Mostrar{" "}
                <select
                  value={qtdPorPaginaHist}
                  onChange={(e) => {
                    setQtdPorPaginaHist(
                      Number(e.target.value) as 10 | 20 | 50 | 100,
                    );
                    setPaginaHist(1);
                  }}
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>{" "}
                por vez
              </label>
              <MenuDownload
  desabilitado={exportandoHistorico || totalHistorico === 0}
  opcoes={[
    { rotulo: `Baixar Excel (${totalHistorico})`, onClick: () => void exportarHistoricoCompleto(), carregando: exportandoHistorico },
  ]}
/>
            </div>

            <ListaEmPopup
 ativo={qtdPorPaginaHist === 100}
 titulo="Histórico de solicitações"
 onFechar={() => { setQtdPorPaginaHist(50); setPaginaHist(1); }}
>
<table>
              <thead>
                <tr>
                  <th>Motorista</th>
                  <th>Evento</th>
                  <th>Horário pedido</th>
                  <th>Justificativa</th>
                  <th>Evidências</th>
                  <th>Pedido em</th>
                  <th>Decidido em</th>
                  <th>Decisão</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link to={`/motoristas/${s.motoristaId}`}>
                        {s.motorista?.nome ?? s.motoristaId}
                      </Link>
                    </td>
                    <td>{s.tipoEvento}</td>
                    <td>
                      {new Date(s.timestampEvento).toLocaleString("pt-BR")}
                    </td>
                    <td style={{ maxWidth: 240 }}>
                      <TextoLongo texto={s.justificativa} titulo="Justificativa do motorista" />
                    </td>
                    <td>
                      <EvidenciasAnexo
                        evidencias={s.evidencias ?? []}
                        obterUrl={(evidenciaId) =>
                          obterUrlEvidenciaSolicitacao(evidenciaId)
                        }
                        baixar={(evidenciaId, nomeArquivo) =>
                          baixarEvidenciaSolicitacao(evidenciaId, nomeArquivo)
                        }
                      />
                    </td>
                    <td>{new Date(s.createdAt).toLocaleString("pt-BR")}</td>
                    <td>
                      {s.decididoEm
                        ? new Date(s.decididoEm).toLocaleString("pt-BR")
                        : "-"}
                    </td>
                    <td>
                      <div
                        style={{
                          color: COR_STATUS[s.status] ?? "#000000",
                          fontWeight: 600,
                        }}
                      >
                        {ROTULO_STATUS[s.status] ?? s.status}
                      </div>
                      {/* Rodada 807: o ajuste gerado foi desconsiderado depois. */}
                      {s.tratamentoPonto?.anuladoPor && (
                        <div style={{ fontSize: 12, color: "#6b7280" }}>
                          Ajuste desconsiderado depois: {s.tratamentoPonto.anuladoPor.motivo}
                        </div>
                      )}
                      {s.decididoPorUsuario?.nome && (
                        <div style={{ fontSize: 12, color: "#000000" }}>
                          por {s.decididoPorUsuario.nome}
                        </div>
                      )}
                      {s.motivoDecisao && (
                        <div style={{ fontSize: 12, color: "#000000" }}>
                          Motivo: <TextoLongo texto={s.motivoDecisao} titulo="Motivo da decisão" />
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {historico.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ color: "#000000" }}>
                      Nenhuma solicitação decidida ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                padding: "10px 0 0",
                flexWrap: "wrap",
              }}
            >
              <Paginador
              pagina={paginaHist}
              totalPaginas={totalPaginasHist}
              onMudarPagina={setPaginaHist}
              onAbrirSeletor={() => setPopupPaginacaoHistAberto(true)}
              sufixo={`(${totalHistorico} solicitaç${totalHistorico === 1 ? "ão" : "ões"})`}
            />
            </div>
</ListaEmPopup>
{popupPaginacaoHistAberto && (
              <PaginacaoPopup
                paginaAtual={paginaHist}
                totalPaginas={totalPaginasHist}
                onSelecionarPagina={setPaginaHist}
                onFechar={() => setPopupPaginacaoHistAberto(false)}
              />
            )}
          </>
        )}
      </div>
      </>
      )}
    </div>
  );
}
