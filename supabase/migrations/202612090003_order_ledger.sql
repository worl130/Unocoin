-- Order and balance ledger foundation.
-- Orders are internal account records; this migration does not connect to an external exchange.

-- Establish isolated admin sections. The oldest existing administrator becomes Main Admin.
alter table public.profiles
  add column if not exists is_main_admin boolean not null default false,
  add column if not exists section_admin_id uuid references public.profiles(id) on delete set null;

update public.profiles
set is_main_admin = true, section_admin_id = id
where id = (
  select id from public.profiles
  where role = 'admin' and account_status = 'active'
  order by created_at asc limit 1
) and not exists (select 1 from public.profiles where is_main_admin);

update public.profiles
set section_admin_id = id
where role = 'admin' and section_admin_id is null;

create or replace function public.can_manage_account(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles admin_profile
    join public.profiles account_profile on account_profile.id = p_user_id
    where admin_profile.id = auth.uid()
      and admin_profile.role = 'admin'
      and admin_profile.account_status = 'active'
      and (admin_profile.is_main_admin or account_profile.section_admin_id = auth.uid())
  );
$$;
revoke all on function public.can_manage_account(uuid) from public;
grant execute on function public.can_manage_account(uuid) to authenticated;

drop policy if exists profiles_admin_read_roster on public.profiles;
create policy profiles_admin_read_roster on public.profiles
  for select to authenticated using (public.can_manage_account(id));

-- Assign every registration to the administrator who issued its invite.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_role text := 'student';
  v_section_admin uuid;
  v_main_admin boolean := false;
begin
  if exists (select 1 from public.classroom_admin_bootstrap where lower(email) = lower(new.email)) then
    delete from public.classroom_admin_bootstrap where lower(email) = lower(new.email);
    v_role := 'admin';
    v_main_admin := true;
    v_section_admin := new.id;
  else
    v_code := coalesce(new.raw_user_meta_data ->> 'invite_code', '');
    if v_code = '' then raise exception 'An access code is required'; end if;
    update public.classroom_invites
      set uses = uses + 1
      where code_hash = encode(extensions.digest(upper(trim(v_code)), 'sha256'), 'hex')
        and is_active and uses < max_uses and expires_at > now()
      returning created_by into v_section_admin;
    if not found then raise exception 'The access code is invalid, expired, or fully used'; end if;
  end if;

  insert into public.profiles (id, display_name, role, account_status, virtual_balance, is_main_admin, section_admin_id)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''), v_role, 'active', 10000, v_main_admin, v_section_admin)
  on conflict (id) do nothing;
  return new;
end;
$$;


update public.profiles
set section_admin_id = (select id from public.profiles where is_main_admin limit 1)
where role = 'student' and section_admin_id is null;

create table if not exists public.market_quotes (
  section_admin_id uuid not null references public.profiles(id) on delete cascade,
  pair text not null,
  base_asset text not null,
  quote_asset text not null,
  last_price numeric(28,10) not null check (last_price > 0),
  is_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (section_admin_id, pair)
);

create or replace function public.seed_section_market_quotes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'admin' then
    insert into public.market_quotes(section_admin_id,pair,base_asset,quote_asset,last_price)
    values
      (new.id,'BTC/USDT','BTC','USDT',67420.50),
      (new.id,'ETH/USDT','ETH','USDT',3521.80),
      (new.id,'BNB/USDT','BNB','USDT',602.14),
      (new.id,'SOL/USDT','SOL','USDT',182.36),
      (new.id,'XRP/USDT','XRP','USDT',0.6241),
      (new.id,'ADA/USDT','ADA','USDT',0.4825)
    on conflict (section_admin_id,pair) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists seed_admin_market_quotes on public.profiles;
create trigger seed_admin_market_quotes after insert on public.profiles
for each row execute procedure public.seed_section_market_quotes();

