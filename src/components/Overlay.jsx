import { createPortal } from 'react-dom';

/**
 * Fundo escurecido dos avisos. Fica preso ao corpo da janela, fora da página:
 * a animação de entrada das páginas faz um `position: fixed` se centralizar
 * nelas, e numa lista comprida o aviso abria fora da vista.
 */
export default function Overlay({ onClose, children }) {
  return createPortal(
    <div
      className="overlay"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
