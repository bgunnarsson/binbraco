namespace Binbraco.VisualEditor;

/// <summary>
/// The unsaved state of a document in the visual editor. Values are in their stored format, so the
/// published pipeline converts them exactly as it would a saved draft.
/// </summary>
public sealed record VisualEditorSession(
    Guid DocumentKey,
    string? Culture,
    string Name,
    IReadOnlyDictionary<string, object?> SourceValues);
