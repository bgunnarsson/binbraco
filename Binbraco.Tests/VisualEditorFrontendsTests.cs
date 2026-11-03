using Binbraco.VisualEditor;
using Microsoft.Extensions.Options;
using NSubstitute;
using Umbraco.Cms.Core.Services.Navigation;

namespace Binbraco.Tests;

public sealed class VisualEditorFrontendsTests
{
    private static readonly Guid SiteRoot = Guid.NewGuid();
    private static readonly Guid Section = Guid.NewGuid();
    private static readonly Guid Page = Guid.NewGuid();

    [Fact]
    public void Without_configuration_every_document_is_razor()
    {
        Assert.Null(Frontends().For(Page));
    }

    [Fact]
    public void A_document_under_a_configured_root_goes_to_its_frontend()
    {
        FrontendOptions site = new() { RootKey = SiteRoot, Url = "https://www.example.is" };

        VisualEditorFrontends frontends = Frontends(site);

        Assert.Same(site, frontends.For(Page));
        Assert.Same(site, frontends.For(SiteRoot));
    }

    [Fact]
    public void A_document_under_no_configured_root_stays_razor()
    {
        Assert.Null(Frontends(new FrontendOptions { RootKey = Guid.NewGuid(), Url = "https://www.example.is" }).For(Page));
    }

    [Fact]
    public void The_nearest_configured_root_wins()
    {
        FrontendOptions site = new() { RootKey = SiteRoot, Url = "https://www.example.is" };
        FrontendOptions shop = new() { RootKey = Section, Url = "https://shop.example.is" };

        Assert.Same(shop, Frontends(site, shop).For(Page));
    }

    [Fact]
    public void The_origin_drops_any_path()
    {
        Assert.Equal("https://www.example.is:8443", VisualEditorFrontends.Origin("https://www.example.is:8443/site/"));
    }

    [Fact]
    public void The_frame_url_is_the_frontend_and_the_route_path_with_the_ticket()
    {
        FrontendOptions site = new() { RootKey = SiteRoot, Url = "https://www.example.is/" };

        Assert.Equal(
            "https://www.example.is/preview-abc/?binbraco-preview=T1",
            VisualEditorFrontends.FrameUrl(site, "/preview-abc/", "T1"));
    }

    private static VisualEditorFrontends Frontends(params FrontendOptions[] frontends)
    {
        IOptionsMonitor<BinbracoOptions> options = Substitute.For<IOptionsMonitor<BinbracoOptions>>();
        options.CurrentValue.Returns(new BinbracoOptions { Frontends = [.. frontends] });

        IDocumentNavigationQueryService navigation = Substitute.For<IDocumentNavigationQueryService>();
        navigation.TryGetAncestorsKeys(Page, out Arg.Any<IEnumerable<Guid>>()).Returns(call =>
        {
            call[1] = new[] { Section, SiteRoot };
            return true;
        });
        navigation.TryGetAncestorsKeys(SiteRoot, out Arg.Any<IEnumerable<Guid>>()).Returns(call =>
        {
            call[1] = Array.Empty<Guid>();
            return true;
        });

        return new VisualEditorFrontends(options, navigation);
    }
}
