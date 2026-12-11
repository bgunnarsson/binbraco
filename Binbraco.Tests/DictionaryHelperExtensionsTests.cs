using System.Globalization;
using Binbraco.DictionaryHelper;
using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using Umbraco.Cms.Core.DependencyInjection;

namespace Binbraco.Tests;

public sealed class DictionaryHelperExtensionsTests : IDisposable
{
    private readonly global::DictionaryHelper.IDictionaryHelperService _service = Substitute.For<global::DictionaryHelper.IDictionaryHelperService>();
    private readonly IHttpContextAccessor _httpContextAccessor = Substitute.For<IHttpContextAccessor>();
    private readonly IServiceProvider _previousProvider = StaticServiceProvider.Instance;
    private readonly CultureInfo _previousCulture = CultureInfo.CurrentCulture;

    public DictionaryHelperExtensionsTests()
    {
        CultureInfo.CurrentCulture = new CultureInfo("is-IS");
        StaticServiceProvider.Instance = new ServiceCollection().AddSingleton(_httpContextAccessor).BuildServiceProvider();
        _httpContextAccessor.HttpContext.Returns(new DefaultHttpContext());
        _service.GetValueByKeyAndCultureAsync("General.genSearch", "is-IS", Arg.Any<string?>(), Arg.Any<string?>(), Arg.Any<bool>()).Returns("Leita");
        _service.GetFormattedValueByKeyAndCultureAsync("Welcome", "is-IS", Arg.Any<IReadOnlyDictionary<string, object?>>(), Arg.Any<string?>(), Arg.Any<string?>(), Arg.Any<bool>())
            .Returns(call => $"Velkomin, {call.ArgAt<IReadOnlyDictionary<string, object?>>(2)["name"]}");
    }

    public void Dispose()
    {
        StaticServiceProvider.Instance = _previousProvider;
        CultureInfo.CurrentCulture = _previousCulture;
    }

    private void InVisualEditorRequest()
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Items[Constants.VisualEditorRequestItem] = true;
        _httpContextAccessor.HttpContext.Returns(httpContext);
    }

    [Theory]
    [InlineData("General.genSearch", "genSearch")]
    [InlineData("Blocks.MFN.Shareholders.shaSelectTableLabel", "shaSelectTableLabel")]
    [InlineData("genSearch", "genSearch")]
    public void A_dotted_key_is_tagged_with_the_item_it_names(string key, string ownKey)
    {
        Assert.Equal(ownKey, Extensions.OwnKey(key));
    }

    [Fact]
    public async Task The_service_s_text_is_as_it_is_outside_the_Visual_tab()
    {
        Assert.Equal("Leita", await _service.Value("General.genSearch", "Search"));
        Assert.Equal("Velkomin, Anna", await _service.Format("Welcome", [("name", "Anna")]));
    }

    [Fact]
    public async Task The_service_s_text_in_a_Visual_tab_request_is_tagged_with_its_own_key()
    {
        InVisualEditorRequest();

        Assert.Equal(DictionaryTag.Tag(_httpContextAccessor.HttpContext, "genSearch", "Leita"), await _service.Value("General.genSearch", "Search"));
        Assert.Equal(DictionaryTag.Tag(_httpContextAccessor.HttpContext, "Welcome", "Velkomin, Anna"), await _service.Format("Welcome", [("name", "Anna")]));
    }

    [Fact]
    public async Task Culture_defaults_create_the_item_and_tag_the_current_culture_s_text()
    {
        InVisualEditorRequest();

        string value = await _service.Value("General.genSearch", [("is-IS", "Leita"), ("en-US", "Search")], create: true);

        Assert.Equal(DictionaryTag.Tag(_httpContextAccessor.HttpContext, "genSearch", "Leita"), value);
        await _service.Received(1).CreateDefaultValuesAsync("General.genSearch",
            Arg.Is<IReadOnlyDictionary<string, string>>(defaults => defaults["is-IS"] == "Leita" && defaults["en-US"] == "Search"), null);
    }
}
