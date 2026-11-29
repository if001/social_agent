import type { CultureFile } from "../domain/contracts.js";

export type CultureModelView = {
  readonly themes: readonly { readonly label: string; readonly question: string }[];
  readonly rituals: readonly { readonly name: string; readonly form: string }[];
};

/** Bounded, ID-free culture view for model prompts. The culture file remains
 * the source of truth; this view never carries IDs or answers. */
export function cultureModelView(culture: CultureFile | undefined): CultureModelView | undefined {
  if (culture === undefined) return undefined;
  return {
    themes: culture.themes.slice(0, 3).map(({ label, question }) => ({ label, question })),
    rituals: culture.rituals.slice(0, 4).map(({ name, form }) => ({ name, form }))
  };
}
