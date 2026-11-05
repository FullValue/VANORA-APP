-- Codes de carte cadeau impossibles à deviner : 4 groupes de 4 caractères, lettres et chiffres tirés au hasard.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 012_coffret_et_accueil.sql.

-- 32 caractères sans ceux qui se confondent (0 et O, 1 et I) : chaque caractère vaut 5 bits de hasard,
-- soit 80 bits par code. Le hasard vient du générateur cryptographique de PostgreSQL.
create function gift_card_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  v_code text := '';
  v_index int := 0;
begin
  while length(v_code) < 16 loop
    -- Les octets 6 et 8 d'un UUID portent sa version : ils ne sont pas aléatoires et sont sautés
    if v_index % 16 not in (6, 8) then
      v_code := v_code || substr(v_alphabet, get_byte(v_bytes, v_index) % 32 + 1, 1);
    end if;
    v_index := v_index + 1;
  end loop;
  return v_code;
end;
$$;

create or replace function new_gift_card(
  p_cents int, p_origin text, p_user uuid, p_buyer text, p_recipient text,
  p_message text, p_checkout uuid, p_note text
) returns gift_cards
language plpgsql security definer set search_path = public as $$
declare
  v_months int;
  v_card gift_cards;
  v_try int := 0;
begin
  select s.gift_card_validity_months into v_months from settings s where s.id = 1;
  loop
    begin
      insert into gift_cards (
        code, initial_cents, balance_cents, origin, user_id, buyer_email,
        recipient_name, message, checkout_id, note, expires_at
      ) values (
        gift_card_code(), p_cents, p_cents, p_origin, p_user, p_buyer, p_recipient, p_message, p_checkout, p_note,
        case when v_months is null then null else now() + make_interval(months => v_months) end
      ) returning * into v_card;
      exit;
    exception when unique_violation then
      -- Deux codes identiques sont pratiquement impossibles ; si cela arrive, on en tire un autre
      v_try := v_try + 1;
      if v_try >= 5 then
        raise;
      end if;
    end;
  end loop;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, checkout_id, note)
    values (v_card.id, p_cents, 'emission', p_checkout, p_note);
  return v_card;
end;
$$;

revoke all on function gift_card_code() from public, anon, authenticated;
revoke all on function new_gift_card(int, text, uuid, text, text, text, uuid, text) from public, anon, authenticated;
