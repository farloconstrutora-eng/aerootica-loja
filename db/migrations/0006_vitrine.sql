-- Como o produto aparece na vitrine: só a armação (padrão) ou com a foto de pose escolhida no painel.
-- Só acrescenta colunas: nada que existe muda.
alter table produtos add column vitrine_modo text not null default 'armacao' check (vitrine_modo in ('armacao', 'pose'));
alter table produtos add column vitrine_foto text;
