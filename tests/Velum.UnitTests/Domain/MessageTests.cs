using Shouldly;
using Velum.Domain.Entities;

namespace Velum.UnitTests.Domain;

public class MessageTests
{
    [Fact]
    public void Message_CanBeCreated_WithUserRole()
    {
        // Arrange & Act
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Hello, AI!",
            CreatedAt = DateTime.UtcNow
        };

        // Assert
        message.Role.ShouldBe(MessageRole.User);
        message.Content.ShouldBe("Hello, AI!");
        message.SequenceNumber.ShouldBe(1);
    }

    [Fact]
    public void Message_CanBeCreated_WithAssistantRole()
    {
        // Arrange & Act
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 2,
            Role = MessageRole.Assistant,
            Content = "Hello! How can I help?",
            CreatedAt = DateTime.UtcNow
        };

        // Assert
        message.Role.ShouldBe(MessageRole.Assistant);
    }

    [Fact]
    public void Message_CanBeCreated_WithSystemRole()
    {
        // Arrange & Act
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 0,
            Role = MessageRole.System,
            Content = "You are a helpful assistant.",
            CreatedAt = DateTime.UtcNow
        };

        // Assert
        message.Role.ShouldBe(MessageRole.System);
        message.Content.ShouldBe("You are a helpful assistant.");
    }

    [Fact]
    public void MessageRole_HasExpectedValues()
    {
        // Assert - verify enum ordering for backward compatibility
        ((int)MessageRole.User).ShouldBe(0);
        ((int)MessageRole.Assistant).ShouldBe(1);
        ((int)MessageRole.System).ShouldBe(2);
    }

    // ============================================
    // Immutability Tests
    // ============================================

    [Fact]
    public void Message_IsNotInitialized_ByDefault()
    {
        // Arrange & Act
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Test",
            CreatedAt = DateTime.UtcNow
        };

        // Assert
        message.IsInitialized.ShouldBeFalse();
    }

    [Fact]
    public void Message_CanBeModified_BeforeInitialization()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Original content",
            CreatedAt = DateTime.UtcNow
        };

        // Act - should not throw
        var newContent = "Modified content";
        message.Content = newContent;

        // Assert
        message.Content.ShouldBe(newContent);
    }

    [Fact]
    public void Message_MarkAsInitialized_SetsFlag()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Test",
            CreatedAt = DateTime.UtcNow
        };

        // Act
        message.MarkAsInitialized();

        // Assert
        message.IsInitialized.ShouldBeTrue();
    }

    [Fact]
    public void Message_ThrowsOnContentModification_AfterInitialization()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Original",
            CreatedAt = DateTime.UtcNow
        };
        message.MarkAsInitialized();

        // Act & Assert
        var exception = Should.Throw<InvalidOperationException>(() =>
        {
            message.Content = "Modified";
        });

        exception.Message.ShouldContain("Content");
        exception.Message.ShouldContain("immutable");
    }

    [Fact]
    public void Message_ThrowsOnMessageIdModification_AfterInitialization()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Test",
            CreatedAt = DateTime.UtcNow
        };
        message.MarkAsInitialized();

        // Act & Assert
        var exception = Should.Throw<InvalidOperationException>(() =>
        {
            message.MessageId = Guid.NewGuid();
        });

        exception.Message.ShouldContain("MessageId");
    }

    [Fact]
    public void Message_ThrowsOnConversationIdModification_AfterInitialization()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Test",
            CreatedAt = DateTime.UtcNow
        };
        message.MarkAsInitialized();

        // Act & Assert
        var exception = Should.Throw<InvalidOperationException>(() =>
        {
            message.ConversationId = Guid.NewGuid();
        });

        exception.Message.ShouldContain("ConversationId");
    }

    [Fact]
    public void Message_ThrowsOnSequenceNumberModification_AfterInitialization()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Test",
            CreatedAt = DateTime.UtcNow
        };
        message.MarkAsInitialized();

        // Act & Assert
        var exception = Should.Throw<InvalidOperationException>(() =>
        {
            message.SequenceNumber = 999;
        });

        exception.Message.ShouldContain("SequenceNumber");
    }

    [Fact]
    public void Message_ThrowsOnRoleModification_AfterInitialization()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Test",
            CreatedAt = DateTime.UtcNow
        };
        message.MarkAsInitialized();

        // Act & Assert
        var exception = Should.Throw<InvalidOperationException>(() =>
        {
            message.Role = MessageRole.Assistant;
        });

        exception.Message.ShouldContain("Role");
    }

    [Fact]
    public void Message_ThrowsOnCreatedAtModification_AfterInitialization()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Test",
            CreatedAt = DateTime.UtcNow
        };
        message.MarkAsInitialized();

        // Act & Assert
        var exception = Should.Throw<InvalidOperationException>(() =>
        {
            message.CreatedAt = DateTime.UtcNow.AddDays(1);
        });

        exception.Message.ShouldContain("CreatedAt");
    }

    [Fact]
    public void Message_AllowsNavigationPropertyModification_AfterInitialization()
    {
        // Arrange
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = Guid.NewGuid(),
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = "Test",
            CreatedAt = DateTime.UtcNow
        };
        message.MarkAsInitialized();

        // Act - Navigation property should still be modifiable (EF Core needs this)
        var conversation = new Conversation
        {
            ConversationId = message.ConversationId,
            UserId = Guid.NewGuid(),
            Title = "Test",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        // Should not throw
        message.Conversation = conversation;

        // Assert
        message.Conversation.ShouldBe(conversation);
    }
}
