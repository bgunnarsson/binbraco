#if UMBRACO19
using Microsoft.AspNetCore.Http;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.Preview;

namespace Binbraco.VisualEditor;

/// <summary>
/// Umbraco 19 shows a draft in a preview session only to the signed-in backoffice user. A visual editor
/// request carries no backoffice sign-in: its session token, issued to an editor of the document, is
/// what let it read drafts, so it sees them as it does on Umbraco 18.
/// </summary>
public sealed class VisualEditorPreviewAccess(
    IPreviewAccessEvaluator inner,
    IHttpContextAccessor httpContextAccessor) : IPreviewAccessEvaluator
{
    public bool CanPreviewDocument(IPublishedContent content) => IsVisualEditorPreview() || inner.CanPreviewDocument(content);

    public bool CanPreviewElement(IPublishedElement element) => IsVisualEditorPreview() || inner.CanPreviewElement(element);

    private bool IsVisualEditorPreview() =>
        httpContextAccessor.HttpContext?.Items.ContainsKey(Constants.VisualEditorPreviewItem) == true;
}
#endif
