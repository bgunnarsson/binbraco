using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Http;

namespace Binbraco.Tests;

public sealed class DictionaryTagTests
{
    private static HttpContext VisualEditorRequest()
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Items[Constants.VisualEditorRequestItem] = true;
        return httpContext;
    }

    [Fact]
    public void A_value_in_a_Visual_tab_request_carries_its_key_after_it()
    {
        string tagged = DictionaryTag.Tag(VisualEditorRequest(), "Ö", "Leita");

        // "Ö" is C3 96 in UTF-8: 3 0 0 3, then 2 1 1 2 in base 4.
        Assert.Equal("Leita\u2063\u2060\u200B\u200B\u2060\u200D\u200C\u200C\u200D\u2064", tagged);
    }

    [Fact]
    public void Other_requests_get_the_value_as_it_is()
    {
        Assert.Equal("Leita", DictionaryTag.Tag(new DefaultHttpContext(), "General.genSearch", "Leita"));
        Assert.Equal("Leita", DictionaryTag.Tag((HttpContext?)null, "General.genSearch", "Leita"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    public void An_empty_value_stays_empty(string value)
    {
        Assert.Equal(value, DictionaryTag.Tag(VisualEditorRequest(), "General.genSearch", value));
    }
}
