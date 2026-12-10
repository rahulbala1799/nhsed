/** The sample rota spelled Aiswarya both ways. That typo is the same person. */
const ALIASES: Record<string, string> = {
  aishwarya: "Aiswarya",
};

export function canonicalName(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, " ");
  return ALIASES[cleaned.toLowerCase()] ?? cleaned;
}

export function nameKey(name: string): string {
  return canonicalName(name).toLowerCase();
}
