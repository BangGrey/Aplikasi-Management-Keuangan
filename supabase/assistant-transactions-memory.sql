-- Run after schema.sql, assistant.sql, learning.sql, premium.sql and trial-premium.sql.
-- Safe to run again. Does not delete existing financial records.
begin;
create table if not exists public.assistant_command_memory (
 user_id uuid not null references public.profiles(id) on delete cascade,
 command_key text not null check(char_length(command_key) between 1 and 520),
 source_text text not null check(char_length(source_text) between 1 and 500),
 language text not null check(language in ('id','en')),
 schema_version integer not null,
 intent jsonb not null check(jsonb_typeof(intent)='object'),
 updated_at timestamptz not null default now(),
 primary key(user_id,command_key)
);
alter table public.assistant_command_memory enable row level security;
revoke all on public.assistant_command_memory from public,anon,authenticated;
grant select,delete on public.assistant_command_memory to authenticated;
grant all on public.assistant_command_memory to service_role;
drop policy if exists own_command_memory_read on public.assistant_command_memory;
create policy own_command_memory_read on public.assistant_command_memory for select to authenticated using(user_id=auth.uid());
drop policy if exists own_command_memory_delete on public.assistant_command_memory;
create policy own_command_memory_delete on public.assistant_command_memory for delete to authenticated using(user_id=auth.uid());

-- Durable operation IDs make retries safe. Only a request digest and result IDs are
-- retained here; deleted titles, amounts and categories are not kept in this ledger.
create table if not exists public.assistant_transaction_operations (
 id uuid primary key,
 user_id uuid not null references public.profiles(id) on delete cascade,
 record_id uuid not null,
 action text not null check(action in ('update','delete')),
 request_hash text not null,
 result jsonb,
 created_at timestamptz not null default now()
);
create index if not exists assistant_transaction_operations_owner on public.assistant_transaction_operations(user_id,created_at);
alter table public.assistant_transaction_operations enable row level security;
revoke all on public.assistant_transaction_operations from public,anon,authenticated;
grant select on public.assistant_transaction_operations to authenticated;
drop policy if exists own_transaction_operations on public.assistant_transaction_operations;
create policy own_transaction_operations on public.assistant_transaction_operations for select to authenticated using(user_id=auth.uid());

create or replace function public.mutate_assistant_transaction(
 request_id uuid,record_id uuid,action_value text,expected_snapshot jsonb,
 new_amount numeric default null,new_category text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare current_record public.transactions%rowtype; previous public.assistant_transaction_operations%rowtype; digest text; outcome jsonb;
begin
 if auth.uid() is null or not public.has_premium() then raise exception 'Premium subscription required'; end if;
 if request_id is null or record_id is null or action_value is null or action_value not in ('update','delete') or expected_snapshot is null or jsonb_typeof(expected_snapshot)<>'object' then raise exception 'Invalid transaction operation'; end if;
 if new_amount is not null and (new_amount<=0 or new_amount>1000000000000 or new_amount<>trunc(new_amount)) then raise exception 'Invalid transaction amount'; end if;
 if new_category is not null and new_category not in ('Makanan','Belanja','Transportasi','Tagihan','Hiburan','Kesehatan','Gaji','Freelance','Lainnya') then raise exception 'Invalid category'; end if;
 if action_value='update' and new_amount is null and new_category is null or action_value='delete' and (new_amount is not null or new_category is not null) then raise exception 'Invalid transaction operation'; end if;
 digest=md5(jsonb_build_object('record',record_id,'action',action_value,'expected',expected_snapshot,'amount',new_amount,'category',new_category)::text);
 insert into public.assistant_transaction_operations(id,user_id,record_id,action,request_hash) values(request_id,auth.uid(),record_id,action_value,digest) on conflict(id) do nothing;
 select * into previous from public.assistant_transaction_operations where id=request_id for update;
 if previous.user_id<>auth.uid() or previous.request_hash<>digest then raise exception 'Conflicting transaction operation'; end if;
 if previous.result is not null then return previous.result; end if;
 select * into current_record from public.transactions t where t.id=record_id and t.user_id=auth.uid() for update;
 if not found then raise exception 'Transaction not found'; end if;
 if expected_snapshot is distinct from jsonb_build_object('title',current_record.title,'type',current_record.type,'amount',current_record.amount,'category',current_record.category,'date',current_record.date) then raise exception 'Transaction changed'; end if;
 if action_value='delete' then
  delete from public.transactions t where t.id=record_id and t.user_id=auth.uid();
 else
  update public.transactions t set amount=coalesce(new_amount,t.amount),category=coalesce(new_category,t.category) where t.id=record_id and t.user_id=auth.uid();
  if new_category is not null then perform public.learn_category(record_id,new_category,null); end if;
 end if;
 outcome=jsonb_build_object('action',action_value,'id',record_id);
 update public.assistant_transaction_operations set result=outcome where id=request_id;
 return outcome;
end;$$;
revoke all on function public.mutate_assistant_transaction(uuid,uuid,text,jsonb,numeric,text) from public,anon;
grant execute on function public.mutate_assistant_transaction(uuid,uuid,text,jsonb,numeric,text) to authenticated;
commit;
