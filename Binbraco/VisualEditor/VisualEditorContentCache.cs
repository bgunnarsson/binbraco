using Microsoft.AspNetCore.Http;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Services;

namespace Binbraco.VisualEditor;

/// <summary>
/// Reads the drafts of the documents linked to the page the Visual tab is rendering, however a
/// template reaches them, so a saved change to a settings node shows before it is published. Every
/// other document reads as it would without the visual editor.
/// </summary>
public sealed class VisualEditorContentCache(
    IPublishedContentCache inner,
    IHttpContextAccessor httpContextAccessor,
    IIdKeyMap idKeyMap) : IPublishedContentCache
{
    public Task<IPublishedContent?> GetByIdAsync(int id, bool? preview = null) =>
        inner.GetByIdAsync(id, IsDraft(id) ? true : preview);

    public Task<IPublishedContent?> GetByIdAsync(Guid key, bool? preview = null) =>
        inner.GetByIdAsync(key, IsDraft(key) ? true : preview);

    public IPublishedContent? GetById(bool preview, int contentId) => inner.GetById(preview || IsDraft(contentId), contentId);

    public IPublishedContent? GetById(bool preview, Guid contentId) => inner.GetById(preview || IsDraft(contentId), contentId);

    public IPublishedContent? GetById(int contentId) => IsDraft(contentId) ? inner.GetById(true, contentId) : inner.GetById(contentId);

    public IPublishedContent? GetById(Guid contentId) => IsDraft(contentId) ? inner.GetById(true, contentId) : inner.GetById(contentId);

    private IReadOnlySet<Guid>? Drafts() =>
        httpContextAccessor.HttpContext?.Items[Constants.VisualEditorDraftsItem] as IReadOnlySet<Guid>;

    private bool IsDraft(Guid key) => Drafts()?.Contains(key) == true;

    private bool IsDraft(int id) =>
        Drafts() is { Count: > 0 } drafts
        && idKeyMap.GetKeyForId(id, UmbracoObjectTypes.Document) is { Success: true } key
        && drafts.Contains(key.Result);
}
