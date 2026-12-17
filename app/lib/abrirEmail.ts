// Abre o pedido por email, já escrito, com o Outlook em primeiro lugar (pedido do Bruno, 17/12/2026).
// - Telemóvel: tenta a app do Outlook (ms-outlook://). Se a app não abrir em ~1,5 s
//   (não está instalada), abre a app de email habitual do hóspede (mailto).
// - Computador: abre o Outlook na web (outlook.live.com) num separador novo; se o
//   navegador bloquear o separador, abre a app de email habitual (mailto).
// Em qualquer caso o formulário mostra um link "usar outra app de email" (mailto).

const q = (para: string, assunto: string, corpo: string) =>
  `to=${encodeURIComponent(para)}&subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;

export const outlookApp = (para: string, assunto: string, corpo: string) =>
  `ms-outlook://compose?${q(para, assunto, corpo)}`;

export const outlookWeb = (para: string, assunto: string, corpo: string) =>
  `https://outlook.live.com/mail/0/deeplink/compose?${q(para, assunto, corpo)}`;

export const mailto = (para: string, assunto: string, corpo: string) =>
  `mailto:${para}?subject=${encodeURIComponent(assunto)}${corpo ? `&body=${encodeURIComponent(corpo)}` : ""}`;

export function abrirEmailOutlook(para: string, assunto: string, corpo: string) {
  const movel = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // iPad recente
  if (movel) {
    let saiu = false;
    const marcar = () => {
      if (document.visibilityState === "hidden") saiu = true;
    };
    document.addEventListener("visibilitychange", marcar);
    window.addEventListener("pagehide", marcar);
    window.addEventListener("blur", () => (saiu = true), { once: true });
    window.location.href = outlookApp(para, assunto, corpo);
    window.setTimeout(() => {
      document.removeEventListener("visibilitychange", marcar);
      window.removeEventListener("pagehide", marcar);
      if (!saiu) window.location.href = mailto(para, assunto, corpo);
    }, 1500);
    return;
  }
  const aba = window.open(outlookWeb(para, assunto, corpo), "_blank");
  if (aba) aba.opener = null;
  else window.location.href = mailto(para, assunto, corpo); // separador bloqueado
}
