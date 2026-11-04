using System.Security.Claims;
using Binbraco.Controllers;
using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using NSubstitute;
using Umbraco.Cms.Core.Actions;
using Umbraco.Cms.Core.DeliveryApi;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.DeliveryApi;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.PropertyEditors;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Routing;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Security.Authorization;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.Navigation;

namespace Binbraco.Tests;

public sealed class VisualEditorControllerTests
{
    private static readonly Guid DocumentKey = Guid.NewGuid();
    private static readonly Guid SiteRoot = Guid.NewGuid();
    private const string Frontend = "https://www.example.is";

    private readonly VisualEditorSessionStore _store = new(new MemoryCache(new MemoryCacheOptions()));
    private readonly HashSet<UrlInfo> _urls = [];

    [Fact]
    public async Task A_browse_only_users_session_ignores_their_values()
    {
        VisualEditorController controller = Controller(mayUpdate: false, hasTemplate: true);

        var response = Ok(await controller.CreateSession(Request()));

        VisualEditorSession session = SessionFrom(response.Url!);
        Assert.Equal("Saved name", session.Name);
        Assert.Empty(session.SourceValues);
    }

    [Fact]
    public async Task A_browse_only_users_frontend_credential_reads_the_saved_document()
    {
        VisualEditorController controller = Controller(mayUpdate: false, hasTemplate: false, frontend: true);

        var response = Ok(await controller.CreateSession(Request(frame: true)));

        PreviewGrant grant = _store.Redeem(Ticket(response.Url!))!;
        VisualEditorSession session = _store.GetByCredential(grant.Credential)!;
        Assert.Equal("Saved name", session.Name);
        Assert.Empty(session.SourceValues);
    }

    [Fact]
    public async Task An_editor_session_carries_their_values()
    {
        VisualEditorController controller = Controller(mayUpdate: true, hasTemplate: true);

        var response = Ok(await controller.CreateSession(Request()));

        VisualEditorSession session = SessionFrom(response.Url!);
        Assert.Equal("Unsaved name", session.Name);
        Assert.Contains("title", session.SourceValues.Keys);
        Assert.Null(response.FrontendOrigin);
    }

    [Fact]
    public async Task A_razor_frame_is_served_at_the_documents_own_path_or_the_root_without_one()
    {
        VisualEditorController controller = Controller(mayUpdate: true, hasTemplate: true);

        Assert.StartsWith("/?binbraco-preview=", Ok(await controller.CreateSession(Request())).Url);

        _urls.Add(UrlInfo.AsMessage("This document is not published.", "Default"));
        _urls.Add(UrlInfo.AsUrl("/is/tilbodsbeidni/", "Default", "is-IS"));

        Assert.StartsWith("/is/tilbodsbeidni/?binbraco-preview=", Ok(await controller.CreateSession(Request())).Url);
    }

    [Fact]
    public async Task A_razor_document_without_a_template_has_nothing_to_preview()
    {
        VisualEditorController controller = Controller(mayUpdate: true, hasTemplate: false);

        Assert.IsType<ConflictResult>(await controller.CreateSession(Request()));
    }

    [Fact]
    public async Task A_frontend_document_needs_no_template_and_gets_a_frame_url_when_asked()
    {
        VisualEditorController controller = Controller(mayUpdate: true, hasTemplate: false, frontend: true);

        var response = Ok(await controller.CreateSession(Request(frame: true)));

        Assert.StartsWith($"{Frontend}/preview-{DocumentKey:D}/?binbraco-preview=", response.Url);
        Assert.Null(response.PublishedUrl);
        Assert.Equal(Frontend, response.FrontendOrigin);

        PreviewGrant? grant = _store.Redeem(Ticket(response.Url!));
        Assert.NotNull(grant);
        Assert.Equal("https://cms.example.is", grant.BackofficeOrigin);
        Assert.Equal("Unsaved name", _store.GetByCredential(grant.Credential)!.Name);
    }

    [Fact]
    public async Task An_edit_without_the_frame_flag_mints_no_ticket()
    {
        VisualEditorController controller = Controller(mayUpdate: true, hasTemplate: false, frontend: true);

        var response = Ok(await controller.CreateSession(Request()));

        Assert.Null(response.Url);
        Assert.Equal(Frontend, response.FrontendOrigin);
    }

