-- Social data are reachable only through the checked RPC below.
create schema if not exists rixu_social;
revoke all on schema rixu_social from public, anon, authenticated;

create table rixu_social.profiles (
  owner uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 48),
  zone text not null default 'Asia/Shanghai',
  schedule boolean not null default false,
  habits boolean not null default false,
  focus boolean not null default false,
  goals boolean not null default false
);
create table rixu_social.friends (
  a uuid references auth.users(id) on delete cascade,
  b uuid references auth.users(id) on delete cascade,
  sender uuid not null,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  primary key (a,b),
  check (a < b and sender in (a,b))
);
create index on rixu_social.friends (b, status);
create table rixu_social.lookup_attempts (
  owner uuid references auth.users(id) on delete cascade,
  hour timestamptz,
  count integer not null,
  primary key (owner,hour)
);
create table rixu_social.messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (sender <> recipient)
);
create index on rixu_social.messages (sender, recipient, created_at desc);
create table rixu_social.posts (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) <= 2000),
  image text not null check (char_length(image) <= 350000 and (image = '' or image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')),
  created_at timestamptz not null default now(),
  check (body <> '' or image <> '')
);
create index on rixu_social.posts (owner, created_at desc);
create table rixu_social.comments (
  id uuid primary key default gen_random_uuid(),
  post uuid not null references rixu_social.posts(id) on delete cascade,
  owner uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on rixu_social.comments (post, created_at desc);
create table rixu_social.likes (
  post uuid references rixu_social.posts(id) on delete cascade,
  owner uuid references auth.users(id) on delete cascade,
  primary key(post, owner)
);
alter table rixu_social.profiles enable row level security;
alter table rixu_social.friends enable row level security;
alter table rixu_social.lookup_attempts enable row level security;
alter table rixu_social.messages enable row level security;
alter table rixu_social.posts enable row level security;
alter table rixu_social.comments enable row level security;
alter table rixu_social.likes enable row level security;
revoke all on all tables in schema rixu_social from public, anon, authenticated;

create function rixu_social.connected(viewer uuid, peer uuid) returns boolean
language sql stable set search_path = '' as $$
 select exists(select 1 from rixu_social.friends
   where a=least(viewer,peer) and b=greatest(viewer,peer) and status='accepted')
$$;
revoke all on function rixu_social.connected(uuid,uuid) from public, anon, authenticated;

create function public.rixu_social(action text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  peer uuid;
  post_id uuid;
  author_id uuid;
  email_address text;
  content text;
  photo text;
  preferences rixu_social.profiles%rowtype;
  snapshot jsonb;
  result jsonb;
  today date;
  zone_name text;
  lower_ms numeric;
  upper_ms numeric;
  requests integer;
begin
  if me is null or not exists(select 1 from auth.users u where u.id=me and u.email_confirmed_at is not null) then
    raise exception '请先登录已验证邮箱的账号。';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise exception '请求格式无效。'; end if;

  case action
  when 'directory' then
    select to_jsonb(p)-'owner' into result from rixu_social.profiles p where p.owner=me;
    return jsonb_build_object('profile',coalesce(result,'{}'),
      'friends',coalesce((select jsonb_agg(jsonb_build_object('id',f.peer,'name',coalesce(p.name,'日序用户')) order by p.name, f.peer)
        from (select case when a=me then b else a end peer from rixu_social.friends where me in (a,b) and status='accepted') f
        left join rixu_social.profiles p on p.owner=f.peer),'[]'),
      'incoming',coalesce((select jsonb_agg(jsonb_build_object('id',f.sender,'name',coalesce(p.name,'日序用户')) order by f.created_at desc)
        from rixu_social.friends f left join rixu_social.profiles p on p.owner=f.sender
        where me in (f.a,f.b) and f.sender<>me and f.status='pending'),'[]'));
  when 'profile' then
    content := btrim(coalesce(payload->>'name',''));
    if char_length(content) not between 1 and 48 then raise exception '请输入 1 至 48 字的昵称。'; end if;
    zone_name := coalesce(payload->>'zone','Asia/Shanghai');
    if not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=zone_name) then zone_name := 'Asia/Shanghai'; end if;
    insert into rixu_social.profiles(owner,name,zone,schedule,habits,focus,goals) values
      (me,content,zone_name,payload->'schedule' is not distinct from 'true'::jsonb,payload->'habits' is not distinct from 'true'::jsonb,
       payload->'focus' is not distinct from 'true'::jsonb,payload->'goals' is not distinct from 'true'::jsonb)
      on conflict(owner) do update set name=excluded.name,zone=excluded.zone,schedule=excluded.schedule,
        habits=excluded.habits,focus=excluded.focus,goals=excluded.goals;
    return '{}'::jsonb;
  when 'request' then
    email_address := lower(btrim(coalesce(payload->>'email','')));
    if char_length(email_address)>254 or email_address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception '请输入完整的邮箱地址。';
    end if;
    insert into rixu_social.lookup_attempts(owner,hour,count) values(me,date_trunc('hour',now()),1)
      on conflict(owner,hour) do update set count=rixu_social.lookup_attempts.count+1 returning count into requests;
    if requests>12 then raise exception '好友申请过于频繁，请稍后再试。'; end if;
    delete from rixu_social.lookup_attempts where owner=me and hour<now()-interval '1 day';
    select id into peer from auth.users u where lower(u.email)=email_address and u.email_confirmed_at is not null limit 1;
    if peer is not null and peer<>me then
      insert into rixu_social.friends(a,b,sender) values(least(me,peer),greatest(me,peer),me)
        on conflict(a,b) do update set sender=me,status='pending',created_at=now(),answered_at=null
        where rixu_social.friends.status='rejected' and rixu_social.friends.answered_at<now()-interval '1 day';
    end if;
    return '{}'::jsonb;
  when 'respond' then
    peer := (payload->>'peer')::uuid;
    if coalesce(payload->>'status','') not in ('accepted','rejected') then raise exception '请选择同意或拒绝。'; end if;
    update rixu_social.friends set status=payload->>'status', answered_at=now()
      where a=least(me,peer) and b=greatest(me,peer) and sender=peer and status='pending';
    if not found then raise exception '好友申请已处理。'; end if;
    return '{}'::jsonb;
  when 'space' then
    peer := (payload->>'peer')::uuid;
    if not rixu_social.connected(me,peer) then raise exception '只有好友可以进入此空间。'; end if;
    select * into preferences from rixu_social.profiles where owner=peer;
    select w.snapshot into snapshot from public.rixu_workspace w where w.owner=peer;
    zone_name := coalesce(preferences.zone,'Asia/Shanghai');
    today := (now() at time zone zone_name)::date;
    result := jsonb_build_object('id',peer,'name',coalesce(preferences.name,'日序用户'));
    if preferences.schedule then
      result := result || jsonb_build_object('schedule',coalesce((
        select jsonb_agg(row) from (select item->>'title' title,item->>'date' date,item->>'time' time
          from jsonb_array_elements(case when jsonb_typeof(snapshot->'tasks')='array' then snapshot->'tasks' else '[]' end) item
          where item->>'status'='open' and item->>'date' between today::text and (today+6)::text
          order by item->>'date',item->>'time' limit 25) row),'[]'));
    end if;
    if preferences.habits then
      result := result || jsonb_build_object('habits',coalesce((
        select jsonb_agg(row) from (select item->>'name' name,coalesce(item->'counts'->>today::text,'0') <> '0' checked
          from jsonb_array_elements(case when jsonb_typeof(snapshot->'habits')='array' then snapshot->'habits' else '[]' end) item limit 25) row),'[]'));
    end if;
    if preferences.focus then
      lower_ms := extract(epoch from (today::timestamp at time zone zone_name))*1000;
      upper_ms := extract(epoch from ((today+1)::timestamp at time zone zone_name))*1000;
      result := result || jsonb_build_object('focus',coalesce((select round(sum(
        case when jsonb_typeof(e->'end')='number' and jsonb_typeof(e->'start')='number'
          then greatest(0,least((e->>'end')::numeric,upper_ms)-greatest((e->>'start')::numeric,lower_ms)) else 0 end)/60000,1)
        from jsonb_array_elements(case when jsonb_typeof(snapshot#>'{focus,entries}')='array' then snapshot#>'{focus,entries}' else '[]' end) e),0));
    end if;
    if preferences.goals then
      result := result || jsonb_build_object('goals',coalesce((
        with recursive roots as (
          select value root from jsonb_array_elements(case when jsonb_typeof(snapshot->'goals')='array' then snapshot->'goals' else '[]' end) limit 25
        ), nodes as (
          select root->>'id' id,root->>'title' title,root item,0 depth from roots
          union all
          select n.id,n.title,c,n.depth+1 from nodes n cross join lateral
            jsonb_array_elements(case when jsonb_typeof(n.item->'children')='array' then n.item->'children' else '[]' end) c where n.depth<5
        )
        select jsonb_agg(row) from (select title,coalesce(round(100.0*count(*) filter(where item->'done'='true'::jsonb)/nullif(count(*),0)),0) progress
          from nodes where coalesce(item->'children','[]'::jsonb)='[]'::jsonb group by id,title) row),'[]'));
    end if;
    return result;
  when 'chat', 'send' then
    peer := (payload->>'peer')::uuid;
    if not rixu_social.connected(me,peer) then raise exception '只能向已接受的好友发消息。'; end if;
    if action='send' then
      content := btrim(coalesce(payload->>'body',''));
      if char_length(content) not between 1 and 2000 then raise exception '请输入 1 至 2000 字的消息。'; end if;
      insert into rixu_social.messages(sender,recipient,body) values(me,peer,content);
      return '{}'::jsonb;
    end if;
    select p.name into content from rixu_social.profiles p where p.owner=peer;
    return jsonb_build_object('name',coalesce(content,'日序用户'),'messages',coalesce((select jsonb_agg(row order by row.at,row.id)
      from (select m.id,m.sender=me mine,m.body,m.created_at at from rixu_social.messages m
        where (m.sender=me and m.recipient=peer) or (m.sender=peer and m.recipient=me)
        order by m.created_at desc,m.id desc limit 100) row),'[]'));
  when 'publish' then
    content := btrim(coalesce(payload->>'body',''));
    photo := coalesce(payload->>'image','');
    if char_length(content)>2000 or (content='' and photo='') then raise exception '请输入文字或选择图片。'; end if;
    if char_length(photo)>350000 or (photo<>'' and photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') then raise exception '动态图片格式或大小无效。'; end if;
    insert into rixu_social.posts(owner,body,image) values(me,content,photo);
    return '{}'::jsonb;
  when 'comment', 'like', 'delete-post' then
    post_id := (payload->>'post')::uuid;
    select p.owner into author_id from rixu_social.posts p where p.id=post_id;
    if author_id is null or (author_id<>me and not rixu_social.connected(me,author_id)) then raise exception '这条动态不可见。'; end if;
    if action='delete-post' then
      if author_id<>me then raise exception '只能删除自己的动态。'; end if;
      delete from rixu_social.posts where id=post_id;
    elsif action='like' then
      if payload->'liked'='true'::jsonb then
        insert into rixu_social.likes(post,owner) values(post_id,me) on conflict do nothing;
      else delete from rixu_social.likes where post=post_id and owner=me;
      end if;
    else
      content := btrim(coalesce(payload->>'body',''));
      if char_length(content) not between 1 and 500 then raise exception '请输入 1 至 500 字的评论。'; end if;
      insert into rixu_social.comments(post,owner,body) values(post_id,me,content);
    end if;
    return '{}'::jsonb;
  when 'feed' then
    return coalesce((select jsonb_agg(row order by row.at desc,row.id desc)
      from (select p.id,p.owner=me mine,coalesce(u.name,'日序用户') name,p.body,p.image,p.created_at at,
        (select count(*) from rixu_social.likes l where l.post=p.id) likes,
        exists(select 1 from rixu_social.likes l where l.post=p.id and l.owner=me) liked,
        coalesce((select jsonb_agg(c order by c.at,c.id) from (select c.id,c.body,c.created_at at,coalesce(cp.name,'日序用户') name
          from rixu_social.comments c left join rixu_social.profiles cp on cp.owner=c.owner
          where c.post=p.id order by c.created_at desc,c.id desc limit 30) c),'[]') comments
        from rixu_social.posts p left join rixu_social.profiles u on u.owner=p.owner
        where p.owner=me or rixu_social.connected(me,p.owner)
        order by p.created_at desc,p.id desc limit 24) row),'[]');
  else raise exception '无法识别社交操作。';
  end case;
end;
$$;
revoke all on function public.rixu_social(text,jsonb) from public, anon, authenticated;
grant execute on function public.rixu_social(text,jsonb) to authenticated;
