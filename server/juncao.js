// Junção das cores do mesmo modelo em um produto só, com a carga das fotos tratadas (FARLO-227).
// Plano: data/juncao/plano.json (gerado por data/juncao/montar-plano.py a partir da FARLO-209 e da FARLO-213).
//
// Uso:  npm run juncao                              simulação: mostra o que faria, sem gravar
//       npm run juncao -- --gravar --backup-feito   grava (em uma transação); pode rodar de novo sem duplicar
//       npm run juncao -- --voltar --backup-feito   desfaz tudo o que a junção gravou
// Banco: DATABASE_URL (sem ela, PGlite em memória, só para teste). --relatorio <arquivo> grava o relatório também em arquivo.
//
// Regras (FARLO-227): não apaga registro nenhum, só desativa. Nome, preço ou tipo mudados pelo painel não são
// sobrescritos: vão para o relatório. Registros com preço ou promoção diferentes: o modelo é pulado. Estoque: cada cor fica
// com o estoque atual do registro dela; nos pares repetidos vale o do registro que fica, sem somar.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PASTA = path.join(RAIZ, "data", "juncao");
const RESERVADO = ["aguardando_pagamento", "pago", "separado"];
const json = (v, p) => (v == null ? p : typeof v === "string" ? JSON.parse(v) : v);
const fotoId = (arquivo) => "jn-" + arquivo.replace(/\.webp$/, "");
const corId = (base, k) => `jn-${base}-${k + 1}`;

export async function lerPlano() {
  return JSON.parse(await readFile(path.join(PASTA, "plano.json"), "utf8"));
}

