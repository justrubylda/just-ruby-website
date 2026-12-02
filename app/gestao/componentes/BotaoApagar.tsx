"use client";

export default function BotaoApagar({
  texto = "Apagar esta reserva",
  confirmacao = "Apagar definitivamente? Não dá para desfazer.",
}: {
  texto?: string;
  confirmacao?: string;
}) {
  return (
    <button
      className="text-sm font-semibold text-[#8a2b1f] underline-offset-4 hover:underline"
      onClick={(e) => {
        if (!window.confirm(confirmacao)) e.preventDefault();
      }}
    >
      {texto}
    </button>
  );
}
