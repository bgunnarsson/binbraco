using System.Globalization;
using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Http;
using NSubstitute;
using Umbraco.Cms.Core.Dictionary;

namespace Binbraco.Tests;

public sealed class VisualEditorCultureDictionaryFactoryTests
{
    private readonly ICultureDictionary _dictionary = Substitute.For<ICultureDictionary>();
    private readonly IHttpContextAccessor _httpContextAccessor = Substitute.For<IHttpContextAccessor>();
    private readonly VisualEditorCultureDictionaryFactory _factory;

    public VisualEditorCultureDictionaryFactoryTests()
    {
        var inner = Substitute.For<ICultureDictionaryFactory>();
        inner.CreateDictionary().Returns(_dictionary);
        inner.CreateDictionary(Arg.Any<CultureInfo>()).Returns(_dictionary);
        _dictionary["genSearch"].Returns("Leita");
        _dictionary["empty"].Returns(string.Empty);
        _dictionary.GetChildren("General").Returns(new Dictionary<string, string> { ["genSearch"] = "Leita", ["genClose"] = "Loka" });
        _factory = new VisualEditorCultureDictionaryFactory(inner, _httpContextAccessor);
    }

    private void InVisualEditorRequest()
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Items[Constants.VisualEditorRequestItem] = true;
        _httpContextAccessor.HttpContext.Returns(httpContext);
    }

    [Fact]
    public void A_value_in_a_Visual_tab_request_is_tagged_with_its_key()
    {
        InVisualEditorRequest();

        Assert.Equal(DictionaryTag.Tag(_httpContextAccessor.HttpContext, "genSearch", "Leita"), _factory.CreateDictionary(new CultureInfo("is-IS"))["genSearch"]);
        Assert.NotEqual("Leita", _factory.CreateDictionary()["genSearch"]);
    }

    [Fact]
    public void Other_requests_get_the_value_as_it_is()
    {
        _httpContextAccessor.HttpContext.Returns(new DefaultHttpContext());

        Assert.Equal("Leita", _factory.CreateDictionary()["genSearch"]);
    }

    [Fact]
    public void A_dictionary_kept_past_its_request_reads_the_current_one()
    {
        ICultureDictionary dictionary = _factory.CreateDictionary();

        Assert.Equal("Leita", dictionary["genSearch"]);
        InVisualEditorRequest();
        Assert.NotEqual("Leita", dictionary["genSearch"]);
    }

    [Fact]
    public void An_empty_value_stays_empty_so_a_default_still_applies()
    {
        InVisualEditorRequest();

        Assert.Equal(string.Empty, _factory.CreateDictionary()["empty"]);
    }

    [Fact]
    public void Each_child_is_tagged_with_its_own_key()
    {
        InVisualEditorRequest();
        HttpContext? request = _httpContextAccessor.HttpContext;

        IDictionary<string, string> children = _factory.CreateDictionary().GetChildren("General");

        Assert.Equal(DictionaryTag.Tag(request, "genSearch", "Leita"), children["genSearch"]);
        Assert.Equal(DictionaryTag.Tag(request, "genClose", "Loka"), children["genClose"]);
    }
}
