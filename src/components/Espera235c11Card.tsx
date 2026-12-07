import { mensagemDoErro } from "../utils/mensagemDoErro";
import { useCallback, useEffect, useState } from "react";
import {
  listarEsperasRegistradas,
  registrarEspera235c11,
  ROTULO_RESPOSTA,
  ROTULO_TIPO_ESPERA,
} from "../api/espera235c11";
import type {
  EsperaRegistrada,
  RespostaRequisito,
  TipoEsperaConfirmada,
} from "../api/espera235c11";
import { baixarEvidenciaTratamento, obterUrlEvidenciaTratamento } from "../api/tratamentos";
import { EvidenciasAnexo } from "./EvidenciasAnexo";
import { DicaAoPassar } from "./DicaAoPassar";

function fmt(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR");
}

function duracao(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}m` : `${m}m`;
}

/** Rodada 820: corrigir só até 12 h depois do registro (o servidor confere de novo). */
const PRAZO_CORRIGIR_HORAS = 12;
const dentroDoPrazo = (criadoEm: string) =>
  Date.now() - new Date(criadoEm).getTime() <= PRAZO_CORRIGIR_HORAS * 60 * 60_000;

const origemTexto = (o: "REGISTRO" | "AJUSTE") => (o === "REGISTRO" ? "motorista (app)" : "ajuste do RH");
const chave = (e: EsperaRegistrada) => `${e.inicio.id}|${e.fim.id}`;

/**
 * Registro INFORMATIVO dos requisitos do art. 235-C §11 (espera acima de 2 h).
 * Não altera jornada, banco de horas, extras nem o que sai para a folha: toda espera continua
 * integrando a jornada.
 *
 * Rodada 818: a aba lista as esperas que o motorista JÁ registrou no app (ou que o RH lançou como
 * ajuste, com as evidências desse ajuste). O gestor só responde os dois requisitos sobre cada
 * espera; início, fim, duração e tipo vêm do registro, nada é digitado como lançamento novo.
 */
export function Espera235c11Card({ motoristaId }: { motoristaId: string }) {
  const [esperas, setEsperas] = useState<EsperaRegistrada[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [tipo, setTipo] = useState<TipoEsperaConfirmada>("CARGA");
  const [permanencia, setPermanencia] = useState<RespostaRequisito>("NAO_CONFIRMADO");
  const [condicoes, setCondicoes] = useState<RespostaRequisito>("NAO_CONFIRMADO");
  const [observacao, setObservacao] = useState("");
  // Rodada 819: espera por documentação — foi no embarcador ou no destinatário?
  const [local, setLocal] = useState<RespostaRequisito>("NAO_CONFIRMADO");

  const carregar = useCallback(() => {
    listarEsperasRegistradas(motoristaId)
      .then((l) => {
        setEsperas(l);
        setErro(null);
      })
      .catch(() => setErro("Não foi possível carregar as esperas."));
  }, [motoristaId]);

  useEffect(carregar, [carregar]);

  function abrir(e: EsperaRegistrada) {
    const c = e.confirmacao;
    setTipo(c?.tipoEspera ?? e.tipoSugerido);
    setPermanencia(c?.permanenciaObrigatoria ?? "NAO_CONFIRMADO");
    setCondicoes(c?.condicoesAdequadas ?? "NAO_CONFIRMADO");
    setObservacao(c?.evidencia ?? "");
    setLocal(c?.noEmbarcadorOuDestinatario ?? "NAO_CONFIRMADO");
    setErro(null);
    setEditando(chave(e));
  }

  async function salvar(e: EsperaRegistrada) {
    setSalvando(true);
    setErro(null);
    try {
      await registrarEspera235c11(motoristaId, {
        inicio: { origem: e.inicio.origem, id: e.inicio.id },
        fim: { origem: e.fim.origem, id: e.fim.id },
        tipoEspera: tipo,
        permanenciaObrigatoria: permanencia,
        condicoesAdequadas: condicoes,
        noEmbarcadorOuDestinatario: e.tipoSugerido === "DOCUMENTACAO" ? local : undefined,
        evidencia: observacao.trim() || undefined,
        substituiId: e.confirmacao?.id,
      });
      setEditando(null);
      carregar();
    } catch (err) {
      setErro(mensagemDoErro(err, "Não foi possível registrar."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>
        Esperas acima de 2 horas (art. 235-C, §11)
        <DicaAoPassar label="Sobre o registro do §11" largura={420}>
          Aqui aparecem as esperas acima de 2 horas que o motorista registrou no app (ou que o RH
          lançou como ajuste) nos últimos 90 dias, incluindo "Aguardando documentação" (que vai até o
          próximo registro do motorista; só conta para o §11 se foi no embarcador ou no destinatário). Para cada uma, registre se a empresa exigia que ele
          ficasse junto ao veículo e se o local tinha condições adequadas. É só informativo: não
          desconta a espera da jornada, não vira descanso e não altera horas extras, banco de horas
          nem a folha. Corrigir guarda um novo registro (o anterior fica no histórico) e só é possível
          até 12 horas depois do registro.
        </DicaAoPassar>
      </h3>

      {erro && <p style={{ color: "#c4161c" }}>{erro}</p>}
      {esperas === null && !erro && <p>Carregando...</p>}
      {esperas && esperas.length === 0 && (
        <p style={{ fontSize: 13 }}>Nenhuma espera acima de 2 horas registrada nos últimos 90 dias.</p>
      )}

      {esperas && esperas.length > 0 && (
        <table style={{ width: "100%", fontSize: 13 }}>
          <thead>
            <tr>
              <th>Espera</th>
              <th>Duração</th>
              <th>Tipo</th>
              <th>Origem e evidências</th>
              <th>Permanência junto ao veículo</th>
              <th>Condições adequadas</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {esperas.map((e) => {
              const c = e.confirmacao;
              const emEdicao = editando === chave(e);
              const podeTrocarTipo = e.tipoSugerido === "CARGA" || e.tipoSugerido === "DESCARGA";
              const ehDocumentacao = e.tipoSugerido === "DOCUMENTACAO";
              return (
                <tr key={chave(e)}>
                  <td>
                    {fmt(e.inicio.timestampEvento)} a {fmt(e.fim.timestampEvento)}
                  </td>
                  <td>{duracao(e.duracaoMin)}</td>
                  <td>
                    {emEdicao && podeTrocarTipo ? (
                      <select value={tipo} onChange={(ev) => setTipo(ev.target.value as TipoEsperaConfirmada)}>
                        <option value="CARGA">{ROTULO_TIPO_ESPERA.CARGA}</option>
                        <option value="DESCARGA">{ROTULO_TIPO_ESPERA.DESCARGA}</option>
                      </select>
                    ) : (
                      ROTULO_TIPO_ESPERA[c?.tipoEspera ?? e.tipoSugerido]
                    )}
                    {ehDocumentacao && (
                      <div style={{ marginTop: 4 }}>
                        No embarcador ou no destinatário?{" "}
                        {emEdicao ? (
                          <select value={local} onChange={(ev) => setLocal(ev.target.value as RespostaRequisito)}>
                            {(Object.keys(ROTULO_RESPOSTA) as RespostaRequisito[]).map((k) => (
                              <option key={k} value={k}>
                                {ROTULO_RESPOSTA[k]}
                              </option>
                            ))}
                          </select>
                        ) : c?.noEmbarcadorOuDestinatario ? (
                          <strong>{ROTULO_RESPOSTA[c.noEmbarcadorOuDestinatario]}</strong>
                        ) : (
                          <span style={{ color: "#6b7280" }}>não registrado</span>
                        )}
                        {c?.noEmbarcadorOuDestinatario === "NAO" && (
                          <div style={{ color: "#b45309" }}>Fora do §11 (não foi no embarcador nem no destinatário).</div>
                        )}
                      </div>
                    )}
                  </td>
                  <td>
                    <div>Início: {origemTexto(e.inicio.origem)}</div>
                    <div>Fim: {origemTexto(e.fim.origem)}</div>
                    {e.ajustesDoRh.map((a) => (
                      <div key={a.tratamentoId} style={{ marginTop: 4 }}>
                        <div style={{ color: "#4b5563" }}>Ajuste: {a.motivo}</div>
                        {a.evidencias.length > 0 && (
                          <EvidenciasAnexo
                            evidencias={a.evidencias}
                            obterUrl={(id) => obterUrlEvidenciaTratamento(motoristaId, id)}
                            baixar={(id, nome) => baixarEvidenciaTratamento(motoristaId, id, nome)}
                          />
                        )}
                      </div>
                    ))}
                  </td>
                  <td>
                    {emEdicao ? (
                      <select value={permanencia} onChange={(ev) => setPermanencia(ev.target.value as RespostaRequisito)}>
                        {(Object.keys(ROTULO_RESPOSTA) as RespostaRequisito[]).map((k) => (
                          <option key={k} value={k}>
                            {ROTULO_RESPOSTA[k]}
                          </option>
                        ))}
                      </select>
                    ) : c ? (
                      ROTULO_RESPOSTA[c.permanenciaObrigatoria]
                    ) : (
                      <span style={{ color: "#6b7280" }}>Não registrado</span>
                    )}
                  </td>
                  <td>
                    {emEdicao ? (
                      <select value={condicoes} onChange={(ev) => setCondicoes(ev.target.value as RespostaRequisito)}>
                        {(Object.keys(ROTULO_RESPOSTA) as RespostaRequisito[]).map((k) => (
                          <option key={k} value={k}>
                            {ROTULO_RESPOSTA[k]}
                          </option>
                        ))}
                      </select>
                    ) : c ? (
                      ROTULO_RESPOSTA[c.condicoesAdequadas]
                    ) : (
                      <span style={{ color: "#6b7280" }}>Não registrado</span>
                    )}
                  </td>
                  <td style={{ minWidth: 180 }}>
                    {emEdicao ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <textarea
                          rows={2}
                          maxLength={500}
                          placeholder="Observação (opcional)"
                          value={observacao}
                          onChange={(ev) => setObservacao(ev.target.value)}
                        />
                        <button type="button" disabled={salvando} onClick={() => salvar(e)}>
                          {salvando ? "Salvando..." : "Salvar"}
                        </button>
                        <button type="button" className="secondary" onClick={() => setEditando(null)}>
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        {c && (
                          <div style={{ fontSize: 12, color: "#4b5563", marginBottom: 4 }}>
                            por {c.confirmadoPorNome ?? "-"} em {fmt(c.createdAt)}
                            {c.evidencia && <div>Obs.: {c.evidencia}</div>}
                          </div>
                        )}
                        {c && !dentroDoPrazo(c.createdAt) ? (
                          <div style={{ fontSize: 11, color: "#6b7280" }}>
                            Prazo para corrigir encerrado ({PRAZO_CORRIGIR_HORAS} h após o registro)
                          </div>
                        ) : (
                          <button type="button" className={c ? "secondary" : undefined} onClick={() => abrir(e)}>
                            {c ? "Corrigir" : "Registrar requisitos"}
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
