using Microsoft.EntityFrameworkCore;
using Shouldly;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;
using Velum.Infrastructure.Repositories;

namespace Velum.UnitTests.Repositories;

public class SummaryRepositoryTests : IDisposable
{
    private readonly VelumDbContext _context;
    private readonly SummaryRepository _repository;
    private readonly Guid _testUserId = Guid.NewGuid();
    private readonly Guid _testConversationId;

    public SummaryRepositoryTests()
    {
        var options = new DbContextOptionsBuilder<VelumDbContext>()
            .UseInMemoryDatabase(databaseName: $"TestDb_{Guid.NewGuid()}")
            .Options;

        _context = new VelumDbContext(options);
        _repository = new SummaryRepository(_context);

        // Create test user and conversation
        var user = new User
        {
            UserId = _testUserId,
            ExternalSubject = "test-subject",
            CreatedAt = DateTime.UtcNow
        };
        _context.Users.Add(user);

        var conversation = Conversation.Create(_testUserId, "Test Conversation");
        _testConversationId = conversation.ConversationId;
        _context.Conversations.Add(conversation);
        _context.SaveChanges();
    }

    [Fact]
    public async Task CreateSummaryAsync_CreatesFirstSummary_WithVersion1()
    {
        // Arrange
        var messageIds = new List<Guid> { Guid.NewGuid(), Guid.NewGuid() };

        // Act
        var summary = await _repository.CreateSummaryAsync(
            _testConversationId,
            _testUserId,
            "Test summary content",
            "test-model",
            messageIds);

        // Assert
        summary.ShouldNotBeNull();
        summary.Version.ShouldBe(1);
        summary.Status.ShouldBe(SummaryStatus.Current);
        summary.Content.ShouldBe("Test summary content");
        summary.ModelIdentifier.ShouldBe("test-model");
        summary.MessageReferences.Count.ShouldBe(2);
    }

    [Fact]
    public async Task CreateSummaryAsync_SupersedesPreviousSummary()
    {
        // Arrange
        var messageIds1 = new List<Guid> { Guid.NewGuid() };
        var messageIds2 = new List<Guid> { Guid.NewGuid(), Guid.NewGuid() };

        var firstSummary = await _repository.CreateSummaryAsync(
            _testConversationId, _testUserId, "First summary", "model-1", messageIds1);

        // Act
        var secondSummary = await _repository.CreateSummaryAsync(
            _testConversationId, _testUserId, "Second summary", "model-2", messageIds2);

        // Assert
        secondSummary.Version.ShouldBe(2);
        secondSummary.Status.ShouldBe(SummaryStatus.Current);

        // Reload first summary to check it was superseded
        var reloadedFirst = await _context.ConversationSummaries
            .FirstAsync(s => s.SummaryId == firstSummary.SummaryId);
        reloadedFirst.Status.ShouldBe(SummaryStatus.Superseded);
    }

    [Fact]
    public async Task GetCurrentSummaryAsync_ReturnsCurrentSummary()
    {
        // Arrange
        var messageIds = new List<Guid> { Guid.NewGuid() };
        await _repository.CreateSummaryAsync(
            _testConversationId, _testUserId, "Test summary", "model", messageIds);

        // Act
        var summary = await _repository.GetCurrentSummaryAsync(_testConversationId, _testUserId);

        // Assert
        summary.ShouldNotBeNull();
        summary.Status.ShouldBe(SummaryStatus.Current);
        summary.Content.ShouldBe("Test summary");
    }

    [Fact]
    public async Task GetCurrentSummaryAsync_ReturnsNull_WhenNoSummaryExists()
    {
        // Act
        var summary = await _repository.GetCurrentSummaryAsync(_testConversationId, _testUserId);

        // Assert
        summary.ShouldBeNull();
    }

