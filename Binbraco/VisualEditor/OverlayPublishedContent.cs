using Umbraco.Cms.Core.Models.PublishedContent;

namespace Binbraco.VisualEditor;

/// <summary>
/// The draft of a document with a session's unsaved values laid over it.
/// </summary>
internal sealed class OverlayPublishedContent : PublishedContentWrapped
{
    private readonly VisualEditorSession _session;
    private readonly Dictionary<string, IPublishedProperty> _properties;

    /// <param name="publishedValueFallback">Only Umbraco 17's <see cref="PublishedContentWrapped"/> takes it.</param>
    public OverlayPublishedContent(IPublishedContent draft, VisualEditorSession session, IPublishedValueFallback publishedValueFallback)
#if UMBRACO17
        : base(draft, publishedValueFallback)
#else
        : base(draft)
#endif
    {
        _session = session;
        _properties = draft.Properties.ToDictionary(property => property.Alias, Overlay);
    }

    public override string Name => _session.Name;

    public override IEnumerable<IPublishedProperty> Properties => _properties.Values;

    public override IPublishedProperty? GetProperty(string alias) => _properties.GetValueOrDefault(alias);

    private IPublishedProperty Overlay(IPublishedProperty property) =>
        _session.SourceValues.TryGetValue(property.Alias, out object? sourceValue)
            ? new OverlayPublishedProperty(this, property.PropertyType, property, _session.Culture, sourceValue)
            : property;
}
