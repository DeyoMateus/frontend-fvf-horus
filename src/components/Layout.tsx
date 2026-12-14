import { useEstadoLembrado } from "../hooks/useEstadoLembrado";
import { Esqueleto } from "./Esqueleto";
import { obterDadosGrupo, type DadosGrupo } from "../api/empresas";
import { obterMeuPerfil } from "../api/usuariosEmpresa";
import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { NotificationBell } from "./NotificationBell";
import { BuscaGlobal } from "./BuscaGlobal";
import RodapeLegal from "./RodapeLegal";
import { BolinhaPendencia } from "./BolinhaPen";
import { usePendenciasDoMenu } from "./penMenu";
import { PoliticaGate } from "./PoliticaGate";
import { TermoGestorGate } from "./TermoGestorGate";
import { SenhaProvisoriaGate } from "./SenhaProvisoriaGate";
import { TourProvider, useTour } from "../tour/TourProvider";
import { rotuloPapel } from "../utils/rotulos";
import { SlotAbasContext } from "./AbasTopo";

const CHAVE_SIDEBAR_COLAPSADA = "fvfhorus.sidebarColapsada";

// Menu reduzido: Alertas de jornada foi para dentro do Painel,
// Solicitações de ajuste foi para dentro de Indicadores (renomeado
// "Fechamento") e Feriados foi para dentro de Regras sindicais
// (renomeado "Regras sindicais") , cada página agora traz o conteúdo
// combinado, só a rota/nav é que foi unificada.
// Pedido do usuário: separar "fechamento de ponto e
// extração de relatório" (ficou em /indicadores, nav "Fechamento") de
// "indicadores e métricas" (foi para dentro do Painel, como seção
// própria , ver PainelIndicadores.tsx). A rota /indicadores continua
// existindo (só perdeu as métricas), não é uma aba nova.
const ITENS_NAV: {
  to: string;
  label: string;
  abreviacao: string;
  somenteAdmin?: boolean;
}[] = [
  { to: "/dashboard", label: "Painel", abreviacao: "PA" },
  // Fila única com tudo o que espera uma decisão do gestor.
  { to: "/pendencias", label: "Pendências", abreviacao: "PE" },
  // Percurso do motorista no mapa (coordenadas + sentido), com PDF.
  { to: "/indicadores", label: "Fechamento", abreviacao: "FE" },
  // Motoristas e ajudantes são colaboradores (um cadastro só, com a função).
  { to: "/motoristas", label: "Colaboradores", abreviacao: "CO" },
  // Pedidos de folga dos motoristas (aprovar/negar com justificativa).
  { to: "/pedidos-folga", label: "Pedidos de folga", abreviacao: "PF" },
  { to: "/documentos-carga", label: "Documentos de carga", abreviacao: "DC" },
  { to: "/regras-sindicais", label: "Regras sindicais", abreviacao: "RS" },
  { to: "/empresas", label: "Empresas", abreviacao: "EM" },
  // Pedido do usuário: a trilha de auditoria (antes uma
  // seção dentro do Painel, ver DashboardPage) passou a ter aba/rota
  // própria, com um detalhamento mais claro (ver AuditoriaPage.tsx).
  { to: "/auditoria", label: "Auditoria", abreviacao: "AU" },
  // Rodada 206 (LGPD): pedidos de titulares e ciências.
  { to: "/lgpd", label: "Privacidade (LGPD)", abreviacao: "LG" },
  // Rodada 832: "Usuários" saiu daqui e virou ícone no rodapé do menu (antes da engrenagem).
  {
    to: "/retencao",
    label: "Retenção de dados",
    abreviacao: "RE",
    somenteAdmin: true,
  },
];

// Abaixo dessa largura a barra lateral expandida (220px)
// não cabe mais junto com o conteúdo de forma confortável, então ela
// fica minimizada automaticamente (mesmo visual de quando a pessoa
// clica no botão de recolher), independente da preferência salva.
// Quando a janela volta a ficar larga, a preferência salva volta a
// valer normalmente.
const LARGURA_MINIMA_MENU_EXPANDIDO = 860;

// O tour guiado envolve todo o painel.
// Senha provisória (definida por outra pessoa) abre só o popup de trocar a senha, sem menu,
// e depois da troca a pessoa segue logada para a Política de Privacidade.
export function Layout() {
  return (
    <SenhaProvisoriaGate>
      <PoliticaGate>
        <TermoGestorGate>
          <TourProvider>
            <LayoutInterno />
          </TourProvider>
        </TermoGestorGate>
      </PoliticaGate>
    </SenhaProvisoriaGate>
  );
}

