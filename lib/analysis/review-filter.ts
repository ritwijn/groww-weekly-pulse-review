import { appConfig } from "@/config/app";

/**
 * Which reviews are worth analyzing. Every review still counts toward totals and ratings;
 * these rules only decide which ones are themed and quoted.
 *
 * - "short": fewer than `minWords` real words (emoji and punctuation don't count), or fewer
 *   than 3 different words ("good", "very useful app 👍", "bad bad bad bad").
 * - "generic": made only of praise and filler words, with nothing specific
 *   ("Best platform for trading", "Good user interface, easy to use").
 */
export type ReviewValue = "analyze" | "short" | "generic";

/** Praise and filler vocabulary. A review made only of these words says nothing specific. */
const GENERIC_WORDS = new Set(
  (
    // praise
    "good nice best great excellent awesome super superb amazing wonderful fantastic perfect fine ok okay cool " +
    "love like liked loving lovely helpful useful satisfied happy worth recommend recommended " +
    // intensifiers and filler
    "very so really too much most more also all one overall keep up thank thanks thankyou " +
    "is it its it's this that the a an and for to of in on with my i me we you your our " +
    // the app and its category, without specifics
    "app apps application platform groww grow service services team experience interface user friendly " +
    "easy easier simple smooth use using used work working works " +
    "investment investing invest investors investor trading trade trader traders stock stocks market share shares " +
    "mutual fund funds beginner beginners new people everyone users indian indians india learn learning ever seen " +
    // common Hinglish praise
    "bahut bohot bhut accha acha achha badhiya badiya mast sabse hai h ye yeh"
  ).split(" "),
);

const words = (text: string) => text.toLowerCase().match(/\p{L}[\p{L}'’]*/gu) ?? [];

export function reviewValue(text: string, minWords: number = appConfig.analysis.minWordsForThemes): ReviewValue {
  const w = words(text);
  if (w.length < minWords || new Set(w).size < 3) return "short";
  if (w.every((x) => GENERIC_WORDS.has(x))) return "generic";
  return "analyze";
}

export const isAnalyzable = (text: string, minWords?: number) => reviewValue(text, minWords) === "analyze";
