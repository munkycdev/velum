using Shouldly;
using Velum.Domain.Entities;

namespace Velum.UnitTests.Domain;

public class ConversationSummaryTests
{
    [Fact]
    public void Create_WithValidInputs_CreatesSummaryWithCorrectProperties()
    {
        // Arrange
        var conversationId = Guid.NewGuid();
        var messageIds = new[] { Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid() };

        // Act
        var summary = ConversationSummary.Create(
            conversationId,
            "This conversation discussed project planning.",
            "gpt-4",
            1,
            messageIds);

        // Assert
        summary.SummaryId.ShouldNotBe(Guid.Empty);
        summary.ConversationId.ShouldBe(conversationId);
        summary.Content.ShouldBe("This conversation discussed project planning.");
        summary.ModelIdentifier.ShouldBe("gpt-4");
        summary.Version.ShouldBe(1);
        summary.Status.ShouldBe(SummaryStatus.Current);
        summary.CreatedAtUtc.ShouldBeInRange(DateTime.UtcNow.AddSeconds(-1), DateTime.UtcNow.AddSeconds(1));
        summary.InvalidatedAtUtc.ShouldBeNull();
        summary.InvalidationReason.ShouldBeNull();
    }

    [Fact]
    public void Create_WithValidInputs_CreatesProvenanceReferences()
    {
        // Arrange
        var conversationId = Guid.NewGuid();
        var messageIds = new[] { Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid() };

        // Act
        var summary = ConversationSummary.Create(
            conversationId,
            "Summary content",
            "gpt-4",
            1,
            messageIds);

        // Assert
        summary.MessageReferences.Count.ShouldBe(3);
        summary.MessageReferences.Select(r => r.MessageId).ShouldBe(messageIds, ignoreOrder: false);
        summary.MessageReferences.Select(r => r.SequenceOrder).ShouldBe(new[] { 0, 1, 2 });
        summary.MessageReferences.All(r => r.SummaryId == summary.SummaryId).ShouldBeTrue();
    }

    [Fact]
    public void Create_WithEmptyMessageIds_ThrowsException()
    {
        // Arrange
        var conversationId = Guid.NewGuid();
        var messageIds = Array.Empty<Guid>();

        // Act & Assert
        Should.Throw<InvalidOperationException>(() =>
            ConversationSummary.Create(conversationId, "Summary", "gpt-4", 1, messageIds))
            .Message.ShouldContain("at least one source message reference");
    }

    [Fact]
    public void MarkSuperseded_WhenCurrent_ChangesStatusToSuperseded()
    {
        // Arrange
        var summary = ConversationSummary.Create(
            Guid.NewGuid(),
            "Summary content",
            "gpt-4",
            1,
            new[] { Guid.NewGuid() });

        // Act
        summary.MarkSuperseded();

        // Assert
        summary.Status.ShouldBe(SummaryStatus.Superseded);
    }

    [Fact]
    public void MarkSuperseded_WhenNotCurrent_ThrowsException()
    {
        // Arrange
        var summary = ConversationSummary.Create(
            Guid.NewGuid(),
            "Summary content",
            "gpt-4",
            1,
            new[] { Guid.NewGuid() });
        summary.MarkSuperseded();

        // Act & Assert
        Should.Throw<InvalidOperationException>(() => summary.MarkSuperseded())
            .Message.ShouldContain("Only Current summaries can be superseded");
    }

    [Fact]
    public void Invalidate_WhenCurrent_ChangesStatusAndSetsReason()
    {
        // Arrange
        var summary = ConversationSummary.Create(
            Guid.NewGuid(),
            "Summary content",
            "gpt-4",
            1,
            new[] { Guid.NewGuid() });
        var beforeInvalidation = DateTime.UtcNow;

        // Act
        summary.Invalidate("New messages added");

        // Assert
        summary.Status.ShouldBe(SummaryStatus.Invalidated);
        summary.InvalidationReason.ShouldBe("New messages added");
        summary.InvalidatedAtUtc.ShouldNotBeNull();
        summary.InvalidatedAtUtc!.Value.ShouldBeInRange(beforeInvalidation, DateTime.UtcNow.AddSeconds(1));
    }

    [Fact]
    public void Invalidate_WhenNotCurrent_ThrowsException()
    {
        // Arrange
        var summary = ConversationSummary.Create(
            Guid.NewGuid(),
            "Summary content",
            "gpt-4",
            1,
            new[] { Guid.NewGuid() });
        summary.Invalidate("First invalidation");

        // Act & Assert
        Should.Throw<InvalidOperationException>(() => summary.Invalidate("Second invalidation"))
            .Message.ShouldContain("Only Current summaries can be invalidated");
    }

    [Fact]
    public void Invalidate_WithEmptyReason_ThrowsException()
    {
        // Arrange
        var summary = ConversationSummary.Create(
            Guid.NewGuid(),
            "Summary content",
            "gpt-4",
            1,
            new[] { Guid.NewGuid() });

        // Act & Assert
        Should.Throw<ArgumentException>(() => summary.Invalidate(""))
            .Message.ShouldContain("Invalidation reason is required");
    }

    [Fact]
    public void Invalidate_WithWhitespaceReason_ThrowsException()
    {
        // Arrange
        var summary = ConversationSummary.Create(
            Guid.NewGuid(),
            "Summary content",
            "gpt-4",
            1,
            new[] { Guid.NewGuid() });

        // Act & Assert
        Should.Throw<ArgumentException>(() => summary.Invalidate("   "))
            .Message.ShouldContain("Invalidation reason is required");
    }
    
    [Fact]
    public void Create_WithJobId_StoresJobReference()
    {
        // Arrange
        var conversationId = Guid.NewGuid();
        var jobId = Guid.NewGuid();
        var messageIds = new[] { Guid.NewGuid() };

        // Act
        var summary = ConversationSummary.Create(
            conversationId,
            "Summary content",
            "gpt-4",
            1,
            messageIds,
            jobId);

        // Assert
        summary.SummarizationJobId.ShouldBe(jobId);
    }
    
    [Fact]
    public void Create_WithoutJobId_LeavesJobReferenceNull()
    {
        // Arrange
        var conversationId = Guid.NewGuid();
        var messageIds = new[] { Guid.NewGuid() };

        // Act
        var summary = ConversationSummary.Create(
            conversationId,
            "Summary content",
            "gpt-4",
            1,
            messageIds);

        // Assert
        summary.SummarizationJobId.ShouldBeNull();
    }
}
