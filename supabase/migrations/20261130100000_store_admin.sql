-- Bolao WDD 2027 - Fase 14: admin da loja (itens e imagens)
--
-- - O admin ja cria/edita itens pela policy "admins manage store items".
--   Aqui entram as regras que a tela passa a depender: espacos validos e
--   raridades conhecidas (evita item que ninguem consegue usar).
-- - Imagens dos itens: bucket publico "store-items" no Supabase Storage.
--   Qualquer um ve a imagem (vitrine/loja); so admin envia, troca ou apaga.
--   O bloco do Storage so roda onde o Storage existe (no CI, "db start" sobe
--   so o Postgres, sem o schema storage).

begin;

alter table public.coin_store_items drop constraint if exists coin_store_items_type_allowed;
alter table public.coin_store_items add constraint coin_store_items_type_allowed
    check (item_type in ('profile_frame', 'profile_badge', 'profile_title', 'match_card_skin'));

alter table public.coin_store_items drop constraint if exists coin_store_items_rarity_allowed;
alter table public.coin_store_items add constraint coin_store_items_rarity_allowed
    check (rarity in ('comum', 'raro', 'epico', 'lendario'));

alter table public.coin_store_items drop constraint if exists coin_store_items_code_format;
alter table public.coin_store_items add constraint coin_store_items_code_format
    check (code ~ '^[a-z0-9_]{3,60}$');

-- Editar item atualiza updated_at
create or replace function public.touch_coin_store_item()
returns trigger
language plpgsql
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists trg_touch_coin_store_item on public.coin_store_items;
create trigger trg_touch_coin_store_item before update on public.coin_store_items
    for each row execute function public.touch_coin_store_item();

do $storage$
begin
    if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
        raise notice 'Storage ausente neste banco: bucket store-items nao criado.';
        return;
    end if;

    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('store-items', 'store-items', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update
        set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

    execute 'drop policy if exists "admins upload store images" on storage.objects';
    execute 'create policy "admins upload store images" on storage.objects for insert to authenticated
             with check (bucket_id = ''store-items'' and public.is_admin())';
    execute 'drop policy if exists "admins update store images" on storage.objects';
    execute 'create policy "admins update store images" on storage.objects for update to authenticated
             using (bucket_id = ''store-items'' and public.is_admin())
             with check (bucket_id = ''store-items'' and public.is_admin())';
    execute 'drop policy if exists "admins delete store images" on storage.objects';
    execute 'create policy "admins delete store images" on storage.objects for delete to authenticated
             using (bucket_id = ''store-items'' and public.is_admin())';
end;
$storage$;

commit;