/* Decide, modelo a modelo, o que a junção faz. Não grava nada. */
export async function analisar(q, plano) {
  const ids = plano.modelos.flatMap((m) => Object.keys(m.registros));
  const { rows } = await q.query(
    `select id, nome, categoria, linha, marca, preco, preco_promocional, promocao_ate::text as promocao_ate, estoque, ativo, fotos
     from produtos where id = any($1)`, [ids]);
  const atual = new Map(rows.map((r) => [r.id, { ...r, fotos: json(r.fotos, []) }]));
  const feitos = new Set((await q.query("select produto_id from juncao_backup")).rows.map((r) => r.produto_id));
  const abertos = (await q.query(`select numero::text as numero, status, itens from pedidos where status = any($1)`, [RESERVADO])).rows;

  const r = { modelos: [], pulados: [], jaFeitos: [], painel: [], pares: [], abertos: [], semCores: 0, comCores: 0, fotos: 0, desativar: 0 };
  for (const m of plano.modelos) {
    if (feitos.has(m.id)) { r.jaFeitos.push(m.id); continue; }
    const regs = Object.keys(m.registros);
    const falta = regs.filter((i) => !atual.has(i));
    if (falta.length) { r.pulados.push({ id: m.id, motivo: `registro não existe no banco: ${falta.join(", ")}` }); continue; }
    const linhas = regs.map((i) => atual.get(i));
    const precoDe = (p) => `${p.preco}|${p.preco_promocional ?? ""}|${p.promocao_ate ?? ""}`;
    if (new Set(linhas.map(precoDe)).size > 1) {
      r.pulados.push({ id: m.id, motivo: "preço ou promoção diferentes: " + linhas.map((p) => `${p.id} ${(p.preco / 100).toFixed(2)}${p.preco_promocional ? ` (promo ${(p.preco_promocional / 100).toFixed(2)} até ${p.promocao_ate})` : ""}`).join("; ") });
      continue;
    }
    const tipoDe = (p) => `${p.categoria}|${p.linha}|${p.marca ?? ""}`;
    if (new Set(linhas.map(tipoDe)).size > 1) {
      r.pulados.push({ id: m.id, motivo: "tipo, linha ou marca diferentes: " + linhas.map((p) => `${p.id} ${p.categoria}/${p.linha}/${p.marca ?? "-"}`).join("; ") });
      continue;
    }
    const sairao = regs.filter((i) => i !== m.id);
    const presos = abertos.filter((o) => json(o.itens, []).some((i) => sairao.includes(i.produtoId)));
    if (presos.some((o) => o.status === "aguardando_pagamento")) {
      r.pulados.push({ id: m.id, motivo: `pedido aguardando pagamento com um registro que sai (${presos.map((o) => o.numero).join(", ")}): rode de novo depois que ele pagar ou expirar` });
      continue;
    }
    for (const o of presos) r.abertos.push({ id: m.id, pedido: o.numero, status: o.status });

    // mudado pelo painel: não sobrescreve, só lista
    for (const p of linhas) {
      const e = m.registros[p.id];
      if (p.nome !== e.nome) r.painel.push({ id: p.id, campo: "nome", esperado: e.nome, noBanco: p.nome });
      if (p.preco !== e.preco) r.painel.push({ id: p.id, campo: "preço", esperado: (e.preco / 100).toFixed(2), noBanco: (p.preco / 100).toFixed(2) });
      if (p.categoria !== e.categoria) r.painel.push({ id: p.id, campo: "tipo", esperado: e.categoria, noBanco: p.categoria });
      if (JSON.stringify(p.fotos.map((f) => f.url)) !== JSON.stringify(e.fotos)) r.painel.push({ id: p.id, campo: "fotos", esperado: e.fotos.join(" "), noBanco: p.fotos.map((f) => f.url).join(" ") || "(nenhuma)" });
    }
    const base = atual.get(m.id);
    const varias = m.cores.length > 1;
    const nomeLivre = base.nome === m.registros[m.id].nome;
    const fotosLivres = JSON.stringify(base.fotos.map((f) => f.url)) === JSON.stringify(m.registros[m.id].fotos);
    const nome = varias && nomeLivre ? m.nomeNovo : base.nome;
    const cores = varias ? m.cores.map((c, k) => {
      const reg = atual.get(c.registro);
      return { id: corId(m.id, k), nome: c.nome, registro: c.registro, ativo: !!reg.ativo, estoque: reg.estoque, fotos: c.fotos };
    }) : [];
    const ativo = linhas.some((p) => p.ativo);
    // registro -> cor que ele vira (o dono da cor e os repetidos dele)
    const corDe = new Map();
    m.cores.forEach((c, k) => { for (const i of [c.registro, ...c.repetidos]) corDe.set(i, varias ? corId(m.id, k) : null); });
    for (const c of m.cores) for (const x of c.repetidos) {
      r.pares.push({ fica: c.registro, sai: x, estoqueFica: atual.get(c.registro).estoque, estoqueSai: atual.get(x).estoque });
    }
    const cargaFotos = varias || fotosLivres;
    r.fotos += cargaFotos ? m.cores.reduce((s, c) => s + c.fotos.length, 0) : 0;
    r.desativar += sairao.filter((i) => atual.get(i).ativo).length;
    if (varias) r.comCores++; else r.semCores++;
    r.modelos.push({
      id: m.id, nome, nomeAntes: base.nome, varias, cores, ativo, cargaFotos,
      fotosProduto: varias ? (fotosLivres ? [] : null) : (fotosLivres ? m.cores[0].fotos : null),
      estoque: varias ? cores.filter((c) => c.ativo).reduce((s, c) => s + c.estoque, 0) : base.estoque,
      estoqueAntes: base.estoque,
      sairao: sairao.map((i) => ({ id: i, cor: corDe.get(i) })),
      antes: linhas.map((p) => ({ id: p.id, nome: p.nome, fotos: p.fotos, estoque: p.estoque, ativo: !!p.ativo,
        cor: corDe.get(p.id), dono: m.cores.some((c) => c.registro === p.id) })),
    });
  }
  const aVenda = (await q.query("select count(*)::int as n from produtos where ativo")).rows[0].n;
  r.aVendaAntes = aVenda;
  r.aVendaDepois = aVenda - r.desativar + r.modelos.filter((m) => m.ativo && !m.antes.find((p) => p.id === m.id).ativo).length;
  r.fora = plano.fora;
  return r;
}

