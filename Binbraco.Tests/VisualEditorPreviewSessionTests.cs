#if UMBRACO19
using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Http;
using NSubstitute;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.Preview;
using Umbraco.Cms.Core.Services;

namespace Binbraco.Tests;

public sealed class VisualEditorPreviewSessionTests
{
    private readonly IPreviewSessionService _innerSession = Substitute.For<IPreviewSessionService>();
    private readonly IPreviewAccessEvaluator _innerAccess = Substitute.For<IPreviewAccessEvaluator>();
    private readonly DefaultHttpContext _httpContext = new();
    private readonly VisualEditorPreviewSession _session;
    private readonly VisualEditorPreviewAccess _access;

    public VisualEditorPreviewSessionTests()
    {
        var accessor = Substitute.For<IHttpContextAccessor>();
        accessor.HttpContext.Returns(_httpContext);
        _session = new VisualEditorPreviewSession(_innerSession, accessor);
        _access = new VisualEditorPreviewAccess(_innerAccess, accessor);
    }

    [Fact]
    public void A_request_reading_drafts_is_in_preview()
    {
        _httpContext.Items[Constants.VisualEditorPreviewItem] = true;

        Assert.True(_session.IsActive());
        _innerSession.DidNotReceive().IsActive();
    }

    [Fact]
    public void Any_other_request_is_in_preview_only_when_umbraco_says_so()
    {
        Assert.False(_session.IsActive());

        _innerSession.IsActive().Returns(true);

        Assert.True(_session.IsActive());
    }

    [Fact]
    public void A_request_reading_drafts_sees_them_without_a_backoffice_sign_in()
    {
        _httpContext.Items[Constants.VisualEditorPreviewItem] = true;

        Assert.True(_access.CanPreviewDocument(Substitute.For<IPublishedContent>()));
        Assert.True(_access.CanPreviewElement(Substitute.For<IPublishedElement>()));
        _innerAccess.DidNotReceiveWithAnyArgs().CanPreviewDocument(default!);
    }

    [Fact]
    public void Any_other_request_sees_drafts_only_when_umbraco_allows_it()
    {
        var content = Substitute.For<IPublishedContent>();

        Assert.False(_access.CanPreviewDocument(content));

        _innerAccess.CanPreviewDocument(content).Returns(true);

        Assert.True(_access.CanPreviewDocument(content));
    }
}
#endif
