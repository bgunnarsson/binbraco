#if UMBRACO19
using Microsoft.AspNetCore.Http;
using Umbraco.Cms.Core.Services;

namespace Binbraco.VisualEditor;

/// <summary>
/// Umbraco 19 reads preview mode from the request's preview session rather than from
/// <see cref="IPreviewService"/>. A request that reads drafts counts as one, as Umbraco's own preview
/// does, so a template that looks a document up itself finds the same draft the page's pickers already hold.
/// </summary>
public sealed class VisualEditorPreviewSession(
    IPreviewSessionService inner,
    IHttpContextAccessor httpContextAccessor) : IPreviewSessionService
{
    public void Start() => inner.Start();

    public bool IsActive() =>
        httpContextAccessor.HttpContext?.Items.ContainsKey(Constants.VisualEditorPreviewItem) == true
        || inner.IsActive();
}
#endif
