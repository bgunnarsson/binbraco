namespace Binbraco.VisualEditor;

/// <summary>
/// The unsaved state of a document in the visual editor. Values are in their stored format, so the
/// published pipeline converts them exactly as it would a saved draft. Only a browser holding the
/// viewer pass can render it, so a leaked preview URL shows nothing.
/// </summary>
public sealed record VisualEditorSession(
    Guid DocumentKey,
    string? Culture,
    string Name,
    string ViewerPass,
    IReadOnlyDictionary<string, object?> SourceValues);
