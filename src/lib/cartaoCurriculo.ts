/**
 * Desenha a análise curricular como uma imagem (PNG) no estilo do cartão do
 * perfil: a tira na cor da faixa atravessando o topo, a foto com o anel na
 * mesma cor, o kanji da faixa como marca d'água e, abaixo, as faixas como
 * períodos, com o programa da faixa atual item a item.
 *
 * Feito com o canvas do navegador, sem biblioteca. As cores vêm das variáveis
 * do tema que está na tela, então a imagem sai clara ou escura como o portal.
 */

export interface PeriodoCartao {
  faixa: string;
  jp: string;
  grau: string;
  cor: string;
  situacao: "concluida" | "atual" | "futura";
  feitos: number;
  total: number;
  itens: { tipo: string; item: string; feito: boolean }[];
  prova?: { acertos: number; total: number; aprovado: boolean };
}

export interface DadosCartao {
  nome: string;
  faixaAtual: string;
  corAtual: string;
  kanjiAtual: string | null;
  iniciais: string;
  avatarUrl: string | null;
  periodos: PeriodoCartao[];
}

const LARGURA = 1080;
const MARGEM = 56;
const ESCALA = 2; // nitidez em telas de alta densidade

function cores() {
  const raiz = document.querySelector(".portal") ?? document.documentElement;
  const estilo = getComputedStyle(raiz);
  const v = (nome: string, padrao: string) => {
    const valor = estilo.getPropertyValue(nome).trim();
    return valor ? `rgb(${valor})` : padrao;
  };
  const va = (nome: string, alfa: number, padrao: string) => {
    const valor = estilo.getPropertyValue(nome).trim();
    return valor ? `rgb(${valor} / ${alfa})` : padrao;
  };
  return {
    fundo: v("--canvas", "#f6f4ef"),
    cartao: v("--surface", "#ffffff"),
    linha: v("--line", "#e5e2da"),
    texto: v("--fg", "#1a1a1a"),
    titulo: v("--heading", "#111111"),
    suave: v("--muted", "#666666"),
    sutil: v("--subtle", "#8a8a8a"),
    // No portal o --accent vira tinta preta; o vermelho do carimbo é o --hanko.
    destaque: v("--hanko", v("--accent", "#a3221b")),
    ok: "#16A34A",
    okFundo: "rgba(22,163,74,0.15)",
    elevado: v("--elevated", "#f0ede6"),
    marcaDagua: va("--heading", 0.06, "rgba(0,0,0,.06)"),
  };
}

function fontes() {
  const corpo = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const kanji =
    getComputedStyle(document.documentElement).getPropertyValue("--fonte-kanji").trim() || "serif";
  return { corpo, kanji: `${kanji}, serif` };
}

function carregarImagem(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolver) => {
    const img = new Image();
    // Foto de outro endereço só pode ir para o PNG se vier com CORS; sem
    // isso o canvas fica "sujo" e não exporta (aí entram as iniciais).
    if (/^https?:/i.test(src)) img.crossOrigin = "anonymous";
    img.onload = () => resolver(img);
    img.onerror = () => resolver(null);
    img.src = src;
  });
}

function retanguloArredondado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  l: number,
  a: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + l, y, x + l, y + a, r);
  ctx.arcTo(x + l, y + a, x, y + a, r);
  ctx.arcTo(x, y + a, x, y, r);
  ctx.arcTo(x, y, x + l, y, r);
  ctx.closePath();
}

/** Corta o texto com reticências para caber na largura. */
function caber(ctx: CanvasRenderingContext2D, texto: string, largura: number) {
  if (ctx.measureText(texto).width <= largura) return texto;
  let fim = texto.length;
  while (fim > 0 && ctx.measureText(`${texto.slice(0, fim)}…`).width > largura) fim -= 1;
  return `${texto.slice(0, fim)}…`;
}

