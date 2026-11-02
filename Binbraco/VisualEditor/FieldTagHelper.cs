using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Razor.TagHelpers;

namespace Binbraco.VisualEditor;

/// <summary>
/// An element showing a property, so clicking it in the visual editor opens that field.
/// </summary>
[HtmlTargetElement("bb-field")]
public sealed class FieldTagHelper(IHttpContextAccessor httpContextAccessor) : MarkerTagHelper(httpContextAccessor)
{
    public string Alias { get; set; } = string.Empty;

    protected override string MarkerName => "data-binbraco-field";

    protected override object MarkerValue => Alias;
}
