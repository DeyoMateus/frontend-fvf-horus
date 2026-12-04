import type { FuncaoColaborador, TipoEvento } from "../api/types";
import { tiposEventoDaFuncao } from "../api/types";
import { ROTULOS } from "./LancarJornadaInteira";

/** Rodada 807: um evento que aconteceu de fato (tipo + horário no campo datetime-local). */
export interface EventoCorretoLinha {
  tipoEvento: TipoEvento;
  horario: string;
}

/** Converte as linhas preenchidas para o formato da API (ISO); linhas sem horário ficam de fora. */
export function eventosCorretosParaApi(
  linhas: EventoCorretoLinha[],
): { tipoEvento: TipoEvento; timestampEvento: string }[] {
  return linhas
    .filter((l) => l.horario)
    .map((l) => ({
      tipoEvento: l.tipoEvento,
      timestampEvento: new Date(l.horario).toISOString(),
    }));
}

/**
 * Rodada 807: lista editável de eventos (qualquer tipo de registro) usada ao aprovar um pedido
 * (o que o colaborador fez depois da etapa que ficou aberta) e ao desconsiderar um ajuste
 * lançado errado (o que aconteceu de fato). A ordem e o encaixe são conferidos no servidor.
 */
export function EventosCorretosEditor({
  linhas,
  onChange,
  funcao,
  horarioInicial,
}: {
  linhas: EventoCorretoLinha[];
  onChange: (linhas: EventoCorretoLinha[]) => void;
  funcao?: FuncaoColaborador | null;
  /** Horário sugerido para a primeira linha nova (campo datetime-local). */
  horarioInicial?: string;
}) {
  const tipos = tiposEventoDaFuncao(funcao);
  function mudar(i: number, parcial: Partial<EventoCorretoLinha>) {
    onChange(linhas.map((l, j) => (j === i ? { ...l, ...parcial } : l)));
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {linhas.map((l, i) => (
        <div
          key={i}
          style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}
        >
          <span style={{ fontSize: 12, minWidth: 18 }}>{i + 1}.</span>
          <select
            value={l.tipoEvento}
            onChange={(e) => mudar(i, { tipoEvento: e.target.value as TipoEvento })}
          >
            {tipos.map((t) => (
              <option key={t} value={t}>
                {ROTULOS[t]}
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            value={l.horario}
            onChange={(e) => mudar(i, { horario: e.target.value })}
          />
          <button
            type="button"
            className="secondary"
            onClick={() => onChange(linhas.filter((_, j) => j !== i))}
          >
            Tirar
          </button>
        </div>
      ))}
      <button
        type="button"
        className="secondary"
        style={{ alignSelf: "flex-start" }}
        onClick={() =>
          onChange([
            ...linhas,
            {
              tipoEvento: tipos.includes("INICIO_DIRECAO") ? "INICIO_DIRECAO" : tipos[0],
              horario: linhas[linhas.length - 1]?.horario ?? horarioInicial ?? "",
            },
          ])
        }
      >
        + Adicionar evento
      </button>
    </div>
  );
}
