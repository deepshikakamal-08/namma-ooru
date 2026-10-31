import { api, type Lang, type Service } from "../api";

const cache: Partial<Record<Lang, Promise<Service[]>>> = {};

export function services(lang: Lang): Promise<Service[]> {
  cache[lang] ??= api.services(lang).catch((e) => { delete cache[lang]; throw e; });
  return cache[lang]!;
}

export async function service(lang: Lang, id: string): Promise<Service | undefined> {
  return (await services(lang)).find((s) => s.id === id);
}

export const ICON: Record<string, string> = {
  name_transfer: "🏠", water_connection: "💧", property_tax_new: "🧾", trade_licence: "🏪", old_age_pension: "👵",
};
