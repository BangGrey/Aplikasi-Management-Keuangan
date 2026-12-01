-- Run after assistant-transactions-memory.sql. Safe to run again.
-- The selected records are changed atomically; amounts and types are preserved.
begin;
create or replace function public.reclassify_assistant_transactions(changes jsonb,target_category text,source_category text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare item jsonb; outcome jsonb; results jsonb='[]'::jsonb;
begin
 if auth.uid() is null or not public.has_premium() then raise exception 'Premium subscription required'; end if;
 if changes is null or jsonb_typeof(changes)<>'array' then raise exception 'Invalid category batch'; end if;
 if jsonb_array_length(changes)<1 or jsonb_array_length(changes)>100 then raise exception 'Invalid category batch'; end if;
 if target_category is null or target_category not in ('Makanan','Belanja','Transportasi','Tagihan','Hiburan','Kesehatan','Gaji','Freelance','Lainnya') then raise exception 'Invalid category'; end if;
 if source_category is not null and (source_category not in ('Makanan','Belanja','Transportasi','Tagihan','Hiburan','Kesehatan','Gaji','Freelance','Lainnya') or source_category=target_category) then raise exception 'Invalid source category'; end if;
 if (select count(distinct value->>'record_id') from jsonb_array_elements(changes))<>jsonb_array_length(changes) or (select count(distinct value->>'request_id') from jsonb_array_elements(changes))<>jsonb_array_length(changes) then raise exception 'Duplicate category records'; end if;
 -- A fixed record order avoids deadlocks between overlapping batches.
 for item in select value from jsonb_array_elements(changes) order by value->>'record_id' loop
  if jsonb_typeof(item)<>'object' or item->>'request_id' is null or item->>'record_id' is null or item->'expected_snapshot' is null then raise exception 'Invalid category record'; end if;
  if source_category is not null and item->'expected_snapshot'->>'category' is distinct from source_category then raise exception 'Source category changed'; end if;
  outcome=public.mutate_assistant_transaction((item->>'request_id')::uuid,(item->>'record_id')::uuid,'update',item->'expected_snapshot',null,target_category);
  results=results||jsonb_build_array(outcome);
 end loop;
 return results;
end;$$;
revoke all on function public.reclassify_assistant_transactions(jsonb,text,text) from public,anon;
grant execute on function public.reclassify_assistant_transactions(jsonb,text,text) to authenticated;
commit;
