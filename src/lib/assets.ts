import { convertFileSrc, isTauri } from "@tauri-apps/api/core";

export function assetUrl(path?: string | null, version?: string | number): string {
  if (!path) return "";
  const trimmed = path.trim();
  const cleanPath = trimmed.startsWith("\\\\?\\") ? trimmed.slice(4) : trimmed;
  if (!cleanPath) return "";
  if (/^(https?:|data:|blob:|asset:)/i.test(cleanPath)) return cleanPath;
  const converted = isTauri() ? convertFileSrc(cleanPath) : cleanPath;
  if (!version || /^(data:|blob:)/i.test(converted)) return converted;
  return `${converted}${converted.includes("?") ? "&" : "?"}v=${encodeURIComponent(String(version))}`;
}
