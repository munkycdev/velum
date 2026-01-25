using Microsoft.EntityFrameworkCore;
using Shouldly;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Domain.Events;
using Velum.Infrastructure.Persistence;
using Velum.Infrastructure.Repositories;

namespace Velum.UnitTests.Repositories;

/// <summary>
/// No-op event dispatcher for unit tests.
/// Captures events for assertion if needed.
/// </summary>
public class TestDomainEventDispatcher : IDomainEventDispatcher
{
    public List<DomainEvent> DispatchedEvents { get; } = [];

    public Task DispatchAsync(IEnumerable<DomainEvent> events, CancellationToken cancellationToken = default)
    {
        DispatchedEvents.AddRange(events);
        return Task.CompletedTask;
    }

    public void Clear() => DispatchedEvents.Clear();
}

public class ConversationRepositoryTests : IDisposable
{
    private readonly VelumDbContext _context;
    private readonly ConversationRepository _repository;
    private readonly TestDomainEventDispatcher _eventDispatcher;
    private readonly Guid _testUserId = Guid.NewGuid();

    public ConversationRepositoryTests()
    {
        var options = new DbContextOptionsBuilder<VelumDbContext>()
            .UseInMemoryDatabase(databaseName: $"TestDb_{Guid.NewGuid()}")
            .Options;

        _context = new VelumDbContext(options);
        _eventDispatcher = new TestDomainEventDispatcher();
        _repository = new ConversationRepository(_context, _eventDispatcher);
    }

    [Fact]
    public async Task CreateAsync_CreatesConversation_WithCorrectProperties()
    {
        // Arrange
        var title = "New Conversation";

        // Act
        var result = await _repository.CreateAsync(_testUserId, title);

        // Assert
        result.ShouldNotBeNull();
        result.ConversationId.ShouldNotBe(Guid.Empty);
        result.UserId.ShouldBe(_testUserId);
        result.Title.ShouldBe(title);
        result.CreatedAt.ShouldBeInRange(DateTime.UtcNow.AddSeconds(-5), DateTime.UtcNow);
        result.UpdatedAt.ShouldBe(result.CreatedAt);
    }

    [Fact]
    public async Task CreateAsync_RaisesConversationCreatedEvent()
    {
        // Arrange
        var title = "Test Conversation";

        // Act
        var result = await _repository.CreateAsync(_testUserId, title);

        // Assert
        _eventDispatcher.DispatchedEvents.Count.ShouldBe(1);
        var evt = _eventDispatcher.DispatchedEvents[0].ShouldBeOfType<ConversationCreatedEvent>();
        evt.ConversationId.ShouldBe(result.ConversationId);
        evt.UserId.ShouldBe(_testUserId);
        evt.Title.ShouldBe(title);
    }

    [Fact]
    public async Task GetByIdAsync_ReturnsConversation_WhenExists()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");

        // Act
        var result = await _repository.GetByIdAsync(conversation.ConversationId, _testUserId);

