import { z } from "zod";
import {
  company,
  companyPeople,
  companyPreview,
  companyTable,
  friendMarks,
  type Color,
  type TableRow,
} from "@/domain/people";
import { toTableArgs, type TableFilters } from "@/domain/table-filters";
import { rpc } from "./library";

const nothing = z.unknown();

export const getCompanies = () => rpc("list_companies", {}, z.array(company));
export const previewCompany = (code: string) => rpc("preview_company", { p_code: code }, companyPreview.nullable());
export const getTable = (companyId: string, filters: TableFilters) =>
  rpc("company_table", { p_company: companyId, ...toTableArgs(filters) }, companyTable);
export const getPeople = (companyId: string) => rpc("company_people", { p_company: companyId }, companyPeople);
export const getFriendMarks = (workIds: string[]) => rpc("friend_marks", { p_work_ids: workIds }, friendMarks);

export interface Identity {
  name: string;
  color: Color;
}
export const createCompany = ({ title, name, color }: Identity & { title: string }) =>
  rpc("create_company", { p_title: title, p_name: name, p_color: color }, z.string());
export const joinCompany = ({ code, name, color }: Identity & { code: string }) =>
  rpc("join_company", { p_code: code, p_name: name, p_color: color }, z.string());
export const setColor = (color: Color) => rpc("set_color", { p_color: color }, nothing);
export const renameCompany = (id: string, title: string) =>
  rpc("rename_company", { p_company: id, p_title: title }, nothing);
export const resetInvite = (id: string) => rpc("reset_invite", { p_company: id }, nothing);
export const removeMember = (id: string, userId: string) =>
  rpc("remove_member", { p_company: id, p_user: userId }, nothing);

/** Копия карточки друга в своей библиотеке, в планах. Уже добавленную второй раз не создаёт. */
export async function adoptWork({ work_id }: Pick<TableRow, "work_id">) {
  const payload = await rpc("shared_work", { p_work_id: work_id }, z.record(z.string(), z.unknown()));
  return rpc("save_work", { p: payload }, z.object({ work_id: z.string(), created: z.boolean() }));
}
