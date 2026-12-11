-- Les demandes d'accès au Cercle (026) sont rangées avec les demandes de faveur, mais ne doivent pas
-- entamer la limite de 3 demandes de faveur par jour. Même fonction que dans 011, seul le comptage change.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 011 et 026. Rejouable.
create or replace function request_favor(p_message text, p_products jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user auth.users%rowtype;
  v_products jsonb;
  v_titles text;
  v_count int;
  v_name text;
begin
  select * into v_user from auth.users u where u.id = auth.uid();
  if not found then
    raise exception 'CONNEXION_REQUISE';
  end if;
  if coalesce(trim(p_message), '') = '' or length(p_message) > 1000 then
    raise exception 'MESSAGE_INVALIDE';
  end if;
  if (select count(*) from favor_requests r
      where r.user_id = v_user.id and r.created_at > now() - interval '1 day'
        and r.message not like 'Demande d’accès au Cercle VANORA%') >= 3 then
    raise exception 'TROP_DE_DEMANDES';
  end if;
  -- Seuls les parfums réellement en favori sont transmis
  select jsonb_agg(jsonb_build_object('handle', f.handle, 'title', left(p.value ->> 'title', 200))),
         string_agg(left(p.value ->> 'title', 200), ', '),
         count(*)
    into v_products, v_titles, v_count
    from jsonb_array_elements(p_products) p
    join favorites f on f.user_id = v_user.id and f.handle = p.value ->> 'handle';
  if coalesce(v_count, 0) = 0 then
    raise exception 'PAS_DE_FAVORIS';
  end if;
  v_name := nullif(trim(concat(v_user.raw_user_meta_data ->> 'first_name', ' ', v_user.raw_user_meta_data ->> 'last_name')), '');
  insert into favor_requests (user_id, client_name, client_email, message, products)
    values (v_user.id, v_name, v_user.email, trim(p_message), v_products);
  perform notify_client(v_user.id, 'faveur', 'Demande de faveur transmise',
    'VANORA a bien reçu votre demande pour ' || v_count || ' parfum' || case when v_count > 1 then 's' else '' end || '.', null);
  perform notify_team('faveur', 'Demande de faveur · ' || coalesce(v_name, v_user.email), v_titles, 'admin:Demandes de faveur');
end;
$$;
