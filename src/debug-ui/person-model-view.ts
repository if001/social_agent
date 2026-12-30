export type PersonModelField = Readonly<{ readonly aspect: string; readonly summary: string; readonly evidenceEventIds?: readonly string[] }>;
export type RelationshipModelView = Readonly<{ readonly subjectId: string; readonly version?: number; readonly aspects: readonly PersonModelField[] }>;

type EscapeHtml = (value: unknown) => string;
type KvHtml = (label: string, value: string) => string;
type EvidenceLinks = (ids: unknown) => string;

/** Render one person_model aspect as the same label/value/evidence row used by Self / State. */
export function personModelFieldHtml(field: PersonModelField, kvHtml: KvHtml, escapeHtml: EscapeHtml, evidenceLinks: EvidenceLinks): string {
  return kvHtml(field.aspect, escapeHtml(field.summary) + evidenceLinks(field.evidenceEventIds));
}

/** Render a Relationship per subject and aspect instead of collapsing it into a description. */
export function relationshipFieldsHtml(relationships: readonly RelationshipModelView[], kvHtml: KvHtml, escapeHtml: EscapeHtml, evidenceLinks: EvidenceLinks): string {
  return relationships.map((relationship) => {
    const fields = relationship.aspects.map((aspect) => personModelFieldHtml(aspect, kvHtml, escapeHtml, evidenceLinks)).join("");
    return '<details open class="profile-card"><summary><b>' + escapeHtml(relationship.subjectId) + '</b><span class="muted"> version ' + escapeHtml(relationship.version) + '</span></summary>' + fields + '</details>';
  }).join("");
}
