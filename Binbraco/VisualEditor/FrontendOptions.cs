namespace Binbraco.VisualEditor;

/// <summary>
/// A headless frontend that renders every document under a site root.
/// </summary>
public sealed class FrontendOptions
{
    public Guid RootKey { get; set; }

    /// <summary>Where the frontend is served, such as <c>https://www.example.is</c>.</summary>
    public string Url { get; set; } = string.Empty;
}
