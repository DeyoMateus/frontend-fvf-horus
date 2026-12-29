import { useCallback, useEffect, useState } from "react";
import { DicaAoPassar } from "../components/DicaAoPassar";
import { obterSaudeDoSistema, type SaudeDoSistema, type VerificacaoSaude } from "../api/superAdmin";

/** Nome em português de cada verificação do monitor. */
const NOMES: Record<string, string> = {
  banco: "Banco de dados",
  redis: "Filas de notificação (Redis)",
  whatsapp_conexao: "Conexão do WhatsApp",
  whatsapp_envio: "Envios de WhatsApp",
  whatsapp_configuracao: "Configuração do WhatsApp",
  avaliacao_de_alertas: "Avaliação de alertas de jornada",
  integridade_da_cadeia: "Integridade das correntes de hash dos motoristas",
  pontos_em_erro_no_app: "Pontos com erro nos aplicativos",
  fila_de_auditoria: "Fila da trilha de auditoria",
  nsr_sequencia: "NSR e corrente do AFD",
  disco: "Espaço em disco",
  migracoes: "Atualizações do banco (migrations)",
  tempo_da_varredura: "Tempo desta verificação",
};

function Situacao({ v }: { v: VerificacaoSaude }) {
  if (!v.ok) return <span className="badge erro">Problema</span>;
  if (v.aviso) return <span className="badge neutro">Atenção</span>;
  return <span className="badge ok">OK</span>;
}

/**
 * Rodada 840: "Saúde do sistema" do super admin. As mesmas verificações que o monitor
 * externo consulta, com o detalhe de cada uma, e o NSR e a corrente do AFD por empresa.
 */
export function SuperAdminSaudePage() {
  const [estado, setEstado] = useState<SaudeDoSistema | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    setCarregando(true);
    obterSaudeDoSistema()
      .then((e) => {
        setEstado(e);
        setErro(null);
      })
      .catch(() => setErro("Não foi possível executar a verificação agora. Tente de novo em instantes."))
      .finally(() => setCarregando(false));
  }, []);

  useEffect(carregar, [carregar]);

  const problemas = estado?.verificacoes.filter((v) => !v.ok).length ?? 0;
  const empresasComProblema =
    estado?.nsrPorEmpresa.filter(
      (e) =>
        e.pendentesAntigos > 0 ||
        e.eventosPendentesAntigos > 0 ||
        !e.semLacuna ||
        !e.contadorConfere ||
        e.foraDaCorrenteAntigos > 0 ||
        !!e.problemaNaCorrente,
    ) ?? [];

  return (
    <div className="pagina-larga">
      <h2>
        Saúde do sistema{" "}
        <DicaAoPassar label="Sobre a saúde do sistema">
          As mesmas verificações que o monitor externo consulta (UptimeRobot ou Better Stack), mas
          aqui com o motivo de cada uma. Quando alguma passa a ter problema, o servidor também avisa
          o Sentry, que manda e-mail com o detalhe. A verificação roda na hora em que a tela abre.
        </DicaAoPassar>
      </h2>

      <div className="card" style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          {estado ? (
            <>
              <strong style={{ fontSize: 18 }}>
                {estado.saudavel ? "Tudo funcionando" : `${problemas} verificação(ões) com problema`}
              </strong>
              <div style={{ fontSize: 13, marginTop: 4 }}>
                Verificado em {new Date(estado.verificadoEm).toLocaleString("pt-BR")}
              </div>
            </>
          ) : (
            <span>{carregando ? "Verificando…" : "—"}</span>
          )}
        </div>
        <button onClick={carregar} disabled={carregando}>
          {carregando ? "Verificando…" : "Verificar agora"}
        </button>
      </div>

      {erro && <p className="error-text">{erro}</p>}

      {estado && (
        <>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Verificações</h3>
            <table>
              <thead>
                <tr>
                  <th>Verificação</th>
                  <th>Situação</th>
                  <th>Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {estado.verificacoes.map((v) => (
                  <tr key={v.chave}>
                    <td>{NOMES[v.chave] ?? v.chave}</td>
                    <td>
                      <Situacao v={v} />
                    </td>
                    <td style={{ whiteSpace: "normal" }}>{v.detalhe}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>
              NSR e corrente do AFD por empresa{" "}
              <DicaAoPassar label="Sobre o NSR e a corrente">
                NSR: número sequencial de cada registro do AFD por empresa, sem lacuna. Corrente: cada
                marcação recebe um hash ligado ao da marcação anterior da empresa (Portaria 671, AFD
                tipo 7). "Fora da corrente" conta marcações com NSR há mais de 90 min ainda sem elo; o
                elo que não confere indica dado alterado ou fora de ordem e precisa ser investigado.
              </DicaAoPassar>
            </h3>
            {estado.nsrPorEmpresa.length === 0 ? (
              <p style={{ fontSize: 13 }}>Nenhuma empresa cadastrada.</p>
            ) : (
              <>
                <p style={{ fontSize: 13, marginTop: 0 }}>
                  {empresasComProblema.length === 0
                    ? "Todas as empresas em ordem."
                    : `${empresasComProblema.length} empresa(s) precisam de atenção.`}
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>Empresa</th>
                      <th>Sem NSR (+90 min)</th>
                      <th>Sequência</th>
                      <th>Fora da corrente (+90 min)</th>
                      <th>Corrente</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estado.nsrPorEmpresa.map((e) => (
                      <tr key={e.empresaId}>
                        <td>{e.razaoSocial}</td>
                        <td>{e.pendentesAntigos + e.eventosPendentesAntigos}</td>
                        <td>
                          {e.semLacuna && e.contadorConfere ? (
                            <span className="badge ok">OK</span>
                          ) : (
                            <span className="badge erro">
                              {!e.semLacuna ? "Lacuna" : "Contador divergente"}
                            </span>
                          )}
                        </td>
                        <td>{e.foraDaCorrenteAntigos}</td>
                        <td style={{ whiteSpace: "normal" }}>
                          {e.problemaNaCorrente ? (
                            <>
                              <span className="badge erro">Não confere</span>{" "}
                              <span style={{ fontSize: 12 }}>{e.problemaNaCorrente}</span>
                            </>
                          ) : (
                            <span className="badge ok">OK</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
