using Binbraco.VisualEditor;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Internal;

namespace Binbraco.Tests;

public sealed class VisualEditorSessionStoreTests
{
    private const string Origin = "https://cms.example.is";

    private readonly ManualClock _clock = new();
    private readonly VisualEditorSessionStore _store;

    public VisualEditorSessionStoreTests() =>
        _store = new VisualEditorSessionStore(new MemoryCache(new MemoryCacheOptions { Clock = _clock }));

    [Fact]
    public void A_ticket_buys_a_credential_that_reads_its_session()
    {
        VisualEditorSession session = Session();
        string token = _store.Store(Guid.NewGuid(), session);

        PreviewGrant? grant = _store.Redeem(_store.CreateTicket(token, Origin));

        Assert.NotNull(grant);
        Assert.Equal(Origin, grant.BackofficeOrigin);
        Assert.Same(session, _store.GetByCredential(grant.Credential));
    }

    [Fact]
    public void A_replayed_ticket_gets_nothing()
    {
        string ticket = _store.CreateTicket(_store.Store(Guid.NewGuid(), Session()), Origin);

        Assert.NotNull(_store.Redeem(ticket));
        Assert.Null(_store.Redeem(ticket));
    }

    [Fact]
    public void Concurrent_redemptions_of_one_ticket_get_one_credential()
    {
        string ticket = _store.CreateTicket(_store.Store(Guid.NewGuid(), Session()), Origin);

        PreviewGrant?[] grants = new PreviewGrant?[16];
        Parallel.For(0, grants.Length, index => grants[index] = _store.Redeem(ticket));

        Assert.Single(grants, grant => grant is not null);
    }

    [Fact]
    public void A_ticket_expires_after_sixty_seconds()
    {
        string token = _store.Store(Guid.NewGuid(), Session());
        string fresh = _store.CreateTicket(token, Origin);
        string expired = _store.CreateTicket(token, Origin);

        _clock.Advance(TimeSpan.FromSeconds(59));
        Assert.NotNull(_store.Redeem(fresh));

        _clock.Advance(TimeSpan.FromSeconds(2));
        Assert.Null(_store.Redeem(expired));
    }

    [Fact]
    public void An_unknown_credential_reads_nothing()
    {
        _store.Redeem(_store.CreateTicket(_store.Store(Guid.NewGuid(), Session()), Origin));

        Assert.Null(_store.GetByCredential(VisualEditorSessionStore.CreateViewerPass()));
        Assert.Null(_store.GetByCredential(string.Empty));
    }

    [Fact]
    public void Tickets_credentials_and_tokens_are_not_interchangeable()
    {
        string token = _store.Store(Guid.NewGuid(), Session());
        string ticket = _store.CreateTicket(token, Origin);

        Assert.Null(_store.GetByCredential(ticket));
        Assert.Null(_store.GetByCredential(token));
        Assert.Null(_store.Get(ticket));

        PreviewGrant grant = _store.Redeem(ticket)!;
        Assert.Null(_store.Get(grant.Credential));
        Assert.Null(_store.Redeem(grant.Credential));
    }

    [Fact]
    public void A_credential_expires_with_its_session()
    {
        string token = _store.Store(Guid.NewGuid(), Session());
        PreviewGrant grant = _store.Redeem(_store.CreateTicket(token, Origin))!;

        _clock.Advance(TimeSpan.FromMinutes(31));

        Assert.Null(_store.GetByCredential(grant.Credential));
    }

    [Fact]
    public void A_credential_reads_the_session_as_it_is_edited()
    {
        Guid userKey = Guid.NewGuid();
        VisualEditorSession first = Session();
        string token = _store.Store(userKey, first);
        PreviewGrant grant = _store.Redeem(_store.CreateTicket(token, Origin))!;

        VisualEditorSession edited = first with { Name = "Edited" };
        _store.Store(userKey, edited);

        Assert.Same(edited, _store.GetByCredential(grant.Credential));
    }

    private static VisualEditorSession Session() =>
        new(Guid.NewGuid(), null, "Home", VisualEditorSessionStore.CreateViewerPass(), new Dictionary<string, object?>());

    private sealed class ManualClock : ISystemClock
    {
        public DateTimeOffset UtcNow { get; private set; } = DateTimeOffset.UtcNow;

        public void Advance(TimeSpan by) => UtcNow += by;
    }
}
