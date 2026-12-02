import type { Metadata } from "next";
import { FooterLanding } from "@/components/layout/FooterLanding";
import { FormSemanaGratis } from "@/components/layout/FormSemanaGratis";
import { HeaderLanding } from "@/components/layout/HeaderLanding";
import type { TurmaAgenda } from "@/lib/semanaGratis";
import { listarTurmas } from "@/server/usuarios";
import "../landing.css";

export const metadata: Metadata = {
  title: "Agendar a semana grátis",
  description:
    "Escolha a turma e o dia e venha treinar uma semana grátis na Academia Tigre de Karatê, em Olho d'Água das Flores.",
  alternates: { canonical: "/comecar" },
};

/** Turmas vêm do banco; 5 minutos de cache bastam. */
export const revalidate = 300;

export default async function ComecarPage() {
  const turmas: TurmaAgenda[] = (await listarTurmas().catch(() => [])).map((turma) => ({
    id: turma.id,
    nome: turma.nome,
    dias_semana: turma.dias_semana,
    horario: turma.horario,
    hora_fim: turma.hora_fim,
    faixa_etaria: turma.faixa_etaria,
  }));

  return (
    <div className="landing flex min-h-screen flex-col text-fg">
      <HeaderLanding />

      <main id="conteudo" tabIndex={-1} className="flex-1">
        <section className="landing-container grid gap-10 pb-16 pt-28 lg:grid-cols-[0.8fr_1.2fr] lg:pb-24 lg:pt-36">
          <div>
            <p className="landing-rotulo mb-5">Semana grátis · 体験</p>
            <h1 className="landing-titulo text-[clamp(36px,5vw,60px)] leading-[1.02]">
              Venha treinar uma semana, sem pagar nada.
            </h1>
            <p className="mt-5 max-w-[440px] leading-relaxed text-muted">
              Preencha o pedido, escolha o primeiro dia e a academia confirma
              pelo WhatsApp. Depois da semana, você decide se quer continuar.
            </p>
            <ol className="mt-8 space-y-3 text-sm">
              {[
                "Você envia este pedido.",
                "A academia confirma o dia pelo WhatsApp.",
                "Você treina três aulas na turma da sua idade.",
                "Gostou? A matrícula aproveita os dados deste pedido.",
              ].map((passo, i) => (
                <li key={passo} className="grid grid-cols-[28px_1fr] gap-2">
                  <span className="font-mincho text-lg font-extrabold leading-none text-accent">{i + 1}</span>
                  <span className="text-muted">{passo}</span>
                </li>
              ))}
            </ol>
            <p className="mt-8 max-w-[440px] text-sm leading-relaxed text-muted">
              Para a primeira aula: roupa confortável (calça de moletom e
              camiseta), uma garrafa de água e chegar uns 10 minutos antes.
            </p>
          </div>

          <FormSemanaGratis turmas={turmas} />
        </section>
      </main>

      <FooterLanding />
    </div>
  );
}
