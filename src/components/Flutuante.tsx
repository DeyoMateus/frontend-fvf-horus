import { useLayoutEffect, useState, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";
import { createPortal } from "react-dom";

/**
 * Rodada 830: lista suspensa que abre POR CIMA da tela, fora do cartão onde está o campo.
 * Antes as listas abriam dentro do cartão (que tem rolagem própria por causa das tabelas) e o
 * cartão crescia ou ganhava barra de rolagem. Aqui o conteúdo sai num portal no <body>, com
 * posição fixa calculada a partir do campo (`ancora`), acompanha rolagem e redimensionamento, e
 * abre para cima quando não cabe embaixo.
 *
 * `refConteudo`: para quem fecha ao clicar fora saber que o clique foi dentro da lista.
 */
export function Flutuante({
  ancora,
  aberto,
  children,
  largura,
  alinhar = "esquerda",
  refConteudo,
  className,
  style,
  role,
}: {
  ancora: RefObject<HTMLElement | null>;
  aberto: boolean;
  children: ReactNode;
  /** Largura fixa; sem ela, no mínimo a largura do campo. */
  largura?: number;
  alinhar?: "esquerda" | "direita";
  refConteudo?: Ref<HTMLDivElement>;
  className?: string;
  style?: CSSProperties;
  role?: string;
}) {
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number; maxHeight: number } | null>(null);

  useLayoutEffect(() => {
    if (!aberto) {
      setPos(null);
      return;
    }
    function calcular() {
      const r = ancora.current?.getBoundingClientRect();
      if (!r) return;
      const w = largura ?? r.width;
      const espacoAbaixo = window.innerHeight - r.bottom - 8;
      const espacoAcima = r.top - 8;
      const paraCima = espacoAbaixo < 220 && espacoAcima > espacoAbaixo;
      const maxHeight = Math.max(160, (paraCima ? espacoAcima : espacoAbaixo) - 8);
      let left = alinhar === "direita" ? r.right - w : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      const top = paraCima ? Math.max(8, r.top - 4 - Math.min(maxHeight, 420)) : r.bottom + 4;
      setPos({ top, left, minWidth: r.width, maxHeight: Math.min(maxHeight, 420) });
    }
    calcular();
    window.addEventListener("scroll", calcular, true);
    window.addEventListener("resize", calcular);
    return () => {
      window.removeEventListener("scroll", calcular, true);
      window.removeEventListener("resize", calcular);
    };
  }, [aberto, ancora, largura, alinhar]);

  if (!aberto || !pos) return null;
  return createPortal(
    <div
      ref={refConteudo}
      role={role}
      className={className}
      style={{
        position: "fixed",
        top: pos.top,
        left: pos.left,
        width: largura,
        minWidth: largura ? undefined : pos.minWidth,
        maxHeight: pos.maxHeight,
        overflowY: "auto",
        zIndex: 1000,
        ...style,
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
