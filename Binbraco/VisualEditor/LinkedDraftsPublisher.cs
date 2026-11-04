using Umbraco.Cms.Core.Actions;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.ContentPublishing;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.AuthorizationStatus;
using Umbraco.Extensions;

namespace Binbraco.VisualEditor;

/// <summary>
/// Publishes the drafts linked to a page when the page is published, from whichever tab. A draft the
/// user may not publish, or that fails, stays linked for the next publish, and the user is told.
/// </summary>
public sealed class LinkedDraftsPublisher(
    LinkedDrafts linkedDrafts,
    IContentService contentService,
    IContentPublishingService contentPublishingService,
    IContentPermissionService contentPermissionService,
    IBackOfficeSecurityAccessor backOfficeSecurityAccessor) : INotificationAsyncHandler<ContentPublishedNotification>
{
    private const string Category = "Visual editor";

    public async Task HandleAsync(ContentPublishedNotification notification, CancellationToken cancellationToken)
    {
        // A scheduled publish has no user to publish as, so the links wait for one who does.
        if (backOfficeSecurityAccessor.BackOfficeSecurity?.CurrentUser is not { } user)
        {
            return;
        }

        foreach (IContent page in notification.PublishedEntities)
        {
            IReadOnlySet<Guid> linked = linkedDrafts.Get(page.Key);
            if (linked.Count == 0)
            {
                continue;
            }

            // Unlinked first, so two documents linked to each other do not publish each other again.
            linkedDrafts.Unlink(page.Key, linked);
            IReadOnlyCollection<string>? pageCultures = notification.PublishedCultures?.GetValueOrDefault(page.Key);
            foreach (Guid key in linked)
            {
                if (!await PublishAsync(key, pageCultures, user, notification.Messages))
                {
                    linkedDrafts.Link(page.Key, key);
                }
            }
        }
    }

    /// <summary>Whether the draft is published, or has nothing left to publish.</summary>
    private async Task<bool> PublishAsync(Guid key, IReadOnlyCollection<string>? pageCultures, IUser user, EventMessages messages)
    {
        IContent? content = contentService.GetById(key);
        if (content is null || content.Trashed || !content.Edited)
        {
            return true;
        }

        if (await contentPermissionService.AuthorizeAccessAsync(user, key, ActionPublish.ActionLetter) != ContentAuthorizationStatus.Success)
        {
            messages.Add(new EventMessage(Category, $"You can't publish {content.Name}, so its changes from the Visual tab were left unpublished.", EventMessageType.Warning));
            return false;
        }

        string[] cultures = Cultures(content, pageCultures);
        if (cultures.Length == 0)
        {
            return true;
        }

        var result = await contentPublishingService.PublishAsync(
            key,
            cultures.Select(culture => new CulturePublishScheduleModel { Culture = culture }).ToList(),
            user.Key);
        if (!result.Success)
        {
            messages.Add(new EventMessage(Category, $"{content.Name} could not be published ({result.Status}), so its changes from the Visual tab were left unpublished.", EventMessageType.Warning));
            return false;
        }

        messages.Add(new EventMessage(Category, $"{content.Name} was published too, with its changes from the Visual tab.", EventMessageType.Success));
        return true;
    }

    /// <summary>
    /// The cultures of the draft that have changes, and that the page was published in when both vary.
    /// An invariant page publishes every changed culture.
    /// </summary>
    private static string[] Cultures(IContent content, IReadOnlyCollection<string>? pageCultures)
    {
        if (!content.ContentType.VariesByCulture())
        {
            return ["*"];
        }

        IEnumerable<string> edited = content.EditedCultures ?? [];
        return pageCultures is null || pageCultures.Contains("*")
            ? edited.ToArray()
            : edited.Where(culture => pageCultures.Contains(culture, StringComparer.OrdinalIgnoreCase)).ToArray();
    }
}
