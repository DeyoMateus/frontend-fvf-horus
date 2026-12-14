import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Rodada 831: estado único das listas suspensas do painel (seleção de motoristas, menu de
 * download, países do telefone, sino de notificações). Antes cada componente repetia o mesmo
 * código: abrir/fechar, fechar ao clicar fora e fechar com Esc.
 *
 * - `refCampo`: o elemento que abre a lista (o clique nele não conta como "fora").
 * - `refLista`: a lista em si (necessário quando ela abre por cima da tela, fora do campo, no
 *   `Flutuante`; o clique dentro dela também não conta como "fora").
 */
export function useListaSuspensa<C extends HTMLElement = HTMLDivElement>() {
  const [aberto, setAberto] = useState(false);
  const refCampo = useRef<C>(null);
  const refLista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function aoClicarFora(e: MouseEvent) {
      const alvo = e.target as Node;
      if (refCampo.current?.contains(alvo) || refLista.current?.contains(alvo)) return;
      setAberto(false);
    }
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") setAberto(false);
    }
    document.addEventListener("mousedown", aoClicarFora);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("mousedown", aoClicarFora);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [aberto]);

  const alternar = useCallback(() => setAberto((v) => !v), []);
  const fechar = useCallback(() => setAberto(false), []);

  return { aberto, setAberto, alternar, fechar, refCampo, refLista };
}
