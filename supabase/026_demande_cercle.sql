-- Demande d'accès au Cercle VANORA : un client connecté demande à rejoindre le Cercle depuis l'app.
-- La demande arrive dans « Demandes de faveur » de l'admin (réponse dans les notifications du client) ;
-- l'équipe l'ajoute ensuite au Cercle depuis la fiche du client. Une demande par client tous les 30 jours.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 011 et 014.
create or replace function request_vip_access(p_message text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user auth.users%rowtype;
  v_name text;
  v_note text;
begin
  select * into v_user from auth.users u where u.id = auth.uid();
  if not found then
    raise exception 'CONNEXION_REQUISE';
  end if;
  if is_vip(v_user.id) then
    raise exception 'DEJA_MEMBRE';
  end if;
  v_note := nullif(trim(coalesce(p_message, '')), '');
  if length(coalesce(v_note, '')) > 600 then
    raise exception 'MESSAGE_INVALIDE';
  end if;
  if exists (
    select 1 from favor_requests r
    where r.user_id = v_user.id
      and r.message like 'Demande d’accès au Cercle VANORA%'
      and r.created_at > now() - interval '30 days'
  ) then
    raise exception 'DEMANDE_DEJA_ENVOYEE';
  end if;
  v_name := nullif(trim(concat(v_user.raw_user_meta_data ->> 'first_name', ' ', v_user.raw_user_meta_data ->> 'last_name')), '');
  insert into favor_requests (user_id, client_name, client_email, message, products)
    values (v_user.id, v_name, v_user.email,
            'Demande d’accès au Cercle VANORA' || coalesce(E'\n\n' || v_note, ''), '[]'::jsonb);
  perform notify_client(v_user.id, 'vip', 'Demande transmise',
    'VANORA a bien reçu votre demande pour rejoindre le Cercle.', null);
  perform notify_team('vip', 'Demande d’accès au Cercle · ' || coalesce(v_name, v_user.email), v_note, 'admin:Demandes de faveur');
end;
$$;
revoke all on function request_vip_access(text) from public, anon, authenticated;
grant execute on function request_vip_access(text) to authenticated;
