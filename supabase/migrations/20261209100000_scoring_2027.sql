-- Bolao WDD 2027 - Pontuacao de 2027
--
-- Decidido em 08/12/2026: "na trave" (acertou o resultado, errou o placar)
-- vale 6 pontos, como na producao de 2026. O padrao do baseline era 7.
-- So troca se o valor ainda for o padrao (7): um valor que o admin ja
-- ajustou na tela de pontuacao nao e alterado.

begin;

update public.scoring_settings
set near_miss_points = 6, updated_at = now()
where id = 'default' and near_miss_points = 7;

alter table public.scoring_settings alter column near_miss_points set default 6;

commit;
