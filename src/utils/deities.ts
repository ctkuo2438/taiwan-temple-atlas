/**
 * Formal (often Taoist) titles under which some temples register a deity in the MOI registry,
 * mapped to the everyday name most visitors know. Exact titles only: substrings such as 圓通
 * also appear in unrelated deities (e.g. 圓通道人文衡聖帝 is 關聖帝君).
 */
const COMMON_DEITY_NAMES: [title: string, common: string][] = [
  ['圓通自在天尊', '觀音'],
  ['圓通大士', '觀音'],
  ['慈航真人', '觀音'],
  ['慈航大士', '觀音'],
  ['慈航道人', '觀音'],
  ['慈航菩薩', '觀音'],
];

/** The everyday name for a registered deity, or null when the registry already uses it. */
export function commonDeityName(deity: string): string | null {
  for (const [title, common] of COMMON_DEITY_NAMES) {
    if (deity.includes(title) && !deity.includes(common) && !deity.includes('觀世音')) return common;
  }
  return null;
}

/** Registered deity with its everyday name appended, e.g. 圓通自在天尊（觀音）. */
export function formatDeity(deity: string): string {
  const common = commonDeityName(deity);
  return common ? `${deity}（${common}）` : deity;
}
