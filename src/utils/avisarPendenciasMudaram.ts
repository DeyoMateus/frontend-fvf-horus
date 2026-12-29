/**
 * Avisa o sino do painel que uma pendencia foi decidida (aprovada, negada, respondida), para ele
 * consultar de novo na hora em vez de esperar o ciclo de 2 minutos.
 */
export const EVENTO_PENDENCIAS_ATUALIZADAS = "pendencias-do-painel-atualizadas";

let agendado: ReturnType<typeof setTimeout> | null = null;

/**
 * Rodada 834: agrupa avisos seguidos (ex.: tratar vários alertas em lote) num só, 400 ms depois
 * do último, para o sino consultar uma vez.
 */
export function avisarPendenciasMudaram(): void {
  if (typeof window === "undefined") return;
  if (agendado) clearTimeout(agendado);
  agendado = setTimeout(() => {
    agendado = null;
    window.dispatchEvent(new Event(EVENTO_PENDENCIAS_ATUALIZADAS));
  }, 400);
}
