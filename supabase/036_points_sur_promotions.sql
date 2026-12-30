-- Le Cercle VANORA : 1 € payé = 1 point, articles en promotion compris (décision du 30 décembre 2026, qui remplace la règle
-- « 0 point sur une promotion publique » du cahier des charges V2.0). Réglable dans Administration › Le Cercle V2.
-- Ne change pas les points des achats déjà enregistrés. Le tarif VIP compte toujours pour le statut seulement.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 035. Rejouable ; à rejouer si 032 est exécuté de nouveau.
alter table cercle_rules add column if not exists public_points boolean not null default true;

create or replace function cercle_public_points() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public_points from cercle_rules where id = 1), false)
$$;

-- Crédits d'une ligne selon le tarif réellement appliqué, toujours sur le montant payé
create or replace function cercle_credits(p_reason text, p_net int, out status_cents int, out voucher_cents int)
language sql stable set search_path = public as $$
  select
    case when p_reason in ('HORS_REMISE', 'BON', 'ANNIVERSAIRE', 'TARIF_VIP')
      or (p_reason = 'PUBLIC' and cercle_public_points()) then p_net else 0 end,
    case when p_reason in ('HORS_REMISE', 'BON', 'ANNIVERSAIRE')
      or (p_reason = 'PUBLIC' and cercle_public_points()) then p_net else 0 end
$$;

revoke all on function cercle_public_points() from public, anon;
grant execute on function cercle_public_points() to authenticated, service_role;

select 'installé' as points_sur_promotions;
