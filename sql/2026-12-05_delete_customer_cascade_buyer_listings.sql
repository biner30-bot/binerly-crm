-- Müşteri silinince kartındaki dışarıda bulunan evler (buyer_listings) ve
-- fotoğrafları da aynı batch ile çöp kutusuna gider. Eskiden kalıyorlardı:
-- paylaşım linki (/ev/<token>) api/_shared-listing.js'teki ek müşteri
-- kontrolüyle kapanıyordu ama satırlar sahipsiz birikiyordu. Müşteri geri
-- yüklenince restoreBatch aynı batch'i geri getirir; kalıcı silmede
-- buyer_listings müşteriden önce silinir (permanentlyDeleteBatch).
-- Daha önce tek tek silinmiş dış evlere dokunulmaz - müşteriyle birlikte
-- yanlışlıkla geri gelmesinler.
CREATE OR REPLACE FUNCTION public.delete_customer_cascade(p_customer_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_batch_id uuid := gen_random_uuid();
  v_now timestamptz := now();
  v_deal_ids uuid[];
  v_listing_ids uuid[];
begin
  select array_agg(id) into v_deal_ids from deals where customer_id = p_customer_id and deleted_at is null;
  select array_agg(id) into v_listing_ids from buyer_listings where customer_id = p_customer_id and deleted_at is null;

  if v_deal_ids is not null then
    update payments set deleted_at = v_now, deleted_batch_id = v_batch_id where deal_id = any(v_deal_ids);
  end if;

  update deals set deleted_at = v_now, deleted_batch_id = v_batch_id where customer_id = p_customer_id;
  update tickets set deleted_at = v_now, deleted_batch_id = v_batch_id where customer_id = p_customer_id;
  update customers set deleted_at = v_now, deleted_batch_id = v_batch_id where id = p_customer_id;

  -- group_class_enrollments'ın deleted_at'i yok (deleteGroupClass ile aynı desen
  -- - hard delete) — yoksa "hayalet" kayıt kontenjanı işgal etmeye devam eder.
  delete from group_class_enrollments where customer_id = p_customer_id;

  update attachments set deleted_at = v_now, deleted_batch_id = v_batch_id where entity_type = 'customers' and entity_id = p_customer_id;
  if v_deal_ids is not null then
    update attachments set deleted_at = v_now, deleted_batch_id = v_batch_id where entity_type = 'deals' and entity_id = any(v_deal_ids);
    update attachments set deleted_at = v_now, deleted_batch_id = v_batch_id where entity_type = 'deal_photos' and entity_id = any(v_deal_ids);
  end if;

  if v_listing_ids is not null then
    update buyer_listings set deleted_at = v_now, deleted_batch_id = v_batch_id where id = any(v_listing_ids);
    update attachments set deleted_at = v_now, deleted_batch_id = v_batch_id
      where entity_type = 'buyer_listing_photos' and entity_id = any(v_listing_ids) and deleted_at is null;
  end if;

  return v_batch_id;
end;
$function$;