    private static CreateVisualEditorSessionResponse Ok(IActionResult result) =>
        Assert.IsType<CreateVisualEditorSessionResponse>(Assert.IsType<OkObjectResult>(result).Value);

    private static CreateVisualEditorSessionRequest Request(bool frame = false) => new()
    {
        DocumentKey = DocumentKey,
        Name = "Unsaved name",
        Values = [new VisualEditorPropertyValue { Alias = "title", Value = "Unsaved title" }],
        Frame = frame,
    };

    private static string Ticket(string frameUrl) => frameUrl[(frameUrl.IndexOf('=') + 1)..];

    private VisualEditorSession SessionFrom(string url) => _store.Get(url[(url.IndexOf('=') + 1)..])!;

    private VisualEditorController Controller(bool mayUpdate, bool hasTemplate, bool frontend = false)
    {
        IAuthorizationService authorization = Substitute.For<IAuthorizationService>();
        authorization
            .AuthorizeAsync(Arg.Any<ClaimsPrincipal>(), Arg.Any<object?>(), Arg.Any<string>())
            .Returns(call =>
            {
                bool update = ((ContentPermissionResource)call[1]).PermissionsToCheck.Contains(ActionUpdate.ActionLetter);
                return update && !mayUpdate ? AuthorizationResult.Failed() : AuthorizationResult.Success();
            });

        IPropertyType propertyType = Substitute.For<IPropertyType>();
        propertyType.Alias.Returns("title");
        propertyType.PropertyEditorAlias.Returns("Umbraco.TextBox");
        IProperty property = Substitute.For<IProperty>();
        property.Alias.Returns("title");
        property.PropertyType.Returns(propertyType);
        IPropertyCollection properties = Substitute.For<IPropertyCollection>();
        properties.GetEnumerator().Returns(_ => new List<IProperty> { property }.GetEnumerator());

        IContent content = Substitute.For<IContent>();
        content.Key.Returns(DocumentKey);
        content.Name.Returns("Saved name");
        content.TemplateId.Returns(hasTemplate ? 1 : null);
        content.Properties.Returns(properties);
        IContentEditingService contentEditingService = Substitute.For<IContentEditingService>();
        contentEditingService.GetAsync(DocumentKey).Returns(content);

        IOptionsMonitor<BinbracoOptions> options = Substitute.For<IOptionsMonitor<BinbracoOptions>>();
        options.CurrentValue.Returns(new BinbracoOptions
        {
            Frontends = frontend ? [new FrontendOptions { RootKey = SiteRoot, Url = Frontend }] : [],
        });
        IDocumentNavigationQueryService navigation = Substitute.For<IDocumentNavigationQueryService>();
        navigation.TryGetAncestorsKeys(DocumentKey, out Arg.Any<IEnumerable<Guid>>()).Returns(call =>
        {
            call[1] = new[] { SiteRoot };
            return true;
        });

        IPublishedContent draft = Substitute.For<IPublishedContent>();
        IPublishedContentCache contentCache = Substitute.For<IPublishedContentCache>();
        contentCache.GetByIdAsync(DocumentKey, true).Returns(draft);
        IApiContentRouteBuilder routeBuilder = Substitute.For<IApiContentRouteBuilder>();
        routeBuilder.Build(draft, Arg.Any<string?>())
            .Returns(new ApiContentRoute($"/preview-{DocumentKey:D}/", new ApiContentStartItem(SiteRoot, "home")));

        IPublishedUrlInfoProvider urlInfoProvider = Substitute.For<IPublishedUrlInfoProvider>();
        urlInfoProvider.GetAllAsync(content, Arg.Any<string?>()).Returns(_ => _urls);

        var controller = new VisualEditorController(
            authorization,
            Substitute.For<IBackOfficeSecurityAccessor>(),
            contentEditingService,
            new VisualEditorSessionFactory(
                new PropertyEditorCollection(new DataEditorCollection(() => [])),
                Substitute.For<IDataTypeService>()),
            _store,
            new VisualEditorFrontends(options, navigation),
            new LinkedDrafts(Substitute.For<IKeyValueService>(), new MemoryCache(new MemoryCacheOptions())),
            contentCache,
            routeBuilder,
            urlInfoProvider);

        var httpContext = new DefaultHttpContext();
        httpContext.Request.Scheme = "https";
        httpContext.Request.Host = new HostString("cms.example.is");
        controller.ControllerContext = new ControllerContext { HttpContext = httpContext };
        return controller;
    }
}
