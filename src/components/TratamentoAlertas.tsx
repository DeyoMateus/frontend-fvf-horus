import { mensagemDoErro } from "../utils/mensagemDoErro";
import { useState } from "react";
import {
  corrigirHoraPontoAlerta,
  liberarRelogioAlerta,
  marcarAlertaVisualizado,
  tratarAlerta,
  tratarAlertasEmLote,
} from "../api/alertas";
import type { AlertaJornada } from "../api/types";

// Tratamento de alertas unificado (sem "marcar visto"). Os
// mesmos componentes servem ao painel geral de alertas e à ficha do
// motorista, e como os dois gravam no mesmo alerta, tratar em um lugar dá
// baixa no outro.

export type FiltroTratamento = "TODOS" | "NAO_TRATADOS" | "TRATADOS";

/** Atenção e info podem ser só "vistos" (sem observação); crítico exige tratamento. */
export function alertaPodeMarcarVisto(a: AlertaJornada): boolean {
  return (
    !a.tratadoEm &&
    !a.visualizadoEm &&
    a.severidade !== "CRITICO" &&
    a.tipo !== "RELOGIO_PONTO_RECUSADO"
  );
}

/** Visto sem tratamento: vale só para alerta que não é crítico. */
export function alertaVistoSemTratar(a: AlertaJornada): boolean {
  return !a.tratadoEm && !!a.visualizadoEm && a.severidade !== "CRITICO";
}

/** Resolvido = tratado, ou (não crítico) marcado como visto. */
export function alertaResolvido(a: AlertaJornada): boolean {
  return !!a.tratadoEm || alertaVistoSemTratar(a);
}

export function alertaPodeTratarEmLote(a: AlertaJornada): boolean {
  return alertaPodeMarcarVisto(a);
}

/** Texto da coluna de situação do alerta. */
export function SituacaoDoAlerta({ alerta }: { alerta: AlertaJornada }) {
  if (alerta.tratadoEm) {
    return (
      <span style={{ color: "#166534", fontSize: 12 }}>
        ✓ tratado em {new Date(alerta.tratadoEm).toLocaleDateString("pt-BR")}
      </span>
    );
  }
  if (alertaVistoSemTratar(alerta)) {
    return (
      <span style={{ color: "#166534", fontSize: 12 }}>
        ✓ visto em {new Date(alerta.visualizadoEm as string).toLocaleDateString("pt-BR")}
      </span>
    );
  }
  return <span style={{ fontSize: 12 }}>pendente</span>;
}

/** Botão de "marcar como visto" (só aparece para alerta não crítico ainda pendente). */
export function BotaoMarcarVisto({
  alerta,
  onConcluido,
  onErro,
}: {
  alerta: AlertaJornada;
  onConcluido: () => void | Promise<void>;
  onErro: (mensagem: string) => void;
}) {
  const [salvando, setSalvando] = useState(false);
  if (!alertaPodeMarcarVisto(alerta)) return null;
  async function marcar() {
    setSalvando(true);
    try {
      await marcarAlertaVisualizado(alerta.id);
      await onConcluido();
    } catch (e) {
      onErro(mensagemDoErro(e, "Não foi possível marcar o alerta como visto."));
    } finally {
      setSalvando(false);
    }
  }
  return (
    <button type="button" className="secondary" disabled={salvando} onClick={marcar}>
      {salvando ? "Salvando…" : "Marcar como visto"}
    </button>
  );
}

export function aplicarFiltroTratamento(
  alertas: AlertaJornada[],
  filtro: FiltroTratamento,
): AlertaJornada[] {
  if (filtro === "NAO_TRATADOS") return alertas.filter((a) => !alertaResolvido(a));
  if (filtro === "TRATADOS") return alertas.filter((a) => alertaResolvido(a));
  return alertas;
}

/** Só um filtro por vez: marcar um desmarca o outro; nenhum marcado = todos. */
export function FiltrosTratamento({
  valor,
  onMudar,
}: {
  valor: FiltroTratamento;
  onMudar: (v: FiltroTratamento) => void;
}) {
  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={valor === "NAO_TRATADOS"}
          onChange={(e) => onMudar(e.target.checked ? "NAO_TRATADOS" : "TODOS")}
        />{" "}
        Só não tratados
      </label>
      <label>
        <input
          type="checkbox"
          checked={valor === "TRATADOS"}
          onChange={(e) => onMudar(e.target.checked ? "TRATADOS" : "TODOS")}
        />{" "}
        Só tratados
      </label>
    </>
  );
}

