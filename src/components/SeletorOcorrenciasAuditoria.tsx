import { useMemo, useState } from "react";
import type { OcorrenciaAuditoria } from "../api/types";
import { rotuloAcaoAuditoria } from "../utils/rotuloAcaoAuditoria";

const chaveDe = (o: OcorrenciaAuditoria) => `${o.entidade}::${o.acao}`;

/**
 * Rodada 821: filtro de ocorridos da trilha de auditoria. Antes eram dezenas de caixas soltas em
 * colunas desalinhadas; agora é uma lista com rolagem (agrupada por entidade, com busca) e os
 * escolhidos aparecem numa linha acima, cada um com "×" para tirar. Usado pela trilha do grupo e
 * pela do super admin.
 */
export function SeletorOcorrenciasAuditoria({
  ocorrencias,
  selecionadas,
  alternar,
  limpar,
}: {
  ocorrencias: OcorrenciaAuditoria[];
  selecionadas: ReadonlySet<string>;
  alternar: (chave: string) => void;
  limpar: () => void;
}) {
  const [busca, setBusca] = useState("");

  const porEntidade = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const mapa = new Map<string, OcorrenciaAuditoria[]>();
    for (const o of ocorrencias) {
      const rotulo = rotuloAcaoAuditoria(o.acao);
      if (termo && !rotulo.toLowerCase().includes(termo) && !o.entidade.toLowerCase().includes(termo)) continue;
      const lista = mapa.get(o.entidade) ?? [];
      lista.push(o);
      mapa.set(o.entidade, lista);
    }
    return Array.from(mapa.entries()).sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [ocorrencias, busca]);

  const escolhidas = ocorrencias.filter((o) => selecionadas.has(chaveDe(o)));

  return (
    <div className="card" style={{ padding: 12, marginBottom: 16 }}>
      <strong style={{ display: "block", marginBottom: 6, fontSize: 13 }}>Ocorridos selecionados:</strong>
      <div
        style={{
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          alignItems: "center",
          minHeight: 30,
          marginBottom: 8,
        }}
      >
        {escolhidas.length === 0 ? (
          <span style={{ fontSize: 12.5, color: "#6b7280" }}>
            Nenhum selecionado: a lista mostra todos os ocorridos.
          </span>
        ) : (
          <>
            {escolhidas.map((o) => (
              <button
                key={chaveDe(o)}
                type="button"
                className="secondary"
                title="Tirar do filtro"
                onClick={() => alternar(chaveDe(o))}
                style={{ fontSize: 12, padding: "2px 8px" }}
              >
                {rotuloAcaoAuditoria(o.acao)} ×
              </button>
            ))}
            <button
              type="button"
              className="secondary"
              onClick={limpar}
              style={{ fontSize: 12, padding: "2px 8px" }}
            >
              Limpar todos
            </button>
          </>
        )}
      </div>

      <input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Buscar ocorrido (ex.: login, ajuste, alerta)"
        maxLength={60}
        style={{ width: "100%", maxWidth: 420, marginBottom: 6 }}
      />
      <div
        style={{
          maxHeight: 240,
          overflowY: "auto",
          border: "1px solid #e5e7eb",
          borderRadius: 6,
          maxWidth: 520,
        }}
      >
        {porEntidade.length === 0 && (
          <div style={{ padding: 8, fontSize: 12.5, color: "#6b7280" }}>Nenhum ocorrido encontrado.</div>
        )}
        {porEntidade.map(([entidade, itens]) => (
          <div key={entidade}>
            <div
              style={{
                position: "sticky",
                top: 0,
                background: "#f3f4f6",
                fontWeight: 600,
                fontSize: 12,
                padding: "4px 8px",
              }}
            >
              {entidade}
            </div>
            {itens.map((o) => {
              const chave = chaveDe(o);
              return (
                <label
                  key={chave}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12.5,
                    padding: "3px 8px",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selecionadas.has(chave)}
                    onChange={() => alternar(chave)}
                  />
                  {rotuloAcaoAuditoria(o.acao)}
                </label>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
