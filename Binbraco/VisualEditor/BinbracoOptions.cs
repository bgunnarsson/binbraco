namespace Binbraco.VisualEditor;

/// <summary>
/// The <c>Binbraco</c> configuration section. Without frontends every document previews through
/// Razor.
/// </summary>
public sealed class BinbracoOptions
{
    public const string SectionName = "Binbraco";

    public List<FrontendOptions> Frontends { get; set; } = [];
}
