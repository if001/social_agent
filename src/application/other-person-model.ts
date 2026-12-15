
const aspectOrder = ["character", "values", "communicationStyle", "boundaries", "stance"] as const;

/** Render one person model as an ID-free natural-language view for model prompts. */
export function describePersonModel(model: { readonly aspects: readonly { readonly aspect: string; readonly summary: string }[] }): string {
  return aspectOrder.flatMap((aspect) => {
    const value = model.aspects.find((entry) => entry.aspect === aspect)?.summary;
    return value === undefined ? [] : [`${aspect}: ${value}`];
  }).join("\n");
}
