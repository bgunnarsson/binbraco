using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.ContentPublishing;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.PublishedCache;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Services.AuthorizationStatus;
using Umbraco.Cms.Core.Services.OperationStatus;

namespace Binbraco.Tests;

public sealed class LinkedDraftsTests
{
    private static readonly Guid Page = Guid.NewGuid();
    private static readonly Guid Settings = Guid.NewGuid();

    private readonly Dictionary<string, string> _stored = [];
    private readonly IKeyValueService _keyValueService = Substitute.For<IKeyValueService>();

    public LinkedDraftsTests()
    {
        _keyValueService.GetValue(Arg.Any<string>()).Returns(call => _stored.GetValueOrDefault(call.Arg<string>()));
        _keyValueService.When(service => service.SetValue(Arg.Any<string>(), Arg.Any<string>()))
            .Do(call => _stored[call.ArgAt<string>(0)] = call.ArgAt<string>(1));
    }

    private LinkedDrafts Create() => new(_keyValueService, new MemoryCache(new MemoryCacheOptions()));

    [Fact]
    public void A_link_outlasts_a_restart()
    {
        Create().Link(Page, Settings);

        Assert.Equal([Settings], Create().Get(Page));
    }

    [Fact]
    public void An_unlinked_draft_is_gone()
    {
        LinkedDrafts linkedDrafts = Create();
        linkedDrafts.Link(Page, Settings);

        linkedDrafts.Unlink(Page, [Settings]);

        Assert.Empty(linkedDrafts.Get(Page));
        Assert.Empty(Create().Get(Page));
    }

    public sealed class ContentCache
    {
        private readonly IPublishedContentCache _inner = Substitute.For<IPublishedContentCache>();
        private readonly IIdKeyMap _idKeyMap = Substitute.For<IIdKeyMap>();
        private readonly DefaultHttpContext _httpContext = new();
        private readonly VisualEditorContentCache _cache;

        public ContentCache()
        {
            var accessor = Substitute.For<IHttpContextAccessor>();
            accessor.HttpContext.Returns(_httpContext);
            _idKeyMap.GetKeyForId(7, UmbracoObjectTypes.Document).Returns(Attempt.Succeed(Settings));
            _cache = new VisualEditorContentCache(_inner, accessor, _idKeyMap);
        }

        private void RenderingWithDrafts() => _httpContext.Items[Constants.VisualEditorDraftsItem] = (IReadOnlySet<Guid>)new HashSet<Guid> { Settings };

        [Fact]
        public async Task A_linked_document_reads_as_its_draft_however_it_is_asked_for()
        {
            RenderingWithDrafts();

            _cache.GetById(Settings);
            _cache.GetById(false, Settings);
            _cache.GetById(7);
            await _cache.GetByIdAsync(Settings);

            _inner.Received(2).GetById(true, Settings);
            _inner.Received(1).GetById(true, 7);
            await _inner.Received(1).GetByIdAsync(Settings, true);
        }

        [Fact]
        public async Task Other_documents_and_requests_read_as_they_would()
        {
            Guid other = Guid.NewGuid();
            RenderingWithDrafts();
            _cache.GetById(false, other);
            await _cache.GetByIdAsync(other);

            _httpContext.Items.Clear();
            _cache.GetById(Settings);

            _inner.Received(1).GetById(false, other);
            await _inner.Received(1).GetByIdAsync(other, null);
            _inner.Received(1).GetById(Settings);
        }
    }

    public sealed class Publisher
    {
        private readonly Dictionary<string, string> _stored = [];
        private readonly LinkedDrafts _linkedDrafts;
        private readonly IContentService _contentService = Substitute.For<IContentService>();
        private readonly IContentPublishingService _publishing = Substitute.For<IContentPublishingService>();
        private readonly IContentPermissionService _permissions = Substitute.For<IContentPermissionService>();
        private readonly IBackOfficeSecurityAccessor _security = Substitute.For<IBackOfficeSecurityAccessor>();
        private readonly IUser _user = Substitute.For<IUser>();
        private readonly LinkedDraftsPublisher _publisher;

