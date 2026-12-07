-- FSBO takibi: Portföy Adayları'na takip ritmi + temas geçmişi + ilan
-- sahibinin adı/telefonu. Kullanıcı kararı (7 Ara): iletişim bilgisi sadece
-- ekleyen danışmana görünür (tablo zaten created_by RLS'li), istemiyor
-- denince arayüz silmeyi önerir.
alter table public.listing_prospects
  add column if not exists owner_name text not null default '',
  add column if not exists owner_phone text not null default '',
  add column if not exists next_contact date,
  -- [{at, kind: arama|whatsapp|yuz_yuze, outcome, note}] - en yeni sonda
  add column if not exists contacts jsonb not null default '[]'::jsonb;

create index if not exists listing_prospects_next_contact_idx
  on public.listing_prospects (created_by, next_contact)
  where next_contact is not null;
