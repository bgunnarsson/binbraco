using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using Asp.Versioning;
using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.DeliveryApi;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PublishedCache;

namespace Binbraco.Controllers
{
    /// <summary>
    /// A headless frontend's view of the visual editor's unsaved draft. It sits outside the management
    /// API and its authentication: the ticket in the frame URL buys a credential, and the credential
    /// reads the one session it was minted for, whatever path the frontend is rendering.
    /// </summary>
    [ApiController]
    [AllowAnonymous]
    [Route("umbraco/binbraco/preview")]
    [ApiExplorerSettings(IgnoreApi = true)]
    [ServiceFilter<PreviewResponseFilter>]
    public sealed class PreviewController(
        VisualEditorSessionStore sessionStore,
        IPublishedContentCache contentCache,
        IApiContentResponseBuilder responseBuilder,
        IVariationContextAccessor variationContextAccessor,
        IPublishedValueFallback publishedValueFallback,
        IOptionsMonitor<JsonOptions> jsonOptions) : ControllerBase
    {
        [AcceptVerbs("POST", "OPTIONS", Route = "exchange")]
        [ProducesResponseType<PreviewGrant>(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        public IActionResult Exchange(PreviewExchangeRequest request) =>
            sessionStore.Redeem(request.Ticket) is { } grant ? Ok(grant) : Unauthorized();

        /// <summary>
        /// The session's document in the Delivery API's item shape, read as API version 2 so
        /// <c>expand</c> and <c>fields</c> apply, and as a draft so unpublished content builds.
        /// </summary>
        [AcceptVerbs("GET", "OPTIONS", Route = "content")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetContent()
        {
            if (!AuthenticationHeaderValue.TryParse(Request.Headers.Authorization, out AuthenticationHeaderValue? authorization)
                || !string.Equals(authorization.Scheme, "Bearer", StringComparison.OrdinalIgnoreCase)
                || authorization.Parameter is null
                || sessionStore.GetByCredential(authorization.Parameter) is not { } session)
            {
                Response.Headers.WWWAuthenticate = "Bearer";
                return Unauthorized();
            }

            HttpContext.Items[Constants.VisualEditorPreviewItem] = true;
#if UMBRACO17
            HttpContext.ApiVersioningFeature().RequestedApiVersion = new ApiVersion(2, 0);
#else
            HttpContext.ApiVersioningFeature.RequestedApiVersion = new ApiVersion(2, 0);
#endif
            variationContextAccessor.VariationContext = new VariationContext(session.Culture);

            IPublishedContent? draft = await contentCache.GetByIdAsync(session.DocumentKey, preview: true);
            if (draft is null || responseBuilder.Build(new OverlayPublishedContent(draft, session, publishedValueFallback)) is not { } response)
            {
                return NotFound();
            }

            JsonSerializerOptions options = jsonOptions.Get(Umbraco.Cms.Core.Constants.JsonOptionsNames.DeliveryApi).JsonSerializerOptions;
            JsonObject content = JsonSerializer.SerializeToNode(response, options)!.AsObject();
            PreviewStamp.Stamp(content);

            return Content(content.ToJsonString(options), "application/json; charset=utf-8");
        }
    }

    public sealed class PreviewExchangeRequest
    {
        public required string Ticket { get; init; }
    }
}
