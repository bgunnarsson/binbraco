#if !UMBRACO19
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Services;

namespace Binbraco.VisualEditor;

/// <summary>
/// Puts a request that reads drafts into Umbraco's preview mode, as Umbraco's own preview does, so
/// a template that looks a document up itself finds the same draft the page's pickers already hold.
/// The preview cookie and badge are left alone, because the request item, not the cookie, says so.
/// </summary>
public sealed class VisualEditorDraftPreviewService(
    IPreviewService inner,
    IHttpContextAccessor httpContextAccessor) : IPreviewService
{
    public Task<bool> TryEnterPreviewAsync(IUser user) => inner.TryEnterPreviewAsync(user);

    public Task EndPreviewAsync() => inner.EndPreviewAsync();

    public bool IsInPreview() =>
        httpContextAccessor.HttpContext?.Items.ContainsKey(Constants.VisualEditorPreviewItem) == true
        || inner.IsInPreview();

    public Task<Attempt<ClaimsIdentity>> TryGetPreviewClaimsIdentityAsync() => inner.TryGetPreviewClaimsIdentityAsync();
}
#endif