    [Fact]
    public async Task GetCurrentSummaryAsync_ReturnsNull_WhenOnlyInvalidatedExists()
    {
        // Arrange
        var messageIds = new List<Guid> { Guid.NewGuid() };
        await _repository.CreateSummaryAsync(
            _testConversationId, _testUserId, "Test summary", "model", messageIds);
        await _repository.InvalidateCurrentSummaryAsync(
            _testConversationId, _testUserId, "Test invalidation");

        // Act
        var summary = await _repository.GetCurrentSummaryAsync(_testConversationId, _testUserId);

        // Assert
        summary.ShouldBeNull();
    }

    [Fact]
    public async Task InvalidateCurrentSummaryAsync_InvalidatesSummary()
    {
        // Arrange
        var messageIds = new List<Guid> { Guid.NewGuid() };
        var created = await _repository.CreateSummaryAsync(
            _testConversationId, _testUserId, "Test summary", "model", messageIds);

        // Act
        var invalidated = await _repository.InvalidateCurrentSummaryAsync(
            _testConversationId, _testUserId, "New messages added");

        // Assert
        invalidated.ShouldNotBeNull();
        invalidated.SummaryId.ShouldBe(created.SummaryId);
        invalidated.Status.ShouldBe(SummaryStatus.Invalidated);
        invalidated.InvalidationReason.ShouldBe("New messages added");
        invalidated.InvalidatedAtUtc.ShouldNotBeNull();
    }

    [Fact]
    public async Task InvalidateCurrentSummaryAsync_ReturnsNull_WhenNoCurrentSummary()
    {
        // Act
        var result = await _repository.InvalidateCurrentSummaryAsync(
            _testConversationId, _testUserId, "Test");

        // Assert
        result.ShouldBeNull();
    }

    [Fact]
    public async Task GetSummaryHistoryAsync_ReturnsAllSummaries_OrderedByVersionDesc()
    {
        // Arrange
        var messageIds = new List<Guid> { Guid.NewGuid() };
        await _repository.CreateSummaryAsync(_testConversationId, _testUserId, "V1", "model", messageIds);
        await _repository.CreateSummaryAsync(_testConversationId, _testUserId, "V2", "model", messageIds);
        await _repository.CreateSummaryAsync(_testConversationId, _testUserId, "V3", "model", messageIds);

        // Act
        var history = await _repository.GetSummaryHistoryAsync(_testConversationId, _testUserId);

        // Assert
        history.Count.ShouldBe(3);
        history[0].Version.ShouldBe(3);
        history[1].Version.ShouldBe(2);
        history[2].Version.ShouldBe(1);
    }

    [Fact]
    public async Task GetSummaryHistoryAsync_RespectsLimit()
    {
        // Arrange
        var messageIds = new List<Guid> { Guid.NewGuid() };
        for (int i = 0; i < 5; i++)
        {
            await _repository.CreateSummaryAsync(_testConversationId, _testUserId, $"V{i + 1}", "model", messageIds);
        }

        // Act
        var history = await _repository.GetSummaryHistoryAsync(_testConversationId, _testUserId, limit: 2);

        // Assert
        history.Count.ShouldBe(2);
        history[0].Version.ShouldBe(5);
        history[1].Version.ShouldBe(4);
    }

    [Fact]
    public async Task GetNextVersionAsync_ReturnsOne_WhenNoSummariesExist()
    {
        // Act
        var nextVersion = await _repository.GetNextVersionAsync(_testConversationId);

        // Assert
        nextVersion.ShouldBe(1);
    }

    [Fact]
    public async Task GetNextVersionAsync_ReturnsNextVersion_WhenSummariesExist()
    {
        // Arrange
        var messageIds = new List<Guid> { Guid.NewGuid() };
        await _repository.CreateSummaryAsync(_testConversationId, _testUserId, "V1", "model", messageIds);
        await _repository.CreateSummaryAsync(_testConversationId, _testUserId, "V2", "model", messageIds);

        // Act
        var nextVersion = await _repository.GetNextVersionAsync(_testConversationId);

        // Assert
        nextVersion.ShouldBe(3);
    }

    public void Dispose()
    {
        _context.Dispose();
        GC.SuppressFinalize(this);
    }
}
