using Asp.Versioning;
using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Core.Actions;
using Umbraco.Cms.Core.Models;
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
        VisualEditorSessionStore sessionStore) : BinbracoApiControllerBase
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

            if (content.TemplateId is null)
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

            string url = $"/?{Constants.VisualEditorTokenParameter}={token}";
            string? publishedUrl = content.Published ? $"{url}&{Constants.VisualEditorPublishedParameter}=true" : null;

            return Ok(new CreateVisualEditorSessionResponse(url, publishedUrl));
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
    }

    public sealed record CreateVisualEditorSessionResponse(string Url, string? PublishedUrl);
}