        public Publisher()
        {
            var keyValueService = Substitute.For<IKeyValueService>();
            keyValueService.GetValue(Arg.Any<string>()).Returns(call => _stored.GetValueOrDefault(call.Arg<string>()));
            keyValueService.When(service => service.SetValue(Arg.Any<string>(), Arg.Any<string>()))
                .Do(call => _stored[call.ArgAt<string>(0)] = call.ArgAt<string>(1));
            _linkedDrafts = new LinkedDrafts(keyValueService, new MemoryCache(new MemoryCacheOptions()));
            _linkedDrafts.Link(Page, Settings);

            _user.Key.Returns(Guid.NewGuid());
            _security.BackOfficeSecurity!.CurrentUser.Returns(_user);
            _permissions.AuthorizeAccessAsync(_user, Settings, Arg.Any<string>()).Returns(ContentAuthorizationStatus.Success);
            _publishing.PublishAsync(Settings, Arg.Any<ICollection<CulturePublishScheduleModel>>(), _user.Key)
                .Returns(Attempt.SucceedWithStatus(ContentPublishingOperationStatus.Success, new ContentPublishingResult()));
            IContent settings = Content(Settings, edited: true);
            _contentService.GetById(Settings).Returns(settings);
            _publisher = new LinkedDraftsPublisher(_linkedDrafts, _contentService, _publishing, _permissions, _security);
        }

        private static IContent Content(Guid key, bool edited)
        {
            var content = Substitute.For<IContent>();
            content.Key.Returns(key);
            content.Name.Returns("Site settings");
            content.Edited.Returns(edited);
            content.ContentType.Variations.Returns(ContentVariation.Nothing);
            return content;
        }

        private async Task<EventMessages> PublishPage()
        {
            var messages = new EventMessages();
            await _publisher.HandleAsync(new ContentPublishedNotification(Content(Page, edited: false), messages), CancellationToken.None);
            return messages;
        }

        [Fact]
        public async Task Publishing_the_page_publishes_its_linked_draft_and_unlinks_it()
        {
            EventMessages messages = await PublishPage();

            await _publishing.Received(1).PublishAsync(
                Settings,
                Arg.Is<ICollection<CulturePublishScheduleModel>>(cultures => cultures.Single().Culture == "*"),
                _user.Key);
            Assert.Empty(_linkedDrafts.Get(Page));
            Assert.Equal(EventMessageType.Success, messages.GetAll().Single().MessageType);
        }

        [Fact]
        public async Task A_draft_the_user_may_not_publish_stays_linked_and_they_are_told()
        {
            _permissions.AuthorizeAccessAsync(_user, Settings, Arg.Any<string>()).Returns(ContentAuthorizationStatus.UnauthorizedMissingPermissionAccess);

            EventMessages messages = await PublishPage();

            await _publishing.DidNotReceiveWithAnyArgs().PublishAsync(default, default!, default);
            Assert.Equal([Settings], _linkedDrafts.Get(Page));
            Assert.Equal(EventMessageType.Warning, messages.GetAll().Single().MessageType);
        }

        [Fact]
        public async Task A_draft_published_meanwhile_has_nothing_left_to_publish()
        {
            IContent settings = Content(Settings, edited: false);
            _contentService.GetById(Settings).Returns(settings);

            await PublishPage();

            await _publishing.DidNotReceiveWithAnyArgs().PublishAsync(default, default!, default);
            Assert.Empty(_linkedDrafts.Get(Page));
        }

        [Fact]
        public async Task A_scheduled_publish_leaves_the_links_for_a_user()
        {
            _security.BackOfficeSecurity!.CurrentUser.Returns((IUser?)null);

            await PublishPage();

            await _publishing.DidNotReceiveWithAnyArgs().PublishAsync(default, default!, default);
            Assert.Equal([Settings], _linkedDrafts.Get(Page));
        }
    }
}
