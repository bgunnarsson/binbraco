#if !UMBRACO19
using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Http;
using NSubstitute;
using Umbraco.Cms.Core.Services;

namespace Binbraco.Tests;

public sealed class VisualEditorDraftPreviewServiceTests
{
    private readonly IPreviewService _inner = Substitute.For<IPreviewService>();
    private readonly DefaultHttpContext _httpContext = new();
    private readonly VisualEditorDraftPreviewService _service;

    public VisualEditorDraftPreviewServiceTests()
    {
        var accessor = Substitute.For<IHttpContextAccessor>();
        accessor.HttpContext.Returns(_httpContext);
        _service = new VisualEditorDraftPreviewService(_inner, accessor);
    }

    [Fact]
    public void A_request_reading_drafts_is_in_preview()
    {
        _httpContext.Items[Constants.VisualEditorPreviewItem] = true;

        Assert.True(_service.IsInPreview());
        _inner.DidNotReceive().IsInPreview();
    }

    [Fact]
    public void Any_other_request_is_in_preview_only_when_umbraco_says_so()
    {
        Assert.False(_service.IsInPreview());

        _inner.IsInPreview().Returns(true);

        Assert.True(_service.IsInPreview());
    }
}
#endif
