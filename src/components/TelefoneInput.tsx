import { useEffect, useState } from 'react';
import { useListaSuspensa } from '../hooks/useListaSuspensa';
import { Flutuante } from './Flutuante';
import { PAISES_TELEFONE, montarTelefone, separarTelefone } from '../data/paisesTelefone';
import type { PaisTelefone } from '../data/paisesTelefone';

/**
 * A bandeira agora é o emoji do país (letras regionais),
 * sem nenhuma requisição a CDN de terceiro. Onde o sistema não desenha
 * bandeiras (ex.: Windows), aparecem as duas letras da sigla.
 */
function Bandeira({ pais }: { pais: PaisTelefone }) {
  const sigla = pais.sigla.toUpperCase();
  const emoji = /^[A-Z]{2}$/.test(sigla)
    ? String.fromCodePoint(...[...sigla].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : sigla;
  return (
    <span className="bandeira-fallback" role="img" aria-label={sigla}>
      {emoji}
    </span>
  );
}

export function TelefoneInput({
  value,
  onChange,
  required,
}: {
  value: string;
  onChange: (novoValorE164: string) => void;
  required?: boolean;
}) {
  const inicial = separarTelefone(value);
  const [pais, setPais] = useState<PaisTelefone>(inicial.pais);
  const [numeroLocal, setNumeroLocal] = useState(inicial.numeroLocal);
  const {
    aberto: listaAberta,
    setAberto: setListaAberta,
    alternar: alternarLista,
    refCampo: containerRef,
    refLista: listaRef,
  } = useListaSuspensa();

  useEffect(() => {
    const separado = separarTelefone(value);
    setPais(separado.pais);
    setNumeroLocal(separado.numeroLocal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);


  function escolherPais(novoPais: PaisTelefone) {
    setPais(novoPais);
    setListaAberta(false);
    onChange(montarTelefone(novoPais.codigo, numeroLocal));
  }

  function atualizarNumero(texto: string) {
    const somenteDigitos = texto.replace(/\D/g, '');
    setNumeroLocal(somenteDigitos);
    onChange(montarTelefone(pais.codigo, somenteDigitos));
  }

  return (
    <div className="campo-telefone" ref={containerRef}>
      <button
        type="button"
        className="botao-pais-telefone"
        onClick={alternarLista}
        aria-haspopup="listbox"
        aria-expanded={listaAberta}
      >
        <Bandeira pais={pais} />
        <span>{pais.codigo}</span>
      </button>
      <input
        className="campo-telefone-numero"
        value={numeroLocal}
        onChange={(e) => atualizarNumero(e.target.value)}
        placeholder="DDD + número (ex.: 11999998888)"
        inputMode="numeric"
        maxLength={13}
        required={required}
      />

      {/* Rodada 830: abre por cima da tela, fora do cartão. */}
      <Flutuante ancora={containerRef} aberto={listaAberta} largura={260} refConteudo={listaRef}>
        <ul className="lista-pais-telefone" role="listbox">
          {PAISES_TELEFONE.map((item) => (
            <li key={`${item.sigla}-${item.codigo}`}>
              <button type="button" className="item-pais-telefone" onClick={() => escolherPais(item)}>
                <Bandeira pais={item} />
                <span>
                  {item.nome} ({item.codigo})
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Flutuante>
    </div>
  );
}
