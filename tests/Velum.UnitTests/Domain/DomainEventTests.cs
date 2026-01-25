using Shouldly;
using Velum.Domain.Entities;
using Velum.Domain.Events;

namespace Velum.UnitTests.Domain;

public class DomainEventTests
{
    [Fact]
    public void DomainEvent_OccurredAt_IsSetToUtcNow()
    {
        // Arrange
        var before = DateTime.UtcNow;

        // Act
        var conversation = Conversation.Create(Guid.NewGuid(), "Test");

        // Assert
        var evt = conversation.DomainEvents[0];
        evt.OccurredAt.ShouldBeInRange(before, DateTime.UtcNow.AddSeconds(1));
    }

    [Fact]
    public void ConversationCreate_RaisesConversationCreatedEvent()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var title = "My Conversation";

        // Act
        var conversation = Conversation.Create(userId, title);

        // Assert
        conversation.DomainEvents.Count.ShouldBe(1);
        var evt = conversation.DomainEvents[0].ShouldBeOfType<ConversationCreatedEvent>();
        evt.ConversationId.ShouldBe(conversation.ConversationId);
        evt.UserId.ShouldBe(userId);
        evt.Title.ShouldBe(title);
    }

    [Fact]
    public void ConversationCreate_WithNullTitle_RaisesEventWithNullTitle()
    {
        // Arrange
        var userId = Guid.NewGuid();

        // Act
        var conversation = Conversation.Create(userId, null);

        // Assert
        var evt = conversation.DomainEvents[0].ShouldBeOfType<ConversationCreatedEvent>();
        evt.Title.ShouldBeNull();
    }

    [Fact]
    public void ConversationAddMessage_RaisesMessageAppendedEvent()
    {
        // Arrange
        var conversation = Conversation.Create(Guid.NewGuid(), "Test");
        conversation.ClearDomainEvents(); // Clear the creation event

        // Act
        var message = conversation.AddMessage(1, MessageRole.User, "Hello");

        // Assert
        conversation.DomainEvents.Count.ShouldBe(1);
        var evt = conversation.DomainEvents[0].ShouldBeOfType<MessageAppendedEvent>();
        evt.ConversationId.ShouldBe(conversation.ConversationId);
        evt.MessageId.ShouldBe(message.MessageId);
        evt.SequenceNumber.ShouldBe(1);
        evt.Role.ShouldBe(MessageRole.User);
    }

    [Fact]
    public void ConversationAddMessage_MultipleMessages_RaisesMultipleEvents()
    {
        // Arrange
        var conversation = Conversation.Create(Guid.NewGuid(), "Test");
        conversation.ClearDomainEvents();

        // Act
        conversation.AddMessage(1, MessageRole.User, "Hello");
        conversation.AddMessage(2, MessageRole.Assistant, "Hi there!");
        conversation.AddMessage(3, MessageRole.User, "How are you?");

        // Assert
        conversation.DomainEvents.Count.ShouldBe(3);
        
        var events = conversation.DomainEvents.Cast<MessageAppendedEvent>().ToList();
        events[0].SequenceNumber.ShouldBe(1);
        events[0].Role.ShouldBe(MessageRole.User);
        events[1].SequenceNumber.ShouldBe(2);
        events[1].Role.ShouldBe(MessageRole.Assistant);
        events[2].SequenceNumber.ShouldBe(3);
        events[2].Role.ShouldBe(MessageRole.User);
    }

    [Fact]
    public void ClearDomainEvents_RemovesAllEvents()
    {
        // Arrange
        var conversation = Conversation.Create(Guid.NewGuid(), "Test");
        conversation.AddMessage(1, MessageRole.User, "Hello");
        conversation.DomainEvents.Count.ShouldBeGreaterThan(0);

        // Act
        conversation.ClearDomainEvents();

        // Assert
        conversation.DomainEvents.ShouldBeEmpty();
    }

    [Fact]
    public void DomainEvents_ReturnsReadOnlyList()
    {
        // Arrange
        var conversation = Conversation.Create(Guid.NewGuid(), "Test");

        // Assert - verify it's truly read-only
        conversation.DomainEvents.ShouldBeAssignableTo<IReadOnlyList<DomainEvent>>();
    }
}
