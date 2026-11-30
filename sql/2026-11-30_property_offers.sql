-- Portföye gelen fiyat teklifleri (alıcı "2.900.000 veririm" dediğinde). Teklifler
-- telefonla gelir, danışman mal sahibini arayıp iletir; burası arşiv. Tutarlar
-- SADECE danışmana görünür - mal sahibi raporuna ve müşteri portalına girmez
-- (kullanıcı kararı 30 Kas). Reddedilen/vazgeçilen teklifler de silinmez, arşivde kalır.
CREATE TABLE public.property_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  -- Alıcı bizim müşterimizse customer_id; başka emlakçının alıcısıysa buyer_label.
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  buyer_label text,
  amount numeric NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'bekliyor'
    -- yenilendi: karşı teklif sonrası alıcı yeni tutar verdi, yeni kayıt açıldı.
    CHECK (status IN ('bekliyor', 'iletildi', 'karsi', 'kabul', 'ret', 'vazgecti', 'yenilendi')),
  -- Mal sahibinin karşı teklifi; kabulde de saklanır (anlaşılan tutar), amount
  -- alıcının ilk teklifi olarak kalır.
  counter_amount numeric,
  note text,
  offered_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_batch_id uuid
);

CREATE INDEX property_offers_property_idx ON public.property_offers (property_id) WHERE deleted_at IS NULL;
CREATE INDEX property_offers_customer_idx ON public.property_offers (customer_id) WHERE deleted_at IS NULL;
CREATE INDEX property_offers_user_idx ON public.property_offers (user_id) WHERE deleted_at IS NULL;

ALTER TABLE public.property_offers ENABLE ROW LEVEL SECURITY;

CREATE POLICY property_offers_team_access ON public.property_offers
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IN (SELECT my_team_ids()))
  WITH CHECK (user_id = auth.uid() OR user_id IN (SELECT my_team_ids()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_offers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_offers TO service_role;
REVOKE ALL ON public.property_offers FROM anon;
