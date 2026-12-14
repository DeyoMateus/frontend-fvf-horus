import { useEffect, useState } from "react";
import { AxiosError } from "axios";
import { usePrompt } from "./PromptProvider";
import {
  baixarFechamentoPdf,
  compararFechamento,
  reabrirFechamento,
  listarFechamentos,
  verificarFechamento,
} from "../api/fechamentosPeriodo";
import type { ComparacaoFechamento, FechamentoPeriodo, VerificacaoFechamento } from "../api/fechamentosPeriodo";

const dia = (s: string) => s.slice(0, 10).split("-").reverse().join("/");

function msg(e: unknown, padrao: string) {
  if (e instanceof AxiosError) {
    const m = e.response?.data?.message;
    if (typeof m === "string") return m;
    if (Array.isArray(m) && m.length) return String(m[0]);
  }
  return padrao;
}

/** Fechamentos do motorista, verificacao de integridade e comparacao com a apuracao viva. */
export function FechamentosPeriodoPainel({
  motoristaId,
  ehAdmin = false,
}: {
  motoristaId: string;
  ehAdmin?: boolean;
}) {
  const [lista, setLista] = useState<FechamentoPeriodo[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [verif, setVerif] = useState<Record<string, VerificacaoFechamento>>({});
  const [comp, setComp] = useState<Record<string, ComparacaoFechamento>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const prompt = usePrompt();

  async function carregar() {
    try {
      setLista(await listarFechamentos(motoristaId));
    } catch (e) {
      setErro(msg(e, "Não foi possível carregar os fechamentos."));
    }
  }

  useEffect(() => {
    setLista([]);
    setVerif({});
    setComp({});
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motoristaId]);

  async function acao(id: string, fn: () => Promise<void>) {
    setErro(null);
    setOcupado(id);
    try {
      await fn();
    } catch (e) {
      setErro(msg(e, "Não foi possível concluir a operação."));
    } finally {
      setOcupado(null);
    }
  }

  async function reabrir(f: FechamentoPeriodo) {
    const motivo = await prompt(
      "Enquanto reaberto, o período volta a aceitar ajustes. Depois dos ajustes, feche de novo pela Folha de ponto. O fechamento anterior continua guardado.",
      {
        titulo: `Reabrir ${dia(f.periodoInicio)} a ${dia(f.periodoFim)}`,
        placeholder: "Motivo da reabertura (mínimo 10 caracteres)",
        textoConfirmar: "Reabrir",
        multilinha: true,
        perigo: true,
        validar: (v) => (v.trim().length < 10 ? "Informe o motivo com pelo menos 10 caracteres." : null),
      },
    );
    if (motivo === null) return;
    await acao(f.id, async () => {
      await reabrirFechamento(f.id, motivo.trim());
      setAviso("Período reaberto. Faça os ajustes e feche de novo pela Folha de ponto.");
      await carregar();
    });
  }

  // Só a versão mais recente de cada período pode ser reaberta (e só se estiver fechada).
  const maisRecente = new Set<string>();
  {
    const vistos = new Set<string>();
    for (const f of [...lista].sort((a, b) => b.versao - a.versao)) {
      const chave = `${f.periodoInicio}|${f.periodoFim}`;
      if (!vistos.has(chave)) {
        vistos.add(chave);
        maisRecente.add(f.id);
      }
    }
  }

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Períodos fechados deste colaborador</h3>
      {erro && <p className="error-text">{erro}</p>}
      {aviso && <p style={{ color: "#166534", fontSize: 13 }}>{aviso}</p>}

      <p style={{ fontSize: 13, marginTop: 0 }}>
        Para fechar um período, use "Fechar período (oficial)" na janela da Folha de ponto. Período
        fechado não aceita ajustes; para corrigir, um administrador reabre (com motivo) e fecha de novo.
      </p>

      <table style={{ marginTop: 12 }}>
        <thead>
          <tr>
            <th>Período</th>
            <th>Versão</th>
            <th>Situação</th>
            <th>Regra do período</th>
            <th>Criado em</th>
            <th>Motivo da reabertura</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          {lista.length === 0 && (
            <tr>
              <td colSpan={7}>Nenhum período fechado.</td>
            </tr>
          )}
          {lista.map((f) => {
            const v = verif[f.id];
            const c = comp[f.id];
            return (
              <tr key={f.id}>
                <td>
                  {dia(f.periodoInicio)} a {dia(f.periodoFim)}
                </td>
                <td>{f.versao}</td>
                <td>
                  {f.situacao === "REABERTO" ? (
                    <span style={{ color: "#92400e" }}>Reaberto</span>
                  ) : (
                    <span style={{ color: "#166534" }}>Fechado</span>
                  )}
                </td>
                <td>
                  {f.regrasAplicadas && f.regrasAplicadas.length > 0
                    ? f.regrasAplicadas.map((t) => (
                        <div key={`${t.de}-${t.regraId ?? "lei"}`} style={{ fontSize: 13 }}>
                          {t.de.split("-").reverse().join("/")} a {t.ate.split("-").reverse().join("/")}:{" "}
                          {t.nome ? `${t.nome}${t.versao ? ` (v${t.versao})` : ""}` : "Mínimos da lei"}
                        </div>
                      ))
                    : "—"}
                </td>
                <td>{dia(f.criadoEm)}</td>
                <td>{f.motivoReabertura ?? "—"}</td>
                <td>
                  {f.situacao === "FECHADO" && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {ehAdmin && maisRecente.has(f.id) && (
                      <button type="button" className="secondary" disabled={ocupado === f.id} onClick={() => reabrir(f)}>
                        Reabrir
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={ocupado === f.id}
                      onClick={() => acao(f.id, async () => setVerif({ ...verif, [f.id]: await verificarFechamento(f.id) }))}
                    >
                      Verificar integridade
                    </button>
                    <button
                      type="button"
                      disabled={ocupado === f.id}
                      onClick={() => acao(f.id, async () => setComp({ ...comp, [f.id]: await compararFechamento(f.id) }))}
                    >
                      Comparar com apuração atual
                    </button>
                    <button
                      type="button"
                      disabled={ocupado === f.id}
                      onClick={() =>
                        acao(f.id, () =>
                          baixarFechamentoPdf(f.id, `fechamento-${f.periodoInicio.slice(0, 10)}-v${f.versao}.pdf`),
                        )
                      }
                    >
                      PDF
                    </button>
                  </div>
                  )}
                  {v && (
                    <p style={{ fontSize: 13, color: v.integro ? "#166534" : "#b91c1c" }}>
                      {v.integro ? "Íntegro: o conteúdo gravado não foi alterado." : "ATENÇÃO: o conteúdo gravado não confere com o hash."}
                    </p>
                  )}
                  {c && (
                    <div style={{ fontSize: 13 }}>
                      {c.igual ? (
                        <p style={{ color: "#166534" }}>Igual à apuração atual.</p>
                      ) : (
                        <>
                          <p style={{ color: "#92400e" }}>
                            Diferente da apuração atual (ponto, ajuste ou regra mudaram depois do fechamento):
                          </p>
                          <ul>
                            {c.diferencas.map((d) => (
                              <li key={d.campo}>
                                {d.campo}: fechado {String(d.snapshot)}, agora {String(d.vivo)}
                                {d.diferenca !== null ? ` (${d.diferenca > 0 ? "+" : ""}${d.diferenca})` : ""}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                      {!c.snapshotIntegro && <p style={{ color: "#b91c1c" }}>O fechamento gravado não está íntegro.</p>}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
