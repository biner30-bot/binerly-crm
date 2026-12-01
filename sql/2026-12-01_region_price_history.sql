-- Mahalle fiyat geçmişi: her bölge güncellemesinde özet (tarih, ortanca, çeyrekler,
-- ilan sayısı, oda tipine göre ortanca) bu diziye eklenir; aynı gün tekrar
-- yapıştırılırsa o günün kaydı değişir. Ayrı tablo yerine kolon: region_prices'ın
-- mevcut RLS'i (sahip + ofis arkadaşları) aynen geçerli olur.
alter table public.region_prices
  add column if not exists history jsonb not null default '[]'::jsonb;

-- Mevcut kayıtların bugünkü hali ilk geçmiş noktası olur.
update public.region_prices
set history = jsonb_build_array(jsonb_build_object(
  'asOf', as_of,
  'medianM2', median_m2,
  'q1M2', q1_m2,
  'q3M2', q3_m2,
  'listingCount', listing_count
))
where history = '[]'::jsonb and as_of is not null;

-- İlanın ilk görüldüğü gün (gerçek yayın süresi için). Eski ilanlarda bilinen en
-- erken gün kaydın tarihi - "en az o günden beri yayında" demek.
update public.region_prices r
set listings = (
  select jsonb_agg(case when e ? 'firstSeen' then e else e || jsonb_build_object('firstSeen', r.as_of) end)
  from jsonb_array_elements(r.listings) e
)
where jsonb_typeof(r.listings) = 'array' and jsonb_array_length(r.listings) > 0 and r.as_of is not null;

-- İlanın ilk görüldüğü günkü fiyatı (fiyat düşürme ölçümü için).
update public.region_prices r
set listings = (
  select jsonb_agg(case when e ? 'firstPrice' then e else e || jsonb_build_object('firstPrice', e->'price') end)
  from jsonb_array_elements(r.listings) e
)
where jsonb_typeof(r.listings) = 'array' and jsonb_array_length(r.listings) > 0;

-- Eksiksiz arama yeniden yapıştırılınca yayından kalkan ilanlar (son fiyat, ilk
-- fiyat, ilk görülme, kalkış günü) - "satılabilir fiyat" ölçümü için birikir.
alter table public.region_prices
  add column if not exists removed_listings jsonb not null default '[]'::jsonb;