/** Observação + salvar (+ correção de hora quando o alerta é de relógio adulterado). */
export function FormularioTratamentoAlerta({
  alerta,
  onConcluido,
  onErro,
}: {
  alerta: AlertaJornada;
  onConcluido: () => void | Promise<void>;
  onErro: (mensagem: string) => void;
}) {
  const [observacao, setObservacao] = useState("");
  const [horario, setHorario] = useState("");
  const [salvando, setSalvando] = useState(false);
  const ehRelogio = alerta.tipo === "RELOGIO_PONTO_RECUSADO";
  const ehPontoComFlag = alerta.tipo === "PONTO_ACEITO_COM_FLAG";
  const obs = observacao.trim();
  // Rodada 812: mesmo mínimo que o servidor exige (antes o botão liberava com 3 caracteres e o
  // servidor recusava com 400 um alerta crítico ou de integridade, sem nada aparecer perto do botão).
  // Enquanto a anotação não atinge o mínimo, os botões ficam cinza; atingiu, ficam na cor dos
  // demais botões do painel.
  const minimoObs = minimoDaObservacao(alerta);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  // Hora provável estimada pelo servidor (GPS ou contador do aparelho): só uma
  // sugestão. O gestor escolhe usá-la ou digita outra; o ponto original não muda.
  const horaProvavelIso =
    typeof alerta.detalhes?.horaProvavel === "string"
      ? alerta.detalhes.horaProvavel
      : null;
  const horaProvavelFonte =
    typeof alerta.detalhes?.horaProvavelFonte === "string"
      ? alerta.detalhes.horaProvavelFonte
      : null;
  const horaInformadaIso =
    typeof alerta.detalhes?.timestampEvento === "string"
      ? alerta.detalhes.timestampEvento
      : null;

  async function salvar() {
    if (obs.length < minimoObs || salvando) return;
    setSalvando(true);
    setErroLocal(null);
    try {
      await tratarAlerta(alerta.id, obs);
      await onConcluido();
    } catch (e) {
      const msg = mensagemDoErro(
        e,
        "Não foi possível registrar o tratamento deste alerta.",
      );
      setErroLocal(msg);
      onErro(msg);
    } finally {
      setSalvando(false);
    }
  }

  async function corrigirHora() {
    if (obs.length < 10 || !horario) return;
    const instante = new Date(horario);
    if (Number.isNaN(instante.getTime())) return;
    setSalvando(true);
    try {
      await corrigirHoraPontoAlerta(
        alerta.motoristaId,
        alerta.id,
        instante.toISOString(),
        obs,
      );
      await onConcluido();
    } catch (e) {
      onErro(
        mensagemDoErro(e, "Não foi possível corrigir a hora deste ponto."),
      );
    } finally {
      setSalvando(false);
    }
  }

  async function liberarRelogio() {
    if (obs.length < 10 || !horario) return;
    const instante = new Date(horario);
    if (Number.isNaN(instante.getTime())) return;
    setSalvando(true);
    try {
      await liberarRelogioAlerta(
        alerta.motoristaId,
        alerta.id,
        instante.toISOString(),
        obs,
      );
      await onConcluido();
    } catch (e) {
      onErro(
        mensagemDoErro(
          e,
          "Não foi possível liberar o aparelho deste motorista.",
        ),
      );
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div>
      <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>
        Anote o que foi apurado (obrigatório para tratar), por exemplo:
        "conferido, odômetro correto, foi falso positivo de ordem de chegada" ou
        "corrigido via Tratamento de Ponto de dd/mm":
      </label>
      <textarea
        maxLength={400}
        value={observacao}
        onChange={(e) => setObservacao(e.target.value)}
        rows={2}
        style={{ width: "100%", maxWidth: 640 }}
      />
      {!ehRelogio && minimoObs > 3 && (
        <div style={{ fontSize: 12, color: obs.length < minimoObs ? "#b45309" : "#15803d" }}>
          {obs.length < minimoObs
            ? `Alerta ${alerta.tipo === "INTEGRIDADE_CADEIA_VIOLADA" ? "de integridade" : "crítico"}: descreva o que foi apurado com pelo menos ${minimoObs} caracteres (faltam ${minimoObs - obs.length}).`
            : "Anotação suficiente."}
        </div>
      )}
      <div style={{ marginTop: 6 }}>
        {!ehRelogio && (
          <button
            className={obs.length < minimoObs ? "secondary" : undefined}
            disabled={salvando || obs.length < minimoObs}
            onClick={salvar}
          >
            {salvando ? "Salvando…" : "Salvar tratamento"}
          </button>
        )}
        {erroLocal && (
          <div role="alert" style={{ color: "#b91c1c", fontSize: 13, marginTop: 6 }}>
            {erroLocal}
          </div>
        )}
        {ehPontoComFlag && (
          <div
            style={{
              marginTop: 10,
              paddingTop: 8,
              borderTop: "1px solid #e5e7eb",
            }}
          >
            <p style={{ fontSize: 13, margin: "0 0 6px" }}>
              Se o horário do ponto estiver errado, informe a hora correta: o
              ponto original continua guardado e o ajuste com a hora correta
              passa a valer nos cálculos, com a sua anotação (mínimo de 10
              caracteres). A hora precisa ficar entre o ponto anterior e o
              seguinte do motorista. Se o horário estiver certo, use apenas
              "Salvar tratamento".
            </p>
            {horaInformadaIso && (
              <p style={{ fontSize: 13, margin: "0 0 4px" }}>
                Horário informado pelo aparelho:{" "}
                <strong>
                  {new Date(horaInformadaIso).toLocaleString("pt-BR")}
                </strong>
              </p>
            )}
            {horaProvavelIso ? (
              <p style={{ fontSize: 13, margin: "0 0 6px" }}>
                Horário provável estimado pelo sistema (
                {horaProvavelFonte === "GPS"
                  ? "pela hora do GPS"
                  : "pelo tempo que o aparelho ficou ligado desde o toque"}
                ):{" "}
                <strong>
                  {new Date(horaProvavelIso).toLocaleString("pt-BR")}
                </strong>{" "}
                <button
                  type="button"
                  className="secondary"
                  style={{ fontSize: 12 }}
                  onClick={() => setHorario(paraCampoDataHora(horaProvavelIso))}
                >
                  Usar este horário
                </button>
              </p>
            ) : (
              <p style={{ fontSize: 13, margin: "0 0 6px" }}>
                O sistema não conseguiu estimar um horário provável para este
                ponto. Informe a hora correta abaixo.
              </p>
            )}
            <label style={{ fontSize: 13 }}>
              Hora correta do ponto:{" "}
              <input
                type="datetime-local"
                value={horario}
                onChange={(e) => setHorario(e.target.value)}
              />
            </label>{" "}
            <button
              className={!horario || obs.length < 10 ? "secondary" : undefined}
              disabled={salvando || !horario || obs.length < 10}
              onClick={corrigirHora}
            >
              Corrigir hora do ponto
            </button>
          </div>
        )}
        {ehRelogio && (
          <div
            style={{
              marginTop: 10,
              paddingTop: 8,
              borderTop: "1px solid #e5e7eb",
            }}
          >
            <p style={{ fontSize: 13, margin: "0 0 6px" }}>
              O ponto que o motorista tentou bater foi recusado por causa do
              relógio do aparelho e não foi gravado. Informe a hora REAL desse
              ponto: o sistema lança um ajuste novo com essa hora e a sua
              anotação, e libera o aparelho. Os pontos já registrados não são
              alterados. A hora precisa ser igual ou menor do que a hora que o
              aparelho mostrava, não pode passar do momento em que o servidor
              recusou o ponto e tem de respeitar a ordem dos pontos e ajustes
              do motorista. A anotação acima (mínimo de 10 caracteres) é
              obrigatória.
            </p>
            <label style={{ fontSize: 13 }}>
              Hora correta do ponto recusado:{" "}
              <input
                type="datetime-local"
                value={horario}
                onChange={(e) => setHorario(e.target.value)}
              />
            </label>{" "}
            <button
              className={!horario || obs.length < 10 ? "secondary" : undefined}
              disabled={salvando || !horario || obs.length < 10}
              onClick={liberarRelogio}
            >
              Lançar ajuste e liberar aparelho
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** ISO (UTC) -> valor do campo datetime-local, no fuso do navegador. */
function paraCampoDataHora(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Barra do tratamento coletivo: aparece quando há alertas não críticos marcados. */
export function BarraTratamentoEmLote({
  idsSelecionados,
  onLimpar,
  onConcluido,
  onErro,
}: {
  idsSelecionados: string[];
  onLimpar: () => void;
  onConcluido: (aviso: string) => void | Promise<void>;
  onErro: (mensagem: string) => void;
}) {
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  if (idsSelecionados.length === 0) return null;
  const obs = observacao.trim();

  async function confirmar() {
    if (obs.length < 3) return;
    setSalvando(true);
    try {
      const r = await tratarAlertasEmLote(idsSelecionados, obs);
      setObservacao("");
      const partes = [`${r.tratados.length} alerta(s) tratado(s).`];
      if (r.recusados.length > 0) {
        partes.push(
          `${r.recusados.length} não pôde(ram) ser tratado(s): ${r.recusados[0].motivo}`,
        );
      }
      await onConcluido(partes.join(" "));
    } catch (e) {
      onErro(
        mensagemDoErro(e, "Não foi possível tratar os alertas selecionados."),
      );
    } finally {
      setSalvando(false);
    }
  }

  async function marcarTodosComoVistos() {
    setSalvando(true);
    try {
      const resultados = await Promise.allSettled(
        idsSelecionados.map((id) => marcarAlertaVisualizado(id)),
      );
      const feitos = resultados.filter((r) => r.status === "fulfilled").length;
      const falhas = resultados.length - feitos;
      await onConcluido(
        `${feitos} alerta(s) marcado(s) como visto(s).${falhas > 0 ? ` ${falhas} não pôde(ram) ser marcado(s).` : ""}`,
      );
    } catch (e) {
      onErro(mensagemDoErro(e, "Não foi possível marcar os alertas como vistos."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div
      className="card"
      style={{ marginBottom: 12, background: "#f9fafb", padding: "10px 14px" }}
    >
      <strong style={{ fontSize: 13 }}>
        {idsSelecionados.length} alerta(s) selecionado(s)
      </strong>
      <div style={{ fontSize: 12, margin: "4px 0" }}>
        Marque como visto (sem anotação) ou trate juntos com uma anotação. Alertas
        críticos não entram aqui, são tratados um a um.
      </div>
      <div style={{ margin: "6px 0" }}>
        <button type="button" disabled={salvando} onClick={marcarTodosComoVistos}>
          {`Marcar ${idsSelecionados.length} como visto(s)`}
        </button>
      </div>
      <textarea
        maxLength={400}
        rows={2}
        value={observacao}
        onChange={(e) => setObservacao(e.target.value)}
        placeholder="Anote o que foi apurado (obrigatório)"
        style={{ width: "100%", maxWidth: 640 }}
      />
      <div style={{ marginTop: 6, display: "flex", gap: 8 }}>
        <button
          className={obs.length < 3 ? "secondary" : undefined}
          disabled={salvando || obs.length < 3}
          onClick={confirmar}
        >
          {salvando
            ? "Salvando…"
            : `Tratar ${idsSelecionados.length} selecionado(s)`}
        </button>
        <button type="button" className="secondary" onClick={onLimpar}>
          Limpar seleção
        </button>
      </div>
    </div>
  );
}

/**
 * Rodada 812: mínimo de caracteres da anotação, igual ao servidor (alertas-jornada.service):
 * crítico ou integridade 20; integridade sem eventos identificados 30; demais 3.
 */
function minimoDaObservacao(alerta: { tipo: string; severidade: string; detalhes?: Record<string, unknown> | null }): number {
  if (alerta.tipo === "INTEGRIDADE_CADEIA_VIOLADA") {
    const seq = alerta.detalhes?.sequenciais;
    const temEventos = Array.isArray(seq) && seq.some((n) => typeof n === "number");
    return temEventos ? 20 : 30;
  }
  return alerta.severidade === "CRITICO" ? 20 : 3;
}
