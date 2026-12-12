-- Durée pendant laquelle un parfum de la collection « Nouveautés » garde le badge « Nouveau ».
-- Réglable dans l'admin (Accueil). Vide : 45 jours. À exécuter une fois dans l'éditeur SQL de Supabase. Rejouable.
alter table settings add column if not exists new_badge_days int check (new_badge_days > 0);