async function lerFoto(arquivo) {
  return readFile(path.join(PASTA, "fotos", arquivo));
}

/* Grava a junção de todos os modelos liberados em uma transação. Quem já foi juntado fica como está. */
export async function gravar(db, plano) {
  return db.tx(async (q) => {
    const r = await analisar(q, plano);
    for (const m of r.modelos) {
      await q.query("insert into juncao_backup (produto_id, antes) values ($1, $2)", [m.id, JSON.stringify({ registros: m.antes })]);
      const alt = (c) => (m.varias ? `${m.nome}, ${c.nome.toLowerCase()}` : m.nome);
      const carregar = async (c) => {
        const lista = [];
        for (const f of c.fotos) {
          const id = fotoId(f.arquivo);
          await q.query("insert into fotos (id, produto_id, tipo, dados) values ($1, $2, 'image/webp', $3) on conflict (id) do nothing", [id, m.id, await lerFoto(f.arquivo)]);
          lista.push({ url: `/api/fotos/${id}.webp`, alt: alt(c) });
        }
        return lista;
      };
      if (m.varias) {
        for (const [k, c] of m.cores.entries()) {
          await q.query(
            "insert into produto_cores (id, produto_id, nome, ordem, ativo, estoque, fotos) values ($1, $2, $3, $4, $5, $6, $7)",
            [c.id, m.id, c.nome, k, c.ativo, c.estoque, JSON.stringify(await carregar(c))]);
        }
      }
      const fotos = m.fotosProduto == null ? null : m.varias ? [] : await carregar(plano.modelos.find((x) => x.id === m.id).cores[0]);
      await q.query(
        `update produtos set nome = $2, estoque = $3, ativo = $4, fotos = coalesce($5::jsonb, fotos), atualizado_em = now() where id = $1`,
        [m.id, m.nome, m.estoque, m.ativo, fotos == null ? null : JSON.stringify(fotos)]);
      if (m.estoque !== m.estoqueAntes) {
        await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo) values ($1, $2, 'junção das cores (soma das cores)')", [m.id, m.estoque - m.estoqueAntes]);
      }
      for (const s of m.sairao) {
        await q.query("update produtos set ativo = false, atualizado_em = now() where id = $1", [s.id]);
        await q.query("insert into produto_redirecionamentos (id_antigo, produto_id, cor_id) values ($1, $2, $3)", [s.id, m.id, s.cor]);
      }
    }
    return r;
  });
}

/* Caminho de volta: cada registro volta ao nome, fotos e ativo de antes. O estoque volta com o que a cor tem agora
   (vendas feitas depois da junção não se perdem). Apaga só o que a junção criou: cores, fotos e redirecionamentos. */
export async function voltar(db) {
  return db.tx(async (q) => {
    const { rows } = await q.query("select produto_id, antes from juncao_backup order by produto_id");
    for (const b of rows) {
      const { registros } = json(b.antes, {});
      const cores = new Map((await q.query("select id, estoque from produto_cores where produto_id = $1 and id like 'jn-%'", [b.produto_id])).rows.map((c) => [c.id, c.estoque]));
      for (const p of registros) {
        const atual = (await q.query("select estoque from produtos where id = $1 for update", [p.id])).rows[0];
        // dono da cor volta com o estoque que a cor tem agora; produto de uma cor só nunca teve o estoque mexido
        const novo = p.cor && p.dono && cores.get(p.cor) != null ? cores.get(p.cor) : p.id === b.produto_id && !cores.size ? atual.estoque : p.estoque;
        await q.query("update produtos set nome = $2, fotos = $3, ativo = $4, estoque = $5, atualizado_em = now() where id = $1",
          [p.id, p.nome, JSON.stringify(p.fotos), p.ativo, novo]);
        if (novo !== atual.estoque) {
          await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo) values ($1, $2, 'volta da junção das cores')", [p.id, novo - atual.estoque]);
        }
      }
      await q.query("delete from produto_redirecionamentos where produto_id = $1", [b.produto_id]);
      await q.query("delete from produto_cores where produto_id = $1 and id like 'jn-%'", [b.produto_id]);
      await q.query("delete from fotos where produto_id = $1 and id like 'jn-%'", [b.produto_id]);
      await q.query("delete from juncao_backup where produto_id = $1", [b.produto_id]);
    }
    return rows.length;
  });
}

