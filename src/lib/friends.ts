import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import type { FriendMark } from "@/domain/people";

const NONE: Record<string, FriendMark[]> = {};

/** Оценки друзей к своим произведениям. Пока друзей нет, лишних запросов не делает. */
export function useFriendMarks(workIds: string[]): Record<string, FriendMark[]> {
  const companies = useQuery(queries.companies);
  const hasFriends = companies.data?.some((c) => c.members.length > 1) ?? false;
  const marks = useQuery({ ...queries.friendMarks(workIds), enabled: hasFriends && workIds.length > 0 });
  return marks.data ?? NONE;
}