// Alturas fixas de cada bloco, para calcular a imagem antes de desenhar.
const ALTURA_CABECALHO = 330;
const ALTURA_PERIODO = 92;
const ALTURA_ITEM = 46;
const ALTURA_PROVA = 40;
const ALTURA_RODAPE = 90;

function alturaDoPeriodo(p: PeriodoCartao) {
  let altura = ALTURA_PERIODO;
  if (p.situacao === "atual") altura += p.itens.length * ALTURA_ITEM + 16;
  if (p.prova) altura += ALTURA_PROVA;
  return altura;
}

export async function gerarCartaoCurriculo(dados: DadosCartao): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready;
  const avatar = dados.avatarUrl ? await carregarImagem(dados.avatarUrl) : null;
  try {
    return await desenhar(dados, avatar);
  } catch (erro) {
    // Foto que o navegador não deixa exportar: refaz com as iniciais.
    if (avatar && erro instanceof DOMException && erro.name === "SecurityError") {
      return desenhar(dados, null);
    }
    throw erro;
  }
}

async function desenhar(dados: DadosCartao, avatar: HTMLImageElement | null): Promise<Blob> {
  const c = cores();
  const f = fontes();

  const alturaLista =
    dados.periodos.reduce((soma, p) => soma + alturaDoPeriodo(p), 0) + 24;
  const altura = MARGEM + ALTURA_CABECALHO + alturaLista + ALTURA_RODAPE + MARGEM;

  const canvas = document.createElement("canvas");
  canvas.width = LARGURA * ESCALA;
  canvas.height = altura * ESCALA;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ESCALA, ESCALA);

  // Fundo e cartão.
  ctx.fillStyle = c.fundo;
  ctx.fillRect(0, 0, LARGURA, altura);
  const cx = MARGEM / 2;
  const cl = LARGURA - MARGEM;
  const ca = altura - MARGEM;
  retanguloArredondado(ctx, cx, cx, cl, ca, 28);
  ctx.fillStyle = c.cartao;
  ctx.fill();
  ctx.strokeStyle = c.linha;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  retanguloArredondado(ctx, cx, cx, cl, ca, 28);
  ctx.clip();

  // Kanji da faixa como marca d'água, no canto do cabeçalho.
  if (dados.kanjiAtual) {
    ctx.fillStyle = c.marcaDagua;
    ctx.font = `200px ${f.kanji}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(dados.kanjiAtual, LARGURA - MARGEM, MARGEM + ALTURA_CABECALHO - 30);
    ctx.textAlign = "left";
  }

  // A tira na cor da faixa, com as listras do pano.
  const tiraY = cx + 34;
  const tiraA = 42;
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = dados.corAtual;
  ctx.fillRect(cx, tiraY, cl, tiraA);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(0,0,0,0.07)";
  for (let y = tiraY; y < tiraY + tiraA; y += 5) ctx.fillRect(cx, y, cl, 1);
  ctx.strokeStyle = "rgba(0,0,0,0.12)";
  ctx.lineWidth = 1;
  ctx.strokeRect(cx, tiraY + 0.5, cl, tiraA - 1);

  // Foto (ou iniciais) apoiada sobre a tira, com o anel na cor da faixa.
  const raio = 78;
  const ax = MARGEM + 30 + raio;
  const ay = tiraY + tiraA / 2 + 54;
  ctx.setLineDash([10, 7]);
  ctx.strokeStyle = dados.corAtual;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(ax, ay, raio + 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, raio, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = c.elevado;
  ctx.fill();
  ctx.clip();
  if (avatar) {
    // Mesmo tratamento das fotos no portal (tinta sumi): preto e branco.
    ctx.filter = "grayscale(1) contrast(1.1) brightness(0.9)";
    const lado = Math.min(avatar.width, avatar.height);
    ctx.drawImage(
      avatar,
      (avatar.width - lado) / 2,
      (avatar.height - lado) / 2,
      lado,
      lado,
      ax - raio,
      ay - raio,
      raio * 2,
      raio * 2,
    );
  } else {
    ctx.fillStyle = c.suave;
    ctx.font = `600 52px ${f.corpo}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(dados.iniciais.slice(0, 2).toUpperCase(), ax, ay + 2);
    ctx.textAlign = "left";
  }
  ctx.restore();

  // Nome, faixa e título.
  const tx = ax + raio + 44;
  const larguraTexto = LARGURA - MARGEM - tx - 20;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = c.destaque;
  ctx.font = `600 20px ${f.corpo}`;
  ctx.fillText("ANÁLISE CURRICULAR", tx, tiraY + tiraA + 50);
  ctx.fillStyle = c.titulo;
  ctx.font = `700 42px ${f.corpo}`;
  ctx.fillText(caber(ctx, dados.nome, larguraTexto), tx, tiraY + tiraA + 100);
  ctx.fillStyle = c.suave;
  ctx.font = `400 26px ${f.corpo}`;
  ctx.fillText(caber(ctx, `Faixa ${dados.faixaAtual}`, larguraTexto), tx, tiraY + tiraA + 142);

  const concluidas = dados.periodos.filter((p) => p.situacao === "concluida").length;
  ctx.fillStyle = c.sutil;
  ctx.font = `400 22px ${f.corpo}`;
  ctx.fillText(
    `${concluidas} ${concluidas === 1 ? "faixa concluída" : "faixas concluídas"} · gerada em ${new Date().toLocaleDateString("pt-BR")}`,
    tx,
    tiraY + tiraA + 180,
  );

  // Linha divisória.
  let y = MARGEM + ALTURA_CABECALHO;
  ctx.fillStyle = c.linha;
  ctx.fillRect(MARGEM, y - 24, LARGURA - MARGEM * 2, 2);

  // Os períodos.
  const xIni = MARGEM + 8;
  const xFim = LARGURA - MARGEM - 8;
  for (const [indice, p] of dados.periodos.entries()) {
    const atual = p.situacao === "atual";
    const alturaBloco = alturaDoPeriodo(p);

    if (atual) {
      retanguloArredondado(ctx, MARGEM - 8, y - 6, LARGURA - MARGEM * 2 + 16, alturaBloco - 8, 18);
      ctx.strokeStyle = c.destaque;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    const linhaY = y + 36;
    ctx.fillStyle = c.sutil;
    ctx.font = `600 20px ${f.corpo}`;
    ctx.fillText(String(indice + 1).padStart(2, "0"), xIni, linhaY);

    // Barrinha na cor da faixa.
    retanguloArredondado(ctx, xIni + 40, linhaY - 28, 12, 38, 6);
    ctx.fillStyle = p.cor;
    ctx.fill();
    // Borda na cor das linhas do tema: a preta não some no fundo escuro.
    ctx.strokeStyle = c.linha;
    ctx.lineWidth = 2;
    ctx.stroke();

    const nx = xIni + 72;
    ctx.fillStyle = p.situacao === "futura" ? c.suave : c.titulo;
    ctx.font = `600 28px ${f.corpo}`;
    ctx.fillText(p.faixa, nx, linhaY - 2);
    const larguraNome = ctx.measureText(p.faixa).width;
    ctx.fillStyle = c.sutil;
    ctx.font = `22px ${f.kanji}`;
    ctx.fillText(p.jp, nx + larguraNome + 12, linhaY - 3);
    const larguraJp = ctx.measureText(p.jp).width;
    ctx.fillStyle = c.destaque;
    ctx.font = `600 18px ${f.corpo}`;
    ctx.fillText(p.grau.toUpperCase(), nx + larguraNome + larguraJp + 26, linhaY - 4);

    // Situação à direita.
    const rotulo =
      p.situacao === "concluida" ? "Concluída" : atual ? "Em curso" : "A caminho";
    ctx.fillStyle = p.situacao === "concluida" ? c.ok : atual ? c.destaque : c.sutil;
    ctx.font = `600 20px ${f.corpo}`;
    ctx.textAlign = "right";
    ctx.fillText(rotulo, xFim, linhaY - 2);
    ctx.textAlign = "left";

    // Itens validados e barra de progresso.
    ctx.fillStyle = c.suave;
    ctx.font = `400 19px ${f.corpo}`;
    ctx.fillText(
      p.total > 0 ? `${p.feitos} de ${p.total} itens do programa validados` : "Programa desta faixa não mapeado",
      nx,
      linhaY + 30,
    );
    if (p.total > 0) {
      const bx = nx + 380;
      const bl = xFim - bx;
      retanguloArredondado(ctx, bx, linhaY + 20, bl, 8, 4);
      ctx.fillStyle = c.elevado;
      ctx.fill();
      if (p.feitos > 0) {
        retanguloArredondado(ctx, bx, linhaY + 20, Math.max(8, (bl * p.feitos) / p.total), 8, 4);
        ctx.fillStyle = p.situacao === "concluida" ? c.ok : c.destaque;
        ctx.fill();
      }
    }

    let iy = y + ALTURA_PERIODO;

    // Programa da faixa atual, item a item.
    if (atual) {
      for (const item of p.itens) {
        const cy = iy + 16;
        ctx.beginPath();
        ctx.arc(nx + 12, cy, 12, 0, Math.PI * 2);
        ctx.fillStyle = item.feito ? c.okFundo : c.cartao;
        ctx.fill();
        ctx.strokeStyle = item.feito ? c.ok : c.linha;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (item.feito) {
          ctx.strokeStyle = c.ok;
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(nx + 6, cy);
          ctx.lineTo(nx + 10.5, cy + 5);
          ctx.lineTo(nx + 18, cy - 5);
          ctx.stroke();
          ctx.lineCap = "butt";
        }
        ctx.fillStyle = c.texto;
        ctx.font = `400 21px ${f.corpo}`;
        ctx.fillText(caber(ctx, item.item, xFim - nx - 140), nx + 38, cy + 7);
        ctx.fillStyle = c.sutil;
        ctx.font = `600 16px ${f.corpo}`;
        ctx.textAlign = "right";
        ctx.fillText(item.tipo.toUpperCase(), xFim, cy + 6);
        ctx.textAlign = "left";
        iy += ALTURA_ITEM;
      }
      iy += 16;
    }

    if (p.prova) {
      ctx.fillStyle = p.prova.aprovado ? c.ok : c.suave;
      ctx.font = `500 19px ${f.corpo}`;
      ctx.fillText(
        `Prova teórica: ${p.prova.aprovado ? "aprovado" : "ainda não aprovado"}, ${p.prova.acertos}/${p.prova.total}`,
        nx,
        iy + 18,
      );
    }

    y += alturaBloco;
  }

  // Rodapé.
  ctx.fillStyle = c.linha;
  ctx.fillRect(MARGEM, altura - MARGEM - ALTURA_RODAPE + 20, LARGURA - MARGEM * 2, 2);
  ctx.fillStyle = c.suave;
  ctx.font = `600 22px ${f.corpo}`;
  ctx.fillText("Academia Tigre de Karatê", MARGEM + 8, altura - MARGEM - 26);
  ctx.fillStyle = c.sutil;
  ctx.font = `400 18px ${f.corpo}`;
  ctx.textAlign = "right";
  ctx.fillText(
    "O exame prático é avaliado pelo sensei no tatame.",
    LARGURA - MARGEM - 8,
    altura - MARGEM - 26,
  );
  ctx.textAlign = "left";

  ctx.restore();

  // toBlob lança SecurityError na hora se o canvas estiver "sujo".
  return new Promise((resolver, rejeitar) => {
    try {
      canvas.toBlob(
        (blob) => (blob ? resolver(blob) : rejeitar(new Error("Falha ao gerar a imagem."))),
        "image/png",
      );
    } catch (erro) {
      rejeitar(erro);
    }
  });
}

/** Baixa o arquivo no navegador. */
export function baixarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
