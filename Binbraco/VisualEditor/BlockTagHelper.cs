using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Razor.TagHelpers;

namespace Binbraco.VisualEditor;

/// <summary>
/// The root element of a rendered block, so clicking it in the visual editor opens that block.
/// </summary>
[HtmlTargetElement("bb-block")]
public sealed class BlockTagHelper(IHttpContextAccessor httpContextAccessor) : MarkerTagHelper(httpContextAccessor)
{
    public Guid Key { get; set; }

    protected override string MarkerName => "data-binbraco-block";

    protected override string? MarkerValue => Key == Guid.Empty ? null : Key.ToString();
}
