using Asp.Versioning;
using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Core.Actions;
using Umbraco.Cms.Core.DeliveryApi;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Routing;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Security.Authorization;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Web.Common.Authorization;

namespace Binbraco.Controllers
{
    [ApiVersion("1.0")]
    [ApiExplorerSettings(GroupName = "Visual Editor")]
    public class VisualEditorController(
        IAuthorizationService authorizationService,
        IBackOfficeSecurityAccessor backOfficeSecurityAccessor,
        IContentEditingService contentEditingService,
        VisualEditorSessionFactory sessionFactory,
        VisualEditorSessionStore sessionStore,
        VisualEditorFrontends frontends,
        LinkedDrafts linkedDrafts,
        IPublishedContentCache contentCache,
        IApiContentRouteBuilder routeBuilder,
        IPublishedUrlInfoProvider urlInfoProvider) : BinbracoApiControllerBase
    {
        [HttpPost("visual-editor/sessions")]
        [ProducesResponseType<CreateVisualEditorSessionResponse>(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> CreateSession(CreateVisualEditorSessionRequest request)
        {
            AuthorizationResult authorization = await authorizationService.AuthorizeAsync(
                User,
                ContentPermissionResource.WithKeys(ActionBrowse.ActionLetter, request.DocumentKey),
                AuthorizationPolicies.ContentPermissionByResource);
            if (!authorization.Succeeded)
            {
                return Forbid();
            }

            IContent? content = await contentEditingService.GetAsync(request.DocumentKey);
            if (content is null)
            {
                return NotFound();
            }

            FrontendOptions? frontend = frontends.For(content.Key);
            if (frontend is null && content.TemplateId is null)
            {
                return Conflict();
            }

            // A user who may only browse sees the document as saved: their values could otherwise
            // point a picker at content outside what they are allowed to see.
            AuthorizationResult update = await authorizationService.AuthorizeAsync(
                User,
                ContentPermissionResource.WithKeys(ActionUpdate.ActionLetter, request.DocumentKey),
                AuthorizationPolicies.ContentPermissionByResource);

            VisualEditorSession session = await sessionFactory.CreateAsync(
                content,
                request.Culture,
                update.Succeeded ? request.Name : content.Name ?? string.Empty,
                ViewerPass(),
                update.Succeeded ? request.Values : []);
            string token = sessionStore.Store(backOfficeSecurityAccessor.BackOfficeSecurity!.CurrentUser!.Key, session);

            if (frontend is not null)
            {
                string? frameUrl = null;
                if (request.Frame)
                {
                    if (await FramePathAsync(content.Key, request.Culture) is not { } path)
                    {
                        return Conflict();
                    }

                    string ticket = sessionStore.CreateTicket(token, $"{Request.Scheme}://{Request.Host}");
                    frameUrl = VisualEditorFrontends.FrameUrl(frontend, path, ticket);
                }

                return Ok(new CreateVisualEditorSessionResponse(frameUrl, null, VisualEditorFrontends.Origin(frontend.Url)));
            }

            string url = $"{await PagePathAsync(content, request.Culture)}?{Constants.VisualEditorTokenParameter}={token}";
            string? publishedUrl = content.Published ? $"{url}&{Constants.VisualEditorPublishedParameter}=true" : null;

            return Ok(new CreateVisualEditorSessionResponse(url, publishedUrl, null));
        }

        /// <summary>
        /// Links a document the user saved a draft of from the page's Visual tab, so the page renders
        /// that draft and publishing the page publishes it.
        /// </summary>
        [HttpPost("visual-editor/linked-drafts")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> LinkDraft(LinkDraftRequest request)
        {
            if (!await IsAllowedAsync(ActionUpdate.ActionLetter, request.DocumentKey)
                || !await IsAllowedAsync(ActionUpdate.ActionLetter, request.LinkedKey))
            {
                return Forbid();
            }

            if (await contentEditingService.GetAsync(request.LinkedKey) is null)
            {
                return NotFound();
            }

            if (request.LinkedKey != request.DocumentKey)
            {
                linkedDrafts.Link(request.DocumentKey, request.LinkedKey);
            }

            return Ok();
        }

        /// <summary>The linked documents that still have changes to publish with the page.</summary>
        [HttpGet("visual-editor/linked-drafts/{documentKey:guid}")]
        [ProducesResponseType<IEnumerable<LinkedDraft>>(StatusCodes.Status200OK)]
        public async Task<IActionResult> GetLinkedDrafts(Guid documentKey, string? culture)
        {
            if (!await IsAllowedAsync(ActionBrowse.ActionLetter, documentKey))
            {
                return Forbid();
            }

            var drafts = new List<LinkedDraft>();
            foreach (Guid key in linkedDrafts.Get(documentKey))
            {
                if (await contentEditingService.GetAsync(key) is { Trashed: false, Edited: true } content)
                {
                    drafts.Add(new LinkedDraft(key, (culture is null ? null : content.GetCultureName(culture)) ?? content.Name ?? string.Empty));
                }
            }

            return Ok(drafts);
        }

        /// <summary>Leaves a linked document's draft out of the page's next publish.</summary>
        [HttpDelete("visual-editor/linked-drafts/{documentKey:guid}/{linkedKey:guid}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> UnlinkDraft(Guid documentKey, Guid linkedKey)
        {
            if (!await IsAllowedAsync(ActionUpdate.ActionLetter, documentKey))
            {
                return Forbid();
            }

            linkedDrafts.Unlink(documentKey, [linkedKey]);
            return Ok();
        }

        private async Task<bool> IsAllowedAsync(string permission, Guid documentKey) =>
            (await authorizationService.AuthorizeAsync(
                User,
                ContentPermissionResource.WithKeys(permission, documentKey),
                AuthorizationPolicies.ContentPermissionByResource)).Succeeded;

        /// <summary>
        /// The path the frontend would serve the document at, built as the Delivery API builds
        /// <c>route.path</c> in preview, so an unpublished document gets <c>/preview-{key}/</c>.
        /// </summary>
        private async Task<string?> FramePathAsync(Guid documentKey, string? culture)
        {
            HttpContext.Items[Constants.VisualEditorPreviewItem] = true;
            IPublishedContent? draft = await contentCache.GetByIdAsync(documentKey, preview: true);
            return draft is null ? null : routeBuilder.Build(draft, culture)?.Path;
        }

        /// <summary>
        /// The path the document is served at, so a form or link that asks for the page again finds it
        /// in the frame as it would live. The token routes any path to the document, so one with no URL
        /// yet, such as one never published, is served at the root.
        /// </summary>
        private async Task<string> PagePathAsync(IContent content, string? culture)
        {
            foreach (UrlInfo info in await urlInfoProvider.GetAllAsync(content, culture))
            {
                if (info.Url is { } url)
                {
                    return url.IsAbsoluteUri ? url.AbsolutePath : url.OriginalString.Split('?', '#')[0];
                }
            }

            return "/";
        }

        /// <summary>Keeps the browser's pass, because its open frames are using it.</summary>
        private string ViewerPass()
        {
            if (Request.Cookies.TryGetValue(Constants.VisualEditorViewerCookie, out string? pass))
            {
                return pass;
            }

            pass = VisualEditorSessionStore.CreateViewerPass();
            Response.Cookies.Append(Constants.VisualEditorViewerCookie, pass, new CookieOptions
            {
                HttpOnly = true,
                Secure = Request.IsHttps,
                SameSite = SameSiteMode.Strict,
            });
            return pass;
        }
    }

    public sealed class CreateVisualEditorSessionRequest
    {
        public required Guid DocumentKey { get; init; }

        public string? Culture { get; init; }

        public required string Name { get; init; }

        public required IReadOnlyList<VisualEditorPropertyValue> Values { get; init; }

        /// <summary>
        /// Asks for a headless frontend's frame URL, which spends a single-use ticket on it. The
        /// backoffice asks only when it loads the frame, not on every edit. Razor ignores it.
        /// </summary>
        public bool Frame { get; init; }
    }

    public sealed class LinkDraftRequest
    {
        /// <summary>The page whose Visual tab the draft was saved from.</summary>
        public required Guid DocumentKey { get; init; }

        public required Guid LinkedKey { get; init; }
    }

    public sealed record LinkedDraft(Guid Key, string Name);

    /// <param name="Url">
    /// The frame URL. For a headless frontend it is present only when <see cref="CreateVisualEditorSessionRequest.Frame"/> asked for it.
    /// </param>
    /// <param name="PublishedUrl">The live version, for Changes; Razor only.</param>
    /// <param name="FrontendOrigin">The headless frontend's origin, the only target for messages to the frame; null for Razor.</param>
    public sealed record CreateVisualEditorSessionResponse(string? Url, string? PublishedUrl, string? FrontendOrigin);
}
