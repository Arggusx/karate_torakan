"use client";

import { useEffect, useState } from "react";
import { AlunosPanel } from "@/components/portal/AlunosPanel";
import { BotaoEnviarNotificacao } from "@/components/portal/EnviarNotificacao";
import { GuardaPortal } from "@/components/portal/GuardaPortal";
import { MinhaConta } from "@/components/portal/MinhaConta";
import { HeroPagina } from "@/components/layout/HeroPagina";
import { NavPortal, type ItemNav } from "@/components/portal/NavPortal";
import { ProfessoresPanel } from "@/components/portal/ProfessoresPanel";
import { ProvasEquipePanel } from "@/components/portal/ProvasEquipePanel";
import { SemanaGratisPanel } from "@/components/portal/SemanaGratisPanel";
import { RodapePortal } from "@/components/portal/RodapePortal";
import { TurmasPanel } from "@/components/portal/TurmasPanel";
import { Badge } from "@/components/ui/Badge";

type Aba = "turmas" | "alunos" | "semana" | "provas" | "professores" | "conta";

const ITENS: ItemNav<Aba>[] = [
  { value: "turmas", label: "Turmas", icone: "turmas" },
  { value: "alunos", label: "Alunos", icone: "alunos" },
  { value: "semana", label: "Semana grátis", curto: "Pedidos", icone: "planos" },
  { value: "provas", label: "Provas", icone: "prova" },
  { value: "professores", label: "Professores", curto: "Equipe", icone: "professores" },
  { value: "conta", label: "Minha conta", curto: "Conta", icone: "perfil" },
];

export default function PortalAdminPage() {
  return (
    <GuardaPortal perfis={["admin"]}>
      <ConteudoAdmin />
    </GuardaPortal>
  );
}

function ConteudoAdmin() {
  const [aba, setAba] = useState<Aba>("turmas");

  // ?aba=conta abre direto numa aba — é para onde o Google devolve depois de
  // vincular. Lido pelo window para não exigir Suspense.
  useEffect(() => {
    const pedida = new URLSearchParams(window.location.search).get("aba");
    if (pedida && ITENS.some((item) => item.value === pedida)) setAba(pedida as Aba);
  }, []);

  return (
    <NavPortal
      itens={ITENS}
      valor={aba}
      onChange={setAba}
      titulo="Portal do Admin"
      rodape={<RodapePortal />}
    >
      <HeroPagina
        compacto
        sobretitulo="Portal do Admin"
        titulo="Administração do dojo"
        descricao="Turmas, chamada e mensalidades num só lugar, mais o cadastro de professores e alunos."
        imagem="/imagens/dojo.webp"
        acao={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">Acesso total</Badge>
            <BotaoEnviarNotificacao />
          </div>
        }
      />

      <div className="section space-y-4 py-6">
        {aba === "turmas" ? (
          <TurmasPanel />
        ) : aba === "alunos" ? (
          <AlunosPanel />
        ) : aba === "semana" ? (
          <SemanaGratisPanel />
        ) : aba === "provas" ? (
          <ProvasEquipePanel />
        ) : aba === "conta" ? (
          <MinhaConta volta="/portal/admin?aba=conta" />
        ) : (
          <ProfessoresPanel />
        )}
      </div>
    </NavPortal>
  );
}