function LayoutInterno() {
  const { usuario, sair } = useAuth();
  const [mfaPendente, setMfaPendente] = useState(false);
  useEffect(() => {
    if (usuario?.papel !== "ADMIN") return;
    obterMeuPerfil()
      .then((p) => setMfaPendente(!!p.mfaCadastroPendente))
      .catch(() => setMfaPendente(false));
  }, [usuario?.sub, usuario?.papel]);
  const { iniciarTour } = useTour();
  const [colapsada, setColapsada] = useEstadoLembrado(CHAVE_SIDEBAR_COLAPSADA);
  const [telaEstreita, setTelaEstreita] = useState(
    () =>
      typeof window !== "undefined" &&
      window.innerWidth < LARGURA_MINIMA_MENU_EXPANDIDO,
  );


  useEffect(() => {
    function aoRedimensionar() {
      setTelaEstreita(window.innerWidth < LARGURA_MINIMA_MENU_EXPANDIDO);
    }
    window.addEventListener("resize", aoRedimensionar);
    return () => window.removeEventListener("resize", aoRedimensionar);
  }, []);

  const efetivamenteColapsada = colapsada || telaEstreita;
  const pendenciasDoMenu = usePendenciasDoMenu();

  // Empresa mae do grupo (nome + CNPJ) em destaque sob o nome da ferramenta.
  const [slotAbas, setSlotAbas] = useState<HTMLElement | null>(null);
  const [grupo, setGrupo] = useState<DadosGrupo | null>(null);
  useEffect(() => {
    let ativo = true;
    obterDadosGrupo()
      .then((g) => ativo && setGrupo(g))
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [usuario?.grupoId]);

  return (
    <div
      className={`app-shell ${efetivamenteColapsada ? "sidebar-colapsada" : ""}`}
    >
      <aside className="sidebar">
        <div className="sidebar-topo">
          {!efetivamenteColapsada && (
            <div className="marca-fvf">
              <img src="/logo-fvf-laranja.png" alt="FVF" />
              <span>Hórus</span>
            </div>
          )}
          <button
            className="sidebar-toggle"
            onClick={() => setColapsada((v) => !v)}
            title={efetivamenteColapsada ? "Expandir menu" : "Minimizar menu"}
            aria-label={
              efetivamenteColapsada ? "Expandir menu" : "Minimizar menu"
            }
            disabled={telaEstreita}
          >
            {efetivamenteColapsada ? "»" : "«"}
          </button>
        </div>
        {!efetivamenteColapsada && grupo && (
          <div className="sidebar-empresa-mae" title="Empresa do grupo">
            <strong>{grupo.razaoSocial}</strong>
            {grupo.cnpj && <span>CNPJ {grupo.cnpj}</span>}
          </div>
        )}
        <nav>
          {ITENS_NAV.filter(
            (item) => !item.somenteAdmin || usuario?.papel === "ADMIN",
          ).map((item) => (
            <NavLink key={item.to} to={item.to} title={item.label}>
              {efetivamenteColapsada ? item.abreviacao : item.label}
              {pendenciasDoMenu[item.to] && (
                <BolinhaPendencia
                  nomeDaAba={item.label}
                  pendencia={pendenciasDoMenu[item.to]}
                />
              )}
            </NavLink>
          ))}
          <button
            type="button"
            className="nav-tour"
            onClick={iniciarTour}
            title="Tour guiado do sistema"
            data-tour="refazer-tour"
          >
            {efetivamenteColapsada ? "?" : "? Tour guiado"}
          </button>
        </nav>
        <div className="sidebar-rodape">
          <div className="sidebar-usuario-linha">
            {!efetivamenteColapsada && (
              <div className="sidebar-usuario-info">
                <div>{usuario?.email}</div>
                <div>{rotuloPapel(usuario?.papel)}</div>
              </div>
            )}
          </div>
          <div className="sidebar-acoes">
            {/* Rodada 832: Usuários (só ADMIN), depois Configuração, depois Sair, na mesma linha. */}
            {usuario?.papel === "ADMIN" && (
              <NavLink
                to="/usuarios"
                className="botao-perfil botao-perfil-icone"
                title="Usuários"
                aria-label="Usuários"
                data-tour="usuarios"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </NavLink>
            )}
            <NavLink
              to="/perfil"
              className="botao-perfil botao-perfil-icone"
              title="Configuração"
              aria-label="Configuração"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </NavLink>
            <button
              className="secondary"
              onClick={sair}
              title="Sair"
              aria-label="Sair"
              data-tour="sair"
            >
              ⏻
            </button>
          </div>
        </div>
      </aside>
      <main className="content">
        <div className="content-inner">
          <div className="content-topo">
            <div className="content-topo-abas" ref={setSlotAbas} />
            <BuscaGlobal
              telas={[
                ...ITENS_NAV,
                // Rodada 832: continua achável pela busca, mesmo fora da lista do menu.
                { to: "/usuarios", label: "Usuários", abreviacao: "US", somenteAdmin: true },
                { to: "/perfil", label: "Configuração", abreviacao: "CF" },
              ].filter((item) => !item.somenteAdmin || usuario?.papel === "ADMIN")}
            />
            <NotificationBell />
          </div>
          {mfaPendente && (
            <div
              role="alert"
              style={{
                background: "#fef3c7",
                border: "1px solid #f59e0b",
                borderRadius: 6,
                padding: "8px 12px",
                margin: "0 0 12px",
                fontSize: 14,
              }}
            >
              Sua empresa exige verificação em duas etapas para administradores.{" "}
              <NavLink to="/perfil">Ativar agora em Meu perfil</NavLink>.
            </div>
          )}
          <SlotAbasContext.Provider value={slotAbas}>
            <Suspense fallback={<Esqueleto />}>
              <Outlet />
            </Suspense>
          </SlotAbasContext.Provider>
          <RodapeLegal />
        </div>
      </main>
    </div>
  );
}
