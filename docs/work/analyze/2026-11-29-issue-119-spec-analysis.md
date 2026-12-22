# Issue 119 specification analysis

## Scope checked

- `docs/D2/REQUIREMENTS.md`: FR-13, FR-65, NFR-23, AC-26
- `issues/119-tolerate-unknown-structured-output-fields.md`
- structured final-output adapters, DeepAgent/Reflection/G3, and Tool registry boundaries

## Result

- Unknown fields are projected away only at structured LLM final-output boundaries.
- Tool arguments remain strict: they are an authority and side-effect boundary, not a tolerant model-output boundary.
- Known missing, type, enum, range, and cross-field failures still reach the existing repair/failure paths.
- Discard audit records contain paths and count only; discarded values are not logged.
- `trace_check.py` reports no errors. Its remaining warnings predate this change and do not concern FR-13, FR-65, NFR-23, or AC-26.
