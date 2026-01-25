using Shouldly;
using Velum.Domain.Entities;

namespace Velum.UnitTests.Domain;

public class ConversationTests
{
    [Fact]
    public void Conversation_CanBeCreated_WithRequiredProperties()
    {
        // Arrange & Act
        var conversation = new Conversation
        {
            ConversationId = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            Title = "Test Conversation",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        // Assert
        conversation.ConversationId.ShouldNotBe(Guid.Empty);
        conversation.UserId.ShouldNotBe(Guid.Empty);
        conversation.Title.ShouldBe("Test Conversation");
    }

    [Fact]
    public void Conversation_CanBeCreated_WithNullTitle()
    {
        // Arrange & Act
        var conversation = new Conversation
        {
            ConversationId = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            Title = null,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        // Assert
        conversation.Title.ShouldBeNull();
    }

    [Fact]
    public void Conversation_Title_CanBeSetToNullAfterCreation()
    {
        // Arrange
        var conversation = new Conversation
        {
            ConversationId = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            Title = "Initial Title",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        // Act
        conversation.Title = null;

        // Assert
        conversation.Title.ShouldBeNull();
    }

    [Fact]
    public void Conversation_MessagesCollection_InitializesEmpty()
    {
        // Arrange & Act
        var conversation = new Conversation
        {
            ConversationId = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            Title = "Test",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        // Assert
        conversation.Messages.ShouldNotBeNull();
        conversation.Messages.ShouldBeEmpty();
    }

    [Fact]
    public void Conversation_SummariesCollection_InitializesEmpty()
    {
        // Arrange & Act
        var conversation = new Conversation
        {
            ConversationId = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            Title = "Test",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        // Assert
        conversation.Summaries.ShouldNotBeNull();
        conversation.Summaries.ShouldBeEmpty();
    }
    
    [Fact]
    public void RecordRegenerationRequest_SetsLastRegenerationRequestedAtUtc()
    {
        // Arrange
        var conversation = Conversation.Create(Guid.NewGuid(), "Test Conversation");
        conversation.LastRegenerationRequestedAtUtc.ShouldBeNull();
        
        var beforeRecord = DateTime.UtcNow;

        // Act
        conversation.RecordRegenerationRequest();

        // Assert
        conversation.LastRegenerationRequestedAtUtc.ShouldNotBeNull();
        conversation.LastRegenerationRequestedAtUtc!.Value.ShouldBeInRange(
            beforeRecord, 
            DateTime.UtcNow.AddSeconds(1));
    }
    
    [Fact]
    public void RecordRegenerationRequest_CalledMultipleTimes_UpdatesTimestamp()
    {
        // Arrange
        var conversation = Conversation.Create(Guid.NewGuid(), "Test Conversation");
        conversation.RecordRegenerationRequest();
        var firstTimestamp = conversation.LastRegenerationRequestedAtUtc!.Value;
        
        Thread.Sleep(10); // Small delay to ensure different timestamp

        // Act
        conversation.RecordRegenerationRequest();

        // Assert
        conversation.LastRegenerationRequestedAtUtc.ShouldNotBeNull();
        conversation.LastRegenerationRequestedAtUtc!.Value.ShouldBeGreaterThan(firstTimestamp);
    }
}
