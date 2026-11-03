namespace Binbraco.VisualEditor;

/// <summary>
/// What a frontend gets for a ticket: a credential that reads one session's draft, and the
/// backoffice origin its page client talks to.
/// </summary>
public sealed record PreviewGrant(string Credential, string BackofficeOrigin);
