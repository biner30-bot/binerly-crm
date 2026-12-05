-- Dışarıda bulunan ev için giriş istemeyen paylaşım linki (/ev/<share_token>).
-- Müşteri linki WhatsApp'tan açar, "Görmek istiyorum" ya da "Bana uygun değil"
-- der; danışman linkin açılıp açılmadığını ve cevabı müşteri kartında görür.
-- Okuma/yazma api/_shared-listing.js'te service_role ile; sayfaya karşı
-- ofis, ilan no, bağlantı, telefon, not ASLA gitmez.
alter table public.buyer_listings
  add column if not exists share_token text
    default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  add column if not exists link_first_opened_at timestamptz,
  add column if not exists link_last_opened_at timestamptz,
  add column if not exists link_open_count integer not null default 0,
  add column if not exists customer_response text,
  add column if not exists customer_response_reason text,
  add column if not exists customer_response_at timestamptz;

update public.buyer_listings
  set share_token = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)
  where share_token is null;

alter table public.buyer_listings alter column share_token set not null;

do $$ begin
  alter table public.buyer_listings
    add constraint buyer_listings_customer_response_check
    check (customer_response is null or customer_response in ('gormek', 'uygun_degil'));
exception when duplicate_object then null; end $$;

create unique index if not exists buyer_listings_share_token_key
  on public.buyer_listings (share_token);

-- Dış ev fotoğrafları (paylaşım sayfasında görünür).
alter table public.attachments drop constraint if exists attachments_entity_type_check;
alter table public.attachments add constraint attachments_entity_type_check
  check (entity_type = any (array['customers', 'deals', 'tickets', 'kb_articles', 'price_list_items',
    'deal_photos', 'properties', 'property_photos', 'property_docs', 'showing_docs', 'buyer_listing_photos']));

-- Fotoğraf ekleme/silme geçmişe yazılırken (logAction) aynı tür reddediliyordu.
alter table public.audit_log drop constraint if exists audit_log_entity_type_check;
alter table public.audit_log add constraint audit_log_entity_type_check
  check (entity_type = any (array['customers', 'deals', 'tickets', 'kb_articles', 'price_list_items', 'payments',
    'company_expenses', 'group_classes', 'deal_photos', 'staff_shifts', 'staff_leave_balances', 'staff_leave_records',
    'trash', 'tasks', 'auth', 'properties', 'property_photos', 'property_docs', 'property_showings', 'showing_docs',
    'property_comparables', 'buyer_listing_photos']));