        // Assert
        result.ShouldNotBeNull();
        result.ConversationId.ShouldBe(conversation.ConversationId);
    }

    [Fact]
    public async Task GetByIdAsync_ReturnsNull_WhenNotExists()
    {
        // Act
        var result = await _repository.GetByIdAsync(Guid.NewGuid(), _testUserId);

        // Assert
        result.ShouldBeNull();
    }

    [Fact]
    public async Task GetByIdAsync_ReturnsNull_WhenWrongUser()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");
        var differentUser = Guid.NewGuid();

        // Act
        var result = await _repository.GetByIdAsync(conversation.ConversationId, differentUser);

        // Assert
        result.ShouldBeNull();
    }

    [Fact]
    public async Task GetRecentAsync_ReturnsConversations_OrderedByUpdatedAtDesc()
    {
        // Arrange
        var conv1 = await _repository.CreateAsync(_testUserId, "First");
        await Task.Delay(10); // Ensure different timestamps
        var conv2 = await _repository.CreateAsync(_testUserId, "Second");
        await Task.Delay(10);
        var conv3 = await _repository.CreateAsync(_testUserId, "Third");

        // Act
        var results = await _repository.GetRecentAsync(_testUserId);

        // Assert
        results.Count.ShouldBe(3);
        results[0].ConversationId.ShouldBe(conv3.ConversationId);
        results[1].ConversationId.ShouldBe(conv2.ConversationId);
        results[2].ConversationId.ShouldBe(conv1.ConversationId);
    }

    [Fact]
    public async Task GetRecentAsync_RespectsLimit()
    {
        // Arrange
        for (int i = 0; i < 5; i++)
        {
            await _repository.CreateAsync(_testUserId, $"Conv {i}");
        }

        // Act
        var results = await _repository.GetRecentAsync(_testUserId, limit: 3);

        // Assert
        results.Count.ShouldBe(3);
    }

    [Fact]
    public async Task AddMessageAsync_AddsMessage_WithCorrectSequenceNumber()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");

        // Act
        var msg1 = await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.User, "Hello");
        var msg2 = await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.Assistant, "Hi!");
        var msg3 = await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.User, "How are you?");

        // Assert
        msg1.SequenceNumber.ShouldBe(1);
        msg2.SequenceNumber.ShouldBe(2);
        msg3.SequenceNumber.ShouldBe(3);
    }

    [Fact]
    public async Task AddMessageAsync_RaisesMessageAppendedEvent()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");
        _eventDispatcher.Clear();

        // Act
        var message = await _repository.AddMessageAsync(
            conversation.ConversationId, _testUserId, MessageRole.User, "Hello");

        // Assert
        _eventDispatcher.DispatchedEvents.Count.ShouldBe(1);
        var evt = _eventDispatcher.DispatchedEvents[0].ShouldBeOfType<MessageAppendedEvent>();
        evt.ConversationId.ShouldBe(conversation.ConversationId);
        evt.MessageId.ShouldBe(message.MessageId);
        evt.SequenceNumber.ShouldBe(1);
        evt.Role.ShouldBe(MessageRole.User);
    }

    [Fact]
    public async Task AddMessageAsync_UpdatesConversationTimestamp()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");
        var originalUpdatedAt = conversation.UpdatedAt;
        await Task.Delay(10);

        // Act
        await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.User, "Hello");

        // Assert
        var updated = await _repository.GetByIdAsync(conversation.ConversationId, _testUserId);
        updated!.UpdatedAt.ShouldBeGreaterThan(originalUpdatedAt);
    }

    [Fact]
    public async Task GetMessagesAsync_ReturnsMessages_InSequenceOrder()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");
        await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.User, "First");
        await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.Assistant, "Second");
        await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.User, "Third");

        // Act
        var messages = await _repository.GetMessagesAsync(conversation.ConversationId, _testUserId);

        // Assert
        messages.Count.ShouldBe(3);
        messages[0].Content.ShouldBe("First");
        messages[1].Content.ShouldBe("Second");
        messages[2].Content.ShouldBe("Third");
    }

    [Fact]
    public async Task GetRecentMessagesAsync_ReturnsLastNMessages_InChronologicalOrder()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");
        for (int i = 1; i <= 10; i++)
        {
            await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.User, $"Message {i}");
        }

        // Act
        var messages = await _repository.GetRecentMessagesAsync(conversation.ConversationId, _testUserId, count: 3);

        // Assert
        messages.Count.ShouldBe(3);
        messages[0].Content.ShouldBe("Message 8");
        messages[1].Content.ShouldBe("Message 9");
        messages[2].Content.ShouldBe("Message 10");
    }

    [Fact]
    public async Task GetAllMessageIdsAsync_ReturnsAllMessageIds_InSequenceOrder()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");
        var msg1 = await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.User, "First");
        var msg2 = await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.Assistant, "Second");
        var msg3 = await _repository.AddMessageAsync(conversation.ConversationId, _testUserId, MessageRole.User, "Third");

        // Act
        var messageIds = await _repository.GetAllMessageIdsAsync(conversation.ConversationId, _testUserId);

        // Assert
        messageIds.Count.ShouldBe(3);
        messageIds[0].ShouldBe(msg1.MessageId);
        messageIds[1].ShouldBe(msg2.MessageId);
        messageIds[2].ShouldBe(msg3.MessageId);
    }

    [Fact]
    public async Task DeleteAsync_RemovesConversation()
    {
        // Arrange
        var conversation = await _repository.CreateAsync(_testUserId, "Test");

        // Act
        await _repository.DeleteAsync(conversation.ConversationId, _testUserId);

        // Assert
        var result = await _repository.GetByIdAsync(conversation.ConversationId, _testUserId);
        result.ShouldBeNull();
    }

    public void Dispose()
    {
        _context.Dispose();
        GC.SuppressFinalize(this);
    }
}