insert into public.market_quotes(section_admin_id,pair,base_asset,quote_asset,last_price)
select p.id, q.pair, q.base_asset, q.quote_asset, q.last_price
from public.profiles p
cross join (values
  ('BTC/USDT','BTC','USDT',67420.50::numeric),
  ('ETH/USDT','ETH','USDT',3521.80::numeric),
  ('BNB/USDT','BNB','USDT',602.14::numeric),
  ('SOL/USDT','SOL','USDT',182.36::numeric),
  ('XRP/USDT','XRP','USDT',0.6241::numeric),
  ('ADA/USDT','ADA','USDT',0.4825::numeric)
) as q(pair,base_asset,quote_asset,last_price)
where p.role = 'admin'
on conflict (section_admin_id,pair) do nothing;

create table if not exists public.trade_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  section_admin_id uuid not null,
  pair text not null,
  side text not null check (side in ('buy','sell')),
  product_type text not null check (product_type in ('duration','spot_market','spot_limit')),
  order_type text not null check (order_type in ('market','limit')),
  amount numeric(20,8) not null check (amount > 0),
  entry_price numeric(28,10) not null check (entry_price > 0),
  limit_price numeric(28,10),
  duration_seconds integer,
  expires_at timestamptz,
  status text not null default 'open' check (status in ('open','pending','completed','cancelled','rejected')),
  outcome text check (outcome in ('win','loss','draw')),
  pnl numeric(20,8),
  result_price numeric(28,10),
  settled_by uuid references auth.users(id),
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint duration_fields_check check (
    (product_type = 'duration' and duration_seconds between 5 and 86400 and expires_at is not null)
    or (product_type <> 'duration' and duration_seconds is null and expires_at is null)
  ),
  constraint limit_fields_check check (
    (order_type = 'limit' and limit_price is not null and limit_price > 0)
    or (order_type = 'market' and limit_price is null)
  ),
  constraint trade_orders_section_pair_fk foreign key (section_admin_id,pair)
    references public.market_quotes(section_admin_id,pair)
);

alter table public.trade_orders
  add column if not exists reserved_quantity numeric(28,12) not null default 0 check (reserved_quantity >= 0);

create index if not exists trade_orders_user_created_idx
  on public.trade_orders(user_id, created_at desc);
create index if not exists trade_orders_open_expiry_idx
  on public.trade_orders(status, expires_at) where status = 'open';

create table if not exists public.account_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.trade_orders(id),
  entry_type text not null check (entry_type in ('order_debit','order_refund','trade_profit','trade_loss','admin_adjustment')),
  amount numeric(20,8) not null,
  balance_after numeric(20,8) not null,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists account_ledger_user_created_idx
  on public.account_ledger(user_id, created_at desc);

alter table public.market_quotes enable row level security;
alter table public.trade_orders enable row level security;
alter table public.account_ledger enable row level security;

drop policy if exists market_quotes_read_enabled on public.market_quotes;
create policy market_quotes_read_enabled on public.market_quotes
  for select to anon, authenticated using (is_enabled);

drop policy if exists trade_orders_read_own on public.trade_orders;
create policy trade_orders_read_own on public.trade_orders
  for select to authenticated using (auth.uid() = user_id or public.can_manage_account(user_id));

drop policy if exists account_ledger_read_own on public.account_ledger;
create policy account_ledger_read_own on public.account_ledger
  for select to authenticated using (auth.uid() = user_id or public.can_manage_account(user_id));

revoke insert, update, delete on public.trade_orders from anon, authenticated;
revoke insert, update, delete on public.account_ledger from anon, authenticated;
revoke insert, update, delete on public.market_quotes from anon, authenticated;


create or replace function public.admin_update_market_quote(
  p_section_admin_id uuid,
  p_pair text,
  p_price numeric,
  p_enabled boolean default true
)
returns public.market_quotes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_quote public.market_quotes%rowtype;
  v_is_main boolean;