export function relatorio(r, { gravou = false } = {}) {
  const L = [];
  L.push(gravou ? "## Junção gravada" : "## Simulação (nada foi gravado)");
  L.push(`- Produtos à venda: ${r.aVendaAntes} antes, ${r.aVendaDepois} depois.`);
  L.push(`- Modelos a juntar ou carregar: ${r.modelos.length} (${r.comCores} com cores, ${r.semCores} com uma cor só).`);
  L.push(`- Registros desativados (não apagados): ${r.desativar}. Fotos carregadas: ${r.fotos}.`);
  if (r.jaFeitos.length) L.push(`- Já juntados antes (ficam como estão): ${r.jaFeitos.length}.`);
  L.push("", `### Pulados (${r.pulados.length})`);
  for (const p of r.pulados) L.push(`- ${p.id}: ${p.motivo}`);
  L.push("", `### Mudado pelo painel: não sobrescrito (${r.painel.length})`);
  for (const p of r.painel) L.push(`- ${p.id} ${p.campo}: esperado "${p.esperado}", no banco "${p.noBanco}"`);
  L.push("", "### Modelos com cores");
  for (const m of r.modelos.filter((x) => x.varias)) {
    L.push(`- ${m.id} "${m.nome}"${m.nome === m.nomeAntes ? " (nome mantido)" : ` (era "${m.nomeAntes}")`}: ` +
      m.cores.map((c) => `${c.nome} [${c.registro}, estoque ${c.estoque}, ${c.fotos.length} foto${c.fotos.length > 1 ? "s" : ""}${c.ativo ? "" : ", escondida"}]`).join("; "));
  }
  L.push("", `### Pares repetidos: fica o estoque do registro que fica, sem somar (${r.pares.length})`);
  for (const p of r.pares) L.push(`- ${p.fica} fica (estoque ${p.estoqueFica}); ${p.sai} sai (estoque ${p.estoqueSai}, não somado)`);
  if (r.abertos.length) {
    L.push("", "### Pedidos em aberto com registro que sai");
    for (const o of r.abertos) L.push(`- ${o.id}: pedido ${o.pedido} (${o.status}). Se for cancelado, o estoque volta para o registro antigo.`);
  }
  L.push("", `### Fora da carga (${r.fora.length})`);
  for (const f of r.fora) L.push(`- ${f.modelo} ${f.cor} (${f.fotos} fotos): ${f.motivo}`);
  return L.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const { abrirBanco } = await import("./db.js");
  const { migrar } = await import("./migrar.js");
  const db = await abrirBanco();
  const real = db.tipo === "pg";
  try {
    if ((a.includes("--gravar") || a.includes("--voltar")) && real && !a.includes("--backup-feito")) {
      console.error("Faça o backup do banco antes (Railway: Postgres > Backups > New Backup, ou pg_dump) e rode de novo com --backup-feito.");
      process.exitCode = 2;
    } else {
      await migrar(db, { log: () => {} });
      const plano = await lerPlano();
      let txt;
      if (a.includes("--voltar")) txt = `Volta feita: ${await voltar(db)} modelo(s) desfeito(s).`;
      else if (a.includes("--gravar")) txt = relatorio(await gravar(db, plano), { gravou: true });
      else txt = relatorio(await analisar(db, plano));
      console.log(txt);
      const k = a.indexOf("--relatorio");
      if (k >= 0 && a[k + 1]) await writeFile(a[k + 1], txt + "\n");
    }
  } finally {
    await db.fechar();
  }
}
