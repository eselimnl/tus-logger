-- "Çalışma" adımı kalktı: ilk çalışma artık 1. konu tekrarı. Mevcut kayıtlar (calisma_at, tekrarN_at, soruN_at)
-- aynen korunur; yalnızca adlandırma değişir. Supabase SQL Editor'da bir kez çalıştırın (tekrar çalıştırılabilir).
-- Önce 0003 ve 0004 çalışmış olmalı.

-- step_model: 1 = tekrar_count "ilk çalışmadan sonraki tekrar sayısı" (eski), 2 = konu tekrarı sayısı (ilk çalışma dahil).
alter table public.plan_settings add column if not exists step_model int;
update public.plan_settings set step_model = 1 where step_model is null;
alter table public.plan_settings alter column step_model set default 2;

-- Konu tekrarı sayısı artık 0–6.
alter table public.plan_settings drop constraint if exists plan_settings_tekrar_count_check;
alter table public.plan_settings add constraint plan_settings_tekrar_count_check
  check (tekrar_count between 0 and 6);
