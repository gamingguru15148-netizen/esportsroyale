-- Removing a friend also deletes the chat history between the two players.

create or replace function public.remove_friend(_user_id uuid, _other_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if _user_id is null or _other_id is null or _user_id = _other_id then
    return jsonb_build_object('ok', false, 'error', 'Choose a friend to remove.');
  end if;

  delete from public.friend_messages
  where (sender_id = _user_id and recipient_id = _other_id)
     or (sender_id = _other_id and recipient_id = _user_id);

  delete from public.friend_requests
  where status in ('pending', 'accepted')
    and (
      (sender_id = _user_id and receiver_id = _other_id)
      or (sender_id = _other_id and receiver_id = _user_id)
    );

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.remove_friend(uuid, uuid) from public;
revoke execute on function public.remove_friend(uuid, uuid) from anon;
revoke execute on function public.remove_friend(uuid, uuid) from authenticated;
grant execute on function public.remove_friend(uuid, uuid) to service_role;
