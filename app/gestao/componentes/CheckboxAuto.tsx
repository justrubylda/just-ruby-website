"use client";

// Caixa de confirmação que submete o formulário logo que se muda (ex.: fecho do mês).
export function CheckboxAuto({ name = "feito", defaultChecked }: { name?: string; defaultChecked: boolean }) {
  return (
    <input
      type="checkbox"
      name={name}
      defaultChecked={defaultChecked}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
      className="h-4 w-4 shrink-0 rounded border-black/25"
    />
  );
}
