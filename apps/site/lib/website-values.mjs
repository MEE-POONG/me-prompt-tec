import catalog from "./website-content.json" with { type: "json" };

export function websiteDefaults(namespace, locale) {
  const prefix = namespace + ".";
  return Object.fromEntries(catalog.text.filter(item => item.key.startsWith(prefix))
    .map(item => [item.key.slice(prefix.length), item[locale]]));
}

export function websiteOverrides(data, namespace, locale) {
  const prefix = namespace + ".";
  return Object.fromEntries(Object.entries(data?.website_content?.text ?? {})
    .filter(([key, value]) => key.startsWith(prefix) && typeof value?.[locale] === "string")
    .map(([key, value]) => [key.slice(prefix.length), value[locale]]));
}

const mediaSlots = new Map(catalog.media.map(slot => [slot.key, slot]));
export function websiteImage(data, key) {
  const slot = mediaSlots.get(key);
  return data?.website_content?.media?.[key] ??
    (slot.type === "gif" ? "/api/public/website-content/media/" + key : "/media/" + slot.file);
}
