"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Turnstile } from "@/components/ui/Turnstile";
import { linkWhatsapp } from "@/lib/contatoAcademia";
import {
  idadeEm,
  proximosDiasDeAula,
  rotuloDoDia,
  turmaPorIdade,
  type TurmaAgenda,
} from "@/lib/semanaGratis";

/**
 * Pedido de semana grátis. A turma é sugerida pela idade, os dias vêm da
 * agenda da turma, e para menores o formulário pede o responsável (é ele
 * quem preenche e aceita).
 */
export function FormSemanaGratis({ turmas }: { turmas: TurmaAgenda[] }) {
  const [nome, setNome] = useState("");
  const [nascimento, setNascimento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [respNome, setRespNome] = useState("");
  const [respParentesco, setRespParentesco] = useState("");
  const [turmaEscolhida, setTurmaEscolhida] = useState<number | null>(null);
  const [dia, setDia] = useState("");
  const [observacao, setObservacao] = useState("");
  const [aceite, setAceite] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [renovar, setRenovar] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<{ turma: string; dia: string } | null>(null);

  const idade = idadeEm(nascimento);
  const menor = idade !== null && idade < 18;
  const sugerida = turmaPorIdade(turmas, idade);
  const turma = turmas.find((t) => t.id === (turmaEscolhida ?? sugerida?.id)) ?? null;
  const dias = useMemo(() => (turma ? proximosDiasDeAula(turma.dias_semana, 6) : []), [turma]);

  async function enviar(event: React.FormEvent) {
    event.preventDefault();
    setErro(null);
    if (!turma) return setErro("Informe a data de nascimento para escolhermos a turma.");
    setEnviando(true);
    try {
      const resposta = await fetch("/api/semana-gratis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome,
          dataNascimento: nascimento,
          telefone,
          email,
          responsavelNome: menor ? respNome : undefined,
          responsavelParentesco: menor ? respParentesco : undefined,
          turmaId: turma.id,
          diaPreferido: dia || undefined,
          observacao,
          aceite,
          captcha: captcha ?? undefined,
        }),
      });
      const dados = (await resposta.json().catch(() => ({}))) as { erro?: string };
      if (!resposta.ok) {
        setErro(dados.erro ?? "Não foi possível enviar o pedido.");
        setRenovar((n) => n + 1);
        return;
      }
      setEnviado({ turma: turma.nome, dia: dia ? rotuloDoDia(dia) : "" });
    } catch {
      setErro("Falha de conexão. Tente de novo.");
      setRenovar((n) => n + 1);
    } finally {
      setEnviando(false);
    }
  }

  if (enviado) {
    const whatsapp = linkWhatsapp(
      `Olá! Acabei de pedir a semana grátis pelo site: ${nome.trim()}, turma ${enviado.turma}` +
        (enviado.dia ? `, a partir de ${enviado.dia}.` : "."),
    );
    return (
      <div className="landing-card self-start border border-line p-8 sm:p-10" role="status">
        <p className="landing-rotulo mb-3">Pedido enviado</p>
        <h2 className="font-mincho text-3xl font-extrabold leading-tight">Até breve no dojo!</h2>
        <p className="mt-4 leading-relaxed text-muted">
          A academia vai confirmar o dia pelo WhatsApp no número que você informou.
          {enviado.dia ? ` Dia escolhido: ${enviado.dia}, turma ${enviado.turma}.` : ""}
        </p>
        {whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noreferrer" className="landing-botao landing-botao-principal mt-7">
            Avisar a academia no WhatsApp
          </a>
        ) : null}
        <Link href="/" className="landing-botao landing-botao-secundario mt-3 sm:ml-3">
          Voltar ao início
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="landing-card grid gap-4 border border-line p-6 sm:grid-cols-2 sm:p-8">
      <Campo id="sg-nome" rotulo="Nome de quem vai treinar" largo>
        <input id="sg-nome" className="input" required minLength={3} maxLength={120} autoComplete="name"
          value={nome} onChange={(e) => setNome(e.target.value)} />
      </Campo>

      <Campo id="sg-nasc" rotulo="Data de nascimento">
        <input id="sg-nasc" type="date" className="input" required value={nascimento}
          onChange={(e) => { setNascimento(e.target.value); setTurmaEscolhida(null); setDia(""); }} />
      </Campo>

      <Campo id="sg-turma" rotulo="Turma">
        <select id="sg-turma" className="input" value={turma?.id ?? ""} disabled={idade === null}
          onChange={(e) => { setTurmaEscolhida(Number(e.target.value)); setDia(""); }}>
          {idade === null ? <option value="">Informe a data de nascimento</option> : null}
          {turmas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome} · {t.faixa_etaria} · {t.horario.slice(0, 5)}
            </option>
          ))}
        </select>
        {idade !== null && idade < 7 ? (
          <span className="mt-1 block text-xs text-status-bad">As turmas começam aos 7 anos.</span>
        ) : null}
      </Campo>

      {menor ? (
        <>
          <Campo id="sg-resp" rotulo="Nome do responsável">
            <input id="sg-resp" className="input" required maxLength={120} value={respNome}
              onChange={(e) => setRespNome(e.target.value)} />
          </Campo>
          <Campo id="sg-par" rotulo="Parentesco">
            <input id="sg-par" className="input" maxLength={40} placeholder="Mãe, pai, avó…" value={respParentesco}
              onChange={(e) => setRespParentesco(e.target.value)} />
          </Campo>
        </>
      ) : null}

      <Campo id="sg-tel" rotulo={menor ? "WhatsApp do responsável" : "WhatsApp"}>
        <input id="sg-tel" className="input" type="tel" required autoComplete="tel" placeholder="(82) 99999-0000"
          value={telefone} onChange={(e) => setTelefone(e.target.value)} />
      </Campo>

      <Campo id="sg-email" rotulo="E-mail (opcional)">
        <input id="sg-email" className="input" type="email" autoComplete="email" maxLength={160}
          value={email} onChange={(e) => setEmail(e.target.value)} />
      </Campo>

      {turma ? (
        <fieldset className="sm:col-span-2">
          <legend className="label mb-2">Primeiro dia (opcional)</legend>
          <div className="flex flex-wrap gap-2">
            {dias.map((d) => (
              <button key={d} type="button" onClick={() => setDia(dia === d ? "" : d)} aria-pressed={dia === d}
                className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                  dia === d ? "border-accent bg-accent-solid text-on-accent" : "border-line hover:border-fg/40"
                }`}>
                {rotuloDoDia(d)}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {turma.nome}: {turma.dias_semana}, das {turma.horario.slice(0, 5)} às {(turma.hora_fim ?? "").slice(0, 5)}.
          </p>
        </fieldset>
      ) : null}

      <Campo id="sg-obs" rotulo="Algo que a academia deva saber? (opcional)" largo>
        <textarea id="sg-obs" className="input min-h-[72px]" maxLength={500} placeholder="Ex.: já treinou antes, alguma limitação física…"
          value={observacao} onChange={(e) => setObservacao(e.target.value)} />
      </Campo>

      <label className="flex items-start gap-2.5 text-sm leading-snug sm:col-span-2">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--accent-solid))]" checked={aceite}
          onChange={(e) => setAceite(e.target.checked)} required />
        <span className="text-muted">
          {menor ? "Sou o responsável por este aluno e concordo" : "Concordo"} com o uso destes dados para
          agendar a semana grátis, como explica a{" "}
          <Link href="/privacidade" className="text-accent underline" target="_blank">política de privacidade</Link>.
        </span>
      </label>

      <div className="sm:col-span-2">
        <Turnstile onToken={setCaptcha} renovar={renovar} className="min-h-[65px]" />
      </div>

      {erro ? (
        <p className="rounded-md border border-status-bad/40 bg-status-bad/10 px-3 py-2 text-sm text-status-bad sm:col-span-2" role="alert">
          {erro}
        </p>
      ) : null}

      <button type="submit" className="landing-botao landing-botao-principal sm:col-span-2"
        disabled={enviando || (idade !== null && idade < 7)}>
        {enviando ? "Enviando…" : "Pedir a semana grátis"}
      </button>
    </form>
  );
}

function Campo({ id, rotulo, largo, children }: { id: string; rotulo: string; largo?: boolean; children: React.ReactNode }) {
  return (
    <div className={largo ? "sm:col-span-2" : undefined}>
      <label htmlFor={id} className="label mb-1.5 block">{rotulo}</label>
      {children}
    </div>
  );
}
