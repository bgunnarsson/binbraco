using Binbraco.DictionaryHelper;

namespace Binbraco.Tests;

public sealed class DictionaryHelperExtensionsTests
{
    [Theory]
    [InlineData("General.genSearch", "genSearch")]
    [InlineData("Blocks.MFN.Shareholders.shaSelectTableLabel", "shaSelectTableLabel")]
    [InlineData("genSearch", "genSearch")]
    public void A_dotted_key_is_tagged_with_the_item_it_names(string key, string ownKey)
    {
        Assert.Equal(ownKey, Extensions.OwnKey(key));
    }
}
