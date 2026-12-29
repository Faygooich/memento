import { z } from "zod";
import {
  collectionInvite,
  collectionPreview,
  collectionShare,
  friendMarks,
  invite,
  invitePreview,
  person,
  share,
  type Color,
} from "@/domain/people";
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

export const getCollectionShare = (collectionId: string) =>
  rpc("collection_share", { p_collection: collectionId }, collectionShare.nullable());
/** Поделиться коллекцией целиком; возвращает, куда звать. identity = null — прежние имя и цвет. */
export const shareCollection = (collectionId: string, identity: Identity | null) =>
  rpc("share_collection", { p_collection: collectionId, ...identityArgs(identity) }, z.string());
/** Записать нынешний состав и позвать на новое тех, кто уже здесь. */
export const refreshSharedCollection = (collectionId: string) =>
  rpc("refresh_shared_collection", { p_collection: collectionId }, nothing);
export const inviteToCollection = (shareId: string, userId: string) =>
  rpc("invite_to_collection", { p_share: shareId, p_user: userId }, nothing);
export const resetCollectionLink = (shareId: string) => rpc("reset_collection_link", { p_share: shareId }, nothing);
/** Себя — выйти со всех произведений, другого — убрать, а без ответа — отменить приглашение. */
export const leaveCollection = (shareId: string, userId: string) =>
  rpc("leave_collection", { p_share: shareId, p_user: userId }, nothing);

export const getCollectionInvites = () => rpc("list_collection_invites", {}, z.array(collectionInvite));
export const previewSharedCollection = (code: string) =>
  rpc("preview_shared_collection", { p_code: code }, collectionPreview.nullable());
/** Принять коллекцию; возвращает свою, с теми же произведениями. */
export const joinCollection = (code: string, identity: Identity | null) =>
  rpc("join_collection", { p_code: code, ...identityArgs(identity) }, z.string());
export const declineCollectionInvite = (shareId: string) =>
  rpc("decline_collection_invite", { p_share: shareId }, nothing);
