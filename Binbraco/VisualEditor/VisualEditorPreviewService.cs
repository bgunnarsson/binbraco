using Microsoft.AspNetCore.Http;
using Umbraco.Cms.Core.DeliveryApi;

namespace Binbraco.VisualEditor;

/// <summary>
/// The Delivery API reads drafts only when a request sends the <c>Preview</c> header. The preview
/// endpoints and the frame URL need drafts without writing to their own request's headers, so they
/// set a request item, which no client can send.
/// </summary>
public sealed class VisualEditorPreviewService(
    IRequestPreviewService inner,
    IHttpContextAccessor httpContextAccessor) : IRequestPreviewService
{
    public bool IsPreview() =>
        httpContextAccessor.HttpContext?.Items.ContainsKey(Constants.VisualEditorPreviewItem) == true
        || inner.IsPreview();
}
