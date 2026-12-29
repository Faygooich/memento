import { z } from "zod";
import { friendMarks, invite, invitePreview, person, share, type Color } from "@/domain/people";
import { rpc } from "./library";

const nothing = z.unknown();

export interface Identity {
  name: string;
  color: Color;
}
const identityArgs = (identity: Identity | null) => ({
  p_name: identity?.name ?? null,
  p_color: identity?.color ?? null,
});

export const getFriends = () => rpc("list_friends", {}, z.array(person));
export const getFriendMarks = (workIds: string[]) => rpc("friend_marks", { p_work_ids: workIds }, friendMarks);
export const setColor = (color: Color) => rpc("set_color", { p_color: color }, nothing);

export const getShares = (workId: string) => rpc("title_shares", { p_work_id: workId }, z.array(share));
/** Открыть своё произведение для друзей; возвращает, куда звать. identity = null — прежние имя и цвет. */
export const shareTitle = (workId: string, identity: Identity | null) =>
  rpc("share_title", { p_work_id: workId, ...identityArgs(identity) }, z.string());
export const inviteFriend = (titleId: string, userId: string) =>
  rpc("invite_friend", { p_title: titleId, p_user: userId }, nothing);
export const resetLink = (titleId: string) => rpc("reset_title_link", { p_title: titleId }, nothing);
/** Себя — выйти, другого — убрать, а без ответа — отменить приглашение. */
export const leaveTitle = (titleId: string, userId: string) =>
  rpc("leave_title", { p_title: titleId, p_user: userId }, nothing);

export const getInvites = () => rpc("list_invites", {}, z.array(invite));
export const previewInvite = (code: string) => rpc("preview_invite", { p_code: code }, invitePreview.nullable());
/** Принять приглашение; возвращает свою карточку. Чего в библиотеке не было, появляется в планах. */
export const joinTitle = (code: string, identity: Identity | null) =>
  rpc("join_title", { p_code: code, ...identityArgs(identity) }, z.string());
export const declineInvite = (titleId: string) => rpc("decline_invite", { p_title: titleId }, nothing);
