// Só no seu PC: deixa o banco em memória com o mesmo catálogo do site no ar (produtos, cores, estoque e fotos).
// Liga com CATALOGO_DE=<endereço do site> (rodar-local.bat). Lê a API pública, então só vêm produtos e cores ativos; nada é enviado.
// As fotos apontam para o site no ar, por isso precisam de internet.
export async function copiarCatalogo(db, site) {
  if (db.tipo !== "pglite") throw new Error("a cópia do catálogo só roda no banco local em memória.");
  const base = site.replace(/\/$/, "");
  const r = await fetch(`${base}/api/produtos`, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`o site respondeu ${r.status}`);
  const { itens, antigos = {} } = await r.json();
  if (!itens?.length) throw new Error("o site não devolveu produtos.");
  const absoluta = (url) => (url.startsWith("/") ? base + url : url);
  const fotos = (l) => JSON.stringify((l || []).map((f) => ({ ...f, url: absoluta(f.url) })));

  await db.tx(async (q) => {
    await q.query("update produtos set ativo = false");
    await q.query("delete from produto_redirecionamentos");
    await q.query("delete from produto_cores");
    for (const [i, p] of itens.entries()) {
      const pose = p.vitrine?.modo === "pose" && p.vitrine.foto;
      await q.query(
        `insert into produtos (id, ordem, nome, categoria, linha, marca, preco, preco_promocional, promocao_ate, descricao, fotos, estoque, ativo, vitrine_modo, vitrine_foto)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, $13, $14)
         on conflict (id) do update set ordem = excluded.ordem, nome = excluded.nome, categoria = excluded.categoria, linha = excluded.linha,
           marca = excluded.marca, preco = excluded.preco, preco_promocional = excluded.preco_promocional, promocao_ate = excluded.promocao_ate,
           descricao = excluded.descricao, fotos = excluded.fotos, estoque = excluded.estoque, ativo = true,
           vitrine_modo = excluded.vitrine_modo, vitrine_foto = excluded.vitrine_foto`,
        [p.id, i + 1, p.nome, p.categoria, p.linha, p.marca, p.preco, p.precoPromocional, p.promocaoAte, p.descricao, fotos(p.fotos), p.estoque,
          pose ? "pose" : "armacao", pose ? absoluta(p.vitrine.foto) : null]);
      for (const [k, c] of p.cores.entries()) {
        await q.query("insert into produto_cores (id, produto_id, nome, hex, ordem, estoque, fotos) values ($1, $2, $3, $4, $5, $6, $7)",
          [c.id, p.id, c.nome, c.hex, k, c.estoque, fotos(c.fotos)]);
      }
    }
    // produtos juntados a outro: o link antigo abre o que ficou
    for (const [id, para] of Object.entries(antigos)) {
      await q.query(
        `insert into produto_redirecionamentos (id_antigo, produto_id, cor_id)
         select $1, $2, (select id from produto_cores where id = $3) where exists (select 1 from produtos where id = $1)`, [id, para.id, para.cor]);
    }
  });
  return itens.length;
}
