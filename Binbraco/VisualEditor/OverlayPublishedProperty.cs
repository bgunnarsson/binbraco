using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PropertyEditors;

namespace Binbraco.VisualEditor;

/// <summary>
/// A published property whose value for the session's culture comes from the session. Other
/// cultures fall through to the draft, because a session only carries the variant being edited.
/// </summary>
internal sealed class OverlayPublishedProperty : PublishedPropertyBase
{
    private readonly IPublishedElement _owner;
    private readonly IPublishedProperty? _draftProperty;
    private readonly string? _culture;
    private readonly object? _sourceValue;
    private readonly Lazy<object?> _intermediateValue;
    private readonly Lazy<object?> _objectValue;

    public OverlayPublishedProperty(
        IPublishedElement owner,
        IPublishedPropertyType propertyType,
        IPublishedProperty? draftProperty,
        string? culture,
        object? sourceValue)
        : base(propertyType, PropertyCacheLevel.None)
    {
        _owner = owner;
        _draftProperty = draftProperty;
        _culture = culture;
        _sourceValue = sourceValue;
        _intermediateValue = new Lazy<object?>(() => PropertyType.ConvertSourceToInter(_owner, _sourceValue, true));
        _objectValue = new Lazy<object?>(() =>
            PropertyType.ConvertInterToObject(_owner, ReferenceCacheLevel, _intermediateValue.Value, true));
    }

    public override bool HasValue(string? culture = null, string? segment = null)
    {
        if (!IsOverlaid(culture))
        {
            return _draftProperty?.HasValue(culture, segment) ?? false;
        }

        // Each level is asked in turn, as Umbraco's own property does: rich text answers at Inter and
        // throws at Object.
        return PropertyType.IsValue(_sourceValue, PropertyValueLevel.Source)
            ?? PropertyType.IsValue(_intermediateValue.Value, PropertyValueLevel.Inter)
            ?? PropertyType.IsValue(_objectValue.Value, PropertyValueLevel.Object)
            ?? false;
    }

    public override object? GetSourceValue(string? culture = null, string? segment = null) =>
        IsOverlaid(culture) ? _sourceValue : _draftProperty?.GetSourceValue(culture, segment);

    public override object? GetValue(string? culture = null, string? segment = null) =>
        IsOverlaid(culture) ? _objectValue.Value : _draftProperty?.GetValue(culture, segment);

    public override object? GetDeliveryApiValue(bool expanding, string? culture = null, string? segment = null) =>
        IsOverlaid(culture)
            ? PropertyType.ConvertInterToDeliveryApiObject(_owner, ReferenceCacheLevel, _intermediateValue.Value, true, expanding)
            : _draftProperty?.GetDeliveryApiValue(expanding, culture, segment);

    private bool IsOverlaid(string? culture) =>
        string.IsNullOrEmpty(culture)
        || string.Equals(culture, _culture, StringComparison.OrdinalIgnoreCase)
        || !PropertyType.Variations.HasFlag(Umbraco.Cms.Core.Models.ContentVariation.Culture);
}
