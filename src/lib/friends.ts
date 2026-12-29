import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import type { FriendMark } from "@/domain/people";

const NONE: Record<string, FriendMark[]> = {};

/** Что у друзей с моими произведениями. Пока друзей нет, лишних запросов не делает. */
export function useFriendMarks(workIds: string[]): Record<string, FriendMark[]> {
  const friends = useQuery(queries.friends);
  const marks = useQuery({ ...queries.friendMarks(workIds), enabled: !!friends.data?.length && workIds.length > 0 });
  return marks.data ?? NONE;
}
