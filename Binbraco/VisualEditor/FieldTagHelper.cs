using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Razor.TagHelpers;
using Umbraco.Cms.Core.Web;

namespace Binbraco.VisualEditor;

/// <summary>
/// An element showing a property, so clicking it in the visual editor opens that field.
/// </summary>
[HtmlTargetElement("bb-field")]
public sealed class FieldTagHelper(
    IHttpContextAccessor httpContextAccessor,
    IUmbracoContextAccessor umbracoContextAccessor) : MarkerTagHelper(httpContextAccessor)
{
    public string? Alias { get; set; }

    /// <summary>
    /// The document the property is on, when it is not the page, such as a settings node. Clicking it
    /// opens that document; the page itself needs none, so a partial may always pass its source.
    /// </summary>
    public Guid? Node { get; set; }

    protected override string MarkerName => "data-binbraco-field";

    protected override string? MarkerValue => Alias;

    public override void Process(TagHelperContext context, TagHelperOutput output)
    {
        base.Process(context, output);

        if (Node is { } node
            && node != Guid.Empty
            && output.Attributes.ContainsName(MarkerName)
            && (!umbracoContextAccessor.TryGetUmbracoContext(out IUmbracoContext? umbracoContext)
                || umbracoContext.PublishedRequest?.PublishedContent?.Key != node))
        {
            output.Attributes.SetAttribute("data-binbraco-node", node.ToString());
        }
    }
}
