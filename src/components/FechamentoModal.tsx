import { PopupBase } from "./PopupBase";
import { useState } from "react";
import { useSelecao } from "../hooks/useSelecao";
import { aplicarMascaraCpf, somenteDigitos } from "../utils/mascaras";
import {
  baixarFechamentoPdf,
  baixarEventosFolhaCsv,
  type MotoristaFechamentoBloqueado,
} from "../api/holerite";
import type { Motorista } from "../api/types";
import { fecharPeriodoLote } from "../api/fechamentosPeriodo";
import { useConfirm } from "./ConfirmProvider";

/**
 * "Janela de fechamento" , pedido explícito do usuário:
 * o gestor extrair o holerite individual OU em grupo (fechar a frota
 * inteira de uma vez) num lugar só. Selecionar nenhum motorista =
 * fechamento da frota inteira; selecionar um ou mais = só esses.
 */
interface FechamentoModalProps {
  motoristas: Motorista[];
  inicioInicial: string;
  fimInicial: string;
  onFechar: () => void;
}

export function FechamentoModal({
  motoristas,
  inicioInicial,
  fimInicial,
  onFechar,
}: FechamentoModalProps) {
  const [inicio, setInicio] = useState(inicioInicial);
  const [fim, setFim] = useState(fimInicial);
  const { selecionados, alternar: alternarMotorista } = useSelecao();
  const [direcaoEspera, setDirecaoEspera] = useState(true);
  const [normalExtra, setNormalExtra] = useState(true);
  const [adicionalNoturno, setAdicionalNoturno] = useState(true);
  const [pdfUnico, setPdfUnico] = useState(false);
  const [busca, setBusca] = useState("");
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [bloqueados, setBloqueados] = useState<MotoristaFechamentoBloqueado[]>(
    [],
  );
  // Rodada 825: fechar o período (oficial) é aqui mesmo, sobre o mesmo período e seleção.
  const confirm = useConfirm();
  const [resultadoFechamento, setResultadoFechamento] = useState<Awaited<
    ReturnType<typeof fecharPeriodoLote>
  > | null>(null);

  async function onFecharPeriodo() {
    setErro(null);
    setResultadoFechamento(null);
    const quem = todosSelecionados ? "de todos os colaboradores ativos" : `de ${selecionados.size} colaborador(es)`;
    const d = (x: string) => x.split("-").reverse().join("/");
    if (
      !(await confirm(
        `Fechar o período de ${d(inicio)} a ${d(fim)} ${quem}? Depois de fechado, o período não aceita mais ajustes (nem do RH nem pedidos do motorista) e a folha passa a sair sempre deste fechamento. Para corrigir, só um administrador pode reabrir, com motivo.`,
        { textoConfirmar: "Fechar período", perigo: true },
      ))
    ) {
      return;
    }
    setGerando(true);
    try {
      setResultadoFechamento(
        await fecharPeriodoLote({
          inicio,
          fim,
          ...(todosSelecionados ? {} : { motoristaIds: Array.from(selecionados) }),
        }),
      );
    } catch (e) {
      const m = (e as { response?: { data?: { message?: unknown } } }).response?.data?.message;
      setErro(typeof m === "string" ? m : "Não foi possível fechar o período agora.");
    } finally {
      setGerando(false);
    }
  }

  const todosSelecionados = selecionados.size === 0;
  // Busca por nome (sem acento/maiuscula) ou CPF (so digitos). A selecao dos que ficam
  // fora do filtro e mantida.
  const semAcento = (t: string) =>
    t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const termo = semAcento(busca.trim());
  const termoDigitos = somenteDigitos(busca);
  const motoristasFiltrados = termo
    ? motoristas.filter(
        (m) =>
          semAcento(m.nome).includes(termo) ||
          (termoDigitos !== "" && somenteDigitos(m.cpf ?? "").includes(termoDigitos)),
      )
    : motoristas;
  // O rótulo do botão avisa quando o download vai sair como
  // .zip (mais de um motorista) , o backend só combina num PDF só
  // quando dá exatamente 1 motorista (ver `FechamentoHoleriteController`).
  const quantidadeEfetiva = todosSelecionados
    ? motoristas.length
    : selecionados.size;


  async function onBaixarEventosCsv() {
    setErro(null);
    setBloqueados([]);
    setGerando(true);
    try {
      const naoFechados = await baixarEventosFolhaCsv(
        new Date(inicio).toISOString(),
        new Date(fim).toISOString(),
        todosSelecionados ? null : Array.from(selecionados),
        { direcaoEspera, normalExtra, adicionalNoturno },
      );
      setBloqueados(naoFechados);
    } catch (e) {
      let mensagem =
        "Não foi possível gerar o arquivo agora (confira o período e tente de novo).";
      try {
        const resp = (e as { response?: { status?: number; data?: Blob } }).response;
        if (resp?.status === 409 && resp.data) {
          const corpo = JSON.parse(await resp.data.text()) as { message?: string };
          if (corpo.message) mensagem = corpo.message;
        }
      } catch {
        /* mantém a mensagem padrão */
      }
      setErro(mensagem);
    } finally {
      setGerando(false);
    }
  }

  async function onBaixar() {
    setErro(null);
    setBloqueados([]);
    setGerando(true);
    try {
      const naoFechados = await baixarFechamentoPdf(
        new Date(inicio).toISOString(),
        new Date(fim).toISOString(),
        todosSelecionados ? null : Array.from(selecionados),
        { direcaoEspera, normalExtra, adicionalNoturno },
        pdfUnico,
      );
      setBloqueados(naoFechados);
    } catch (e) {
      // 409 = ninguém pôde ser fechado (resposta vem como blob).
      let mensagem =
        "Não foi possível gerar o fechamento agora (confira o período e tente de novo).";
      try {
        const resp = (e as { response?: { status?: number; data?: Blob } })
          .response;
        if (resp?.status === 409 && resp.data) {
          const corpo = JSON.parse(await resp.data.text()) as {
            message?: string;
          };
          if (corpo.message) mensagem = corpo.message;
        }
      } catch {
        /* mantém a mensagem padrão */
      }
      setErro(mensagem);
    } finally {
      setGerando(false);
    }
  }

  const btnPeq = { padding: "5px 10px", fontSize: 12 } as const;

  return (
    <PopupBase
      titulo="Folha de ponto"
      onFechar={onFechar}
      rodape={
        <>
          <button className="secondary" style={btnPeq} onClick={onFechar}>
            Cancelar
          </button>
          <button
            className="secondary"
            style={btnPeq}
            onClick={onBaixarEventosCsv}
            disabled={gerando}
            title="Horas por evento (direção, espera, normais, extras, adicional noturno, interjornada) para importar na folha de pagamento da empresa. Só horas, sem valores em reais."
          >
            Eventos para a folha (CSV)
          </button>
          <button
            style={btnPeq}
            onClick={onBaixar}
            disabled={gerando}
            title={
              quantidadeEfetiva === 1
                ? "Baixa o fechamento do motorista selecionado em PDF."
                : "Baixa um ZIP com 1 PDF por motorista."
            }
          >
            {gerando
              ? "Gerando…"
              : quantidadeEfetiva === 1
                ? "Baixar folha (PDF)"
                : "Baixar folhas (.zip)"}
          </button>
          <button
            className="danger"
            style={btnPeq}
            onClick={onFecharPeriodo}
            disabled={gerando}
            title="Fecha o período oficialmente: a folha passa a sair deste fechamento e o período não aceita mais ajustes."
          >
            Fechar período (oficial)
          </button>
        </>
      }
    >
        <p style={{ color: "#000000", margin: "0 0 8px", fontSize: 12 }}>
          Individual (marque um colaborador) ou da frota inteira (nenhum marcado =
          todos). Só horas, sem nenhum valor em R$. Período já fechado sai sempre do
          fechamento oficial. "Fechar período (oficial)" trava o período: depois disso
          não entram mais ajustes.
        </p>

        <div
          style={{
            display: "flex",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 8,
          }}
        >
          <label>
            Início
            <br />
            <input
              type="date"
              value={inicio}
              max={fim}
              onChange={(e) => setInicio(e.target.value)}
            />
          </label>
          <label>
            Fim
            <br />
            <input
              type="date"
              value={fim}
              min={inicio}
              onChange={(e) => setFim(e.target.value)}
            />
          </label>
        </div>

        <div
          style={{
            display: "flex",
            gap: 12,
            marginBottom: 8,
            flexWrap: "wrap",
          }}
        >
          <label>
            <input
              type="checkbox"
              checked={direcaoEspera}
              onChange={(e) => setDirecaoEspera(e.target.checked)}
            />{" "}
            Direção/espera
          </label>
          <label>
            <input
              type="checkbox"
              checked={normalExtra}
              onChange={(e) => setNormalExtra(e.target.checked)}
            />{" "}
            Normal/extra
          </label>
          <label>
            <input
              type="checkbox"
              checked={adicionalNoturno}
              onChange={(e) => setAdicionalNoturno(e.target.checked)}
            />{" "}
            Hora noturna
          </label>
          <label title="Gera um único PDF da frota (resumo + seção de cada motorista) em vez de um .zip">
            <input
              type="checkbox"
              checked={pdfUnico}
              onChange={(e) => setPdfUnico(e.target.checked)}
            />{" "}
            PDF único da frota
          </label>
        </div>

        <div style={{ marginBottom: 8, fontWeight: 600, fontSize: 13 }}>
          Motoristas (
          {todosSelecionados
            ? `frota inteira, ${motoristas.length}`
            : selecionados.size}{" "}
          selecionado(s))
        </div>
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar motorista por nome ou CPF"
          aria-label="Buscar motorista por nome ou CPF"
          style={{ width: "100%", boxSizing: "border-box", marginBottom: 8 }}
        />
        <div
          style={{
            border: "1px solid #e5e7eb",
            borderRadius: 6,
            maxHeight: 130,
            overflowY: "auto",
            padding: 6,
            marginBottom: 6,
          }}
        >
          {motoristas.length === 0 && (
            <p style={{ color: "#000000", fontSize: 13 }}>
              Nenhum motorista ativo encontrado.
            </p>
          )}
          {motoristas.length > 0 && motoristasFiltrados.length === 0 && (
            <p style={{ color: "#000000", fontSize: 13 }}>
              Nenhum motorista encontrado para essa busca.
            </p>
          )}
          {motoristasFiltrados.map((m) => (
            <label
              key={m.id}
              style={{ display: "block", padding: "2px 0", fontSize: 13 }}
            >
              <input
                type="checkbox"
                checked={selecionados.has(m.id)}
                onChange={() => alternarMotorista(m.id)}
              />{" "}
              {m.nome}
              {m.cpf ? (
                <span style={{ color: "#6b7280" }}> · {aplicarMascaraCpf(m.cpf)}</span>
              ) : null}
            </label>
          ))}
        </div>

        {erro && <p style={{ color: "#b91c1c", fontSize: 13 }}>{erro}</p>}
        {resultadoFechamento && (
          <div
            style={{
              border: "1px solid #e5e7eb",
              borderRadius: 6,
              padding: 8,
              marginBottom: 12,
              fontSize: 13,
            }}
          >
            <strong style={{ color: "#166534" }}>
              {resultadoFechamento.fechados.length} colaborador(es) com o período fechado.
            </strong>
            {resultadoFechamento.recusados.length > 0 && (
              <>
                <div style={{ marginTop: 6, color: "#92400e" }}>
                  {resultadoFechamento.recusados.length} não puderam ser fechados:
                </div>
                <ul style={{ margin: "4px 0 0 16px" }}>
                  {resultadoFechamento.recusados.map((r) => (
                    <li key={r.motoristaId}>
                      {r.nome}: {r.motivo}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {bloqueados.length > 0 && (
          <div
            style={{
              border: "1px solid #f59e0b",
              borderRadius: 6,
              padding: 8,
              marginBottom: 12,
              fontSize: 13,
            }}
          >
            <strong>
              {bloqueados.length} motorista(s) NÃO fechado(s) por divergência de
              relógio sem tratamento:
            </strong>
            <ul style={{ margin: "4px 0 0 16px" }}>
              {bloqueados.map((b) => (
                <li key={b.motoristaId}>
                  {b.nome}: {b.pendentes} ponto(s)
                </li>
              ))}
            </ul>
            <div style={{ marginTop: 4 }}>
              Trate os alertas na ficha do motorista e gere o fechamento deles
              de novo. Os demais foram fechados normalmente.
            </div>
          </div>
        )}
    </PopupBase>
  );
}
