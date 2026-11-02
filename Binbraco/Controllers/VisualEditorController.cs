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

            VisualEditorSession session = await sessionFactory.CreateAsync(
                content,
                request.Culture,
                request.Name,
                request.Values);
            string token = sessionStore.Store(backOfficeSecurityAccessor.BackOfficeSecurity!.CurrentUser!.Key, session);

            return Ok(new CreateVisualEditorSessionResponse($"/?{Constants.VisualEditorTokenParameter}={token}"));
        }
    }

    public sealed class CreateVisualEditorSessionRequest
    {
        public required Guid DocumentKey { get; init; }

        public string? Culture { get; init; }

        public required string Name { get; init; }

        public required IReadOnlyList<VisualEditorPropertyValue> Values { get; init; }
    }

    public sealed record CreateVisualEditorSessionResponse(string Url);
}
