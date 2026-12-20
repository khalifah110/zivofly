-- Billing with Paystack: naira and dollar prices for prepaid credit packages.
-- Credits keep a fixed dollar value (token_packages.price_minor is in US cents).
-- The naira price = dollar price x published rate, rounded up. The published rate already
-- includes the safety buffer and only moves when the market rate moves past the threshold.
-- Additive only: no existing table, function or policy is changed.

create table if not exists public.billing_fx_rates (
  id uuid primary key default gen_random_uuid(),
  base_currency text not null default 'USD',
  quote_currency text not null,
  market_rate numeric(14,4) not null check (market_rate > 0),          -- last rate read (with premium)
  published_rate numeric(14,4) not null check (published_rate > 0),    -- rate used for prices (with buffer)
  buffer_percent numeric(5,2) not null default 4 check (buffer_percent >= 0 and buffer_percent <= 50),
  change_threshold_percent numeric(5,2) not null default 3 check (change_threshold_percent >= 0 and change_threshold_percent <= 50),
  source_premium_percent numeric(5,2) not null default 0 check (source_premium_percent >= 0 and source_premium_percent <= 100),
  round_to_minor bigint not null default 50000 check (round_to_minor > 0), -- 50000 kobo = N500
  is_manual boolean not null default false,
  source text,
  fetched_at timestamptz,
  published_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (base_currency, quote_currency)
);

alter table public.billing_fx_rates enable row level security;

drop policy if exists billing_fx_rates_select on public.billing_fx_rates;
create policy billing_fx_rates_select on public.billing_fx_rates
  for select to authenticated using (true);

drop policy if exists billing_fx_rates_admin_manage on public.billing_fx_rates;
create policy billing_fx_rates_admin_manage on public.billing_fx_rates
  for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

-- Starting rate (the update function refreshes it). 1,535 = parallel rate seen 17 Dec 2026.
insert into public.billing_fx_rates (quote_currency, market_rate, published_rate, source)
values ('NGN', 1535, round(1535 * 1.04, 4), 'initial')
on conflict (base_currency, quote_currency) do nothing;

-- Package prices in both currencies. Amounts are minor units: US cents, naira kobo.
create or replace function public.billing_package_prices()
returns table (
  package_id uuid,
  package_key text,
  display_name text,
  description text,
  base_tokens bigint,
  bonus_tokens bigint,
  display_order integer,
  usd_minor bigint,
  ngn_minor bigint,
  ngn_rate numeric
)
language sql
stable
security invoker
set search_path to ''
as $$
  select p.id, p.package_key, p.display_name, p.description, p.base_tokens, p.bonus_tokens, p.display_order,
         p.price_minor as usd_minor,
         (ceil((p.price_minor * r.published_rate) / r.round_to_minor) * r.round_to_minor)::bigint as ngn_minor,
         r.published_rate as ngn_rate
  from public.token_packages p
  cross join lateral (
    select published_rate, round_to_minor from public.billing_fx_rates
    where base_currency = 'USD' and quote_currency = 'NGN'
  ) r
  where p.is_active and p.currency = 'USD'
  order by p.display_order;
$$;

grant execute on function public.billing_package_prices() to authenticated, service_role;

-- Saves a new market rate. The published (price) rate only changes when it moves by at least
-- change_threshold_percent, or when the rate is set by hand. Server only.
create or replace function public.billing_publish_fx_rate(
  p_quote_currency text,
  p_rate numeric,
  p_source text,
  p_manual boolean default false,
  p_updated_by uuid default null
)
returns public.billing_fx_rates
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_row public.billing_fx_rates;
  v_market numeric;
  v_target numeric;
begin
  if p_rate is null or p_rate <= 0 then raise exception 'Rate must be above zero'; end if;
  select * into v_row from public.billing_fx_rates
    where base_currency = 'USD' and quote_currency = p_quote_currency for update;
  if not found then raise exception 'No rate row for %', p_quote_currency; end if;

  -- A hand-set rate stays until an admin sets automatic again.
  if v_row.is_manual and not p_manual then
    update public.billing_fx_rates set fetched_at = now(), updated_at = now()
      where id = v_row.id returning * into v_row;
    return v_row;
  end if;

  v_market := case when p_manual then p_rate else round(p_rate * (1 + v_row.source_premium_percent / 100), 4) end;
  v_target := round(v_market * (1 + v_row.buffer_percent / 100), 4);

  if p_manual or abs(v_target - v_row.published_rate) / v_row.published_rate * 100 >= v_row.change_threshold_percent then
    update public.billing_fx_rates
      set market_rate = v_market, published_rate = v_target, is_manual = p_manual, source = p_source,
          fetched_at = now(), published_at = now(), updated_by = p_updated_by, updated_at = now()
      where id = v_row.id returning * into v_row;
  else
    update public.billing_fx_rates
      set market_rate = v_market, source = p_source, fetched_at = now(), updated_at = now()
      where id = v_row.id returning * into v_row;
  end if;
  return v_row;
end;
$$;

revoke all on function public.billing_publish_fx_rate(text, numeric, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.billing_publish_fx_rate(text, numeric, text, boolean, uuid) to service_role;

-- Marks a Paystack order paid and adds its credits, once. Checks amount and currency. Server only.
create or replace function public.billing_mark_order_paid(
  p_order_id uuid,
  p_provider_transaction_id text,
  p_amount_minor bigint,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_order public.billing_orders;
  v_tokens bigint;
begin
  select * into v_order from public.billing_orders where id = p_order_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'order_not_found'); end if;
  if v_order.status = 'paid' then return jsonb_build_object('ok', true, 'already_paid', true); end if;
  if upper(v_order.currency) <> upper(p_currency) or p_amount_minor < v_order.amount_minor then
    update public.billing_orders set status = 'failed', updated_at = now(),
      metadata = metadata || jsonb_build_object('failure', 'amount_or_currency_mismatch',
        'paid_amount_minor', p_amount_minor, 'paid_currency', p_currency)
      where id = v_order.id;
    return jsonb_build_object('ok', false, 'reason', 'amount_or_currency_mismatch');
  end if;

  update public.billing_orders
    set status = 'paid', paid_at = now(), provider_payment_intent_id = p_provider_transaction_id, updated_at = now()
    where id = v_order.id;

  v_tokens := v_order.tokens_purchased + v_order.bonus_tokens;
  perform public.apply_token_transaction(
    v_order.workspace_id, v_tokens, 'topup',
    'Credit top-up (' || upper(v_order.currency) || ')',
    'order:' || v_order.id::text, null, v_order.id, 'billing_order', v_order.id::text,
    jsonb_build_object('provider', v_order.provider, 'amount_minor', v_order.amount_minor, 'currency', v_order.currency)
  );
  return jsonb_build_object('ok', true, 'tokens', v_tokens);
end;
$$;

revoke all on function public.billing_mark_order_paid(uuid, text, bigint, text) from public, anon, authenticated;
grant execute on function public.billing_mark_order_paid(uuid, text, bigint, text) to service_role;