begin
  select is_main_admin into v_is_main from public.profiles
    where id = v_admin and role = 'admin' and account_status = 'active';
  if not found then raise exception 'Administrator access required'; end if;
  if not v_is_main and p_section_admin_id <> v_admin then
    raise exception 'You can only edit markets in your own section';
  end if;
  if p_price is null or p_price <= 0 or p_price > 1000000000000 then
    raise exception 'Enter a valid market price';
  end if;
  update public.market_quotes
    set last_price = p_price, is_enabled = coalesce(p_enabled,true), updated_at = now()
    where section_admin_id = p_section_admin_id and pair = upper(trim(p_pair))
    returning * into v_quote;
  if not found then raise exception 'Market pair not found in this section'; end if;
  if v_quote.is_enabled then
    perform public.process_section_limit_orders(p_section_admin_id,v_quote.pair,v_quote.last_price);
  end if;
  return v_quote;
end;
$$;
revoke all on function public.admin_update_market_quote(uuid,text,numeric,boolean) from public;
grant execute on function public.admin_update_market_quote(uuid,text,numeric,boolean) to authenticated;

create table if not exists public.asset_balances (
  user_id uuid not null references auth.users(id) on delete cascade,
  asset text not null,
  quantity numeric(28,12) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, asset)
);
alter table public.asset_balances enable row level security;
create or replace function public.process_section_limit_orders(
  p_section_admin_id uuid,
  p_pair text,
  p_market_price numeric
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trade_orders%rowtype;
  v_quantity numeric(28,12);
  v_proceeds numeric(20,8);
  v_balance numeric(20,8);
  v_count integer := 0;
begin
  for v_order in
    select * from public.trade_orders
    where section_admin_id = p_section_admin_id and pair = p_pair
      and product_type = 'spot_limit' and status = 'pending'
    order by created_at
    for update
  loop
    if v_order.side = 'buy' and p_market_price <= v_order.limit_price then
      v_quantity := round(v_order.amount / p_market_price, 12);
      insert into public.asset_balances(user_id,asset,quantity)
        select v_order.user_id, q.base_asset, v_quantity
        from public.market_quotes q
        where q.section_admin_id = p_section_admin_id and q.pair = p_pair
        on conflict (user_id,asset) do update
        set quantity = public.asset_balances.quantity + excluded.quantity, updated_at = now();

      update public.trade_orders set status='completed', entry_price=p_market_price,
        result_price=p_market_price, settled_at=now(), updated_at=now()
        where id=v_order.id;
      v_count := v_count + 1;

    elsif v_order.side = 'sell' and p_market_price >= v_order.limit_price then
      select v_order.reserved_quantity * p_market_price into v_proceeds;
      update public.profiles set virtual_balance = virtual_balance + v_proceeds
        where id = v_order.user_id returning virtual_balance into v_balance;
      update public.trade_orders set status='completed', entry_price=p_market_price,
        result_price=p_market_price, settled_at=now(), updated_at=now()
        where id=v_order.id;
      insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
      values (v_order.user_id,v_order.id,'order_refund',v_proceeds,v_balance,'Spot limit sale filled',v_order.user_id);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.process_section_limit_orders(uuid,text,numeric) from public;

create or replace function public.place_spot_limit_order(
  p_pair text,
  p_side text,
  p_amount numeric,
  p_limit_price numeric
)
returns public.trade_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_quote public.market_quotes%rowtype;
  v_order public.trade_orders%rowtype;
  v_quantity numeric(28,12);
  v_balance numeric(20,8);
  v_held numeric(28,12);
begin
  if v_user_id is null then raise exception 'Sign in required'; end if;
  if p_side is null or p_side not in ('buy','sell') then raise exception 'Choose buy or sell'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'Invalid order amount'; end if;
  if p_limit_price is null or p_limit_price <= 0 then raise exception 'Enter a valid limit price'; end if;

  select * into v_profile from public.profiles where id=v_user_id for update;
  if not found or v_profile.account_status <> 'active' then raise exception 'Account is not active'; end if;
  select * into v_quote from public.market_quotes
    where section_admin_id=v_profile.section_admin_id and pair=upper(trim(p_pair)) and is_enabled for share;
  if not found then raise exception 'Market is unavailable'; end if;
  if v_quote.quote_asset <> 'USDT' then raise exception 'This pair is not enabled for spot orders yet'; end if;

  if p_side='buy' then
    if v_profile.virtual_balance < p_amount then raise exception 'Insufficient available balance'; end if;
    update public.profiles set virtual_balance=virtual_balance-p_amount where id=v_user_id returning virtual_balance into v_balance;
    v_quantity := 0;
  else
    v_quantity := round(p_amount / p_limit_price,12);
    select quantity into v_held from public.asset_balances
      where user_id=v_user_id and asset=v_quote.base_asset for update;
    if coalesce(v_held,0) < v_quantity then raise exception 'Insufficient asset balance'; end if;
    update public.asset_balances set quantity=quantity-v_quantity,updated_at=now()
      where user_id=v_user_id and asset=v_quote.base_asset;
    select virtual_balance into v_balance from public.profiles where id=v_user_id;
  end if;

  insert into public.trade_orders(user_id,section_admin_id,pair,side,product_type,order_type,amount,entry_price,limit_price,reserved_quantity,status)
  values (v_user_id,v_profile.section_admin_id,v_quote.pair,p_side,'spot_limit','limit',p_amount,v_quote.last_price,p_limit_price,v_quantity,'pending')
  returning * into v_order;

  if p_side='buy' then
    insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
    values (v_user_id,v_order.id,'order_debit',-p_amount,v_balance,'Spot limit buy reserved',v_user_id);
  end if;

  perform public.process_section_limit_orders(v_profile.section_admin_id,v_quote.pair,v_quote.last_price);
  select * into v_order from public.trade_orders where id=v_order.id;
  return v_order;
end;
$$;
revoke all on function public.place_spot_limit_order(text,text,numeric,numeric) from public;
grant execute on function public.place_spot_limit_order(text,text,numeric,numeric) to authenticated;

create or replace function public.cancel_spot_limit_order(p_order_id uuid)
returns public.trade_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_order public.trade_orders%rowtype;
  v_balance numeric(20,8);
  v_asset text;
begin
  if v_user_id is null then raise exception 'Sign in required'; end if;
  select * into v_order from public.trade_orders
    where id=p_order_id and user_id=v_user_id and product_type='spot_limit'
    for update;
  if not found or v_order.status <> 'pending' then raise exception 'Pending limit order not found'; end if;

  if v_order.side='buy' then
    update public.profiles set virtual_balance=virtual_balance+v_order.amount
      where id=v_user_id returning virtual_balance into v_balance;
    insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
    values (v_user_id,v_order.id,'order_refund',v_order.amount,v_balance,'Spot limit buy cancelled',v_user_id);
  else
    select base_asset into v_asset from public.market_quotes
      where section_admin_id=v_order.section_admin_id and pair=v_order.pair;
    insert into public.asset_balances(user_id,asset,quantity)
      values (v_user_id,v_asset,v_order.reserved_quantity)
      on conflict (user_id,asset) do update
      set quantity=public.asset_balances.quantity+excluded.quantity,updated_at=now();
  end if;

  update public.trade_orders set status='cancelled',updated_at=now() where id=v_order.id returning * into v_order;
  return v_order;
end;
$$;
revoke all on function public.cancel_spot_limit_order(uuid) from public;
grant execute on function public.cancel_spot_limit_order(uuid) to authenticated;

drop policy if exists asset_balances_read_own on public.asset_balances;
create policy asset_balances_read_own on public.asset_balances
  for select to authenticated using (auth.uid() = user_id or public.can_manage_account(user_id));
revoke insert, update, delete on public.asset_balances from anon, authenticated;

create table if not exists public.guidance_messages (
  id uuid primary key default gen_random_uuid(),
  section_admin_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  command text not null check (command in ('BUY','SELL','HOLD','WAIT','STOP TRADING','RESUME TRADING','MARKET UPDATE','PRICE ALERT','SESSION STARTED','SESSION ENDED')),
  message text not null default '',
  audience text not null check (audience in ('all','selected')),
  target_user_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint guidance_audience_targets_check check (
    (audience='all' and cardinality(target_user_ids)=0)
    or (audience='selected' and cardinality(target_user_ids)>0)
  )
);
create index if not exists guidance_messages_section_created_idx
  on public.guidance_messages(section_admin_id,created_at desc);
alter table public.guidance_messages enable row level security;
drop policy if exists guidance_messages_read_allowed on public.guidance_messages;
create policy guidance_messages_read_allowed on public.guidance_messages
  for select to authenticated using (
    public.can_manage_account(section_admin_id)
    or exists (
      select 1 from public.profiles account_profile
      where account_profile.id=auth.uid()
        and account_profile.section_admin_id=guidance_messages.section_admin_id
        and (guidance_messages.audience='all' or auth.uid()=any(guidance_messages.target_user_ids))
    )
  );
revoke insert, update, delete on public.guidance_messages from anon, authenticated;

create or replace function public.publish_guidance(
  p_command text,
  p_message text default '',
  p_target_user_ids uuid[] default null
)
returns public.guidance_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_section uuid;
  v_audience text;
  v_targets uuid[] := coalesce(p_target_user_ids,'{}'::uuid[]);
  v_target_section uuid;
  v_section_count integer;
  v_row public.guidance_messages%rowtype;
begin
  select section_admin_id into v_section from public.profiles
    where id=v_admin and role='admin' and account_status='active';
  if not found then raise exception 'Administrator access required'; end if;
  if p_command is null or p_command not in ('BUY','SELL','HOLD','WAIT','STOP TRADING','RESUME TRADING','MARKET UPDATE','PRICE ALERT','SESSION STARTED','SESSION ENDED') then
    raise exception 'Choose a valid instruction';
  end if;
  if length(coalesce(p_message,'')) > 1000 then raise exception 'Message is too long'; end if;
  if cardinality(v_targets)=0 then
    v_audience := 'all';
    v_targets := '{}';
  else
    v_audience := 'selected';
    select (array_agg(distinct section_admin_id))[1], count(distinct section_admin_id)
      into v_target_section,v_section_count
      from public.profiles where id=any(v_targets);
    if v_section_count is distinct from 1 then raise exception 'Select accounts from one section'; end if;
    if exists (select 1 from unnest(v_targets) target_id where not public.can_manage_account(target_id)) then
      raise exception 'One or more accounts are outside your section';
    end if;
    v_section := v_target_section;
  end if;
  insert into public.guidance_messages(section_admin_id,created_by,command,message,audience,target_user_ids)
  values (v_section,v_admin,p_command,coalesce(p_message,''),v_audience,v_targets)
  returning * into v_row;
  return v_row;
end;
$$;
revoke all on function public.publish_guidance(text,text,uuid[]) from public;
grant execute on function public.publish_guidance(text,text,uuid[]) to authenticated;

create or replace function public.place_spot_market_order(
  p_pair text,
  p_side text,
  p_amount numeric
)
returns public.trade_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_quote public.market_quotes%rowtype;
  v_order public.trade_orders%rowtype;
  v_quantity numeric(28,12);
  v_balance numeric(20,8);
  v_held numeric(28,12);
begin
  if v_user_id is null then raise exception 'Sign in required'; end if;
  if p_side is null or p_side not in ('buy','sell') then raise exception 'Choose buy or sell'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'Invalid order amount'; end if;

  select * into v_profile from public.profiles where id = v_user_id for update;
  if not found or v_profile.account_status <> 'active' then raise exception 'Account is not active'; end if;

  select * into v_quote from public.market_quotes
    where section_admin_id = v_profile.section_admin_id
      and pair = upper(trim(p_pair)) and is_enabled for share;
  if not found then raise exception 'Market is unavailable'; end if;
  if v_quote.quote_asset <> 'USDT' then raise exception 'This pair is not enabled for spot orders yet'; end if;

  v_quantity := round(p_amount / v_quote.last_price, 12);
  if v_quantity <= 0 then raise exception 'Order amount is too small'; end if;

  if p_side = 'buy' then
    if v_profile.virtual_balance < p_amount then raise exception 'Insufficient available balance'; end if;
    update public.profiles set virtual_balance = virtual_balance - p_amount
      where id = v_user_id returning virtual_balance into v_balance;
    insert into public.asset_balances(user_id,asset,quantity)
      values (v_user_id,v_quote.base_asset,v_quantity)
      on conflict (user_id,asset) do update
      set quantity = public.asset_balances.quantity + excluded.quantity, updated_at = now();
  else
    select quantity into v_held from public.asset_balances
      where user_id = v_user_id and asset = v_quote.base_asset for update;
    if coalesce(v_held,0) < v_quantity then raise exception 'Insufficient asset balance'; end if;
    update public.asset_balances set quantity = quantity - v_quantity, updated_at = now()
      where user_id = v_user_id and asset = v_quote.base_asset;
    update public.profiles set virtual_balance = virtual_balance + p_amount
      where id = v_user_id returning virtual_balance into v_balance;
  end if;

  insert into public.trade_orders(user_id,section_admin_id,pair,side,product_type,order_type,amount,entry_price,status,settled_at)
  values (v_user_id,v_profile.section_admin_id,v_quote.pair,p_side,'spot_market','market',p_amount,v_quote.last_price,'completed',now())
  returning * into v_order;

  insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
  values (v_user_id,v_order.id,case when p_side='buy' then 'order_debit' else 'order_refund' end,
    case when p_side='buy' then -p_amount else p_amount end,v_balance,
    case when p_side='buy' then 'Spot purchase completed' else 'Spot sale completed' end,v_user_id);

  return v_order;
end;
$$;
revoke all on function public.place_spot_market_order(text,text,numeric) from public;
grant execute on function public.place_spot_market_order(text,text,numeric) to authenticated;

create or replace function public.place_duration_order(
  p_pair text,
  p_side text,
  p_amount numeric,
  p_duration_seconds integer
)
returns public.trade_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_quote public.market_quotes%rowtype;
  v_order public.trade_orders%rowtype;
  v_balance numeric(20,8);
begin
  if v_user_id is null then raise exception 'Sign in required'; end if;
  if p_side is null or p_side not in ('buy','sell') then raise exception 'Choose buy or sell'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'Invalid order amount'; end if;
  if p_duration_seconds is null or p_duration_seconds not between 5 and 86400 then raise exception 'Duration is not available'; end if;

  select * into v_profile from public.profiles where id = v_user_id for update;
  if not found or v_profile.account_status <> 'active' then raise exception 'Account is not active'; end if;

  select * into v_quote from public.market_quotes
    where section_admin_id = v_profile.section_admin_id
      and pair = upper(trim(p_pair)) and is_enabled for share;
  if not found then raise exception 'Market is unavailable'; end if;
  if v_quote.quote_asset <> 'USDT' then raise exception 'This market is not enabled for this order type yet'; end if;

  v_balance := coalesce(v_profile.virtual_balance,0);
  if v_balance < p_amount then raise exception 'Insufficient available balance'; end if;

  update public.profiles set virtual_balance = virtual_balance - p_amount where id = v_user_id returning virtual_balance into v_balance;
  insert into public.trade_orders(user_id,section_admin_id,pair,side,product_type,order_type,amount,entry_price,duration_seconds,expires_at,status)
  values (v_user_id,v_profile.section_admin_id,v_quote.pair,p_side,'duration','market',p_amount,v_quote.last_price,p_duration_seconds,now() + make_interval(secs => p_duration_seconds),'open')
  returning * into v_order;

  insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
  values (v_user_id,v_order.id,'order_debit',-p_amount,v_balance,'Fixed-duration order opened',v_user_id);

  return v_order;
end;
$$;
revoke all on function public.place_duration_order(text,text,numeric,integer) from public;
grant execute on function public.place_duration_order(text,text,numeric,integer) to authenticated;

create or replace function public.admin_settle_duration_order(
  p_order_id uuid,
  p_outcome text,
  p_pnl numeric default 0,
  p_result_price numeric default null,
  p_note text default null
)
returns public.trade_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_order public.trade_orders%rowtype;
  v_balance numeric(20,8);
  v_credit numeric(20,8);
begin
  if v_admin is null or not exists (
    select 1 from public.profiles where id = v_admin and role = 'admin' and account_status = 'active'
  ) then raise exception 'Administrator access required'; end if;
  if p_outcome is null or p_outcome not in ('win','loss','draw') then raise exception 'Invalid result'; end if;
  if p_pnl is null or abs(p_pnl) > 100000000 then raise exception 'Invalid result amount'; end if;
  if (p_outcome = 'win' and p_pnl <= 0) or (p_outcome = 'loss' and p_pnl >= 0) or (p_outcome = 'draw' and p_pnl <> 0) then
    raise exception 'Result amount does not match the selected outcome';
  end if;

  select * into v_order from public.trade_orders where id = p_order_id and product_type = 'duration' for update;
  if not found then raise exception 'Order not found'; end if;
  if not public.can_manage_account(v_order.user_id) then
    raise exception 'This account is outside your section';
  end if;
  if v_order.status <> 'open' then raise exception 'Order has already been settled or closed'; end if;
  if v_order.expires_at > now() then raise exception 'Order duration has not finished'; end if;
  if p_outcome = 'loss' and abs(p_pnl) > v_order.amount then
    raise exception 'Loss amount cannot exceed the order stake';
  end if;

  -- The stake was debited at opening. Settlement returns the unused stake plus any profit.
  if p_outcome = 'win' then
    v_credit := v_order.amount + p_pnl;
  elsif p_outcome = 'draw' then
    v_credit := v_order.amount;
  else
    v_credit := greatest(0,v_order.amount + p_pnl);
  end if;

  if v_credit > 0 then
    update public.profiles set virtual_balance = virtual_balance + v_credit
      where id = v_order.user_id returning virtual_balance into v_balance;
  else
    select virtual_balance into v_balance from public.profiles where id = v_order.user_id;
  end if;

  update public.trade_orders set status='completed', outcome=p_outcome, pnl=p_pnl,
    result_price=p_result_price, settled_by=v_admin, settled_at=now(), updated_at=now()
    where id=p_order_id returning * into v_order;

  if p_outcome = 'win' then
    insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
    values (v_order.user_id,p_order_id,'order_refund',v_order.amount,v_balance-p_pnl,'Stake returned',v_admin);
    insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
    values (v_order.user_id,p_order_id,'trade_profit',p_pnl,v_balance,coalesce(p_note,'Profit recorded'),v_admin);
  elsif v_credit > 0 then
    insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
    values (v_order.user_id,p_order_id,'order_refund',v_credit,v_balance,coalesce(p_note,'Remaining stake returned'),v_admin);
  else
    insert into public.account_ledger(user_id,order_id,entry_type,amount,balance_after,note,created_by)
    values (v_order.user_id,p_order_id,'trade_loss',0,v_balance,coalesce(p_note,'Stake lost'),v_admin);
  end if;

  return v_order;
end;
$$;
revoke all on function public.admin_settle_duration_order(uuid,text,numeric,numeric,text) from public;
grant execute on function public.admin_settle_duration_order(uuid,text,numeric,numeric,text) to authenticated;
